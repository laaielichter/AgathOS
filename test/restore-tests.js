'use strict';
// AgathOS - tests of the restore points (core/restore.js). Called by run-tests.js. Works on folders of its own in the temp folder.
const fs = require('fs');
const path = require('path');
const { RestorePoints } = require('../core/restore');
const { Store } = require('../core/store');
const { Engine } = require('../core/engine');

module.exports = async ({ ok, tmp }) => {
  const N = 'restore points: ';
  const base = path.join(tmp, 'rp'); const proj = path.join(base, 'home', 'proj');
  const put = (rel, text, dir = proj) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const get = (rel) => { try { return fs.readFileSync(path.join(proj, rel), 'utf8'); } catch (_) { return null; } };
  let clock = Date.parse('2026-12-01T10:00:00Z');
  const mk = (name, limits) => new RestorePoints({ dir: path.join(base, name), now: () => (clock += 60000), home: path.join(base, 'home'), limits });
  const objects = (r) => { let n = 0; try { for (const d of fs.readdirSync(path.join(r.dir, 'objects'))) n += /^tmp-/.test(d) ? 1 : fs.readdirSync(path.join(r.dir, 'objects', d)).length; } catch (_) { /* none */ } return n; };

  put('a.txt', 'one'); put('src/b.js', 'two'); put('src/copy.js', 'two'); put('.env', 'KEY=1'); put('node_modules/x/i.js', 'x'); put('.git/HEAD', 'ref'); put('with space/ü.txt', 'three');
  const bin = Buffer.from([0, 255, 10, 13, 0, 128]); fs.writeFileSync(path.join(proj, 'pic.bin'), bin);
  const r = mk('one');
  const p1 = await r.create(proj);
  ok(p1.ok && p1.n === 6 && p1.missed === 0 && objects(r) === 5, N + 'a point holds the files of the project, equal files once, without node_modules and .git', JSON.stringify([p1, objects(r)]));
  if (process.platform !== 'win32') ok((fs.statSync(r.pointFile(p1.id)).mode & 0o077) === 0 && (fs.statSync(path.join(r.dir, 'objects')).mode & 0o077) === 0, N + 'other users of this computer cannot read the copies');
  let d = await r.compare(p1.id);
  ok(d.ok && !d.changed.length && !d.gone.length && !d.added.length, N + 'nothing changed gives an empty list');
  fs.utimesSync(path.join(proj, 'a.txt'), new Date(), new Date(Date.now() + 5000));
  ok(!(await r.compare(p1.id)).changed.length, N + 'a new date alone is no change');

  // an agent makes a mess
  put('a.txt', 'ONE!'); fs.rmSync(path.join(proj, 'src'), { recursive: true }); put('new.txt', 'mine'); fs.writeFileSync(path.join(proj, 'pic.bin'), 'broken');
  d = await r.compare(p1.id);
  ok(d.changed.sort().join() === 'a.txt,pic.bin' && d.gone.sort().join() === 'src/b.js,src/copy.js' && d.added.join() === 'new.txt', N + 'changed, gone and new files are told apart', JSON.stringify(d));
  const one = await r.restore(p1.id, ['src/b.js', '../../evil.txt', 'new.txt']);
  ok(one.ok && one.n === 1 && get('src/b.js') === 'two' && get('src/copy.js') === null && get('a.txt') === 'ONE!' && !fs.existsSync(path.join(base, 'evil.txt')), N + 'one file can be put back, and only a file of the point', JSON.stringify(one));
  const all = await r.restore(p1.id);
  ok(all.ok && all.n === 3 && get('a.txt') === 'one' && get('src/copy.js') === 'two' && fs.readFileSync(path.join(proj, 'pic.bin')).equals(bin), N + 'all of it can be put back, byte for byte', JSON.stringify(all));
  ok(get('new.txt') === 'mine', N + 'a file that was added since is left alone');
  const undo = await r.restore(all.safety, ['a.txt']);
  ok(undo.ok && get('a.txt') === 'ONE!' && r.list().filter((p) => p.why === 'before').length === 3, N + 'putting back can be undone: the state before it is a point too');
  ok(!fs.readdirSync(proj).some((n) => /agathos-/.test(n)) && (await r.restore(p1.id, [])).n === 0, N + 'no half files are left behind');

  // what must not happen
  ok((await r.create(path.join(base, 'home'))).error === 'wide' && (await r.create(path.parse(base).root)).error === 'wide' && (await r.create(base)).error === 'wide' && (await r.create('proj')).error === 'gone' && (await r.create(path.join(base, 'nope'))).error === 'gone', N + 'no whole disk, no home folder, no folder that is not there');
  ok((await mk('two', { files: 3 }).create(proj)).error === 'big' && (await mk('two', { bytes: 5 }).create(proj)).error === 'big' && objects(mk('two')) === 0, N + 'a folder that is too big is refused before anything is copied');
  const small = await mk('three', { file: 4 }).create(proj);
  ok(small.ok && small.missed > 0, N + 'a file that is too big is left out, and that is said', JSON.stringify(small));
  {
    const obj = r.objectFile(r.read(p1.id).files.find((f) => f[0] === 'with space/ü.txt')[3]);
    put('with space/ü.txt', 'changed'); fs.writeFileSync(obj, 'damaged');
    const x = await r.restore(p1.id, ['with space/ü.txt']);
    ok(!x.ok && x.failed.length === 1 && get('with space/ü.txt') === 'changed', N + 'a damaged copy is never put back', JSON.stringify(x));
  }
  {
    const evil = r.read(p1.id); evil.files = [['../out.txt', 1, 1, 'a'.repeat(64), 420], ['/etc/x', 1, 1, 'a'.repeat(64), 420], ['a\\..\\..\\b', 1, 1, 'a'.repeat(64), 420], ['ok.txt', 1, 1, '../../x', 420]];
    fs.writeFileSync(r.pointFile(p1.id), JSON.stringify(evil));
    ok(r.read(p1.id).files.length === 0, N + 'a name in a changed point file cannot lead out of the folder');
    ok(r.read('../../state').files.length === 0 && r.remove('../../state') === false, N + 'only a point can be asked for or deleted');
  }
  if (process.platform !== 'win32') {
    const q = mk('link'); put('deep/x.txt', 'inside'); const p = await q.create(proj);
    const out = path.join(base, 'outside'); fs.mkdirSync(out); fs.rmSync(path.join(proj, 'deep'), { recursive: true }); fs.symlinkSync(out, path.join(proj, 'deep'));
    const x = await q.restore(p.id, ['deep/x.txt']);
    ok(!x.ok && fs.readdirSync(out).length === 0, N + 'a folder that became a link is not followed', JSON.stringify(x));
    fs.unlinkSync(path.join(proj, 'deep'));
  }
  {
    // A change that does not show in the size or the time of writing: right after the point, and by a program that sets the time back.
    const old = new Date(Date.now() - 86400000);
    const twin = async (name, limits, pause) => {
      const q = mk(name, limits); put('twin.txt', 'aaaa'); const file = path.join(proj, 'twin.txt'); fs.utimesSync(file, old, old);
      await new Promise((r) => setTimeout(r, pause));
      const p = await q.create(proj);
      await new Promise((r) => setTimeout(r, pause));
      const calm = !(await q.compare(p.id)).changed.length;
      fs.writeFileSync(file, 'bbbb'); fs.utimesSync(file, old, old);
      const seen = (await q.compare(p.id)).changed.includes('twin.txt');
      const p2 = await q.create(proj);
      const own = q.read(p2.id).files.find((f) => f[0] === 'twin.txt')[3] !== q.read(p.id).files.find((f) => f[0] === 'twin.txt')[3];
      const back = await q.restore(p.id, ['twin.txt']);
      return calm && seen && own && back.n === 1 && fs.readFileSync(file, 'utf8') === 'aaaa';
    };
    ok(await twin('twin1', undefined, 0), N + 'a change right after the point is noticed, also with the same size and time');
    ok(await twin('twin2', { settle: 0 }, 60), N + 'a program that sets the time of a file back does not hide its change');
    fs.unlinkSync(path.join(proj, 'twin.txt'));
  }
  {
    // two jobs at once, and the number of points
    const q = mk('many', { points: 3 });
    const [a, b] = await Promise.all([q.create(proj), q.create(proj)]);
    ok(a.ok && b.error === 'busy' && q.busy === null, N + 'one job at a time');
    put('n.txt', '1'); const auto = await q.create(proj, 'session');
    for (let i = 2; i < 5; i++) { put('n.txt', String(i)); await q.create(proj); }
    const l = q.list();
    ok(l.length === 3 && !l.some((p) => p.id === auto.id) && l[0].at > l[1].at, N + 'the oldest go, and the ones AgathOS made by itself first');
    ok(objects(q) === new Set(l.flatMap((p) => q.read(p.id).files.map((f) => f[3]))).size, N + 'copies that no point needs are cleaned up');
    put('n.txt', 'x'); const old = l[l.length - 1].id; const back = await q.restore(old);
    ok(back.ok && back.n >= 1, N + 'the oldest point can be put back while a new one is made', JSON.stringify(back));
    for (const p of q.list()) q.remove(p.id);
    ok(q.list().length === 0 && objects(q) === 0, N + 'when all points are deleted no copy is left');
    ok(q.near(proj, clock) === null, N + 'without a point there is none for a session');
    const n1 = await q.create(proj); const t = clock; clock += 600000; const n2 = await q.create(proj);
    ok(q.near(path.join(proj, 'src'), t + 1000).id === n1.id && q.near(proj, t - 9999999).id === n1.id && q.near(proj, clock + 1).id === n2.id && q.near(base, clock) === null, N + 'a session gets the last point from before it began');
  }

  // ---------- in the engine ----------
  const st = new Store(path.join(base, 'engine'));
  const e = new Engine(st, { appDir: path.join(__dirname, '..'), onUpdate: () => {}, notify: () => {} });
  st.updateSettings({ work: [proj], roots: [path.join(base, 'home')] });
  ok(st.settings.autoRestore === false && e.restoreList().folders.some((f) => f.path === proj), N + 'engine: by itself is off, and a work folder is offered');
  const s = { id: 'abcabcabcab1', agentId: 'claude-code', cwd: proj, task: 'T', firstTs: Date.now(), file: '/l' };
  e.restoreAuto(s); await new Promise((q) => setTimeout(q, 100));
  ok(e.restore.list().length === 0, N + 'engine: switched off, nothing is made');
  st.updateSettings({ autoRestore: true }); e.restoreAuto(s);
  for (let i = 0; i < 40 && (e.restore.busy || !e.restore.list().length); i++) await new Promise((q) => setTimeout(q, 50));
  e.restoreAuto({ ...s, id: 'abcabcabcab2' }); e.restoreAuto({ ...s, id: 'abcabcabcab3', cwd: path.join(base, 'elsewhere') }); await new Promise((q) => setTimeout(q, 100));
  ok(e.restore.list().length === 1 && e.restore.list()[0].why === 'session' && st.events.some((x) => x.key === 'restore.made'), N + 'engine: switched on, one point when an agent starts, once an hour');
  const id = e.restore.list()[0].id;
  put('a.txt', 'again');
  e.flight.step(s, { ts: Date.now(), tool: 'Read', action: 'READ_FILE', files: [] });
  ok((await e.restoreApply(id)).error === 'agent' && get('a.txt') === 'again', N + 'engine: nothing is put back while an agent works in the folder');
  e.paused.set('claude-code', { pids: [1], at: Date.now() });
  const done = await e.restoreApply(id, ['a.txt']);
  ok(done.ok && get('a.txt') !== 'again' && st.events.some((x) => x.key === 'restore.done'), N + 'engine: when the agent is frozen it is', JSON.stringify(done));
  ok(e.flightView('abcabcabcab1').restore.id === id, N + 'engine: the flight recorder shows the way to the point');
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  ok(!/restore/i.test(src('core/api.js')) && !/restore/i.test(src('core/mcp.js')), N + 'the local API and the agent tools have no way to a restore point');
  e.stop();
};
