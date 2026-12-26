'use strict';
// AgathOS - how fast and how big the flight recorder is, with made-up agents and steps:  node test/bench-flight.js [agents,agents] [steps,steps]
// Every row is a run of its own: steps from the logs and changed files on a real disk, spread over the agents. "lost" are steps that are
// in no count at the end; it must be 0. Numbers of your own computer, nothing is sent anywhere.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const list = (s, d) => (s ? s.split(',').map(Number).filter((n) => n > 0) : d);
if (process.argv[2] !== '--one') {
  console.log(`${os.type()} ${os.arch()}, ${os.cpus().length} cores, Node ${process.versions.node}`);
  console.log('agents     steps   total ms   us/step  round p50/p95/p99 ms   memory +MB   disk KB   list ms   open ms   lost');
  for (const [a, n] of process.argv[2] ? list(process.argv[2]).flatMap((x) => list(process.argv[3], [10000]).map((y) => [x, y]))
    : [[1, 10000], [5, 10000], [10, 10000], [25, 10000], [50, 10000], [100, 10000], [10, 1000], [10, 100000], [10, 1000000]]) {
    const r = spawnSync(process.execPath, ['--expose-gc', __filename, '--one', String(a), String(n)], { encoding: 'utf8' });
    process.stdout.write(r.stdout || r.stderr);
  }
} else {
  const { FlightRecorder } = require('../core/flight');
  const agents = Number(process.argv[3]); const total = Number(process.argv[4]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agathos-bench-'));
  const proj = path.join(dir, 'p');
  fs.mkdirSync(proj);
  const real = [];
  for (let i = 0; i < 200; i++) { const f = path.join(proj, `f${i}.js`); fs.writeFileSync(f, 'x'); real.push(f); }
  let clock = Date.now();
  const rec = new FlightRecorder({ dir: path.join(dir, 'flights'), roots: () => [proj], now: () => clock });
  const S = Array.from({ length: agents }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), agentId: 'claude-code', file: '/x', task: 'Made-up task', cwd: proj, firstTs: clock }));
  const KINDS = ['READ_FILE', 'WRITE_FILE', 'EXEC_SHELL', 'TEST_RUN'];
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  (async () => {
    global.gc();
    const before = process.memoryUsage().heapUsed;
    const rounds = [];
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < total;) {
      const r0 = process.hrtime.bigint();
      for (let k = 0; k < 500 && i < total; k++, i++) {
        clock += 20;
        const action = KINDS[i % 4]; const shell = i % 4 > 1;
        rec.step(S[i % agents], { ts: clock, tool: shell ? 'Bash' : 'Edit', action, shell, detail: shell ? 'npm test' : '', files: action === 'WRITE_FILE' ? [real[i % 200]] : [], edit: true });
        if (i % 10 === 0) rec.fileSeen(real[(i * 7) % 200], 'change', false);
      }
      await rec.tick();
      rounds.push(Number(process.hrtime.bigint() - r0) / 1e6);
    }
    rec.flush();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    global.gc();
    const mem = (process.memoryUsage().heapUsed - before) / 1048576;
    const kb = fs.readdirSync(rec.dir).reduce((n, f) => n + fs.statSync(path.join(rec.dir, f)).size, 0) / 1024;
    let t = process.hrtime.bigint(); const l = rec.list(); const lms = Number(process.hrtime.bigint() - t) / 1e6;
    t = process.hrtime.bigint(); rec.view(S[0].id); const vms = Number(process.hrtime.bigint() - t) / 1e6;
    rounds.sort((a, b) => a - b);
    const lost = total - l.reduce((n, x) => n + x.nSteps, 0);
    const c = (v, w, d = 1) => (typeof v === 'number' ? v.toFixed(d) : v).padStart(w);
    console.log(c(agents, 6, 0) + c(total, 10, 0) + c(ms, 11, 0) + c(ms * 1000 / total, 10) + c(`${q(rounds, 0.5).toFixed(1)}/${q(rounds, 0.95).toFixed(1)}/${q(rounds, 0.99).toFixed(1)}`, 23) + c(mem, 13) + c(kb, 10, 0) + c(lms, 10) + c(vms, 10) + c(lost, 7, 0));
    fs.rmSync(dir, { recursive: true, force: true });
  })();
}
