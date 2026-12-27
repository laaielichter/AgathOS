#!/usr/bin/env node
'use strict';
// AgathOS - command line: the checks of AgathOS for scripts, build servers and AI programs that run commands.
//   agathos check-text [FILE|-]      is this text safe to read? (a file, or text on stdin)
//   agathos check-file PATH          is this file safe to read?
//   agathos check-folder PATH        is this folder safe to work in?
//   agathos check-action TOOL [JSON] may I do this step?      agathos check-action Bash '{"command":"ls"}'
//   agathos status | agents | findings [N] | report NOTE        need a running AgathOS and a key (AGATHOS_TOKEN)
//   agathos mcp                      the MCP server, on stdin and stdout
// Without a key the checks are done here, alone. With a key (AGATHOS_TOKEN, or AGATHOS_TOKEN_FILE) the running AgathOS answers.
// It only reads and asks: nothing here can pause, resume, approve or change anything.
// Exit code: 0 calm or allow, 1 watch or ask, 2 alarm or deny, 3 it could not be done.
const fs = require('fs');
const path = require('path');
const Client = require('./lib/client');
const U = require('./lib/util');
const { isShellTool } = require('./lib/classify');

const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '.claude-plugin', 'plugin.json'), 'utf8')).version; } catch (_) { return '0.0.0'; } })();

const HELP = `AgathOS ${VERSION} - checks for AI programs

  agathos check-text [FILE|-]        is this text safe to read? (a file, or text on stdin)
  agathos check-file PATH            is this file safe to read?
  agathos check-folder PATH          is this folder safe to work in?
  agathos check-action TOOL [JSON]   may I do this step?   agathos check-action Bash '{"command":"ls"}'
  agathos check-action "COMMAND"     the same for a command as you type it, with a space in it
  agathos status                     the state of this PC          (needs a running AgathOS and a key)
  agathos agents                     the agents on this PC         (same)
  agathos findings [N]               what is not calm, worst first (same)
  agathos report NOTE                tell the person about a worry (same)
  agathos mcp                        the MCP server, on stdin and stdout

  --json         print the answer as JSON
  --standalone   do not ask a running AgathOS, check here alone

A key goes in AGATHOS_TOKEN (or AGATHOS_TOKEN_FILE); make one in AgathOS under Settings > Agent access.
Exit code: 0 calm or allow, 1 watch or ask, 2 alarm or deny, 3 it could not be done.`;

function readStdin(max = 4 * 1024 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    process.stdin.on('data', (d) => { size += d.length; if (size <= max) chunks.push(d); });
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

const CODE = { calm: 0, allow: 0, watch: 1, ask: 1, unknown: 1, alarm: 2, deny: 2 };

function human(r) {
  if (r.ok === false) return `${r.message || r.error || 'It could not be done.'}`;
  const lines = [];
  if (r.decision) lines.push(`${r.decision}${r.reason ? ': ' + r.reason : ''}`);
  if (r.verdict) lines.push(`${r.verdict}${r.file ? '  ' + r.file : ''}`);
  // A cut answer must never look like a complete one in plain output either;
  // `advice` below says how much was actually checked.
  if (r.truncated) lines.push('truncated: yes');
  for (const f of r.findings || []) {
    const at = Array.isArray(f.lines) && f.lines.length ? ` (line ${f.lines.join(', ')})` : '';
    lines.push(`  ${f.severity === 'alarm' ? '!' : '-'} ${f.what}${at}`);
  }
  // check-folder (#24): how many files were checked, then only the files that
  // are not calm, worst first, each with its findings. Paths are relative.
  if (Array.isArray(r.files)) {
    const shown = r.files.length;
    lines.push(`${r.filesChecked} file${r.filesChecked === 1 ? '' : 's'} checked${r.notCalm ? `, ${r.notCalm} not calm${r.notCalm > shown ? `, ${shown} shown` : ''}` : ''}`);
    for (const f of r.files) {
      lines.push(`  ${f.verdict}  ${f.path}`);
      for (const x of f.findings || []) {
        const at = Array.isArray(x.lines) && x.lines.length ? ` (line ${x.lines.join(', ')})` : '';
        lines.push(`    ${x.severity === 'alarm' ? '!' : '-'} ${x.what}${at}`);
      }
    }
  }
  if (r.advice) lines.push(r.advice);
  if (r.checked && r.checked.length) lines.push(`checked: ${r.checked.join(', ')}`);
  if (r.note) lines.push(r.note);
  if (r.state) {
    lines.push(`state: ${r.state}${r.pausedAll ? ' (agents are paused)' : ''}`);
    for (const w of r.watchers || []) lines.push(`  ${w.id}: ${w.state}`);
    for (const a of r.running || []) lines.push(`  running: ${a.name} (${a.state})`);
  }
  if (Array.isArray(r.items)) {
    lines.push(`${r.total} found${r.total > r.shown ? `, ${r.shown} shown` : ''}`);
    for (const i of r.items) { lines.push(`${i.state}  ${i.kind}  ${i.name}${i.where ? '  ' + i.where : ''}`); for (const x of i.reasons) lines.push(`    - ${x.text}`); }
  }
  if (Array.isArray(r.agents)) for (const a of r.agents) lines.push(`${a.state}  ${a.name}${a.running ? '  (running)' : ''}`);
  if (r.received) lines.push('The person will see your report in AgathOS.');
  return lines.join('\n');
}

// How many words a command uses after its name. `report` is deliberately absent:
// the whole rest of the line is its sentence. Anything that starts with '-' and
// is not a known option is a typo, not a file name; a lone '-' still means stdin.
const MAX_ARGS = {
  'check-text': 1, 'check-file': 1, 'check-folder': 1, 'check-action': 2,
  status: 0, agents: 0, findings: 1,
};
const ARGS_HINT = {
  'check-text': 'one file (or - for stdin)', 'check-file': 'one file', 'check-folder': 'one folder',
  'check-action': 'a tool name and one JSON input',
  status: 'no arguments', agents: 'no arguments', findings: 'one number',
};

async function main(argv) {
  const flags = new Set(argv.filter((a) => a === '--json' || a === '--standalone'));
  const args = argv.filter((a) => a !== '--json' && a !== '--standalone');
  const cmd = args[0];
  if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') { console.log(HELP); return cmd ? 0 : 3; }
  if (cmd === '-v' || cmd === '--version') { console.log(VERSION); return 0; }
  if (cmd === 'mcp') { require('./lib/mcp').serve({ version: VERSION }); return null; }
  if (Object.hasOwn(MAX_ARGS, cmd)) {
    const rest = args.slice(1);
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      // check-action's JSON input is the second word after the command and may
      // itself start with '-' (for example the number -1).
      if (cmd === 'check-action' && i === 1) continue;
      if (typeof a === 'string' && a.startsWith('-') && a !== '-') {
        console.error(`Unknown option: ${String(a).slice(0, 40)}\n\n${HELP}`);
        return 3;
      }
    }
    if (rest.length > MAX_ARGS[cmd]) {
      console.error(`${cmd} takes ${ARGS_HINT[cmd]}.\n\n${HELP}`);
      return 3;
    }
  }
  const env = flags.has('--standalone') ? { ...process.env, AGATHOS_TOKEN: '', AGATHOS_TOKEN_FILE: '' } : process.env;
  const c = Client.create(env);
  let r;
  if (cmd === 'check-text') {
    const from = args[1];
    let text;
    try { text = from && from !== '-' ? U.decodeTextBuffer(fs.readFileSync(from)).text : await readStdin(); } catch (_) { r = { ok: false, error: 'file', message: 'That file cannot be read.' }; }
    if (!r) r = await c.checkText(text, from && from !== '-' ? path.basename(from) : '');
  } else if (cmd === 'check-file') {
    r = args[1] ? await c.checkFile(args[1].startsWith('~') ? args[1] : path.resolve(args[1])) : { ok: false, error: 'path', message: 'Give the path of a file.' };
  } else if (cmd === 'check-folder') {
    r = args[1] ? await c.checkFolder(args[1].startsWith('~') ? args[1] : path.resolve(args[1])) : { ok: false, error: 'path', message: 'Give the path of a folder.' };
  } else if (cmd === 'check-action') {
    // The input is a JSON object. A string, a list or a number is refused, not replaced by {}:
    // an empty command would be checked instead, and the answer would be a wrong `allow`.
    let input = {};
    const given = args[2] !== undefined;
    // A whole command where the name of the tool belongs, as people type it: check-action "rm -rf build". No tool has a space in the name it
    // is given here without an input, and read as a name the command itself would not be looked at.
    if (!given && /\S\s+\S/.test(args[1] || '')) { input = { command: args[1] }; args[1] = 'Bash'; }
    try { if (given) input = JSON.parse(args[2]); } catch (_) { r = { ok: false, error: 'json', message: 'The input must be JSON.' }; }
    if (!r && !args[1]) r = { ok: false, error: 'tool', message: 'Give the name of the tool.' };
    if (!r && (!input || typeof input !== 'object' || Array.isArray(input))) r = { ok: false, error: 'json', message: `The input must be a JSON object, for example '{"command":"ls"}'.` };
    // A shell tool with no command: nothing was checked, so it is not an `allow`.
    if (!r && isShellTool(args[1]) && !String(input.command || input.cmd || '').trim()) r = { ok: false, error: 'command', message: `Give the command to check: agathos check-action ${String(args[1]).slice(0, 40)} '{"command":"..."}'` };
    if (!r) r = await c.checkAction(args[1], input, process.cwd());
  } else if (cmd === 'status') r = await c.status();
  else if (cmd === 'agents') r = await c.agents();
  else if (cmd === 'findings') r = await c.findings(Number(args[1]) || undefined);
  else if (cmd === 'report') r = args[1] ? await c.report(args.slice(1).join(' ')) : { ok: false, error: 'note', message: 'Give a sentence.' };
  else { console.error(`Unknown command: ${String(cmd).slice(0, 40)}\n\n${HELP}`); return 3; }
  console.log(flags.has('--json') ? JSON.stringify(r, null, 2) : human(r));
  if (r.ok === false) return 3;
  return CODE[r.verdict || r.decision || r.state] !== undefined ? CODE[r.verdict || r.decision || r.state] : 0;
}

if (require.main === module) main(process.argv.slice(2)).then((code) => { if (code !== null) process.exitCode = code; });

module.exports = { main, human };
