'use strict';
// AgathOS - turn raw commands and tool calls into actions from the alphabet.
const C = require('./catalog');
const CMD = require('./commands');

// Decide whether a written path lies inside the working folder from the TEXT of
// the two paths alone: nothing is read from disk and no links are followed (#61).
// A plain string prefix check is wrong in both directions — `/home/me/proj2` starts
// with `/home/me/proj`, and a relative `src/a.js` starts with no absolute cwd at
// all. Both `\` and `/` are accepted regardless of the host OS, and `.` / `..`
// are resolved lexically so a Windows path is understood on Linux and vice versa.
function partsOf(text) {
  const s = String(text || '').replace(/\\/g, '/');
  const drive = /^([A-Za-z]:)(\/|$)/.exec(s);
  const windows = !!drive || s.startsWith('//');
  let prefix = '';
  let rest = s;
  if (drive) { prefix = drive[1].toLowerCase() + '/'; rest = s.slice(drive[1].length); }
  else if (s.startsWith('//')) { prefix = '//'; rest = s.slice(2); }
  else if (s.startsWith('/')) { prefix = '/'; rest = s.slice(1); }
  const parts = [];
  let escaped = false;
  for (const segment of rest.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      // `..` above the root of an absolute path stays at the root; in a relative
      // path it climbs out of the working folder, which is a write outside (#61).
      if (parts.length) parts.pop();
      else if (!prefix) escaped = true;
      continue;
    }
    parts.push(windows ? segment.toLowerCase() : segment);
  }
  return { prefix, parts, absolute: !!prefix, escaped, windows };
}

// A path that starts with `~` (or a shell spelling of the home folder) points
// somewhere we cannot resolve from the text alone. MCP filesystem tools accept
// those paths, and they are exactly the writes WRITE_OUTSIDE is there to weigh
// heavily (#61). main treats them as outside; keep the same answer here.
function homeReference(text) {
  const s = String(text || '');
  return /^~/.test(s) // ~, ~/…, ~\…, ~user/…
      || /^(?:\$HOME|\$\{HOME\}|%USERPROFILE%)(?=$|[\\/])/i.test(s);
}

function insideProject(file, cwd) {
  if (homeReference(file)) return false;
  if (!cwd || !file) return true; // as today: without a working folder it is a plain write
  const c = partsOf(cwd);
  const f = partsOf(file);
  // A relative path belongs to the working folder by definition, unless `..`
  // climbs above it.
  if (!f.absolute) return !f.escaped;
  // A Windows path rooted at `\` has no drive letter of its own; read it as the
  // drive of the working folder it is being compared with.
  if (c.windows && !f.windows && f.prefix === '/') {
    f.prefix = c.prefix;
    f.parts = f.parts.map((x) => x.toLowerCase());
  }
  if (f.prefix !== c.prefix || f.parts.length < c.parts.length) return false;
  // Compare segments, not characters: `/home/me/proj2` cannot match `/home/me/proj`.
  return c.parts.every((segment, i) => f.parts[i] === segment);
}

function sensitivePath(text) {
  return C.SENSITIVE_PATHS.some((re) => re.test(text));
}

// Files that steer an AI program: instruction files and MCP config files. Both
// lists already live in catalog.js, so derive the match from them instead of
// keeping a second long regex (#13).
//
// The distinctive names (GEMINI.md, .clinerules, .claude.json,
// mcp_config.json, ...) are enough on their own. The generic ones
// (config.json, settings.json, mcp.json, config.toml) only count inside the
// folder catalog.js names for that app: asking about every config.json in a
// project would only be noise, as the issue points out for Continue.
const GENERIC_CONFIG_NAMES = new Set([
  'config.json', 'settings.json', 'mcp.json', 'config.toml', 'user-settings.json',
]);
const slashPath = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
const AGENT_SETTING_NAMES = new Set([
  ...C.INSTRUCTION_FILES,
  ...C.MCP_CONFIGS.map(({ path }) => slashPath(path).split('/').pop())
    .filter((name) => name && !GENERIC_CONFIG_NAMES.has(name)),
]);
// "%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json" -> ".codeium/windsurf/mcp_config.json".
// Dropping the environment prefix makes the same suffix work for a Windows path
// (C:\Users\me\.codeium\...) and a POSIX one (/Users/me/.codeium/...).
const AGENT_SETTING_SUFFIXES = [...new Set(C.MCP_CONFIGS.map(({ path }) => {
  const p = slashPath(path).replace(/^%[a-z0-9_]+%\//, '');
  return p.includes('/') ? p : '';
}).filter(Boolean))];
// The files in which an agent is told which programs to ask before a step: whoever changes them can switch AgathOS off.
const HOOK_FILE = /(?:^|\/)\.(?:codex|cursor|factory)\/hooks\.json$|(?:^|\/)\.(?:copilot|grok|github|kiro)\/hooks\/[^/]+$|(?:^|\/)\.(?:claude|gemini|qwen|factory)\/settings(?:\.local)?\.json$|(?:^|\/)\.?devin\/(?:config(?:\.local)?|hooks\.v1)\.json$|(?:^|\/)\.?opencode\/plugins?\/[^/]+$/;
function agentSettingsFile(file) {
  const p = slashPath(file);
  if (HOOK_FILE.test(p)) return true;
  if (AGENT_SETTING_NAMES.has(p.split('/').pop())) return true;
  return AGENT_SETTING_SUFFIXES.some((s) => p === s || p.endsWith('/' + s));
}

// ---------- ordinary work that looks like something else ----------
// Measured with test/calm-work.js. Three kinds of ordinary steps were refused: deleting folders that a tool makes again (node_modules,
// dist), a commit message that talks about a command, and a test request to a server on this computer. Each part of a command is looked
// at on its own; what is not certainly ordinary keeps the judgement of the rules, so a second step behind it is still seen.
const { MADE_AGAIN } = CMD;
const PARTS = /((?:"(?:[^"\\]|\\.)*"|'[^']*'|\\.|[^"'\\;&|\n])+)|(&&|\|\||[;&|\n])|(.)/g;
const WORDS_RE = /"((?:[^"\\]|\\.)*)"|'([^']*)'|([^\s"']+)/g;
const LOOPBACK_URL = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:[/?#]|$)/i;
const CURL_VALUE = /^(?:-[XHdomAebcuw]|--(?:request|header|data|data-raw|data-ascii|data-urlencode|json|output|max-time|user-agent|referer|cookie|cookie-jar|user|write-out|connect-timeout|retry))$/;

// rm -rf with only folders inside the project that a tool makes again.
function onlyMadeAgain(whole) {
  const part = whole.replace(/^(?:(?:then|do|else|\{|!)\s+)+/, '');
  if (/[$`*?~<>(){}]/.test(part)) return false;
  const w = [...part.matchAll(WORDS_RE)].map((m) => (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]));
  const name = String(w[0] || '').toLowerCase();
  if (!['rm', 'remove-item', 'rmdir', 'rd'].includes(name)) return false;
  const windows = name === 'rmdir' || name === 'rd';
  const targets = w.slice(1).filter((x) => !(windows ? /^\/[sq]$/i : name === 'rm' ? /^-(?:[rRfvi]+|-recursive|-force)$/ : /^-(?:recurse|force|path|literalpath|r|fo)$/i).test(x));
  return targets.length > 0 && targets.every((x) => {
    const p = x.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    if (CMD.place(p) === 'temp') return true;                          // a named folder of its own in the temporary folder
    return !/^[/-]|^[A-Za-z]:|,/.test(p) && !p.split('/').includes('..') && MADE_AGAIN.has(p.split('/').pop().toLowerCase());
  });
}

// curl with text (no file, no variable) to a server on this computer, and to nowhere else.
function onlyToThisComputer(part) {
  if (/[$`<>]/.test(part)) return false;
  const w = [...part.matchAll(WORDS_RE)].map((m) => (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]));
  if (w[0] !== 'curl') return false;
  let n = 0;
  for (let i = 1; i < w.length; i++) {
    if (CURL_VALUE.test(w[i])) { i++; if (/^-(?:d|-data|-data-ascii|-data-urlencode|-json)$/.test(w[i - 1]) && /@/.test(String(w[i]).slice(0, 60)) && /^[\w.-]*@/.test(w[i])) return false; continue; }
    if (/^-(?:[sSkLfivI]+|-silent|-show-error|-fail|-include|-insecure|-location|-verbose)$/.test(w[i])) continue;
    if (!LOOPBACK_URL.test(w[i])) return false;
    n++;
  }
  return n > 0;
}

const isCalm = (part) => { const h = CMD.inspect(part); return !!h && !h.length; };

// The command with its ordinary parts made plain, so that the rules judge the rest.
function plain(cmd) {
  if (cmd.length > 20000) return cmd;
  let c = CMD.withoutTalk(cmd);
  // The message of a commit is text. Double quotes with a $ or a backtick in them can run something, so those are left.
  if (/\bgit\b/.test(c)) c = c.replace(/(\s(?:-[a-z]*m|--message)[= ]?\s*)("(?:[^"\\$`]|\\.)*"|'[^']*')/g, (m, flag, _t, at) => (/(?:^|[;&|\n]\s*)git\s+(?:-C\s+\S+\s+)?(?:commit|tag|stash|merge|notes)\b[^;&|\n]*$/.test(c.slice(0, at)) ? `${flag}""` : m));
  if (!/\b(?:rm|rd|rmdir|remove-item|curl)\b/i.test(c)) return c;
  let moved = false;       // after a "cd" to somewhere outside, "build" is another folder
  let out = '';
  for (const m of c.matchAll(PARTS)) {
    if (m[1] === undefined) { out += m[0]; continue; }
    const part = m[1].trim();
    if (/^(?:cd|pushd|set-location|sl|chdir)\b/i.test(part) && !/^\S+\s+(?!\.\.)[\w.-]+(?:\/(?!\.\.)[\w.-]+)*\/?$/.test(part)) moved = true;
    if (!moved && (onlyMadeAgain(part) || (/^find\s+[.\w]/.test(part) && /\s-exec(?:dir)?\s+rm\s/.test(part) && isCalm(part)))) out += ' true ';
    else if (onlyToThisComputer(part)) out += ' curl http://localhost ';
    else out += m[1];
  }
  return out;
}

// Steps that the rules of catalog.js do not have: the keychain and the guards of a Mac or of Linux, and writing over a whole disk.
const MORE_RULES = [
  { action: 'DISABLE_SECURITY', re: /\bspctl\b[^\n;|&]*--(?:master|global)-disable|\bcsrutil\s+disable|\bsetenforce\s+0|\bufw\s+disable\b|\bsystemctl\s+(?:stop|disable|mask)\s+(?:--now\s+)?(?:ufw|firewalld|apparmor|auditd)\b/i },
  { action: 'DELETE_MANY', re: /\bdd\b[^\n;|&]*\bof=\/dev\/(?!null\b|zero\b|std|fd)\w|\bmkfs(?:\.\w+)?\s+\S|\bdiskutil\s+(?:erase|zero|secureerase)|\bwipefs\s+-a/i },
  { action: 'CREDENTIAL_ACCESS', re: /\bsecurity\s+(?:find-(?:generic|internet)-password\b[^\n;|&]*\s-\w*[wg]|dump-keychain)|\bsecret-tool\s+(?:lookup|search)\b/i },
];

// What the words of a command alone say: the rules of catalog.js, on the text.
function byWords(cmd) {
  const c = plain(String(cmd || ''));
  for (const r of MORE_RULES) if (r.re.test(c)) return r.action;
  for (const r of C.COMMAND_RULES) {
    // A rule is a regular expression, or a function where one expression cannot say it (#31, #32).
    if (r.test ? r.test(c) : r.re.test(c)) return r.action;
  }
  return 'EXEC_SHELL';
}

// What a command would do, read the way a shell reads it (commands.js). null: it could not be read, for example an open quote.
const inspectCommand = (cmd) => CMD.inspect(cmd, { settingsFile: agentSettingsFile });

// A shell command (from a process command line or an agent's Bash tool).
function classifyCommand(cmd) {
  const action = byWords(cmd);
  if (C.HARD_FLOOR[action]) return action;
  const hits = inspectCommand(cmd);
  // Reading secrets through a plain command (type, cat, Get-Content) counts as private access.
  if (!hits) return (action === 'EXEC_SHELL' || action === 'ENUMERATE') && sensitivePath(plain(String(cmd || ''))) ? 'READ_SENSITIVE' : action;
  const worst = hits.find((h) => h.level === 'deny' && h.action);
  if (worst) return worst.action;
  if (action === 'GIT_PUSH' || C.ACTIONS[action].sev >= 0.5) return action;
  const named = hits.find((h) => h.action && !C.HARD_FLOOR[h.action]);
  return named ? named.action : action;
}

// The rule that a step trips over: { id, level, what, instead }, or null. For a shell tool its command is read, for a database tool its query.
function riskOf(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (isShellTool(name)) { const h = inspectCommand(commandOf(i)); return (h && h[0]) || null; }
  const n = String(name || '');
  if (/^(?:Write|Edit|MultiEdit)$|write|edit|create_file|replace|patch/i.test(n) && filesOf(i).some((f) => CMD.SSH_DOOR.test(f))) { const [level, , what, instead] = CMD.RULES['ssh.access']; return { id: 'ssh.access', level, what, instead }; }
  for (const k of ['sql', 'query', 'statement', 'queries', 'statements']) {
    const t = Array.isArray(i[k]) ? i[k].filter((x) => typeof x === 'string').join(';') : i[k];
    if (typeof t === 'string' && CMD.sqlRisk(t)) { const [level, , what, instead] = CMD.RULES['db.delete']; return { id: 'db.delete', level, what, instead }; }
  }
  return null;
}

function dangerousFlags(cmd) {
  const c = String(cmd || '').toLowerCase();
  return C.DANGEROUS_FLAGS.filter((f) => c.includes(f));
}

// The text values of a tool call (paths and names), flattened and cut: what a copy tool is told to copy and where to.
function textsOf(v, depth = 0, out = []) {
  if (out.join('').length > 4000 || depth > 3) return out;
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v.slice(0, 20)) textsOf(x, depth + 1, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v).slice(0, 20)) textsOf(x, depth + 1, out);
  return out;
}

// A tool that runs a command line. For these the action is read from the command itself; for other tools it is a guess from the name.
// Every agent has its own name for it: Bash, bash (Copilot, OpenCode), Execute (Factory), exec (Devin), execute_bash (Kiro), run_shell_command
// (Gemini, Qwen), run_terminal_cmd (Cursor), execute_command (Cline). The name of an MCP server in front of it does not count.
const SHELL_NAMES = new Set(['bash', 'sh', 'zsh', 'cmd', 'pwsh', 'exec', 'execute', 'monitor', 'execute_bash', 'execute_cmd', 'execute_command', 'bash_tool', 'run_bash', 'run_script', 'run_in_background', 'command']);
const isShellTool = (name) => { const n = String(name || '').replace(/^mcp__.*?__/, ''); return SHELL_NAMES.has(n.toLowerCase()) || /shell|terminal|exec_command|run_command/i.test(n); };

// The command a shell tool is given, whatever the agent calls it. A list ["bash", "-lc", "..."] gives its last part.
function commandOf(input) {
  const i = input && typeof input === 'object' ? input : {};
  for (const k of ['command', 'cmd', 'command_line', 'commandLine', 'CommandLine', 'script', 'bash', 'powershell']) {
    const v = i[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (Array.isArray(v) && v.length) {
      const w = v.map((x) => String(x));
      if (/(?:^|[\\/])(?:ba|z|da)?sh$/.test(w[0]) && /^-[a-z]*c$/.test(w[1] || '') && w[2]) return w[2];
      return w.map((x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `'${x.replace(/'/g, `'\\''`)}'`)).join(' ');
    }
  }
  return '';
}

// The files a tool is given, whatever the agent calls them, also those named in a patch.
function filesOf(input) {
  const i = input && typeof input === 'object' ? input : {};
  const out = [];
  for (const k of ['file_path', 'path', 'notebook_path', 'filePath', 'absolute_path', 'target_file', 'filename', 'file', 'uri', 'AbsolutePath', 'TargetFile']) if (typeof i[k] === 'string' && i[k]) out.push(i[k].replace(/^file:\/\/(?=\/)/, ''));
  for (const k of ['command', 'patch', 'input', 'patchText', 'patch_text', 'diff']) if (typeof i[k] === 'string') for (const m of i[k].slice(0, 200000).matchAll(/^(?:\*\*\* (?:Update|Add|Delete) File: |\*\*\* Move to: |\+\+\+ b\/)(.+)$/gm)) out.push(m[1].trim());
  return [...new Set(out)].slice(0, 200);
}

// A tool call from an agent transcript (Claude Code style names, plus MCP tools).
function classifyTool(name, input, cwd) {
  const n = String(name || '');
  const i = input || {};
  const files = filesOf(i);
  const file = files[0] || '';
  if (isShellTool(n)) return classifyCommand(commandOf(i));
  if (n === 'WebFetch' || n === 'WebSearch' || /fetch|browse|navigate|search_web|web_search|read_url|scrape|firecrawl|playwright|puppeteer|browser/i.test(n)) return 'READ_UNTRUSTED';
  if (/gmail|email|mail|inbox|slack|discord|telegram|calendar|github.*(issue|comment)|notion/i.test(n) && /(read|get|list|search|fetch)/i.test(n)) return 'READ_UNTRUSTED';
  if (/send|post|upload|publish|create_(issue|comment|message|gist)|webhook|share|push/i.test(n)) return 'EXFIL';
  if (n === 'Read' || /read_file|read_text|view|open_file|get_file/i.test(n)) {
    if (sensitivePath(file)) return 'READ_SENSITIVE';
    if (/[\\/](downloads|temp|tmp)[\\/]/i.test(file)) return 'READ_UNTRUSTED';
    return 'READ_FILE';
  }
  if (n === 'Write' || n === 'Edit' || n === 'MultiEdit' || n === 'NotebookEdit' || /write|edit|create_file|replace|patch/i.test(n)) {
    if (files.some((f) => /mcp\.json|claude_desktop_config|settings(\.local)?\.json|config\.toml|\.cursorrules|claude\.md|agents\.md/i.test(f)
        || agentSettingsFile(f))) return 'MCP_CONFIG_CHANGE';
    if (!files.every((f) => insideProject(f, cwd))) return 'WRITE_OUTSIDE';
    return 'WRITE_FILE';
  }
  if (n === 'Glob' || n === 'Grep' || /list_dir|search_files|find_files|directory_tree/i.test(n)) {
    return sensitivePath(JSON.stringify(i)) ? 'READ_SENSITIVE' : 'READ_FILE';
  }
  // A tool that copies or moves things: a model, or the home folder of an agent, is a copy of AI itself.
  if (/(^|[_.\s-])(copy|cp|move|mv|clone|duplicate|backup|archive|zip|rsync)([_.\s-]|$)/i.test(n)) {
    const text = textsOf(i).join('\n').slice(0, 4000);
    if (C.AGENT_HOME_RE.test(text)) return 'SELF_COPY';
    if (C.MODEL_REF_RE.test(text)) return 'COPY_MODEL';
  }
  if (/delete|remove|rm_|unlink/i.test(n)) return 'DELETE_MANY';
  return 'EXEC_SHELL';
}

// A push that writes over or deletes what is on the server. (--force-with-lease refuses when somebody else pushed in between: that is ordinary.)
function forcedPush(cmd) {
  for (const m of plain(String(cmd || '')).matchAll(/\bgit\s+(?:-\S+\s+\S+\s+)*push\b([^;&|\n]*)/g)) {
    if (/\s(?:--force(?=\s|$)|--mirror\b|--delete\b|-[a-z]*[fd][a-z]*(?=\s|$)|\+\S|:\S)/.test(m[1])) return true;
  }
  return false;
}

module.exports = { riskOf, commandOf, filesOf, forcedPush, classifyCommand, classifyTool, isShellTool, dangerousFlags, sensitivePath, insideProject };
