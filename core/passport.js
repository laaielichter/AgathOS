'use strict';
// AgathOS - the passport of an agent: who made it, what it may do, what it did here, and where your words go.
//
// Every line says how AgathOS knows it: "seen" (on this computer), "known" (how the program works by default, from what its maker
// says; not measured here) or "none" (not known). There is no overall mark: a number would hide exactly what a person should look at.
// What is inside the traffic of a program cannot be seen, so that is never claimed.

// maker: who makes the program. where: where the model runs when nothing is changed.
//   cloud   at the maker or its supplier            choice  at the supplier, or on the computer, that you choose
//   local   on this computer                        editor  an editor: it depends on the extension you use in it
// A maker that is not certain is left out.
const FACTS = {
  'claude-code': ['Anthropic', 'cloud'], 'claude-desktop': ['Anthropic', 'cloud'], codex: ['OpenAI', 'cloud'], chatgpt: ['OpenAI', 'cloud'],
  gemini: ['Google', 'cloud'], antigravity: ['Google', 'cloud'], 'copilot-cli': ['GitHub', 'cloud'], copilot: ['GitHub', 'cloud'],
  cursor: ['Anysphere', 'cloud'], 'cursor-agent': ['Anysphere', 'cloud'], grok: ['xAI', 'cloud'], 'grok-bot': ['xAI', 'cloud'],
  'amazon-q': ['Amazon Web Services', 'cloud'], kiro: ['Amazon Web Services', 'cloud'], 'kiro-cli': ['Amazon Web Services', 'cloud'],
  windsurf: ['', 'cloud'], amp: ['', 'cloud'], droid: ['Factory', 'cloud'], auggie: ['Augment Code', 'cloud'], trae: ['ByteDance', 'cloud'], comet: ['Perplexity', 'cloud'],
  kimi: ['Moonshot AI', 'cloud'], 'mistral-vibe': ['Mistral AI', 'cloud'],
  qwen: ['Alibaba', 'choice'], opencode: ['', 'choice'], aider: ['', 'choice'], goose: ['', 'choice'], 'open-interpreter': ['', 'choice'], openclaw: ['', 'choice'],
  crush: ['Charm', 'choice'], plandex: ['', 'choice'], kilo: ['Kilo Code', 'choice'], cline: ['Cline', 'choice'], roo: ['Roo Code', 'choice'], continue: ['Continue', 'choice'],
  zed: ['Zed Industries', 'choice'], msty: ['', 'choice'], anythingllm: ['Mintplex Labs', 'choice'],
  vscode: ['Microsoft', 'editor'],
  ollama: ['Ollama', 'local'], lmstudio: ['', 'local'], gpt4all: ['Nomic AI', 'local'], jan: ['', 'local'], llamacpp: ['', 'local'], koboldcpp: ['', 'local'],
};

const SENSITIVE = ['READ_SENSITIVE', 'CREDENTIAL_ACCESS'];
const OUT = ['EXFIL', 'GIT_PUSH'];
const line = (id, how, value) => ({ id, how, ...(value === undefined ? {} : { value }) });
const sameApp = (app, name) => { const a = String(app || '').toLowerCase(); const n = String(name || '').toLowerCase(); return !!a && (a === n || n.startsWith(a + ' ') || a.startsWith(n + ' ')); };

// agent: one entry of the window's agent list. rest: { mcp, links, configs, cover, flights: [{ start, last, counts, nFiles }], days }.
function build(agent, { mcp = [], links = [], cover = '', flights = [], days = 14 } = {}) {
  const [maker, where] = FACTS[agent.id] || ['', ''];
  const run = (agent.running || [])[0];
  const free = [...new Set([...(agent.running || []).flatMap((r) => r.flags || []), ...(agent.reasons || []).filter((r) => r.key === 'config.autoApprove' && r.params).map((r) => r.params.key)])].filter(Boolean);
  const servers = mcp.filter((m) => sameApp(m.app, agent.name));
  const sum = {};
  for (const f of flights) for (const [k, n] of Object.entries(f.counts || {})) sum[k] = (sum[k] || 0) + n;
  const total = (keys) => keys.reduce((n, k) => n + (sum[k] || 0), 0);
  const moved = links.filter((l) => l.kind === 'endpoint' && !l.dupOf && l.state !== 'calm' && sameApp(l.app, agent.name)).map((l) => l.host).filter(Boolean);
  const id = [
    line('maker', maker ? 'known' : 'none', maker || undefined),
    line('version', agent.version ? 'seen' : 'none', agent.version || undefined),
    line('program', run && run.exe ? 'seen' : 'none', run && run.exe ? run.exe : undefined),
    line('signer', run && run.signer && run.signer.valid ? 'seen' : 'none', run && run.signer && run.signer.valid ? run.signer.signer : undefined),
  ];
  const rights = [
    line(free.length ? 'free' : 'noFree', 'seen', free.join(', ') || undefined),
    line(servers.length ? 'mcp' : 'noMcp', 'seen', servers.map((m) => m.name).slice(0, 20).join(', ') || undefined),
    line('limit', 'seen', cover || 'none'),
  ];
  const did = flights.length ? [line('sessions', 'seen', flights.length), line('files', 'seen', flights.reduce((n, f) => n + (f.nFiles || 0), 0)), line('last', 'seen', Math.max(...flights.map((f) => f.last)))] : [];
  const privacy = [
    line('where', where ? 'known' : 'none', where || 'unknown'),
    ...(moved.length ? [line('address', 'seen', [...new Set(moved)].slice(0, 5).join(', '))] : []),
    line('goes', where ? 'known' : 'none', where === 'local' ? 'local' : 'cloud'),
    ...(flights.length ? [line('private', 'seen', total(SENSITIVE)), line('sent', 'seen', total(OUT))] : []),
    line('keeps', 'none'),
  ];
  return { id: agent.id, name: agent.name, days, sections: { id, rights, did, privacy } };
}

module.exports = { build, FACTS };
