'use strict';
// AgathOS - tests of the flight recorder (core/flight.js). Called by run-tests.js. Everything here is made up: folders, logs, programs.
const fs = require('fs');
const path = require('path');
const F = require('../core/flight');
const T = require('../core/textscan');
const { Transcripts } = require('../core/transcripts');
const { FileWatch } = require('../core/watchfs');
const { Store } = require('../core/store');
const { Engine } = require('../core/engine');

module.exports = async ({ ok, tmp }) => {
  const N = 'flight recorder: ';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = path.join(tmp, 'flight');
  const proj = path.join(base, 'projects', 'shop');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  const put = (rel, text = 'x') => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

  // ---------- small pieces ----------
  ok(F.programOf('cd "C:/my shop" && NODE_ENV=test npm test -- --token=abc') === 'npm test', N + 'a command becomes the name of the program and its first word');
  ok(F.programOf('curl -H "Authorization: Bearer abcdef" https://x.example') === 'curl' && F.programOf('mysql -u root -pGeheim123') === 'mysql', N + 'an address or a password in a command is not kept');
  ok(F.programOf('"C:\\Program Files\\Git\\bin\\git.exe" commit -m "secret plan"') === 'git commit' && F.programOf('git https://user:pw@host') === 'git', N + 'a Windows path and an odd second word are handled');
  ok(F.programOf('') === '' && F.programOf('$(rm -rf /)') === '' && F.programOf('<script>') === '', N + 'what is no name of a program gives nothing');
  ok(F.below('/home/me/proj2/a.js', '/home/me/proj') === null && F.below('/home/me/proj/src/a.js', '/home/me/proj/') === 'src/a.js' && F.below('C:\\p\\src\\a.js', 'C:/p') === 'src/a.js', N + 'whole folder names are compared, with both kinds of slash');
  {
    const key = 'sk-ant-api03-' + 'a1B2'.repeat(10);
    const r = T.redact(`Use ${key} and password: hunter22 and postgres://bob:s3cret@db.example/x, MISTRAL_API_KEY=${'q'.repeat(30)}`);
    ok(!r.includes(key) && !/hunter22|s3cret|qqqq/.test(r) && r.includes('db.example'), N + 'keys and passwords in a task are replaced by dots', r);
    const plain = 'Fix the password reset page and the token counter in utils.ts';
    ok(T.redact(plain) === plain, N + 'an ordinary task that talks about passwords stays as it is', T.redact(plain));
  }
  // ---------- Git, read from its own files ----------
  {
    const c = 'a'.repeat(40); const d = 'b'.repeat(40);
    const g = path.join(base, 'gitproj');
    fs.mkdirSync(path.join(g, '.git', 'refs', 'heads', 'feat'), { recursive: true });
    fs.mkdirSync(path.join(g, 'deep', 'er'), { recursive: true });
    fs.writeFileSync(path.join(g, '.git', 'HEAD'), 'ref: refs/heads/feat/x\n');
    fs.writeFileSync(path.join(g, '.git', 'refs', 'heads', 'feat', 'x'), c + '\n');
    fs.writeFileSync(path.join(g, '.git', 'packed-refs'), `# pack-refs\n${d} refs/heads/main\n`);
    const a = F.gitOf(path.join(g, 'deep', 'er'));
    ok(a && a.commit === c && a.branch === 'feat/x', N + 'the last commit is found from a folder below the project');
    fs.writeFileSync(path.join(g, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    ok(F.gitOf(g).commit === d, N + 'a packed branch is found too');
    fs.writeFileSync(path.join(g, '.git', 'HEAD'), c + '\n');
    ok(F.gitOf(g).commit === c && F.gitOf(g).branch === '', N + 'a loose commit (no branch) is found');
    const w = path.join(base, 'worktree');
    fs.mkdirSync(path.join(g, '.git', 'worktrees', 'w'), { recursive: true });
    fs.mkdirSync(w, { recursive: true });
    fs.writeFileSync(path.join(w, '.git'), `gitdir: ${path.join(g, '.git', 'worktrees', 'w')}\n`);
    fs.writeFileSync(path.join(g, '.git', 'worktrees', 'w', 'HEAD'), 'ref: refs/heads/main\n');
    fs.writeFileSync(path.join(g, '.git', 'worktrees', 'w', 'commondir'), '../..\n');
    ok(F.gitOf(w).commit === d, N + 'a worktree is followed to its project');
    fs.writeFileSync(path.join(g, '.git', 'HEAD'), 'ref: refs/heads/new\n');
    ok(F.gitOf(g).commit === '' && F.gitOf(g).branch === 'new', N + 'a project without a commit says so');
  }

  // ---------- a recording ----------
  let clock = Date.parse('2026-12-01T10:00:00Z');
  const now = () => clock;
  const mk = (name, o = {}) => { const ends = []; const rec = new F.FlightRecorder({ dir: path.join(base, name), roots: () => [path.join(base, 'projects')], now, onEnd: (e) => ends.push(e), ...o }); rec.ends = ends; return rec; };
  const S = (id, o = {}) => ({ id, agentId: 'claude-code', file: `/logs/${id}.jsonl`, task: 'Build the shop', cwd: proj, firstTs: clock, tail: false, parentFile: '', ...o });
  const step = (rec, s, action, o = {}) => { clock += 1000; rec.step(s, { ts: clock, tool: o.tool || 'Edit', action, detail: o.detail || '', shell: !!o.shell, files: o.files || [], edit: o.edit !== false && !o.shell }); return clock; };
  const seen = (rec, rel, type, gone) => rec.fileSeen(path.join(proj, rel), type, !!gone);
  const file = (v, p) => v.files.find((x) => x.path === p);

  {
    const rec = mk('one');
    const s = S('aaaaaaaaaaa1', { task: 'Build the shop, my key is sk-ant-api03-' + 'x9Y8'.repeat(10) });
    put('src/cart.js'); put('src/new.js'); put('src/byhand.js');
    step(rec, s, 'READ_FILE', { tool: 'Read', files: [] });
    step(rec, s, 'READ_FILE', { tool: 'Read', files: [] });
    step(rec, s, 'WRITE_FILE', { files: [path.join(proj, 'src', 'cart.js')] });
    step(rec, s, 'WRITE_FILE', { files: [path.join(proj, 'src', 'only-in-log.js')] });
    step(rec, s, 'EXEC_SHELL', { tool: 'Bash', shell: true, detail: 'rm -rf old && echo SECRETWORD' });
    seen(rec, 'src/cart.js', 'rename'); seen(rec, 'src/new.js', 'rename'); seen(rec, 'src/byhand.js', 'change');
    seen(rec, 'old/a.txt', 'rename', true); seen(rec, 'tmp123.tmp', 'rename'); seen(rec, 'src', 'change');
    await rec.tick();
    const v = rec.view(s.id);
    ok(v.live && v.task.startsWith('Build the shop') && !/sk-ant/.test(v.task), N + 'the task is there, without the key that was in it');
    ok(file(v, 'src/cart.js').src === 'both' && file(v, 'src/cart.js').op === 'changed', N + 'a file in the log and on the disk is confirmed, and an edited file is not called new');
    ok(file(v, 'src/only-in-log.js').src === 'log', N + 'an edit that was not seen on the disk is only in the log');
    ok(file(v, 'src/new.js').src === 'seen' && file(v, 'src/new.js').op === 'added' && file(v, 'src/byhand.js').op === 'changed', N + 'a change that the log does not name is only seen by AgathOS');
    ok(file(v, 'old/a.txt').op === 'gone' && file(v, 'old/a.txt').src === 'seen', N + 'a file that a command deleted is in the recording');
    ok(!file(v, 'tmp123.tmp') && v.temp === 1 && !file(v, 'src'), N + 'a file that came and went, and a folder, are not listed');
    ok(v.steps[0].n === 2 && v.steps[0].action === 'READ_FILE', N + 'the same steps close together are one line with a count');
    ok(v.steps.some((x) => x.action === 'EXEC_SHELL' && x.what === 'rm') && !JSON.stringify(v).includes('SECRETWORD'), N + 'a command is only the name of its program');
    ok(v.watched === true && v.gaps.length === 0 && v.shared === false && v.twin === false, N + 'a watched folder without gaps needs no remark');
    // on the disk
    rec.flush();
    const raw = fs.readFileSync(rec.file(s.id), 'utf8');
    ok(!/SECRETWORD|sk-ant/.test(raw) && raw.split('\n').length === 3, N + 'no command and no key reach the disk');
    if (process.platform !== 'win32') ok((fs.statSync(rec.file(s.id)).mode & 0o077) === 0, N + 'other users of this computer cannot read a recording');
    // the end
    rec.agentGone('claude-code');
    await rec.tick();
    ok(rec.ends.length === 1 && rec.ends[0].files === 5 && rec.view(s.id).end > 0 && rec.view(s.id).why === 'stopped', N + 'a session ends when the agent stops', JSON.stringify(rec.ends.map((e) => e.files)));
    const events = [{ key: 'flight.saved', ts: clock, sev: 'calm', target: { id: s.id, hash: rec.ends[0].hash } }];
    ok(rec.view(s.id, events).sealed === true, N + 'the seal in the event log fits');
    fs.writeFileSync(rec.file(s.id), fs.readFileSync(rec.file(s.id), 'utf8').replace('only-in-log', 'innocent'));
    ok(rec.view(s.id, events).sealed === false, N + 'a recording that was changed outside AgathOS shows');
  }
  {
    // the same file by two agents, another folder, and a file long after the last step
    const rec = mk('two');
    const a = S('aaaaaaaaaaa2'); const b = S('aaaaaaaaaaa3', { agentId: 'codex' }); const c = S('aaaaaaaaaaa4', { agentId: 'grok', cwd: path.join(base, 'elsewhere') });
    step(rec, a, 'READ_FILE'); step(rec, b, 'READ_FILE'); step(rec, c, 'READ_FILE');
    put('both.txt'); seen(rec, 'both.txt', 'change');
    await rec.tick();
    ok(rec.view(a.id).shared && rec.view(b.id).shared && !rec.view(c.id).shared, N + 'two agents in one folder are told apart from one agent alone');
    ok(rec.view(c.id).files.length === 0 && rec.view(c.id).watched === false, N + 'a session in a folder that is not watched says so and gets no files of others');
    clock += 16 * 60000; put('later.txt'); seen(rec, 'later.txt', 'change');
    await rec.tick();
    ok(!file(rec.view(a.id), 'later.txt'), N + 'a file that changes long after the last step is not put down to the agent');
    clock += 20 * 60000; await rec.tick();
    ok(rec.view(a.id).why === 'quiet' && rec.view(a.id).end === rec.view(a.id).last, N + 'a session that went quiet ends at its last step');
    step(rec, a, 'WRITE_FILE', { files: [path.join(proj, 'again.js')] });
    ok(rec.view(a.id).live && rec.view(a.id).steps.length === 2, N + 'the same session goes on when the agent does');
    ok(rec.view(b.id).twin === false, N + 'another agent is no second session of the same agent');
    const a2 = S('aaaaaaaaaaa5'); step(rec, a2, 'READ_FILE');
    ok(rec.view(a.id).twin === true, N + 'two sessions of one agent at the same time are noticed');
  }
  {
    // the file changes a moment before the log of a new session is read
    const rec = mk('early');
    put('quick.js'); seen(rec, 'quick.js', 'change');
    await rec.tick();
    const s = S('aaaaaaaaaaa9'); step(rec, s, 'WRITE_FILE', { files: [path.join(proj, 'quick.js')] });
    await rec.tick();
    ok(file(rec.view(s.id), 'quick.js').src === 'both', N + 'a file that changed just before the log was read is not missed');
    put('old.js'); seen(rec, 'old.js', 'change'); rec.open.clear(); await rec.tick();
    clock += 61000; await rec.tick();
    ok(rec.queue.size === 0, N + 'a file that belongs to no session is forgotten after a minute');
  }
  {
    // a restart: nothing twice, the gap shows, a deleted recording stays away
    const state = {};
    const r1 = mk('three', { state });
    const s = S('aaaaaaaaaab1');
    const steps = [];
    for (let i = 0; i < 5; i++) steps.push(step(r1, s, 'WRITE_FILE', { files: [path.join(proj, `f${i}.js`)] }));
    r1.test(s, { ts: clock, cmd: 'npm test', failed: true });
    await r1.tick(); r1.flush();
    clock += 10 * 60000;
    const r2 = mk('three', { state });
    for (const [i, ts] of steps.entries()) r2.step(s, { ts, tool: 'Edit', action: 'WRITE_FILE', detail: '', files: [path.join(proj, `f${i}.js`)] });
    r2.test(s, { ts: steps[4], cmd: 'npm test', failed: true });
    step(r2, s, 'READ_FILE');
    const v = r2.view(s.id);
    ok(v.counts.WRITE_FILE === 5 && v.files.every((f) => f.n === 1) && v.tests.length === 1 && v.counts.READ_FILE === 1, N + 'reading a log again after a restart records nothing twice');
    ok(v.gaps.length === 1 && v.gaps[0][1] - v.gaps[0][0] >= 9 * 60000, N + 'the time that AgathOS was not running is in the recording');
    ok(v.nFailed === 1 && v.tests[0].w === 'npm test' && v.tests[0].ok === false, N + 'a failed test run is kept');
    await r2.tick();
    ok(r2.remove(s.id) && !fs.existsSync(r2.file(s.id)) && r2.list().length === 0, N + 'a person can delete a recording');
    const r3 = mk('three', { state: JSON.parse(JSON.stringify(state)) });
    for (const ts of steps) r3.step(s, { ts, tool: 'Edit', action: 'WRITE_FILE', files: [] });
    ok(r3.list().length === 0, N + 'a deleted recording is not made again from the log of the agent');
    ok(r3.remove('../../state') === false && r3.view('../../state') === null && r3.remove('') === false, N + 'only a recording can be asked for or deleted, not another file');
    step(r3, s, 'READ_FILE'); r3.flush();
    ok(r3.clear() === 1 && fs.readdirSync(r3.dir).length === 0, N + 'all recordings can be deleted at once');
    // switched off: not recorded, also not later
    let on = false;
    const r4 = mk('four', { enabled: () => on });
    const off = [step(r4, s, 'READ_FILE'), step(r4, s, 'READ_FILE')];
    clock += 1000; on = true; r4.switched(true);
    for (const ts of off) r4.step(s, { ts, tool: 'Read', action: 'READ_FILE', files: [] });
    ok(r4.list().length === 0, N + 'what happened while the recorder was off is not recorded later');
    // the live scanner off and on
    step(r4, s, 'READ_FILE'); clock += 2 * 60000; r4.watching(false); clock += 5 * 60000; r4.watching(true); step(r4, s, 'READ_FILE');
    const g4 = r4.view(s.id).gaps;
    ok(g4.length === 2 && g4[1][1] - g4[1][0] === 5 * 60000, N + 'the time that the live scanner was off is in the recording');
    ok(g4[0][1] > off[1], N + 'the time that the recorder was off counts as not watched');
  }
  {
    // age and damage
    const r1 = mk('five', { days: () => 7 });
    const s = S('aaaaaaaaaac1'); step(r1, s, 'READ_FILE'); clock += 40 * 60000; await r1.tick();
    fs.writeFileSync(path.join(r1.dir, 'aaaaaaaaaac2.jsonl'), '{"v":1,"id":"aaaaaaaaaac2","start":' + clock + ',"last":' + clock + ',"end":1}\nnot json\n');
    fs.writeFileSync(path.join(r1.dir, 'aaaaaaaaaac3.jsonl'), 'rubbish');
    const r2 = mk('five', { days: () => 7 });
    ok(r2.view('aaaaaaaaaac2') === null && r2.view('aaaaaaaaaac3') === null && r2.view(s.id).nSteps === 1, N + 'a damaged file does not stop the others');
    clock += 8 * 86400000;
    const r3 = mk('five', { days: () => 7 });
    ok(r3.list().length === 0 && !fs.existsSync(r3.file(s.id)), N + 'a recording older than the time you chose is deleted');
  }
  {
    // limits: a very long session keeps its counts and the serious steps
    const rec = mk('six');
    const s = S('aaaaaaaaaad1');
    step(rec, s, 'PERSISTENCE', { tool: 'Bash', shell: true, detail: 'crontab -e' });
    for (let i = 0; i < 6000; i++) step(rec, s, i % 2 ? 'READ_FILE' : 'WRITE_FILE', { files: i % 2 ? [] : [path.join(proj, `gen/${i}.js`)] });
    const v = rec.view(s.id);
    const listed = v.steps.reduce((n, x) => n + x.n, 0);
    ok(v.nSteps === 6001 && listed + v.dropped === 6001 && v.steps.length <= F.LIMITS.steps + 250, N + 'a step that is no longer listed is still counted', `${listed}+${v.dropped}`);
    ok(v.steps[0].action === 'PERSISTENCE', N + 'a serious step is not pushed out by ordinary ones');
    ok(v.files.length === F.LIMITS.files && v.files.length + v.filesMore === 3000, N + 'files above the limit are counted');
    step(rec, s, 'WRITE_FILE', { files: ['__proto__', 'constructor', 'toString'] });
    ok(({}).p === undefined && rec.view(s.id).nSteps === 6002, N + 'odd file names do no harm');
  }
  {
    // programs: with a log they confirm a step, without one they are the recording
    const rec = mk('seven');
    const s = S('aaaaaaaaaae1');
    const ts = step(rec, s, 'TEST_RUN', { tool: 'Bash', shell: true, detail: 'npm test' });
    rec.programSeen({ agentId: 'claude-code', rootPid: 5, action: 'TEST_RUN', detail: 'npm test', ts: ts + 2000, hasLog: true });
    rec.programSeen({ agentId: 'claude-code', rootPid: 5, action: 'TEST_RUN', detail: 'node jest-worker', ts: ts + 2500, hasLog: true });
    ok(rec.view(s.id).steps.length === 1 && rec.view(s.id).steps[0].src === 'both' && rec.view(s.id).programs === 2, N + 'a program that started confirms the step in the log, and its helpers are no steps of their own');
    clock += 60000;
    rec.programSeen({ agentId: 'claude-code', rootPid: 5, action: 'INSTALL_PKG', detail: 'npm i x', ts: clock, hasLog: true });
    step(rec, s, 'INSTALL_PKG', { tool: 'Bash', shell: true, detail: 'npm i x' });
    await rec.tick();
    ok(rec.view(s.id).steps[1].src === 'both', N + 'a program that was seen before its line in the log is matched afterwards');
    rec.programSeen({ agentId: 'gemini-cli', rootPid: 9, started: clock, action: 'GIT_PUSH', detail: 'git push https://user:tok@h/x', ts: clock, hasLog: false });
    const p = rec.list().find((x) => x.agentId === 'gemini-cli');
    const pv = rec.view(p.id);
    ok(pv.kind === 'proc' && pv.steps[0].src === 'seen' && pv.steps[0].what === 'git push', N + 'an agent without a log is recorded from its programs');
  }
  {
    // warnings and decisions come from the event log, and only those of this agent and this time
    const rec = mk('eight');
    const s = S('aaaaaaaaaaf1'); const t0 = step(rec, s, 'READ_FILE'); clock += 60000; step(rec, s, 'READ_FILE');
    const E = (key, o) => ({ ts: t0 + 1000, key, sev: 'watch', params: {}, agentId: 'claude-code', ...o });
    const v = rec.view(s.id, [E('proc.exfil', { sev: 'alarm' }), E('agent.started', { sev: 'calm' }), E('proc.exfil', { agentId: 'codex' }), E('proc.exfil', { ts: t0 - 9999999 }), E('port.open', { agentId: null }),
      E('pause.frozen', { params: { by: 'tray' } }), E('pause.autoFrozen', { params: { by: 'massDelete' } }), E('pause.all', { agentId: null, params: { by: 'api' } }), E('pause.killed'), E('agent.approved', { sev: 'calm' })]);
    ok(v.events.filter((e) => !e.decision).length === 1, N + 'only the warnings of this agent in this time are shown');
    ok(v.events.filter((e) => e.decision).map((e) => e.by).join(',') === 'you,app,key,,you', N + 'a decision says who took it: you, AgathOS, a program with the owner key, or nothing when that is not known');
    const l = rec.list([E('proc.exfil', {})])[0];
    ok(l.warnings === 1 && l.decisions === 0 && !('steps' in l), N + 'the list is a summary');
  }

  // ---------- through the real readers: a log of Claude Code and of Codex, and the real file watch ----------
  {
    const home = process.env.HOME;
    const sid = '11111111-2222-3333-4444-555555555555';
    const dir = path.join(home, '.claude', 'projects', 'flightdemo');
    fs.mkdirSync(path.join(dir, sid, 'subagents'), { recursive: true });
    const real = Date.now();
    const L = (o, dt) => JSON.stringify({ timestamp: new Date(real + dt).toISOString(), cwd: proj, ...o });
    const tool = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
    const live = new F.FlightRecorder({ dir: path.join(base, 'live'), roots: () => [proj] });
    const tr = new Transcripts({ onStep: (s, x) => live.step(s, x), onTest: (s, x) => live.test(s, x) });
    const fw = new FileWatch({ onFile: (f, type, gone) => live.fileSeen(f, type, gone) });
    const doomed = put('doomed.txt'); put('kept.js', '1');
    await wait(300);
    fw.start([], [proj]);
    await wait(500);
    fs.writeFileSync(path.join(dir, `${sid}.jsonl`), [
      L({ type: 'user', message: { role: 'user', content: 'Clean up the shop' } }, 0),
      L(tool('f1', 'Edit', { file_path: path.join(proj, 'kept.js') }), 1),
      L(tool('f2', 'Bash', { command: 'rm doomed.txt && npm test' }), 2),
      L({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'f2', content: '2 failed', is_error: true }] } }, 3),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(dir, sid, 'subagents', 'agent-1.jsonl'), L(tool('s1', 'Write', { file_path: path.join(proj, 'helper.js') }), 4) + '\n');
    put('kept.js', '2'); put('helper.js', '3'); fs.unlinkSync(doomed);
    await wait(1500);
    tr.poll(); await live.tick();
    fw.stop();
    const f = live.list().find((x) => x.task === 'Clean up the shop');
    const v = f && live.view(f.id);
    ok(v && live.list().filter((x) => x.agentId === 'claude-code' && x.cwd === v.cwd).length === 1 && file(v, 'helper.js'), N + 'a helper agent is part of the session that started it');
    ok(v && file(v, 'kept.js') && file(v, 'kept.js').src === 'both', N + 'on this system: an edit is seen on the disk and in the log', v && JSON.stringify(v.files));
    ok(v && file(v, 'doomed.txt') && file(v, 'doomed.txt').op === 'gone' && file(v, 'doomed.txt').src === 'seen', N + 'on this system: a file that a command deleted is noticed', v && JSON.stringify(v.files));
    ok(v && v.nFailed === 1, N + 'the result of a test run comes from the log');

    const cx = path.join(home, '.codex', 'sessions', '2026');
    fs.mkdirSync(cx, { recursive: true });
    const P = (payload, dt) => JSON.stringify({ timestamp: new Date(real + dt).toISOString(), payload });
    fs.writeFileSync(path.join(cx, 'rollout-flight.jsonl'), [
      P({ cwd: proj }, 0), P({ type: 'message', role: 'user', content: 'Patch it' }, 1),
      P({ type: 'custom_tool_call', name: 'apply_patch', call_id: 'c1', input: '*** Begin Patch\n*** Update File: src/cart.js\n@@\n-SECRETLINE\n*** Delete File: src/old.js\n*** End Patch' }, 2),
    ].join('\n') + '\n');
    tr.poll();
    const c = live.list().find((x) => x.agentId === 'codex' && x.task === 'Patch it');
    const cv = c && live.view(c.id);
    ok(cv && file(cv, 'src/cart.js') && file(cv, 'src/old.js') && !JSON.stringify(cv).includes('SECRETLINE'), N + 'the files in a patch of Codex are recorded, not its text');
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(cx, { recursive: true, force: true });
  }

  // ---------- in the engine, and closed to AI programs ----------
  {
    const st = new Store(path.join(base, 'engine'));
    ok(st.settings.flight === true && st.settings.flightDays === 14, N + 'it is on by default and keeps two weeks');
    const e = new Engine(st, { appDir: path.join(__dirname, '..'), onUpdate: () => {}, notify: () => {} });
    const at = Date.now();
    e.flight.step({ id: 'bbbbbbbbbbb1', agentId: 'claude-code', file: '/l', task: 'T', cwd: proj, firstTs: at }, { ts: at, tool: 'Read', action: 'READ_FILE', files: [] });
    e.flight.agentGone('claude-code'); await e.flight.tick();
    const saved = st.events.find((x) => x.key === 'flight.saved');
    ok(saved && saved.target.hash.length === 64 && e.flightView('bbbbbbbbbbb1').sealed === true, N + 'the end of a session is sealed in the event log');
    ok(e.flightList().items[0].agent === 'Claude Code' && e.flightView('nope') === null, N + 'the window gets the name of the agent');
    st.updateSettings({ flightDays: 90, logDays: 20 });
    ok(e.flightList().days === 20, N + 'a recording is never kept longer than the log its warnings come from');
    // the report of one session
    {
      const I = require('../src/i18n.js').I18N; const tt = (k, p = {}) => String(I.en[k] || `MISSING:${k}`).replace(/\{(\w+)\}/g, (_, x) => (p[x] != null ? p[x] : ''));
      const v = { ...e.flightView('bbbbbbbbbbb1'), task: '<img src=x onerror=alert(1)>', files: [{ path: 'a"b<c>.js', op: 'gone', src: 'seen', last: at }, { path: 'd.js', op: 'changed', src: 'both', last: at }], tests: [{ ts: at, w: 'npm test', ok: false }], steps: [{ ts: at, action: 'READ_FILE', what: '', n: 3, src: 'log' }], git: { commit: 'a'.repeat(40), branch: 'main' },
        gaps: [[at - 5, at]], twin: true, events: [{ ts: at, key: 'proc.exfil', params: { cmd: '<b>x</b>' }, sev: 'alarm', decision: false, by: '' }, { ts: at, key: 'pause.killed', params: { name: 'Claude Code' }, sev: 'watch', decision: true, by: 'you' }] };
      const html = require('../core/report').session(v, tt);
      ok(!/<img|<b>x|<c>|<script/i.test(html) && html.includes("default-src 'none'") && html.includes('&lt;img'), N + 'the report of a session holds text only, whatever a name or a task says');
      ok(!html.includes('MISSING:') && !html.includes('undefined') && html.includes('By: you') && html.includes('was not watching') && html.includes('another session') && html.includes('Only seen by AgathOS (1)') && html.includes('Tests failed') && html.includes('×3'), N + 'the report says what was seen, who decided and what AgathOS could not see', (html.match(/MISSING:[\w.]+/) || [''])[0]);
      const ar = require('../core/report').session(v, (k, p) => tt(k, p), 'ar', 'rtl'); ok(ar.includes('dir="rtl"'), N + 'the report follows the direction of the language');
    }
    ok(e.flightDelete('bbbbbbbbbbb1').ok && e.flightList().items.length === 0 && st.events.some((x) => x.key === 'flight.deleted'), N + 'deleting is written in the log');
    ok(!JSON.stringify(e.snapshot()).includes('"steps"'), N + 'a recording is not in the state that is sent around');
    e.stop();
    const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    ok(!/flight/i.test(src('core/api.js')) && !/flight/i.test(src('core/mcp.js')) && !/flight/i.test(src('core/agentview.js')), N + 'the local API and the agent tools have no way to a recording');
  }
};
