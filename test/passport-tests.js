'use strict';
// AgathOS - tests of the passport (core/passport.js) and of the warning for two agents in one file. Called by run-tests.js.
const path = require('path');
const P = require('../core/passport');
const C = require('../core/catalog');
const { Store } = require('../core/store');
const { Engine } = require('../core/engine');

module.exports = async ({ ok, tmp }) => {
  const N = 'passport: ';
  const ids = new Set(C.AGENTS.map((a) => a.id));
  ok([...ids].every((id) => P.FACTS[id]) && Object.keys(P.FACTS).every((id) => ids.has(id)), N + 'every agent that AgathOS knows has its facts', [...ids].filter((id) => !P.FACTS[id]).join());
  ok(Object.values(P.FACTS).every(([m, w]) => typeof m === 'string' && ['cloud', 'choice', 'local', 'editor'].includes(w)), N + 'the facts are of a known kind');
  const get = (p, s, id) => p.sections[s].find((x) => x.id === id);
  const full = P.build({ id: 'claude-code', name: 'Claude Code', version: '2.3.1', running: [{ exe: '/x/claude', flags: ['--dangerously-skip-permissions'], signer: { valid: true, signer: 'Anthropic, PBC' } }], reasons: [] },
    { mcp: [{ app: 'Claude Code', name: 'github' }, { app: 'Claude Desktop', name: 'other' }, { app: 'Cursor', name: 'third' }], links: [{ kind: 'endpoint', app: 'Claude Code', host: 'proxy.example', state: 'watch' }, { kind: 'endpoint', app: 'Claude Code', host: 'api.anthropic.com', state: 'calm' }],
      cover: 'before', flights: [{ last: 5, nFiles: 2, counts: { READ_SENSITIVE: 2, EXFIL: 1 } }, { last: 9, nFiles: 3, counts: { READ_FILE: 4, GIT_PUSH: 1 } }] });
  ok(get(full, 'id', 'maker').how === 'known' && get(full, 'id', 'signer').how === 'seen' && get(full, 'privacy', 'where').value === 'cloud' && get(full, 'privacy', 'where').how === 'known', N + 'what is known by default is told apart from what was seen here');
  ok(get(full, 'rights', 'free').value === '--dangerously-skip-permissions' && get(full, 'rights', 'mcp').value === 'github' && get(full, 'rights', 'limit').value === 'before', N + 'the rights are its own, not those of another program', JSON.stringify(full.sections.rights));
  ok(get(full, 'privacy', 'private').value === 2 && get(full, 'privacy', 'sent').value === 2 && get(full, 'did', 'files').value === 5 && get(full, 'did', 'last').value === 9, N + 'what it did is added up over its sessions');
  ok(get(full, 'privacy', 'address').value === 'proxy.example', N + 'an address that is not the official one is shown, the official one is not');
  const bare = P.build({ id: 'nobody', name: 'Nobody', running: [], reasons: [] });
  ok(['maker', 'version', 'program', 'signer'].every((k) => get(bare, 'id', k).how === 'none' && !('value' in get(bare, 'id', k))) && get(bare, 'privacy', 'where').value === 'unknown' && !bare.sections.did.length && !get(bare, 'privacy', 'sent'), N + 'what is not known is said, and nothing is counted that was not looked at');
  ok(get(P.build({ id: 'ollama', name: 'Ollama', running: [], reasons: [] }), 'privacy', 'goes').value === 'local' && !/score|trust/i.test(JSON.stringify(full)), N + 'a local program is told apart, and there is no overall mark');

  // ---------- two agents, one file ----------
  const M = 'two agents: ';
  const st = new Store(path.join(tmp, 'passport'));
  const e = new Engine(st, { appDir: path.join(__dirname, '..'), onUpdate: () => {}, notify: () => {} });
  const cwd = path.join(tmp, 'shared'); const t = Date.now();
  const s = (id, agentId, o = {}) => ({ id, agentId, file: `/${id}.jsonl`, parentFile: '', cwd, ...o });
  const a = s('a', 'claude-code'); const b = s('b', 'codex'); const n = () => st.events.filter((x) => x.key === 'edit.twice').length;
  e.editStep(a, { ts: t, files: [path.join(cwd, 'x.js')] }); e.editStep(a, { ts: t + 1000, files: ['x.js'] });
  ok(n() === 0, M + 'one agent that changes its file twice is no warning');
  e.editStep(b, { ts: t + 2000, files: ['other.js'] });
  ok(n() === 0, M + 'two agents in different files are no warning');
  e.editStep(b, { ts: t + 3000, files: ['./x.js'] });
  const ev = st.events.find((x) => x.key === 'edit.twice');
  ok(n() === 1 && ev.params.a === 'Claude Code' && ev.params.b === 'Codex CLI' && /x\.js$/.test(ev.params.file) && ev.sev === 'watch', M + 'the same file by another agent is, whatever way its name is written', JSON.stringify(ev && ev.params));
  e.editStep(a, { ts: t + 4000, files: ['x.js'] }); e.editStep(b, { ts: t + 5000, files: ['x.js'] });
  ok(n() === 1, M + 'it is said once, not at every change');
  e.editStep(a, { ts: t + 40 * 60000, files: ['late.js'] }); e.editStep(b, { ts: t + 60 * 60000, files: ['late.js'] });
  ok(n() === 1, M + 'a change long after the other one is no warning');
  e.editStep(a, { ts: t + 61 * 60000, files: ['h.js'] }); e.editStep(s('sub', 'claude-code', { parentFile: '/a.jsonl' }), { ts: t + 61 * 60000 + 5, files: ['h.js'] });
  ok(n() === 1, M + 'a helper agent of the same session is no second agent');
  e.editStep(s('a2', 'claude-code'), { ts: t + 61 * 60000 + 9, files: ['h.js'] });
  ok(n() === 2 && st.events.filter((x) => x.key === 'edit.twice')[1].params.b === 'Claude Code (2)', M + 'a second session of the same agent is');
  e.inventory.agents = [{ id: 'codex', name: 'Codex CLI', reasons: [], dirs: [], version: '1.0' }];
  ok(e.passport('codex').name === 'Codex CLI' && e.passport('nope') === null, N + 'engine: the window can ask for the passport of an agent');
  e.stop();
};
