'use strict';
// AgathOS - puts the hook of AgathOS (hook.js) in the settings of an agent, and takes it out again.
//
// Only the command line does this, when a person or an agent asks for it by name. It is not in the plugin, which cannot write files.
// Everything else in a settings file stays as it is, a copy of the old file is kept next to it, and a file that cannot be read as plain JSON
// (with comments, for example) is never rewritten: then the lines to add by hand are given.
const fs = require('fs');
const os = require('os');
const path = require('path');

const MARK = /agathos(?:\.js|-hook)?["']?\s+hook\s+[a-z-]+/;
const BACKUP = '.agathos-backup';

// home: folder that shows the agent is here. file: where its hooks are. seconds: how long the hook may take, in the unit of the agent.
const nested = (before, after, time) => (cmd) => Object.fromEntries([before, after].filter(Boolean).map((e) => [e, [{ hooks: [{ type: 'command', command: cmd, timeout: time }] }]]));
const TARGETS = {
  'claude-code': { home: '.claude', file: ['.claude', 'settings.json'], env: 'CLAUDE_CONFIG_DIR', at: ['hooks'], hooks: nested('PreToolUse', 'PostToolUse', 10), then: 'Start a new session.' },
  codex: { home: '.codex', file: ['.codex', 'hooks.json'], env: 'CODEX_HOME', at: ['hooks'], hooks: nested('PreToolUse', 'PostToolUse', 10), then: 'Open /hooks in Codex and trust the hook of AgathOS: until then Codex skips it.' },
  gemini: { home: '.gemini', file: ['.gemini', 'settings.json'], at: ['hooks'], hooks: nested('BeforeTool', 'AfterTool', 10000), then: 'Start Gemini CLI again.' },
  qwen: { home: '.qwen', file: ['.qwen', 'settings.json'], at: ['hooks'], hooks: nested('PreToolUse', 'PostToolUse', 10), then: 'Start Qwen Code again.' },
  copilot: { home: '.copilot', file: ['.copilot', 'hooks', 'agathos.json'], env: 'COPILOT_HOME', at: ['hooks'], own: { version: 1 }, hooks: (cmd) => ({ preToolUse: [{ type: 'command', command: cmd, timeoutSec: 10 }], postToolUse: [{ type: 'command', command: cmd, timeoutSec: 10 }] }), then: 'Start a new session. Copilot refuses every step when a hook cannot start, so disconnect before you remove AgathOS.' },
  cursor: { home: '.cursor', file: ['.cursor', 'hooks.json'], at: ['hooks'], base: { version: 1 }, hooks: (cmd) => Object.fromEntries(['beforeShellExecution', 'beforeMCPExecution', 'preToolUse', 'postToolUse'].map((e) => [e, [{ command: cmd, timeout: 10 }]])), then: 'Start Cursor again.' },
  grok: { home: '.grok', file: ['.grok', 'hooks', 'agathos.json'], env: 'GROK_HOME', at: ['hooks'], own: {}, hooks: nested('PreToolUse', '', 10), then: 'Start a new session.' },
  droid: { home: '.factory', file: ['.factory', 'hooks.json'], at: [], hooks: nested('PreToolUse', 'PostToolUse', 10), then: 'Start a new session.' },
  devin: { home: process.platform === 'win32' ? ['AppData', 'Roaming', 'devin'] : ['.config', 'devin'], file: [...(process.platform === 'win32' ? ['AppData', 'Roaming'] : ['.config']), 'devin', 'config.json'], at: ['hooks'], hooks: nested('PreToolUse', 'PostToolUse', 10), then: 'Start a new session.' },
  opencode: { home: ['.config', 'opencode'], file: ['.config', 'opencode', 'plugins', 'agathos.js'], plugin: true, then: 'Start OpenCode again.' },
};

const folder = (t, home, env) => (t.env && env[t.env] ? env[t.env] : path.join(home, ...[].concat(t.home)));
const fileOf = (t, home, env) => (t.env && env[t.env] ? path.join(env[t.env], ...t.file.slice(1)) : path.join(home, ...t.file));

// The command that the agent runs. The path is written out in full: an agent that was started from a menu often has a shorter PATH.
function commandFor(id, { script, node = process.execPath, pass = false }) {
  const q = (p) => `"${p}"`;
  const run = process.platform === 'win32' ? `node ${q(script.replace(/\\/g, '/'))}` : `${q(node)} ${q(script)}`;
  return `${run} hook ${id}${pass ? ' --pass-unsure' : ''}`;
}

// OpenCode has no hook that runs a program, it has plugins. This one runs the hook and stops the step when that says no.
function openCodePlugin({ script, node = process.execPath, pass = false }) {
  return `// Made by AgathOS (agathos connect opencode). Take it away with: agathos disconnect opencode
// agathos-hook hook opencode
import { spawnSync } from "node:child_process";

export const AgathOS = async ({ directory }) => ({
  "tool.execute.before": async (input, output) => {
    let said = null;
    try {
      const r = spawnSync(${JSON.stringify(node)}, ${JSON.stringify([script, 'hook', 'opencode', ...(pass ? ['--pass-unsure'] : [])])}, {
        input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: input.tool, tool_input: output.args, cwd: directory }),
        encoding: "utf8", timeout: 10000, windowsHide: true,
      });
      if (r.stdout) said = JSON.parse(r.stdout);
    } catch { /* the step goes on */ }
    if (said && said.decision === "deny") throw new Error(said.reason);
  },
});
`;
}

function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? { json: null, text: null } : { error: 'unreadable' }; }
  if (!text.trim()) return { json: null, text };
  try { const json = JSON.parse(text.replace(/^\uFEFF/, '')); return json && typeof json === 'object' && !Array.isArray(json) ? { json, text } : { error: 'shape' }; } catch (_) { return { error: 'json' }; }
}

// Written next to the file first and then put in its place, so that a crash leaves no half file. A link is followed, not replaced.
function write(file, text, old) {
  let real = file;
  try { real = fs.realpathSync(file); } catch (_) { /* it is new */ }
  fs.mkdirSync(path.dirname(real), { recursive: true });
  let mode = 0o600;
  try { mode = fs.statSync(real).mode & 0o777; } catch (_) { /* it is new */ }
  if (old !== null && old !== undefined && !fs.existsSync(real + BACKUP)) fs.writeFileSync(real + BACKUP, old, { mode });
  const tmp = `${real}.agathos-${process.pid}`;
  fs.writeFileSync(tmp, text, { mode });
  fs.renameSync(tmp, real);
}

const isOurs = (entry) => MARK.test(JSON.stringify(entry || '').replace(/\\"/g, '"'));

// The place in the settings that holds the hooks, by event. null: something else is there.
function eventsIn(json, at, make) {
  let o = json;
  for (const k of at) {
    if (o[k] === undefined && make) o[k] = {};
    o = o[k];
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  }
  return o;
}

function strip(events) {
  let n = 0;
  for (const [e, list] of Object.entries(events)) {
    if (!Array.isArray(list)) continue;
    const keep = [];
    for (const x of list) {
      if (x && Array.isArray(x.hooks)) { const h = x.hooks.filter((y) => !isOurs(y)); n += x.hooks.length - h.length; if (h.length || !x.hooks.length) keep.push(h.length === x.hooks.length ? x : { ...x, hooks: h }); } else if (isOurs(x)) n++; else keep.push(x);
    }
    if (keep.length) events[e] = keep; else if (list.length) delete events[e];
  }
  return n;
}

function create({ home = os.homedir(), env = process.env, script, node, pass } = {}) {
  const opt = { script, node, pass };
  const ids = Object.keys(TARGETS);
  const present = (id) => { try { return fs.statSync(folder(TARGETS[id], home, env)).isDirectory(); } catch (_) { return false; } };

  function state(id) {
    const t = TARGETS[id];
    const file = fileOf(t, home, env);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { /* not there */ }
    const on = MARK.test(text.replace(/\\"/g, '"'));
    // The program that the hook starts may have been moved or removed since.
    const wrong = on && !text.includes(JSON.stringify(script).slice(1, -1)) && !text.includes(script.replace(/\\/g, '/'));
    let plugin = false;
    if (id === 'claude-code') { const r = readJson(file); plugin = !!(r.json && r.json.enabledPlugins && Object.entries(r.json.enabledPlugins).some(([k, v]) => /^agathos@/.test(k) && v)); }
    return { agent: id, present: present(id), connected: on || plugin, ...(plugin ? { plugin: true } : {}), ...(wrong ? { moved: true } : {}), file };
  }

  function connect(id, { dry = false } = {}) {
    const t = TARGETS[id];
    if (!t) return { ok: false, agent: id, error: 'agent' };
    const s = state(id);
    if (s.plugin) return { ok: true, agent: id, file: s.file, changed: false, note: 'The AgathOS plugin does this already.' };
    if (t.plugin) {
      const text = openCodePlugin(opt);
      let old = null;
      try { old = fs.readFileSync(s.file, 'utf8'); } catch (_) { /* new */ }
      if (old !== null && !MARK.test(old)) return { ok: false, agent: id, file: s.file, error: 'taken' };
      if (old === text) return { ok: true, agent: id, file: s.file, changed: false };
      if (!dry) { fs.mkdirSync(path.dirname(s.file), { recursive: true }); fs.writeFileSync(s.file, text, { mode: 0o600 }); }
      return { ok: true, agent: id, file: s.file, changed: true, then: t.then };
    }
    const add = t.hooks(commandFor(id, opt));
    const r = readJson(s.file);
    const byHand = () => { const o = { ...(t.base || t.own || {}) }; Object.assign(eventsIn(o, t.at, true), add); return o; };
    if (r.error) return { ok: false, agent: id, file: s.file, error: r.error, add: byHand() };
    const json = r.json || { ...(t.base || t.own || {}) };
    const events = eventsIn(json, t.at, true);
    if (!events || Object.keys(add).some((e) => events[e] !== undefined && !Array.isArray(events[e]))) return { ok: false, agent: id, file: s.file, error: 'shape', add: byHand() };
    strip(events);
    for (const [e, list] of Object.entries(add)) events[e] = [...(events[e] || []), ...list];
    const text = JSON.stringify(json, null, 2) + '\n';
    if (r.text !== null && JSON.stringify(JSON.parse(r.text.replace(/^\uFEFF/, '') || 'null')) === JSON.stringify(json)) return { ok: true, agent: id, file: s.file, changed: false };
    if (!dry) write(s.file, text, r.text);
    return { ok: true, agent: id, file: s.file, changed: true, then: t.then };
  }

  function disconnect(id) {
    const t = TARGETS[id];
    if (!t) return { ok: false, agent: id, error: 'agent' };
    const file = fileOf(t, home, env);
    if (t.plugin || t.own) {
      let text = null;
      try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return { ok: true, agent: id, file, changed: false }; }
      if (!MARK.test(text.replace(/\\"/g, '"'))) return { ok: false, agent: id, file, error: 'taken' };
      fs.unlinkSync(file);
      return { ok: true, agent: id, file, changed: true };
    }
    const r = readJson(file);
    if (r.error) return { ok: false, agent: id, file, error: r.error };
    const events = r.json && eventsIn(r.json, t.at, false);
    if (!events || !strip(events)) return { ok: true, agent: id, file, changed: false };
    if (t.at.length && !Object.keys(events).length) delete r.json[t.at[0]];
    write(file, JSON.stringify(r.json, null, 2) + '\n', null);
    return { ok: true, agent: id, file, changed: true };
  }

  return { ids, present, state, connect, disconnect };
}

module.exports = { TARGETS, create, commandFor };
