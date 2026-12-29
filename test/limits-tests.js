'use strict';
// AgathOS - tests of the work limits (core/limits.js). Called by run-tests.js. Only text is compared here: no file is touched.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Limits, whole, pathsIn } = require('../core/limits');
const { Store } = require('../core/store');
const { Engine } = require('../core/engine');

module.exports = async ({ ok, tmp }) => {
  const N = 'work limits: ';
  const l = new Limits(() => ({ protect: ['/data/me/Documents', '/data/me/Pictures'], work: ['/data/me/Documents/proj', '/data/me/code'] }));
  const sh = (command, cwd = '/data/me/code/app') => { const v = l.step({ shell: true, command, cwd }); return v ? `${v.kind}${v.write ? '+w' : ''}` : ''; };
  const file = (f, write, cwd = '/data/me/code/app') => { const v = l.step({ files: [f], write, cwd }); return v ? `${v.kind}${v.write ? '+w' : ''}` : ''; };
  const table = (name, rows, fn) => { const bad = rows.filter(([want, ...a]) => fn(...a) !== want); ok(!bad.length, N + name, bad.map(([w, ...a]) => `${a.join(' ')} gave "${fn(...a)}", not "${w}"`).join('; ')); };

  table('ordinary work inside a work folder is calm', [
    ['', 'npm test'], ['', 'rm -rf node_modules dist'], ['', 'git commit -m "notes about /data/me/Documents"'], ['', 'ls /usr/bin'], ['', 'cat /etc/hosts'], ['', 'node build.js > out.log 2>&1'], ['', 'echo x > /dev/null'],
    ['', 'cp /data/me/other/a.txt ./a.txt'], ['', 'sed -n 1,5p /etc/hosts'], ['', 'curl https://x.example/data/me/Documents/a'], ['', 'mv a.txt /tmp/a.txt'], ['', 'cd ../lib && touch b.js'], ['', 'python3 -c "print(1/2)"'], ['', ''],
    ['', 'cat /data/me/Documents/proj/readme.md'], ['', 'rm /data/me/Documents/proj/old.js'], ['', 'echo hi >> ~/.claude/notes.md'],
  ], sh);
  table('a protected folder is noticed, reading and changing told apart', [
    ['protect', 'cat /data/me/Documents/tax.pdf'], ['protect', 'cat ../../Documents/tax.pdf'], ['protect', 'grep -r key "/data/me/Documents"'], ['protect+w', 'rm -rf /data/me/Documents/old'], ['protect+w', 'echo x > /data/me/Pictures/a.txt'],
    ['protect+w', 'cd /data/me/Pictures && rm *.jpg'], ['protect+w', 'cp a.txt /data/me/Documents/'], ['protect', 'cp /data/me/Documents/a.txt .'], ['protect+w', 'sudo rm -rf "/data/me/Pictures"'], ['protect+w', "npm test; mv '/data/me/Documents/a' b"],
    ['protect+w', 'find /data/me/Documents -name x -delete'], ['protect+w', 'sed -i s/a/b/ /data/me/Documents/x.txt'], ['protect+w', 'cat a | tee /data/me/Documents/x'],
  ], sh);
  table('deleting a folder above a protected one counts, writing next to it does not', [['protect+w', 'rm -rf /data/me'], ['protect+w', 'mv /data/me/ /data/you'], ['outside+w', 'cp a.txt /data/me/'], ['', 'ls /data/me']], sh);
  table('writing outside the work folders is noticed, reading there is not', [['outside+w', 'echo x > /data/me/other/x'], ['outside+w', 'mkdir /data/me/new'], ['outside+w', 'cp a /data/me/other/b'], ['', 'cat /data/me/other/x']], sh);
  table('the files of a tool follow the same rules', [['', 'src/a.js', true], ['', '/data/me/code/b.js', true], ['outside+w', '../../../me/x.js', true], ['protect', '/data/me/Documents/a.txt', false], ['protect+w', '/data/me/Documents/a.txt', true], ['', '/data/me/Documentsold/a.txt', false], ['', '/data/me/Documents/proj/a.js', true]], file);
  ok(new Limits(() => ({ protect: [], work: [] })).step({ shell: true, command: 'rm -rf /' }) === null, N + 'without a choice of the person there is no limit');
  ok(new Limits(() => ({ protect: ['/data/me/Documents'], work: [] })).step({ shell: true, command: 'echo x > /data/me/other/x' }) === null, N + 'protected folders alone do not limit where an agent writes');
  {
    const home = new Limits(() => ({ protect: [os.homedir()], work: [] }));
    ok(home.step({ files: ['~/.claude/settings.json'], write: true }) === null && home.step({ files: ['~/letter.txt'], write: false }).kind === 'protect', N + 'a protected home folder leaves the own settings of an agent alone');
    ok(home.step({ shell: true, command: 'cat "$HOME/letter.txt"' }).kind === 'protect' && home.step({ shell: true, command: 'type %USERPROFILE%\\letter.txt' }).kind === 'protect', N + 'other spellings of the home folder are read');
    ok(home.step({ shell: true, command: 'cat $SECRET/x' }) === null, N + 'an unknown variable gives no guess');
  }
  ok(whole('C:\\Users\\Me\\..\\You\\a.txt') === 'c:/users/you/a.txt' && whole('D:/x/./y') === 'd:/x/y' && whole('a.txt') === '' && whole('/../../etc') === '/etc' && whole('a\0b', '/x') === '', N + 'paths of Windows and of a Mac are made whole');
  {
    const w = new Limits(() => ({ protect: ['C:\\Users\\Me\\Documents'], work: [] }));
    const at = 'C:\\Users\\Me\\code';
    ok(w.step({ shell: true, command: 'Remove-Item -Recurse "C:\\Users\\me\\DOCUMENTS\\old"', cwd: at }).write === true && w.step({ shell: true, command: 'Get-Content ..\\Documents\\a.txt', cwd: at }).kind === 'protect' && w.step({ shell: true, command: 'del /q ..\\Documents\\a.txt', cwd: at }).write === true && w.step({ shell: true, command: 'dir C:\\Users\\Me', cwd: at }) === null, N + 'commands of Windows are read, in any capitals');
  }
  {
    const t0 = Date.now(); pathsIn('a/b '.repeat(200000), '/x'); pathsIn('"'.repeat(50000), '/x'); pathsIn('>'.repeat(50000), '/x');
    ok(Date.now() - t0 < 1500, N + 'a very long command does not hold up the program', Date.now() - t0);
  }

  // ---------- in the engine ----------
  const st = new Store(path.join(tmp, 'limits'));
  ok(Array.isArray(st.settings.protect) && !st.settings.protect.length && !st.settings.work.length && st.settings.limitFreeze === false, N + 'nothing is limited until the person chooses');
  const doc = path.join(tmp, 'lim', 'Docs'); const work = path.join(tmp, 'lim', 'code');
  fs.mkdirSync(doc, { recursive: true }); fs.mkdirSync(work, { recursive: true });
  const e = new Engine(st, { appDir: path.join(__dirname, '..'), onUpdate: () => {}, notify: () => {} });
  const ask = (tool, input) => e.checkToolCall({ agent: 'claude-code', tool, input, cwd: work });
  ok(ask('Read', { file_path: path.join(doc, 'a.txt') }).decision === 'allow', N + 'engine: without limits a read is allowed');
  st.updateSettings({ protect: [doc], work: [work] });
  const no = ask('Read', { file_path: path.join(doc, 'a.txt') });
  ok(no.decision === 'deny' && !no.reason.includes('Docs'), N + 'engine: an agent that asks first is refused, without the name of the folder');
  ok(ask('Bash', { command: `cat "${path.join(doc, 'a.txt')}"` }).decision === 'deny' && ask('Read', { file_path: path.join(work, 'a.js') }).decision === 'allow' && ask('Edit', { file_path: path.join(work, 'a.js') }).decision === 'allow', N + 'engine: commands too, and the work folder stays free');
  ok(ask('Bash', { command: `echo x > "${path.join(tmp, '..', '..', 'zz-elsewhere', 'x')}"` }).decision !== 'deny', N + 'engine: writing somewhere else is asked, not refused');
  const ev = (k) => st.events.filter((x) => x.key === k);
  ok(ev('limit.refused').length === 1 && ev('limit.refused')[0].agentId === 'claude-code', N + 'engine: a refusal is in the log, once in five minutes');
  e.limitStep('claude-code', { tool: 'Read', input: { file_path: path.join(doc, 'a.txt') }, cwd: work, action: 'READ_FILE' });
  ok(!ev('limit.read').length, N + 'engine: a step that was refused is not reported again as if it was done');
  e.limitStep('codex', { tool: 'shell', input: { command: ['cat', path.join(doc, 'a.txt')] }, cwd: work, action: 'EXEC_SHELL' });
  let frozen = 0; e.freezeAgent = async (id, why) => { frozen += id === 'codex' && why === 'limit' ? 1 : 0; return { ok: true }; };
  e.limitStep('codex', { tool: 'Write', input: { file_path: path.join(doc, 'b.txt') }, cwd: work, action: 'WRITE_OUTSIDE' });
  ok(ev('limit.read').length === 1 && ev('limit.write').length === 1 && ev('limit.write')[0].sev === 'alarm' && ev('limit.read')[0].sev === 'watch' && frozen === 0, N + 'engine: an agent that does not ask gives a warning afterwards; a change is an alarm');
  st.updateSettings({ limitFreeze: true }); e.limitSaid.clear();
  e.limitStep('codex', { tool: 'Write', input: { file_path: path.join(doc, 'b.txt') }, cwd: work, action: 'WRITE_OUTSIDE' });
  ok(frozen === 1, N + 'engine: with the switch on, the agent is frozen');
  e.inventory.agents = ['claude-code', 'codex', 'cline', 'ollama', 'grok-bot'].map((id) => ({ id, reasons: [], dirs: [] }));
  ok(e.limitCover().map((x) => `${x.id}:${x.cover}`).join() === 'claude-code:before,cline:none,codex:after,grok-bot:none', N + 'engine: for each agent it says what the limit really does', JSON.stringify(e.limitCover()));
  ok(!JSON.stringify(require('../core/agentview').events(st.events)).includes('Docs'), N + 'an AI program that asks for the events does not learn which folders are protected');
  // an agent that only asked, and went on after the "no"
  e.limitSaid.clear(); st.events.length = 0;
  e.checkToolCall({ agent: 'codex', tool: 'Read', input: { file_path: path.join(doc, 'z.txt') }, cwd: work });
  e.limitStep('codex', { tool: 'Read', input: { file_path: path.join(doc, 'z.txt') }, cwd: work, action: 'READ_FILE' });
  ok(ev('limit.read').length === 1 && e.limitCover().find((x) => x.id === 'codex').cover === 'after', N + 'engine: a program that asks but is not held back is still reported when it goes on');

  // the hook of that same agent really holds it back
  e.limitSaid.clear(); st.events.length = 0;
  ok(e.checkToolCall({ agent: 'codex', tool: 'Read', input: { file_path: path.join(doc, 'y.txt') }, cwd: work, hook: true }).decision === 'deny', N + 'engine: the hook of another agent is refused as well');
  e.limitStep('codex', { tool: 'Read', input: { file_path: path.join(doc, 'y.txt') }, cwd: work, action: 'READ_FILE' });
  ok(!ev('limit.read').length && e.limitCover().find((x) => x.id === 'codex').cover === 'before' && e.checkToolCall({ agent: 'nobody', tool: 'Read', input: {}, hook: true }) && !st.state.asked.nobody, N + 'engine: an agent that asks through its hook counts as refused beforehand');
  const patch = `*** Begin Patch\n*** Update File: ${path.join(doc, 'x.txt')}\n@@\n-a\n+b\n*** End Patch`;
  ok(e.checkToolCall({ agent: 'codex', tool: 'apply_patch', input: { command: patch }, cwd: work, hook: true }).decision === 'deny', N + 'engine: a file in a patch counts for the limits');

  // ---------- working time ----------
  const T = 'working time: ';
  const t = Date.now(); let ice = [];
  e.freezeAgent = async (id, why) => { ice.push(`${id}:${why}`); return { ok: true }; };
  e.procs.roots.set(1, { agent: { id: 'claude-code', root: true }, proc: { p: 1, t: 1 }, flags: [] });
  const s = { id: 'ccccccccccc1', agentId: 'claude-code', file: '/w', task: 'Long', cwd: work, firstTs: t - 3 * 3600000 };
  e.flight.watchSince = 0;
  for (let i = 180; i >= 0; i -= 10) e.flight.step(s, { ts: t - i * 60000, tool: 'Read', action: 'READ_FILE', files: [] });
  await e.workTime(t);
  ok(!ice.length, T + 'without a limit nothing happens');
  st.updateSettings({ workHours: 4 }); await e.workTime(t);
  ok(!ice.length, T + 'three hours is within a limit of four');
  st.updateSettings({ workHours: 2 }); await e.workTime(t); await e.workTime(t + 60000);
  ok(ice.join() === 'claude-code:limit' && ev('limit.time').length === 1 && ev('limit.time')[0].params.h === 2, T + 'an agent that worked longer than the limit is frozen, once', ice.join());
  ice = []; e.workFrom.clear();
  e.flight.step(s, { ts: t + 45 * 60000, tool: 'Read', action: 'READ_FILE', files: [] }); await e.workTime(t + 46 * 60000);
  ok(!ice.length, T + 'after half an hour of rest the time starts again');
  st.updateSettings({ workHours: 99 }); ok(st.settings.workHours === 24, T + 'the limit stays within a day');
  e.stop();
};
