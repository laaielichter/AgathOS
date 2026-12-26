'use strict';
// AgathOS - tests of the stop button: it says what really happened. Called by run-tests.js. The programs it stops are its own.
const path = require('path');
const { spawn } = require('child_process');
const pause = require('../core/pause');
const { Store } = require('../core/store');
const { Engine } = require('../core/engine');

module.exports = async ({ ok, tmp }) => {
  const N = 'stop button: ';
  const real = { suspend: pause.suspend, resume: pause.resume, kill: pause.kill };
  const start = () => { const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); c.on('error', () => {}); return c; };
  const make = (name) => {
    const st = new Store(path.join(tmp, name));
    const e = new Engine(st, { appDir: path.join(__dirname, '..'), onUpdate: () => {}, notify: () => {} });
    e.procs.poll = async () => false;                     // the programs here are put in by hand
    return e;
  };
  const put = (e, pids) => {
    const agent = { id: 'claude-code', name: 'Claude Code', root: true };
    pids.forEach((p, i) => { e.procs.procs.set(p, { p, pp: i ? pids[0] : 1, n: process.platform === 'win32' ? 'node.exe' : 'node', c: 'node', e: process.execPath, t: i + 1 }); e.procs.agentOf.set(p, pids[0]); });
    e.procs.roots.set(pids[0], { agent, proc: e.procs.procs.get(pids[0]), flags: [], started: 1 });
  };
  const keys = (e) => e.store.events.map((x) => x.key);
  const kids = [];
  try {
    // ---------- with stand-ins for the system calls: every outcome, on every system ----------
    {
      const e = make('stop1'); const a = start(); const b = start(); kids.push(a, b);
      await new Promise((r) => setTimeout(r, 300));
      ok(pause.alive(a.pid) && !pause.alive(0) && !pause.alive(-1), N + 'a program that runs is alive');
      put(e, [a.pid, b.pid]);
      pause.suspend = async (p) => ({ ok: true, done: [p[0]] });
      const f = await e.freezeAgent('claude-code');
      const pe = e.store.events.find((x) => x.key === 'pause.partial');
      ok(f.ok && f.n === 1 && f.left === 1 && pe && pe.params.n === 1 && pe.params.m === 2, N + 'one of two frozen is not called frozen without a remark', JSON.stringify(f));
      pause.resume = async () => ({ ok: false, done: [] });
      const r = await e.resumeAgent('claude-code');
      ok(!r.ok && r.left === 1 && e.paused.has('claude-code') && keys(e).includes('pause.resumeFailed') && !keys(e).includes('pause.resumed'), N + 'a program that stays frozen is not called resumed, and can be tried again');
      const ra = await e.resumeAll('user');
      ok(!ra.ok && ra.left === 1 && !keys(e).includes('pause.allResumed'), N + 'resume all says it too');
      pause.resume = async (p) => ({ ok: true, done: p });
      pause.kill = async () => ({ ok: true });            // the system says yes, and nothing happens
      const k = await e.killAgent('claude-code');
      ok(!k.ok && k.left === 2 && keys(e).includes('pause.killFailed') && !keys(e).includes('pause.killed'), N + 'a program that survives is not called stopped', JSON.stringify(k));
      pause.kill = async () => { a.kill('SIGKILL'); b.kill('SIGKILL'); return { ok: false }; };
      const k2 = await e.killAgent('claude-code');
      ok(k2.ok && k2.left === 0 && keys(e).includes('pause.killed'), N + 'a program that is gone is called stopped, whatever the system call said', JSON.stringify(k2));
      const fail = e.store.events.find((x) => x.key === 'pause.killFailed');
      ok(fail.params.by === 'user' && fail.sev === 'watch' && require('../core/flight').DECISIONS.has('pause.killFailed'), N + 'the log and the flight recorder know who asked for it');
      e.procs.roots.clear(); e.procs.agentOf.clear();
      ok((await e.killAgent('claude-code')).ok === false, N + 'an agent that does not run cannot be stopped');
      e.stop();
    }
    {
      // a frozen program that ended in the meantime is no failure
      const e = make('stop2'); const a = start(); kids.push(a);
      await new Promise((r) => setTimeout(r, 300));
      put(e, [a.pid]);
      pause.suspend = async (p) => ({ ok: true, done: p }); pause.resume = async () => ({ ok: false, done: [] });
      const f = await e.freezeAgent('claude-code');
      ok(f.ok && f.left === 0 && !keys(e).includes('pause.partial'), N + 'all frozen needs no remark');
      a.kill('SIGKILL'); await pause.stillThere([a.pid]);
      ok((await e.resumeAgent('claude-code')).ok && !e.paused.has('claude-code'), N + 'a program that ended while it was frozen does not count as frozen');
      e.stop();
    }
    // ---------- for real, where the program is made for: Windows and a Mac ----------
    Object.assign(pause, real);
    if (process.platform === 'win32' || process.platform === 'darwin') {
      const e = make('stop3'); const a = start(); kids.push(a);
      await new Promise((r) => setTimeout(r, 500));
      put(e, [a.pid]);
      const f = await e.freezeAgent('claude-code');
      ok(f.ok && f.n === 1 && f.left === 0, N + 'on this system: a program is frozen', JSON.stringify(f));
      const r = await e.resumeAgent('claude-code');
      ok(r.ok && pause.alive(a.pid), N + 'on this system: it is resumed', JSON.stringify(r));
      const k = await e.killAgent('claude-code');
      ok(k.ok && !pause.alive(a.pid), N + 'on this system: it is stopped, and that was checked', JSON.stringify(k));
      e.stop();
    }
  } finally {
    Object.assign(pause, real);
    for (const c of kids) { try { c.kill('SIGKILL'); } catch (_) { /* gone */ } }
  }
};
