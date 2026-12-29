'use strict';
// AgathOS - the hook for every agent that can ask a program before it takes a step.
//
// Agents agree on the idea (run a program, give it the step as JSON on stdin, read its answer) and on nothing else: the names of the
// events, of the tools and of the fields differ, and so does the way to say no. This file knows those differences and nothing more; what is
// asked is always the same question (client.js, ask.js).
//
// It passes on only a "no" or an "ask first". A step that is fine gets no answer, so it goes through the rules of the agent and the person
// as if AgathOS were not there. When something goes wrong here the step goes on as well: a hook must never get in the way of the work.
//
// Written from the documentation of each program in December 2026. The formats are tested; the programs themselves were not run.
const Client = require('./client');
const K = require('./classify');
const Z = require('./untrusted');
const C = require('./catalog');

const cut = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const claudeNo = (event) => (d, reason) => ({ hookSpecificOutput: { hookEventName: event, permissionDecision: d, permissionDecisionReason: reason } });
const claudeNote = (event) => (note) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: note } });
const decisionNo = (word) => (_d, reason) => ({ decision: word, reason });

// id: what AgathOS calls this agent, when that is another name. asks: the program can put a question to the person. When it cannot, "ask first" becomes a no that says so.
const AGENTS = {
  'claude-code': { name: 'Claude Code', asks: true, no: claudeNo('PreToolUse'), note: claudeNote('PostToolUse') },
  codex: { name: 'Codex', asks: false, no: claudeNo('PreToolUse'), note: claudeNote('PostToolUse') },
  gemini: { name: 'Gemini CLI', asks: false, no: decisionNo('deny'), note: claudeNote('AfterTool') },
  qwen: { name: 'Qwen Code', asks: true, no: claudeNo('PreToolUse'), note: claudeNote('PostToolUse') },
  copilot: { id: 'copilot-cli', name: 'GitHub Copilot CLI', asks: true, no: (d, reason) => ({ permissionDecision: d, permissionDecisionReason: reason }), note: (n) => ({ additionalContext: n }) },
  cursor: { name: 'Cursor', asks: true, quiet: {}, no: (d, reason) => ({ permission: d, user_message: reason, agent_message: reason }), note: (n) => ({ additional_context: n }) },
  grok: { name: 'Grok Build', asks: false, no: decisionNo('deny') },
  droid: { name: 'Factory Droid', asks: true, no: claudeNo('PreToolUse'), note: claudeNote('PostToolUse') },
  devin: { id: 'windsurf', name: 'Devin', asks: false, no: decisionNo('block'), note: claudeNote('PostToolUse') },
  opencode: { name: 'OpenCode', asks: false, no: decisionNo('deny') },
};

const object = (v) => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { return {}; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};

// What the agent sent, in one form: { after, tool, input, cwd, result, asks }, or null when it is not a step.
function step(agent, m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const event = String(m.hook_event_name || m.hookEventName || m.event || '');
  const cwd = [m.cwd, m.workspaceRoot, Array.isArray(m.workspace_roots) ? m.workspace_roots[0] : ''].find((x) => typeof x === 'string' && x);
  const base = { after: false, cwd, asks: !!(AGENTS[agent] || {}).asks };
  if (agent === 'cursor') {
    if (event === 'beforeShellExecution') return { ...base, tool: 'Bash', input: { command: String(m.command || '') } };
    if (event === 'beforeMCPExecution') { const t = String(m.tool_name || ''); return { ...base, tool: /^mcp__/.test(t) ? t : `mcp__${cut(m.mcp_server_name, 60) || 'server'}__${t}`, input: object(m.tool_input) }; }
    // The two events above have the commands and the MCP tools; this one cannot ask, so it is only for the rest.
    if (event === 'preToolUse') { if (/^(?:shell$|mcp)/i.test(String(m.tool_name || ''))) return null; base.asks = false; }
  }
  const tool = m.tool_name || m.toolName || m.tool || (m.toolCall && m.toolCall.name);
  if (typeof tool !== 'string' || !tool) return null;
  const result = [m.tool_response, m.tool_output, m.toolResult, m.tool_result].find((x) => x !== undefined);
  const after = /^(?:post|after)/i.test(event) || (!event && result !== undefined);
  return { ...base, after, tool, input: object([m.tool_input, m.toolInput, m.toolArgs, m.input, m.args, m.toolCall && m.toolCall.args].find((x) => x !== undefined)), result };
}

// A guess that goes by the name of a tool alone (send_message, delete_branch) is no reason to refuse it outright.
const guessed = (tool, action) => !!C.HARD_FLOOR[action] && !K.isShellTool(tool);

// The answer for the agent, or null to say nothing.
async function before(agent, s, client, { pass = false } = {}) {
  const a = AGENTS[agent];
  const r = await client.checkAction(s.tool, s.input, s.cwd, a.id || agent, { hook: true });
  if (r.decision !== 'ask' && r.decision !== 'deny') return null;
  let d = r.decision;
  let reason = cut(r.reason || 'AgathOS asks you first.', 260);
  if (d === 'ask' && !s.asks) {
    if (pass || guessed(s.tool, r.action)) return null;
    d = 'deny';
    reason += ` ${a.name} cannot ask the person for you: tell them which step you want and why, so that they can do it themselves.`;
  }
  if (r.instead) reason += ` Instead: ${cut(r.instead, 200)}`;
  return a.no(d, cut(reason, 600));
}

// The text of a tool result, whatever shape it has.
function textOf(v, out = { list: [], n: 0 }, depth = 0) {
  if (out.n > 300000 || depth > 5 || v == null) return out;
  if (typeof v === 'string') { out.list.push(v); out.n += v.length; } else if (Array.isArray(v)) for (const x of v.slice(0, 200)) textOf(x, out, depth + 1);
  else if (typeof v === 'object') for (const x of Object.values(v).slice(0, 100)) textOf(x, out, depth + 1);
  return out;
}

// What a tool brought in is looked at before the next step. The text found is never repeated.
async function after(agent, s, client) {
  const a = AGENTS[agent];
  const text = textOf(s.result).list.join('\n').slice(0, 250000);
  if (!a.note || text.length < 8) return null;
  const r = await client.checkText(text, Z.text(s.tool, 40));
  if (r.ok === false || !Array.isArray(r.findings)) return null;
  const loud = r.findings.filter((f) => f.id !== 'file.secret');
  if (r.verdict !== 'alarm' && !(r.verdict === 'watch' && loud.length)) return null;
  const said = (loud.length ? loud : r.findings).slice(0, 4).map((f) => f.what).join(' ');
  return a.note(cut(`AgathOS looked at the result of ${Z.text(s.tool, 40)} and says: ${r.verdict}. ${said} ${r.advice || ''}`, 900));
}

// One message of an agent in, the text for its stdout out ('' is: nothing to say).
async function answer(agent, text, { env = process.env, pass = false, only = '' } = {}) {
  const a = AGENTS[agent];
  if (!a) return '';
  let out = null;
  try {
    const s = step(agent, JSON.parse(text));
    if (s && !(only && (only === 'after') !== s.after)) {
      const client = Client.create(env, { timeout: 2500 });
      out = s.after ? await after(agent, s, client) : await before(agent, s, client, { pass });
    }
  } catch (_) { /* when in doubt the step goes on */ }
  return out || a.quiet ? JSON.stringify(out || a.quiet) : '';
}

// For an agent AgathOS does not know: { "tool", "input", "cwd" } in, the whole answer out.
async function anyAgent(text, env = process.env) {
  let s = null;
  try { s = step('any', JSON.parse(text)); } catch (_) { /* not JSON */ }
  if (!s) return { ok: false, error: 'input', message: 'Give one JSON object: {"tool":"bash","input":{"command":"ls"},"cwd":"/folder"}' };
  const client = Client.create(env, { timeout: 2500 });
  return s.after ? client.checkText(textOf(s.result).list.join('\n').slice(0, 250000), Z.text(s.tool, 40)) : client.checkAction(s.tool, s.input, s.cwd, 'agent');
}

function readStdin(max = 8 * 1024 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    const done = () => resolve(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
    process.stdin.on('data', (d) => { size += d.length; if (size <= max) chunks.push(d); });
    process.stdin.on('end', done);
    process.stdin.on('error', done);
  });
}

async function main(agent, opt) {
  const out = await answer(agent, await readStdin(), opt);
  if (out) process.stdout.write(out);
}

module.exports = { AGENTS, step, answer, anyAgent, readStdin, main };
