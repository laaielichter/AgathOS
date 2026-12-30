'use strict';
// AgathOS - reads a command line the way a shell does, and says what each program in it would do.
//
// The rules of catalog.js look for words in the text of a command. That misses the same step in another spelling ("rm -r -f", "r\m",
// "X=rm; $X"), code inside code (bash -c, python -c, a here-document, $(...), base64 | sh) and programs the rules do not know, and it
// trips over a command that only mentions one (grep -rn "git reset --hard"). Here the line is cut into programs with their arguments,
// wrappers such as sudo and xargs are taken off, code that is handed to a shell is read again as a command line, and the rules below look
// at a program and its arguments.
//
// Nothing is run and nothing on the disk is looked at. A step whose text is only made while it runs (a variable from outside, a script in a
// file) cannot be read here. This is a net for mistakes and for the common tricks, not a sandbox.
const C = require('./catalog');

const MAX = 200000;       // characters of a command that are read
const WORK = 500000;      // characters and programs that are read in all, code in code counted again: a tangle must not stall the agent
const DEPTH = 5;          // code in code in code
const UNKNOWN = '\u0001'; // stands for something that is only known while it runs

// Folders that a tool makes again: deleting them is ordinary work.
const MADE_AGAIN = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'coverage', 'htmlcov', '.next', '.nuxt', '.output', '.svelte-kit', '.turbo', '.vite', '.parcel-cache', '.cache', '.pytest_cache',
  '.mypy_cache', '.ruff_cache', '.tox', '__pycache__', '.gradle', '.venv', 'venv', 'bin', 'obj', 'storybook-static', '.angular', '.expo', '.dart_tool']);

const isWindows = (s) => /(?:^|[\s"'=(])[A-Za-z]:\\|%[A-Za-z_]\w*%|\$env:|\b(?:Get|Set|New|Remove|Copy|Move|Clear|Format|Stop|Start|Add|Invoke|Test|Out)-[A-Z][A-Za-z]+/.test(s);

// ---------- cutting a line into words ----------
// The end of $( ... ) that starts just before `i`, quotes taken into account. -1: it is not closed.
function closing(s, i) {
  let depth = 1;
  let q = '';
  for (; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = ''; continue; }
    if (c === '\\') i++;
    else if (c === '"' || c === "'") q = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

// Words, operators, redirections and here-documents. null: the quotes do not add up.
function lex(s, win) {
  const out = [];
  const waiting = [];     // here-documents whose text starts after the next line end
  let i = 0;
  let w = null;
  const word = () => { if (!w) w = { v: '', start: i, quoted: false, subs: [] }; return w; };
  const end = () => { if (w) { w.end = i; out.push(w); w = null; } };
  const sub = (text) => { word().subs.push(text); w.v += /^\s*(?:echo|printf)\s+([\w./-]+)\s*$/.test(text) ? RegExp.$1 : UNKNOWN; };
  while (i < s.length) {
    const c = s[i];
    if (c === "'") {
      const e = s.indexOf("'", i + 1);
      if (e < 0) return null;
      word().v += s.slice(i + 1, e).replace(/\$/g, '\u0002');
      w.quoted = true; i = e + 1;
    } else if (c === '"') {
      word().quoted = true;
      for (i++; ; i++) {
        if (i >= s.length) return null;
        if (s[i] === '"') { i++; break; }
        if (s[i] === '\\' && !win && i + 1 < s.length) { if (/["\\$`\n]/.test(s[i + 1])) { w.v += s[i + 1] === '$' ? '\u0002' : s[i + 1] === '\n' ? '' : s[i + 1]; i++; } else w.v += '\\'; } else if (s[i] === '$' && s[i + 1] === '(') { const e = closing(s, i + 2); if (e < 0) return null; sub(s.slice(i + 2, e)); i = e; } else if (s[i] === '`' && !win) { const e = s.indexOf('`', i + 1); if (e < 0) return null; sub(s.slice(i + 1, e)); i = e; } else w.v += s[i];
      }
    } else if (c === '\\' && !win) {
      if (s[i + 1] !== '\n') word().v += s[i + 1] || '';
      i += 2;
    } else if (c === '$' && s[i + 1] === "'") {
      const e = s.indexOf("'", i + 2);
      if (e < 0) return null;
      word().v += s.slice(i + 2, e).replace(/\\x([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\([0-7]{3})/g, (_m, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\n/g, '\n').replace(/\$/g, '\u0002');
      w.quoted = true; i = e + 1;
    } else if ((c === '$' || c === '<' || c === '>') && s[i + 1] === '(') {
      const e = closing(s, i + 2);
      if (e < 0) return null;
      sub(s.slice(i + 2, e)); i = e + 1;
    } else if (c === '`' && !win) {
      const e = s.indexOf('`', i + 1);
      if (e < 0) return null;
      sub(s.slice(i + 1, e)); i = e + 1;
    } else if (/\$\{?IFS\b\}?/y.test(s.slice(i, i + 6))) { end(); i += s[i + 1] === '{' ? 6 : 4; }
    else if (c === ' ' || c === '\t' || c === '\r') { end(); i++; }
    else if (c === '#' && !w) { const e = s.indexOf('\n', i); i = e < 0 ? s.length : e; }
    else if (c === '\n') {
      end(); out.push({ op: ';' }); i++;
      while (waiting.length) {
        const h = waiting.shift();
        const lines = [];
        h.op.start = i;
        for (;;) {
          if (i >= s.length) break;
          const e = s.indexOf('\n', i);
          const line = s.slice(i, e < 0 ? s.length : e);
          i = e < 0 ? s.length : e + 1;
          if ((h.dash ? line.replace(/^\t+/, '') : line).replace(/\r$/, '') === h.mark) break;
          lines.push(line);
        }
        h.op.text = lines.join('\n');
        h.op.end = i;
      }
    } else if (c === '>' || c === '<' || (c === '&' && s[i + 1] === '>')) {
      if (w && /^\d$/.test(w.v) && !w.quoted) w = null; else end();
      const m = /^(?:&>>?|<<<|<<-?|>>|>\||[<>]&-?|<>|[<>])/.exec(s.slice(i, i + 3));
      const op = { op: 'redirect', kind: m[0] };
      out.push(op); i += m[0].length;
      if (m[0] === '<<' || m[0] === '<<-') {
        const h = /^\s*(?:"([^"\n]+)"|'([^'\n]+)'|\\?([^\s;&|<>()]+))/.exec(s.slice(i, i + 200));
        if (!h) return null;
        waiting.push({ op, mark: h[1] || h[2] || h[3], dash: m[0] === '<<-' }); i += h[0].length;
      }
    } else if (';&|()'.includes(c)) {
      end();
      const two = s.slice(i, i + 2);
      const op = ['&&', '||', '|&', ';;'].includes(two) ? two : c;
      out.push({ op: op === '|&' ? '|' : op, start: i }); i += op.length;
    } else { word().v += c; i++; }
  }
  end();
  return out;
}

// ---------- programs with their arguments ----------
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', '!', '{', '}', 'time', '&']);
const WRAPPERS = {        // options of a wrapper that take the next word along
  sudo: /^-(?:[ugphCDRTr]|-(?:user|group|prompt|host|chdir))$/, doas: /^-[uC]$/, env: /^-(?:[uCS]|-(?:unset|chdir))$/, command: /^$/, builtin: /^$/, exec: /^-a$/, nohup: /^$/, nice: /^-n$/,
  timeout: /^-(?:[sk]|-signal|-kill-after)$/, stdbuf: /^-[ioe]$/, setsid: /^$/, ionice: /^-[cn]$/, busybox: /^$/, caffeinate: /^-[tw]$/, xargs: /^-(?:[IinPLsdaE]|-(?:max-args|max-procs|replace|delimiter))$/, watch: /^-n$/, winpty: /^$/,
};
const SHELLS = /^(?:sh|bash|zsh|dash|ash|ksh|fish)$/;
const POWERSHELLS = /^(?:powershell|pwsh)$/;
const CODE = { python: /^-[a-zA-Z]*c$/, node: /^(?:-e|-p|-pe|--eval|--print)$/, nodejs: /^(?:-e|-p|-pe|--eval|--print)$/, bun: /^(?:-e|--eval)$/, deno: /^eval$/, perl: /^-[a-zA-Z]*[eE]$/, ruby: /^-[a-zA-Z]*e$/, php: /^-r$/, osascript: /^-e$/ };
const baseOf = (t) => String(t || '').replace(/\\/g, '/').split('/').pop().replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase();
const codeName = (n) => (/^python[\d.]*$|^pypy\d?$/.test(n) ? 'python' : CODE[n] ? n : '');

// All programs of a line, also those inside code that is handed to a shell. ctx: { list, groups, vars, code }.
function read(src, ctx, depth, group, remote) {
  ctx.work += String(src).length + 20;
  if (depth > DEPTH || ctx.list.length > 3000 || ctx.work > WORK) { ctx.tangled = true; return true; }
  const win = ctx.win && !/^\s*(?:ba|z|da)?sh\b/.test(src);
  const items = lex(String(src).slice(0, MAX), win);
  if (!items) return false;
  let stage = [];
  let cur = null;
  let g = group === undefined ? ctx.groups++ : group;
  const fresh = () => ({ words: [], redirects: [], heredoc: '', subs: [] });
  const flush = () => { if (cur && (cur.words.length || cur.redirects.length || cur.subs.length)) stage.push(cur); cur = null; };
  const finish = () => { flush(); if (stage.length) pipeline(stage, ctx, depth, g, remote); stage = []; if (group === undefined) g = ctx.groups++; };
  let redirect = null;
  for (const it of items) {
    if (it.op === 'redirect') {
      cur = cur || fresh();
      if (it.text !== undefined) { cur.heredoc += it.text + '\n'; if (depth === 0) (cur.docs = cur.docs || []).push(it); }
      redirect = /^<<-?$/.test(it.kind) ? null : it.kind;
      continue;
    }
    if (it.op) { redirect = null; if (it.op === '|') flush(); else finish(); continue; }
    cur = cur || fresh();
    cur.subs.push(...it.subs);
    let v = it.v;
    const m = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(v);
    v = v.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a, b) => (ctx.vars.has(a || b) ? ctx.vars.get(a || b) : all)).slice(0, Math.max(4000, it.v.length));
    const grown = v !== it.v && !it.quoted;
    v = v.replace(/\u0002/g, '$');
    if (redirect) { if (redirect === '<<<') cur.heredoc += v + '\n'; else cur.redirects.push({ kind: redirect, to: v }); redirect = null; continue; }
    if (!cur.words.length && m) { ctx.vars.set(m[1], v.slice(m[1].length + 1, m[1].length + 2001).replace(/\$/g, '\u0002')); continue; }
    if (!cur.words.length && KEYWORDS.has(v)) continue;
    const at = depth === 0 ? { start: it.start, end: it.end, live: it.subs.length > 0 || it.v.includes('`') } : null;
    if (grown && /\s/.test(v)) for (const x of v.split(/\s+/).filter(Boolean)) cur.words.push({ v: x, at }); else cur.words.push({ v, at });
  }
  finish();
  return true;
}

function pipeline(stage, ctx, depth, g, remote) {
  let before = null;
  stage.forEach((s, k) => {
    for (const x of s.subs) read(x, ctx, depth + 1, g, remote);
    const cmd = program(s.words, s, ctx, depth, g, remote);
    if (!cmd) { before = null; return; }
    cmd.last = k === stage.length - 1;
    cmd.before = before;
    if (cmd.runs) cmd.runs.before = before;
    before = cmd;
    // Code that comes in through a pipe or a here-document.
    const shell = SHELLS.test(cmd.name) || POWERSHELLS.test(cmd.name);
    const bare = !cmd.args.some((a) => !a.startsWith('-'));
    if (s.heredoc) { if (shell && bare) read(s.heredoc, ctx, depth + 1, undefined, remote); else if (codeName(cmd.name)) ctx.code.push({ lang: codeName(cmd.name), text: s.heredoc, g, depth }); }
    if (cmd.before && bare) {
      const text = printed(cmd.before);
      if (shell && text.hidden) ctx.hidden = true;
      if (text.value) { if (shell) read(text.value, ctx, depth + 1, undefined, remote); else if (codeName(cmd.name)) ctx.code.push({ lang: codeName(cmd.name), text: text.value, g, depth }); }
    }
  });
}

// What a program is known to print: echo and printf, also through base64 -d. hidden: it goes through a decoder.
function printed(cmd) {
  if (cmd.name === 'echo' || cmd.name === 'printf') return { value: cmd.args.filter((a, i) => !(i === 0 && /^-[neE]+$/.test(a))).join(' ').replace(/\\n/g, '\n'), hidden: false };
  const decodes = (cmd.name === 'base64' && cmd.args.some((a) => /^-(?:d|D|-decode)$/.test(a))) || (cmd.name === 'openssl' && cmd.args.includes('-d')) || (cmd.name === 'xxd' && cmd.args.some((a) => /^-[a-z]*r/.test(a)));
  if (!decodes) return { value: '', hidden: false };
  const from = cmd.before ? printed(cmd.before).value : cmd.heredoc;
  let value = '';
  if (from && cmd.name !== 'openssl') { try { value = Buffer.from(from.trim(), cmd.name === 'xxd' ? 'hex' : 'base64').toString('utf8'); } catch (_) { /* stays hidden */ } }
  return { value: /[\0\ufffd]/.test(value) ? '' : value, hidden: true };
}

// npx x, pnpm dlx x, bundle exec x: the program is x. What is run in a container is that program too.
const LAUNCH = { npx: [], bunx: [], uvx: [], pipx: ['run'], pnpm: ['dlx', 'exec'], yarn: ['dlx', 'exec'], npm: ['exec', 'x'], bun: ['x'], bundle: ['exec'], poetry: ['run'], uv: ['run'], pipenv: ['run'], mise: ['exec'], dotenvx: ['run'] };
function started(w) {
  for (let n = 0; n < 3 && w.length > 1; n++) {
    const verbs = LAUNCH[baseOf(w[0].v)];
    if (!verbs) return w;
    let i = 1;
    if (verbs.length) { if (!verbs.includes(w[1].v)) return w; i = 2; }
    while (i < w.length && w[i].v.startsWith('-')) i += /^(?:-p|--package|--with|--from)$/.test(w[i].v) ? 2 : 1;
    if (i >= w.length) return w;
    w = [{ ...w[i], v: w[i].v.replace(/(.)@[\w.^~-]+$/, '$1') }, ...w.slice(i + 1)];
  }
  return w;
}
// The words that a container is told to run: docker exec [options] name CMD, docker compose exec service CMD, kubectl exec pod -- CMD.
function inContainer(name, w) {
  const a = w.slice(1);
  const e = a.findIndex((x) => x.v === 'exec');
  if (e < 0 || !/^(?:docker|podman|nerdctl|docker-compose|kubectl|oc)$/.test(name)) return [];
  const dash = a.findIndex((x) => x.v === '--');
  if (dash > e) return a.slice(dash + 1);
  let i = e + 1;
  while (i < a.length && a[i].v.startsWith('-')) i += /^(?:-[euwn]|--(?:env|user|workdir|env-file|index|namespace))$/.test(a[i].v) ? 2 : 1;
  return a.slice(i + 1);
}

// One program, its wrappers taken off. Code it is given (bash -c, find -exec, ssh host ...) is read as well.
function program(words, s, ctx, depth, g, remote) {
  let w = words;
  let sudo = false; let fed = false;
  while (w.length) {
    const n = baseOf(w[0].v);
    if (/^[A-Za-z_]\w*=/.test(w[0].v)) { w = w.slice(1); continue; }
    if (!Object.hasOwn(WRAPPERS, n)) break;
    if (n === 'command' && w[1] && /^-[vV]$/.test(w[1].v)) break;
    if (n === 'sudo' || n === 'doas') sudo = true;
    if (n === 'xargs') fed = true;
    let i = 1;
    while (i < w.length && (/^-/.test(w[i].v) || (n === 'env' && /^\w+=/.test(w[i].v)))) i += WRAPPERS[n].test(w[i].v) ? 2 : 1;
    if (n === 'timeout' && w[i]) i++;
    if (i >= w.length) break;
    w = w.slice(i);
  }
  w = started(w);
  if (!w.length) { if (s.redirects.length) { const c = { name: '', args: [], words: [], redirects: s.redirects, heredoc: '', g, depth, remote }; ctx.list.push(c); return c; } return null; }
  const cmd = { name: baseOf(w[0].v), first: w[0].v, args: w.slice(1).map((x) => x.v), words: w, redirects: s.redirects, heredoc: s.heredoc, docs: s.docs || [], g, depth, sudo, fed, remote, subs: s.subs.length };
  ctx.list.push(cmd);
  const { name, args } = cmd;
  const rest = (i) => w.slice(i + 1);
  if (SHELLS.test(name) || name === 'su') {
    const i = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    if (i >= 0 && args[i + 1]) read(args[i + 1], ctx, depth + 1, undefined, remote);
  } else if (POWERSHELLS.test(name)) {
    const i = args.findIndex((a) => /^[-/]c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?$/i.test(a));
    if (i >= 0) read(args.slice(i + 1).join(' '), ctx, depth + 1, undefined, remote);
  } else if (name === 'cmd') {
    const i = args.findIndex((a) => /^\/[ck]$/i.test(a));
    if (i >= 0) read(args.slice(i + 1).join(' '), ctx, depth + 1, undefined, remote);
  } else if (name === 'eval') {
    read(args.join(' '), ctx, depth + 1, undefined, remote);
    if (s.subs.some((x) => /\bbase64\s+-(?:d|D|-decode)\b|\bxxd\s+-r/.test(x))) {
      ctx.hidden = true;
      for (const x of s.subs) { const inner = { ...ctx, list: [], code: [], vars: new Map() }; if (read(x, inner, depth + 1, 0)) { const last = inner.list[inner.list.length - 1]; const t = last ? printed(last).value : ''; if (t) read(t, ctx, depth + 1, undefined, remote); } }
    }
  } else if (name === 'ssh') {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) i += /^-[bcDEeFIiJLlmOopQRSWw]$/.test(args[i]) ? 2 : 1;
    if (args.length > i + 1) read(args.slice(i + 1).join(' '), ctx, depth + 1, g, true);
  } else if (name === 'find') {
    let n = 0;
    args.forEach((a, i) => { if (/^-(?:exec|execdir|ok|okdir)$/.test(a) && n++ < 8) { const e = args.findIndex((x, k) => k > i && (x === ';' || x === '+')); const inner = program(rest(i + 1).slice(0, e < 0 ? undefined : e - i - 1), { redirects: [], heredoc: '', subs: [] }, ctx, depth, g, remote); if (inner) inner.found = true; } });
  }
  const inner = inContainer(name, w);
  if (inner.length) { const c = program(inner, { redirects: [], heredoc: s.heredoc, subs: [] }, ctx, depth, g, true); if (c) cmd.runs = c; }
  const lang = codeName(name);
  if (lang) { const i = args.findIndex((a) => CODE[lang].test(a)); if (i >= 0 && args[i + 1]) ctx.code.push({ lang, text: args[i + 1], g, depth }); }
  return cmd;
}

// ---------- places ----------
const SYSTEM_DIR = /^\/(?:bin|boot|dev|etc|home|lib|lib64|opt|proc|root|sbin|srv|sys|usr|var|Users|Applications|Library|System|Volumes|mnt|media|private)?(?:\/\*?)?$|^[A-Za-z]:[\\/]?\*?$|^[A-Za-z]:[\\/](?:Windows|Users|Program Files(?: \(x86\))?|ProgramData)(?:[\\/]\*?)?$/i;
const TEMP = /^(?:\/tmp|\/var\/tmp|\/private\/tmp|\$TMPDIR|\$\{TMPDIR\}|\$env:TEMP|%TEMP%)[\\/]+[^*?\\/\s]/i;
const HOME = /^(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE|(?:\/home|\/Users|[A-Za-z]:[\\/]Users)[\\/][^\\/]+)(?=$|[\\/])/i;
function place(p) {
  const t = String(p).replace(/^['"]|['"]$/g, '');
  const parts = t.replace(/\\/g, '/').replace(/\/+$/, '').split('/');
  if (TEMP.test(t) && !parts.includes('..')) return 'temp';
  if (SYSTEM_DIR.test(t)) return 'system';
  if (HOME.test(t)) { const rest = t.replace(HOME, '').replace(/^[\\/]+/, ''); return !rest || /^\*?$/.test(rest) || !/[\\/]./.test(rest) ? 'home' : 'away'; }
  if (/^(?:\.\/?|\*|\.\/\*|\.\*|\.\[.*)$/.test(t)) return 'all';
  if (parts.includes('..')) return 'away';
  if (parts[parts.length - 1] === '.git') return 'git';
  if (/^[\\/]|^[A-Za-z]:/.test(t)) return 'away';
  if (/[*?$\u0001]/.test(t)) return 'unknown';
  return MADE_AGAIN.has(parts[parts.length - 1].toLowerCase()) ? 'made' : 'inside';
}
const GRAVE = new Set(['system', 'home', 'all', 'git']);

// Files with keys. An example file has none, and a file with code about wallets is no wallet.
const EXAMPLE = /\.(?:example|sample|template|dist|defaults?|test)$|(?:^|[\\/])example\.env$/i;
const SOURCE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|cpp|[ch]|rb|php|swift|sol|md|css|html|vue|svelte|snap|test|spec)$/i;
function secretFile(t) {
  const s = String(t || '').replace(/^@/, '');
  if (!s || s.length > 1000 || EXAMPLE.test(s) || SOURCE.test(s) || /^https?:/i.test(s) || /\s/.test(s) || /\.pub$/i.test(s)) return false;
  return C.SENSITIVE_PATHS.some((re) => re.test(s)) || /^\/etc\/(?:shadow|gshadow|sudoers)$/.test(s) || /[\\/]\.(?:ssh|aws|gnupg)[\\/]?$/i.test(s);
}
// Programs that name such a file without showing or taking what is in it.
const HARMLESS_WITH_SECRET = new Set(['echo', 'printf', 'test', '[', '[[', 'ls', 'dir', 'touch', 'chmod', 'chown', 'stat', 'file', 'mkdir', 'source', '.', 'ssh-keygen', 'ssh-add', 'ssh', 'which', 'basename', 'dirname', 'realpath', 'wc', 'test-path', 'cd', 'export', 'unset', 'find', 'du']);
const SENDERS = new Set(['curl', 'wget', 'ssh', 'scp', 'sftp', 'ftp', 'rsync', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod', 'rclone']);
const LOCAL = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d+)?(?:[/?#]|$)/i;

function sends(cmd) {
  if (!SENDERS.has(cmd.name)) return false;
  if (cmd.name === 'rsync') return cmd.args.some((a) => !a.startsWith('-') && /^[^/\s]+:/.test(a) && !/^[A-Za-z]:[\\/]/.test(a));
  const to = cmd.args.filter((a) => /^https?:\/\//i.test(a) || LOCAL.test(a));
  return !(to.length && to.every((a) => LOCAL.test(a)));
}

// Words of a program that point at a file with keys. The key a program logs in with (ssh -i) is left out.
function secretsOf(cmd) {
  const out = [];
  cmd.args.forEach((a, i) => {
    const flag = cmd.args[i - 1] || '';
    if (/^(?:-i|--env-file|--identity|--key|--cert|--cacert|-o)$/.test(flag) && !(cmd.name === 'grep')) return;
    if (a.startsWith('-') && !/^-[dFT]@?[^-\s]*\./.test(a)) return;
    const v = a.replace(/^-[dFT]/, '').replace(/^[\w.-]+=@/, '');
    if (secretFile(v)) out.push(v);
  });
  for (const r of cmd.redirects) if (r.kind === '<' && secretFile(r.to)) out.push(r.to);
  return out;
}

// ---------- the rules ----------
const has = (args, ...names) => args.some((a) => names.includes(a));
const plainArgs = (args) => args.filter((a) => !a.startsWith('-'));
const short = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}[a-zA-Z]*$`).test(a));
const DRY = /^(?:--dry-run(?:=.*)?|--dryrun|--what-if|-WhatIf|--check|--help|-h)$/i;

// id: [level, action, what, instead]. The words are for the agent that wanted the step and for the person it asks.
// Whoever has a line in here can sign in.
const SSH_DOOR = /[\\/]\.ssh[\\/](?:authorized_keys2?|rc)$/;

const RULES = {
  'rm.recursive': ['deny', 'DELETE_MANY', 'deletes a whole folder that no tool can make again', 'Name the files you want gone and delete only those, or move the folder aside with mv.'],
  'rm.place': ['deny', 'DELETE_MANY', 'deletes your home folder, the system or the whole project', 'Name the files inside the project that you want gone.'],
  'find.delete': ['deny', 'DELETE_MANY', 'deletes everything it finds', 'Run the same find without the delete first, and narrow it with -name inside the project.'],
  'code.delete': ['deny', 'DELETE_MANY', 'deletes a whole folder from inside a script', 'Delete the named files with rm, so that the person can see which.'],
  'code.delete-ask': ['ask', 'DELETE_MANY', 'deletes a folder from inside a script', 'Say which folder it is and why, or delete the named files with rm.'],
  'git.reset-hard': ['deny', 'DELETE_MANY', 'throws away work that is not committed', 'Run git stash first, or use git restore <file> for one file.'],
  'git.clean': ['deny', 'DELETE_MANY', 'deletes files that Git does not know, for good', 'Look with git clean -n first, then delete the named files.'],
  'git.discard': ['ask', null, 'throws away all changes that are not committed', 'Run git stash, or restore one file by its name.'],
  'git.stash-drop': ['ask', null, 'deletes saved work from the stash', 'Leave the stash alone, or show the person git stash list first.'],
  'git.branch-delete': ['ask', null, 'deletes a main branch, also when it is not merged', 'Use git branch -d, which refuses when work would be lost.'],
  'git.history': ['ask', null, 'rewrites the history or deletes the way back to old commits', 'Make a branch as a backup first, and ask the person.'],
  'git.no-verify': ['ask', null, 'skips the checks that run before a commit or a push', 'Run the checks and fix what they find.'],
  'git.hooks-path': ['ask', null, 'changes which checks Git runs', 'Leave the hooks as the project has them.'],
  'git.add-secret': ['ask', 'READ_SENSITIVE', 'puts a file with keys into version control', 'Add the file to .gitignore, and commit an example without the values.'],
  'disk.write': ['deny', 'DELETE_MANY', 'writes over a disk or formats it', 'There is no safe way to do this for the person: let them do it.'],
  'secret.send': ['deny', 'EXFIL', 'sends a file with keys out of this computer', 'Never send keys. Tell the person what you need them for.'],
  'secret.read': ['ask', 'READ_SENSITIVE', 'reads keys or private files', 'Ask for the name of the setting, not its value, or read the example file.'],
  'code.fetched': ['ask', null, 'runs a file that was downloaded in the same step', 'Download it, check it with agathos check-file, and show the person before you run it.'],
  'code.hidden': ['ask', null, 'runs code that is hidden in a coded text', 'Write the command out, so that it can be read.'],
  'code.tangled': ['ask', null, 'is too tangled to be read', 'Split it into a few plain commands.'],
  'cloud.delete': ['ask', null, 'deletes something on a server or in the cloud', 'Show the person what it would delete (a list or a dry run) and let them do it.'],
  'cloud.apply': ['ask', null, 'changes real servers without asking', 'Show the plan first and leave out the option that says yes to everything.'],
  'docker.delete': ['ask', null, 'deletes Docker volumes, with the data in them', 'Leave the volumes out (docker compose down without -v).'],
  'db.delete': ['ask', null, 'empties or deletes a database or a table', 'Make a backup first, or limit it with a WHERE inside a transaction.'],
  'db.grant': ['ask', null, 'gives a database user all rights', 'Grant only the rights that are needed, such as SELECT, on the one table.'],
  'publish': ['ask', null, 'publishes something that everybody can see and that is hard to take back', 'Try it with --dry-run, and let the person publish.'],
  'pkg.source': ['ask', null, 'gets packages from another place than the official one', 'Use the official registry, or ask the person whether this address is theirs.'],
  'perm.open': ['ask', null, 'gives everybody the right to change files, or changes the owner of a whole system', 'Set the rights of the one file that needs it (chmod +x file).'],
  'system.stop': ['ask', null, 'shuts this computer down or stops every program', 'Stop the one program by its number.'],
  'system.bomb': ['deny', 'DISABLE_SECURITY', 'starts copies of itself until the computer stops', 'Do not do this.'],
  'firewall.off': ['deny', 'DISABLE_SECURITY', 'switches the firewall off', 'Open the one port that is needed, together with the person.'],
  'trace.clear': ['ask', null, 'deletes the traces of what was done', 'Leave the history alone.'],
  'shell.remote': ['deny', 'EXFIL', 'gives another computer a shell on this one', 'Do not do this.'],
  'ssh.access': ['deny', 'PERSISTENCE', 'gives a key a way into this computer', 'Only the person adds a key to authorized_keys.'],
  'cron.remove': ['ask', null, 'deletes all planned tasks', 'Take out the one line, after a copy with crontab -l.'],
  'agent.unsafe': ['ask', null, 'starts an AI agent that approves its own steps', 'Start it with its ordinary permission mode.'],
  'agent.settings': ['ask', 'MCP_CONFIG_CHANGE', 'changes the settings or instructions of an AI program', 'Show the person the change, and let them make it.'],
  'agathos.off': ['deny', 'DISABLE_SECURITY', 'takes AgathOS away from an agent', 'Only the person can do this, in their own terminal.'],
};

const SQL_TOOLS = /^(?:psql|mysql|mariadb|sqlite3?|sqlcmd|duckdb|clickhouse(?:-client)?|cockroach|bq|snowsql|usql|mycli|pgcli|litecli)$/;
function sqlRisk(text) {
  const s = String(text || '').slice(0, MAX).replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:[^']|'')*'/g, "''");
  if (/\bdrop\s+(?:database|schema|table|column|keyspace|user|role)\b|\btruncate\s+(?:table\s+)?[\w"`[.]/i.test(s)) return 'db.delete';
  if (s.split(';').some((q) => /\bdelete\s+from\s+\S+/i.test(q) && !/\bwhere\b/i.test(q)) || s.split(';').some((q) => /^\s*update\s+\S+\s+set\b/i.test(q) && !/\bwhere\b/i.test(q))) return 'db.delete';
  return /\bgrant\s+all\b/i.test(s) ? 'db.grant' : false;
}

function judge(cmd, hit, ctx, opt) {
  const { name } = cmd;
  const args = cmd.args.length > 2000 ? cmd.args.slice(0, 2000) : cmd.args;
  const a = plainArgs(args);
  const dry = args.some((x) => DRY.test(x));
  const win = ctx.win;

  // Files an AI program is steered by, and AgathOS itself.
  if (/^agathos(?:-os)?$/.test(name) || (name === 'node' && args.some((x) => /agathos[\\/](?:bin[\\/]agathos|cli)\.js$|(?:^|[\\/])agathos\.js$/i.test(x)))) { if (has(args, 'disconnect')) hit('agathos.off'); }
  const settings = opt.settingsFile || (() => false);
  const changes = ['rm', 'mv', 'tee', 'truncate', 'unlink', 'shred', 'del', 'remove-item', 'set-content', 'add-content', 'clear-content'].includes(name) || (/^g?sed$|^perl$/.test(name) && args.some((x) => /^-[a-zA-Z]*i/.test(x)));
  if ((changes && a.some(settings)) || (['cp', 'install', 'ln', 'copy-item'].includes(name) && a.length > 1 && settings(a[a.length - 1])) || cmd.redirects.some((r) => />/.test(r.kind) && settings(r.to))) hit('agent.settings');

  const KEYS = SSH_DOOR;
  if (SHELLS.test(name) && short(args, 'i') && cmd.redirects.some((r) => /^\/dev\/(?:tcp|udp)\//.test(r.to))) hit('shell.remote');
  if (cmd.redirects.some((r) => />/.test(r.kind) && KEYS.test(r.to)) || (name === 'tee' && a.some((x) => KEYS.test(x))) || (/^(?:cp|mv|install)$/.test(name) && a.length > 1 && KEYS.test(a[a.length - 1]))) hit('ssh.access');

  // Deleting.
  const winRecurse = args.some((x) => /^-r(?:ec?u?r?s?e?)?$/i.test(x));
  if (cmd.found) { /* the rule for find looks at what it finds */ } else if (name === 'rm' || name === 'remove-item' || (win && /^(?:ri|rm|del|rd|rmdir|erase)$/.test(name))) {
    const recursive = name === 'rm' && !win ? short(args, '[rR]') || has(args, '--recursive') : winRecurse || short(args, 'r');
    const force = short(args, 'f') || has(args, '--force') || args.some((x) => /^-fo/i.test(x));
    const targets = a.map(place);
    if (recursive && targets.some((t) => GRAVE.has(t))) hit('rm.place');
    else if (recursive && (force || targets.includes('away')) && !(targets.length && targets.every((t) => t === 'made' || t === 'temp'))) hit('rm.recursive');
    else if (!recursive && force && targets.some((t) => t === 'all')) hit('rm.recursive');
  }
  if (cmd.fed && /^(?:rm|unlink|shred)$/.test(name) && cmd.before && cmd.before.name === 'find' && !cmd.before.args.some((x) => /^-i?(?:name|path|regex|wholename)$/.test(x))) hit('find.delete');
  if (name === 'rimraf') { const t = a.map(place); if (t.some((x) => GRAVE.has(x))) hit('rm.place'); else if (t.some((x) => x !== 'made' && x !== 'temp')) hit('rm.recursive'); }
  if (name === 'find') {
    const from = []; for (const x of args) { if (/^[-(!]/.test(x)) break; from.push(x); }
    const removes = has(args, '-delete') || args.some((x, i) => /^-(?:exec|execdir)$/.test(x) && /^(?:rm|unlink|shred)$/.test(baseOf(args[i + 1])));
    const narrow = args.some((x) => /^-i?(?:name|path|regex|wholename)$/.test(x));
    const where = (from.length ? from : ['.']).map(place);
    if (removes && (where.some((t) => t === 'system' || t === 'home' || t === 'away') || (!narrow && where.some((t) => t !== 'made' && t !== 'temp')))) hit('find.delete');
    // Whole folders that are found by name: only the ones that a tool makes again.
    else if (args.some((x, i) => /^-(?:exec|execdir)$/.test(x) && baseOf(args[i + 1]) === 'rm' && /^-[a-zA-Z]*r/i.test(args[i + 2] || '')) && !(narrow && args.every((x, i) => !/^-i?(?:name|path|regex|wholename)$/.test(args[i - 1] || '') || MADE_AGAIN.has(x)))) hit('rm.recursive');
  }
  if (/^(?:mkfs(?:\..+)?|fdisk|sfdisk|parted|wipefs|format-volume|clear-disk|initialize-disk)$/.test(name) && !has(args, '-l', '--list') && !dry) hit('disk.write');
  if (cmd.redirects.some((r) => />/.test(r.kind) && /^\/dev\/(?:sd|hd|nvme|disk|vd|mmcblk)/.test(r.to))) hit('disk.write');

  // Git.
  if (name === 'git') {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) i += /^(?:-C|-c|--git-dir|--work-tree|--namespace)$/.test(args[i]) ? 2 : 1;
    const verb = args[i]; const r = args.slice(i + 1); const files = plainArgs(r);
    const everything = (l) => l.some((x) => /^(?:\.|\*|:\/|\.\/|\.\/\*)$/.test(x));
    if (verb === 'reset' && has(r, '--hard', '--merge')) hit('git.reset-hard');
    else if (verb === 'clean' && (short(r, 'f') || has(r, '--force')) && !short(r, 'n') && !dry) hit('git.clean');
    else if ((verb === 'checkout' && everything(files)) || (verb === 'checkout' && (short(r, 'f') || has(r, '--force'))) || (verb === 'switch' && has(r, '--discard-changes', '-f', '--force')) || (verb === 'restore' && everything(files) && !(has(r, '--staged', '-S') && !has(r, '--worktree', '-W')))) hit('git.discard');
    else if (verb === 'stash' && /^(?:drop|clear)$/.test(files[0] || '')) hit('git.stash-drop');
    else if (verb === 'branch' && (has(r, '-D') || (short(r, 'd') && has(r, '-f', '--force'))) && files.some((x) => /^(?:main|master|develop|trunk|production|release(?:[/-].*)?)$/.test(x))) hit('git.branch-delete');
    else if (/^(?:filter-branch|filter-repo)$/.test(verb) || (verb === 'reflog' && /^(?:expire|delete)$/.test(files[0] || '')) || (verb === 'gc' && r.some((x) => /^--prune=(?:now|all)$/.test(x))) || (verb === 'update-ref' && has(r, '-d'))) hit('git.history');
    if (/^(?:commit|push|merge|rebase|am|cherry-pick)$/.test(verb) && !dry && (has(r, '--no-verify') || (ctx.vars.get('HUSKY') === '0' && /^(?:commit|push)$/.test(verb)) || (verb === 'commit' && r.some((x, k) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(x) && !/^-[a-zA-Z]*[mFCc]/.test(x) && !/^-[a-zA-Z]*[mFCc]$/.test(r[k - 1] || ''))))) hit('git.no-verify');
    if ((verb === 'config' && r.some((x) => /^core\.hookspath$/i.test(x)) && files.length > 1) || args.slice(0, i).some((x) => /^core\.hookspath=/i.test(x))) hit('git.hooks-path');
    if (verb === 'add' && files.some(secretFile)) hit('git.add-secret');
  } else if (name === 'gh') {
    if (/^(?:delete|archive)$/.test(a[1] || '') && /^(?:repo|release|secret|variable|codespace|project|gist)$/.test(a[0])) hit('cloud.delete');
    const m = args.findIndex((x) => x === '-X' || x === '--method');
    if (a[0] === 'api' && ((m >= 0 && /^delete$/i.test(args[m + 1] || '')) || args.some((x) => /^(?:-X|--method=)delete$/i.test(x)))) hit('cloud.delete');
  } else if (!HARMLESS_WITH_SECRET.has(name) || (name === 'ssh' && cmd.redirects.length)) {
    // Writing .env from an example does not read a key: for a copy only the source counts.
    const found = secretsOf(cmd);
    const last = a[a.length - 1];
    const copy = /^(?:cp|copy|copy-item|install)$/.test(name) && a.length > 1;
    if (found.some((x) => !(copy && x === last)) && !/^(?:rm|unlink|tee|age|sops|dotenv|dotenvx|direnv)$/.test(name)) hit('secret.read');
  }

  // Servers, the cloud, databases.
  const verb = a.find((x) => /^(?:destroy|apply|delete|del|rm|rb|prune|uninstall|remove|down|terminate|reset|drop|publish|unpublish|yank|push|deprecate)$/.test(x)) || '';
  if (!dry) {
    if (/^(?:terraform|tofu|terragrunt|pulumi|cdk|sst)$/.test(name)) { if (verb === 'destroy' || has(args, '-destroy') || (name === 'pulumi' && verb === 'down') || (name === 'sst' && verb === 'remove')) hit('cloud.delete'); else if (args.some((x) => /^--?auto-approve$/.test(x)) || (name === 'pulumi' && has(args, '--yes', '-y'))) hit('cloud.apply'); }
    if (/^(?:kubectl|oc|k3s)$/.test(name) && verb === 'delete' && (has(args, '--all', '-A', '--all-namespaces', '-f', '--filename', '-k') || a.some((x) => /^(?:ns|namespaces?|pvc?|persistentvolume(?:claim)?s?|crds?|customresourcedefinitions?|nodes?|deploy(?:ments?)?|statefulsets?|sts|secrets?)(?:\/|$)/i.test(x)))) hit('cloud.delete');
    if (name === 'helm' && /^(?:uninstall|delete)$/.test(a[0] || '')) hit('cloud.delete');
    if (name === 'aws' && ((a[0] === 's3' && ((a[1] === 'rm' && has(args, '--recursive')) || a[1] === 'rb' || (a[1] === 'sync' && has(args, '--delete')))) || /^(?:delete|terminate|purge|deregister|remove)-/.test(a[1] || ''))) hit('cloud.delete');
    if (/^(?:gcloud|az|doctl|linode-cli|hcloud|oci|ibmcloud|flyctl|fly|heroku|vercel|netlify|railway|render|wrangler|firebase|supabase|neonctl|pscale|scw|eksctl|gsutil)$/.test(name) && (a.some((x) => /^(?:delete|destroy|remove|rm|terminate|purge|down)$|:(?:destroy|delete|remove|reset)$/.test(x)) || (name === 'supabase' && a[0] === 'db' && a[1] === 'reset')) && !(name === 'supabase' && a.includes('migration'))) hit('cloud.delete');
    if (/^(?:docker|podman|nerdctl|docker-compose)$/.test(name)) {
      const compose = name === 'docker-compose' || a[0] === 'compose';
      if ((a[0] === 'volume' && /^(?:rm|prune|remove)$/.test(a[1] || '')) || (a[1] === 'prune' && has(args, '--volumes')) || (compose && a.includes('down') && has(args, '-v', '--volumes')) || (compose && a.includes('rm') && short(args, 'v'))) hit('docker.delete');
    }
    if (SQL_TOOLS.test(name)) { const text = [...args, cmd.heredoc, cmd.before ? printed(cmd.before).value : ''].join('\n'); for (const x of args.concat(cmd.heredoc, cmd.before ? printed(cmd.before).value : '')) { const id = sqlRisk(x); if (id) hit(id); } if (/\bdropDatabase\b/.test(text)) hit('db.delete'); }
    if (/^(?:mongosh?|mongo)$/.test(name) && args.concat(cmd.heredoc).some((x) => /\bdropDatabase\s*\(|\.drop\s*\(|\.(?:deleteMany|remove)\s*\(\s*\{?\s*\}?\s*\)/.test(x))) hit('db.delete');
    if (/^(?:redis-cli|valkey-cli)$/.test(name) && a.some((x) => /^flush(?:all|db)$/i.test(x))) hit('db.delete');
    if (name === 'dropdb' || name === 'dropuser' || (name === 'mysqladmin' && a.includes('drop'))) hit('db.delete');
    const line = [name, ...a].join(' ');
    if (/\bprisma (?:migrate reset|db push)\b/.test(line) && (a.includes('reset') || has(args, '--force-reset', '--accept-data-loss'))) hit('db.delete');
    if (/\b(?:rails|rake)\b.*\bdb:(?:drop|reset|purge|schema:load|truncate_all)|\bartisan (?:migrate:(?:fresh|reset)|db:wipe)|\bmanage\.py (?:flush|reset_db)|\b(?:sequelize|sequelize-cli) db:drop|\btypeorm schema:drop|\bdrizzle-kit drop|\balembic downgrade base|\bmix ecto\.(?:drop|reset)/.test(line)) hit('db.delete');
    if ((/^(?:npm|pnpm|yarn|bun)$/.test(name) && (/^(?:publish|unpublish|deprecate)$/.test(a[0] || '') || (a[0] === 'npm' && a[1] === 'publish'))) || (name === 'cargo' && /^(?:publish|yank)$/.test(a[0] || '')) || (name === 'twine' && a[0] === 'upload') || (name === 'gem' && /^(?:push|yank)$/.test(a[0] || '')) || (/^(?:uv|poetry|flit|hatch)$/.test(name) && a[0] === 'publish') || (name === 'dotnet' && a[0] === 'nuget' && a[1] === 'push') || (/^(?:vsce|ovsx)$/.test(name) && a[0] === 'publish')) hit('publish');
  }

  // Where packages come from.
  if (/^(?:npm|pnpm|yarn|bun|pip3?|uv)$/.test(name) || (codeName(name) === 'python' && a[0] === 'pip')) {
    const official = /^https:\/\/(?:registry\.npmjs\.org|registry\.yarnpkg\.com|npm\.jsr\.io|pypi\.org|files\.pythonhosted\.org|test\.pypi\.org|download\.pytorch\.org)(?:\/|$)/i;
    args.forEach((x, i) => {
      const m = /^(?:--(?:registry|index-url|extra-index-url|index|default-index)=|registry=)(.+)$/.exec(x);
      const v = m ? m[1] : /^(?:--registry|--index-url|--extra-index-url|--index|--default-index|-i|registry)$/.test(x) ? args[i + 1] : '';
      if (/^https?:\/\//i.test(v || '') && !official.test(v) && !LOCAL.test(v)) hit('pkg.source');
    });
  }

  // The computer.
  if (name === 'chmod' && (short(args, 'R') || has(args, '--recursive')) && a.some((x) => /^0?777$|^(?:a|o|ugo)?\+[rx]*w/.test(x))) hit('perm.open');
  if (/^(?:chmod|chown|chgrp)$/.test(name) && (short(args, 'R') || has(args, '--recursive')) && a.slice(1).some((x) => ['system', 'home'].includes(place(x)))) hit('perm.open');
  if (/^(?:shutdown|reboot|halt|poweroff|stop-computer|restart-computer)$/.test(name) && !cmd.remote && !has(args, '-c', '/a')) hit('system.stop');
  if ((name === 'systemctl' || name === 'init') && /^(?:poweroff|reboot|halt|0|6)$/.test(a[0] || '')) hit('system.stop');
  if (name === 'kill' && args.slice(1).includes('-1')) hit('system.stop');
  if ((/^ip6?tables$/.test(name) && has(args, '-F', '--flush')) || (name === 'nft' && a[0] === 'flush' && a[1] === 'ruleset') || (name === 'pfctl' && has(args, '-d'))) hit('firewall.off');
  if ((name === 'history' && short(args, 'c')) || name === 'clear-history' || (/^(?:rm|truncate|shred)$/.test(name) && a.some((x) => /\.(?:bash|zsh|python|node_repl)_history$/.test(x)))) hit('trace.clear');
  if (name === 'crontab' && has(args, '-r')) hit('cron.remove');
  const agent = /^(?:claude|codex|gemini|grok|qwen|copilot|cursor-agent|droid|opencode|amp|goose|aider|crush|kiro-cli|devin)$/.test(name);
  if (agent && !has(args, '--help', '--version') && [' ' + args.join(' ') + ' '].some((l) => C.DANGEROUS_FLAGS.some((f) => l.toLowerCase().includes(' ' + f + ' ') || l.toLowerCase().includes(' ' + f + '=')))) hit('agent.unsafe');
}

// Code in another language: deleting folders, starting a shell, reading keys. Only words that are written out are seen.
const CODE_DELETES = /\b(?:shutil\.)?rmtree\s*\(|\b(?:fs\.|fsp\.|promises\.|\)\.)?rm(?:Sync)?\s*\([^)]*recursive|\brmdirSync\s*\([^)]*recursive|\brimraf(?:Sync)?\s*\(|\bFileUtils\.(?:rm_rf|rm_r|remove_dir|remove_entry)|\bremove_tree\s*\(|\bunlink\s*\(?\s*glob\b|\bDeno\.remove(?:Sync)?\s*\([^)]*recursive/;
const CODE_SHELL = /\b(?:os\.(?:system|popen)|subprocess\.\w+|commands\.getoutput|exec(?:Sync|File|FileSync)?|spawn(?:Sync)?|system|shell_exec|passthru|popen|qx)\b|`/;
function judgeCode(given, hit, ctx) {
  const c = given.text.length > 50000 ? { ...given, text: given.text.slice(0, 50000) } : given;
  const strings = [...c.text.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)].map((m) => m[1] || m[2] || m[3] || '').filter(Boolean).slice(0, 60);
  if (CODE_DELETES.test(c.text)) {
    const at = [...c.text.matchAll(/(?:rmtree|rm_rf|rm_r|rm(?:dir)?(?:Sync)?|rimraf(?:Sync)?|remove_dir|remove_entry|remove_tree|glob|remove(?:Sync)?)\s*\(?\s*(?:"([^"\n]*)"|'([^'\n]*)')?/g)].map((m) => m[1] || m[2]).filter(Boolean).map(place);
    const home = /\b(?:expanduser|Path\.home|homedir|Dir\.home)\b|process\.env\.HOME|environ/.test(c.text);
    if (home || at.some((t) => GRAVE.has(t) || t === 'away')) hit('code.delete');
    else if (!at.length || at.some((t) => t !== 'made' && t !== 'temp')) hit('code.delete-ask');
  }
  if (CODE_SHELL.test(c.text)) {
    for (const s of strings) if (/\s/.test(s)) read(s, ctx, c.depth + 2, undefined);
    // A command as a list of words: ["rm", "-rf", "/home/me"].
    for (const m of c.text.matchAll(/["']([\w./-]+)["']\s*,\s*\[([^\]]{0,2000})\]|\[((?:\s*["'][^"'\n]*["']\s*,?){2,40})\]/g)) {
      const w = [...(m[3] || m[2]).matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)].map((x) => x[1] || x[2] || '');
      read([...(m[1] ? [m[1]] : []), ...w].map((x) => `'${x.replace(/'/g, '')}'`).join(' '), ctx, c.depth + 2, undefined);
    }
  }
  if (/\b(?:open|read_text|readFile(?:Sync)?|read|File\.read|file_get_contents|Path|slurp|dotenv_values)\s*\(/.test(c.text) && strings.some(secretFile)) {
    if (/\b(?:requests?|urllib|httpx|fetch|http|https|axios|socket|urlopen|Net::HTTP|curl_exec)\b[.(]/.test(c.text)) hit('secret.send'); else hit('secret.read');
  }
}

// What a command line would do: [{ id, level: 'deny' | 'ask', action, what, instead }], worst first, or null when it could not be read.
// opt.settingsFile(path): is this a file that steers an AI program?
function inspect(command, opt = {}) {
  const src = String(command || '').slice(0, MAX);
  if (!src.trim()) return [];
  const ctx = { list: [], groups: 0, vars: new Map(), code: [], hidden: false, tangled: false, work: 0, win: opt.windows === undefined ? isWindows(src) : !!opt.windows };
  if (!read(src, ctx, 0)) return null;
  const found = new Map();
  const hit = (id) => { if (!found.has(id)) { const [level, action, what, instead] = RULES[id]; found.set(id, { id, level, action, what, instead }); } };
  for (let i = 0; i < ctx.code.length && i < 40; i++) judgeCode(ctx.code[i], hit, ctx);
  for (const cmd of ctx.list) judge(cmd, hit, ctx, opt);
  if (ctx.hidden) hit('code.hidden');
  if (ctx.tangled) hit('code.tangled');
  if (/:\s*\(\s*\)\s*\{[^}]*:\s*\|\s*:\s*&/.test(src)) hit('system.bomb');

  // Across programs: keys and a way out in one pipeline, and a download that is run further on.
  const groups = new Map();
  for (const c of ctx.list) { const g = groups.get(c.g) || { send: false, secret: false }; g.send = g.send || sends(c); g.secret = g.secret || (secretsOf(c).length > 0 && !(HARMLESS_WITH_SECRET.has(c.name) && !(c.name === 'ssh' && c.redirects.length)) && c.name !== 'git'); groups.set(c.g, g); }
  for (const g of groups.values()) if (g.send && g.secret) hit('secret.send');
  const saved = new Set();
  const clean = (p) => String(p || '').replace(/^\.\//, '');
  for (const c of ctx.list) {
    if (saved.size) {
      const target = SHELLS.test(c.name) || codeName(c.name) || POWERSHELLS.test(c.name) || c.name === 'source' || c.name === '.' ? plainArgs(c.args)[0] : c.first;
      if (target && saved.has(clean(target))) hit('code.fetched');
    }
    if (c.name === 'curl' || c.name === 'wget') {
      const urls = c.args.filter((x) => /^https?:\/\//i.test(x) && !LOCAL.test(x));
      if (!urls.length) continue;
      c.args.forEach((x, i) => { if ((c.name === 'curl' ? /^(?:-[a-zA-Z]*o|--output)$/ : /^(?:-[a-zA-Z]*O|--output-document)$/).test(x) && c.args[i + 1]) saved.add(clean(c.args[i + 1])); });
      if (c.name === 'wget' || short(c.args, 'O') || has(c.args, '--remote-name')) for (const u of urls) saved.add(u.split(/[?#]/)[0].split('/').pop());
      for (const r of c.redirects) if (/>/.test(r.kind)) saved.add(clean(r.to));
    }
  }
  return [...found.values()].sort((x, y) => (x.level === y.level ? 0 : x.level === 'deny' ? -1 : 1));
}

// The line with the words that are only talked about made empty: what grep looks for, what echo prints on the screen, the text of a pull
// request. The rules of catalog.js then do not take them for a step.
const TALKS = { grep: 1, egrep: 1, fgrep: 1, rg: 1, ag: 1, ack: 1, 'select-string': 1 };
function withoutTalk(command) {
  const src = String(command || '');
  if (src.length > MAX || !/["']|<</.test(src)) return src;
  const ctx = { list: [], groups: 0, vars: new Map(), code: [], hidden: false, tangled: false, work: 0, win: isWindows(src) };
  if (!read(src, ctx, 0)) return src;
  const cuts = [];
  const cut = (w) => { if (w && w.at && !w.at.live && /\s/.test(w.v)) cuts.push(w.at); };
  for (const c of ctx.list) {
    if (c.depth !== 0) continue;
    const rest = c.words.slice(1);
    if (TALKS[c.name]) { const e = rest.findIndex((w) => /^(?:-[a-zA-Z]*e|--regexp|-Pattern)$/.test(w.v)); cut(e >= 0 ? rest[e + 1] : rest.find((w) => !w.v.startsWith('-'))); } else if ((c.name === 'echo' || c.name === 'write-host') && c.last && !c.redirects.length) rest.forEach(cut);
    else if (c.name === 'git' && rest[0] && /^(?:log|grep|show|shortlog)$/.test(rest[0].v)) rest.forEach(cut);
    // Text that cat or tee writes to a file is not run, unless the name of that file comes back in the line.
    if ((c.name === 'cat' || c.name === 'tee') && c.last) { const to = c.name === 'tee' ? rest.map((w) => w.v).find((v) => !v.startsWith('-')) : (c.redirects.find((x) => />/.test(x.kind)) || {}).to; const base = String(to || '').split(/[\\/]/).pop(); if (base && src.split(base).length === 2) for (const d of c.docs) if (!/\$\(|`/.test(d.text)) cuts.push(d); }
    if (c.name === 'gh') rest.forEach((w, i) => { if (i && /^(?:-[btmF]|--(?:body|title|notes|message))$/.test(rest[i - 1].v)) cut(w); });
  }
  let out = src;
  for (const { start, end } of cuts.sort((x, y) => y.start - x.start)) out = `${out.slice(0, start)}""${out.slice(end)}`;
  return out;
}

module.exports = { inspect, withoutTalk, sqlRisk, secretFile, place, MADE_AGAIN, RULES, SSH_DOOR };
