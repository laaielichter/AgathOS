'use strict';
// AgathOS - restore points: a copy of a project folder at one moment, to go back to when an agent made a mess of it.
//
// A person makes one (or lets AgathOS make one when an agent starts working in the folder), looks at what changed since then, and puts
// back all of it or one file. Before anything is put back AgathOS makes a restore point of how it is now, so putting back can be undone
// too. Files that were added since stay where they are: AgathOS never deletes a file in your folder.
//
// The copies are in data/restore/, on this computer, readable by you only. Files are stored under the hash of their contents, so a file
// that did not change is kept once, however many points hold it, and a damaged copy is noticed before it is put back. Folders that a tool
// can make again (node_modules, .git and the like) are left out. AI programs have no way in: this is for a person in the window.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const U = require('./util');

const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', 'venv', '.venv', '__pycache__', '.next', '.cache', '.gradle', 'target', '$RECYCLE.BIN', 'System Volume Information']);
const LIMITS = { files: 20000, bytes: 2 * 1024 ** 3, file: 200 * 1024 ** 2, points: 10, settle: 3000 };
const ID = /^[a-f0-9]{16}$/;
const HASH = /^[a-f0-9]{64}$/;
const FOLD = U.IS_WIN || U.IS_MAC;
const key = (p) => (FOLD ? p.toLowerCase() : p);
const same = (a, b) => key(path.resolve(a)) === key(path.resolve(b));
const isBelow = (p, dir) => { const r = path.relative(key(dir), key(p)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

class RestorePoints {
  constructor({ dir, now = Date.now, limits = {}, home = U.HOME } = {}) {
    this.dir = dir;
    this.now = now;
    this.home = home;
    this.limits = { ...LIMITS, ...limits };
    this.pin = '';               // the point that is being put back: it is not thinned out meanwhile
    this.busy = null;            // { what, done }: one job at a time
    this.cache = null;
  }

  pointFile(id) { return path.join(this.dir, 'points', `${id}.json`); }
  objectFile(hash) { return path.join(this.dir, 'objects', hash.slice(0, 2), hash); }

  // Why a folder cannot be used: 'gone', 'wide' (a whole disk, the home folder, or AgathOS itself in it), or ''.
  refuse(folder) {
    const p = path.resolve(String(folder || ''));
    const st = U.statSafe(p);
    if (!folder || !path.isAbsolute(String(folder)) || !st || !st.isDirectory()) return 'gone';
    if (path.dirname(p) === p || same(p, this.home) || isBelow(this.home, p) || same(p, this.dir) || isBelow(this.dir, p) || isBelow(p, this.dir)) return 'wide';
    return '';
  }

  async exclusive(what, fn) {
    if (this.busy) return { ok: false, error: 'busy' };
    this.busy = { what, done: 0 };
    try { return await fn(); } catch (e) { return { ok: false, error: e && e.code === 'ENOSPC' ? 'space' : 'failed' }; } finally { this.busy = null; }
  }

  async scan(folder) {
    const at = Date.now();
    const job = U.walkSteps(folder, { maxDepth: 40, maxFiles: this.limits.files + 1, skipDirs: SKIP });
    const names = await U.runCooperative(job);
    const out = [];
    let bytes = 0;
    const big = [];
    for (const [i, f] of names.entries()) {
      if (i % 200 === 199) await new Promise((r) => setImmediate(r));
      const st = U.statSafe(f);
      if (!st || !st.isFile()) continue;
      const rel = path.relative(folder, f).split(path.sep).join('/');
      if (st.size > this.limits.file) { big.push(rel); continue; }
      bytes += st.size;
      out.push({ rel, full: f, size: st.size, mtime: Math.round(st.mtimeMs), ctime: Math.round(st.ctimeMs), mode: st.mode & 0o777 });
    }
    return { at, files: out, bytes, big, over: names.length > this.limits.files || bytes > this.limits.bytes };
  }

  // May a file be taken for the same without reading it? Only with the same size and times, and when those times were already in the past
  // when the point looked (`seen`): a clock can stand still for a moment, on some disks two seconds, and then a change does not show in them.
  // The time of the last write can be set back by a program, the time of the last change of any kind (ctime) cannot in an ordinary way.
  untouched(f, [, size, mtime, , , ctime], seen) {
    return f.size === size && f.mtime === mtime && f.ctime === ctime && Math.max(mtime, ctime) < (seen || 0) - this.limits.settle;
  }

  // Read a file once: its hash, and (to) a copy.
  async hashOf(file, to) {
    const h = crypto.createHash('sha256');
    const tap = async function* (src) { for await (const c of src) { h.update(c); yield c; } };
    if (to) await pipeline(fs.createReadStream(file), tap, fs.createWriteStream(to, { mode: 0o600, flags: 'wx' }));
    else for await (const c of fs.createReadStream(file)) h.update(c);
    return h.digest('hex');
  }

  // ---------- make ----------
  // why: 'user', 'session' (an agent started) or 'before' (made before putting something back).
  create(folder, why = 'user') { return this.exclusive('make', () => this.make(folder, why)); }

  async make(folder, why) {
    const no = this.refuse(folder);
    if (no) return { ok: false, error: no };
    const root = path.resolve(folder);
    const s = await this.scan(root);
    if (s.over) return { ok: false, error: 'big' };
    try { const d = await fs.promises.statfs(path.dirname(this.dir)); if (d.bavail * d.bsize < s.bytes * 1.2 + 100 * 1024 ** 2) return { ok: false, error: 'space' }; } catch (_) { /* the system does not say how much is free */ }
    fs.mkdirSync(path.join(this.dir, 'points'), { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.join(this.dir, 'objects'), { recursive: true, mode: 0o700 });
    // A file that is untouched since the last point is not read again.
    const last = this.list().find((p) => same(p.folder, root));
    const prev = last ? this.read(last.id) : { files: [] };
    const known = new Map(prev.files.map((f) => [f[0], f]));
    const files = [];
    const missed = [...s.big];
    for (const f of s.files) {
      this.busy.done++;
      const k = known.get(f.rel);
      if (k && this.untouched(f, k, prev.seen) && U.exists(this.objectFile(k[3]))) { files.push([f.rel, f.size, f.mtime, k[3], f.mode, f.ctime]); continue; }
      const tmp = path.join(this.dir, 'objects', `tmp-${crypto.randomBytes(8).toString('hex')}`);
      try {
        const hash = await this.hashOf(f.full, tmp);
        const obj = this.objectFile(hash);
        if (U.exists(obj)) fs.unlinkSync(tmp);
        else { fs.mkdirSync(path.dirname(obj), { recursive: true, mode: 0o700 }); fs.renameSync(tmp, obj); }
        files.push([f.rel, f.size, f.mtime, hash, f.mode, f.ctime]);
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch (_) { /* not made */ }
        if (e && e.code === 'ENOSPC') { this.sweep(); throw e; }
        missed.push(f.rel);                                     // locked, or gone while we looked: it is said, not hidden
      }
    }
    const p = { v: 1, id: crypto.randomBytes(8).toString('hex'), folder: root, at: this.now(), seen: s.at, why, bytes: s.bytes, missed: missed.slice(0, 500), nMissed: missed.length, files };
    const tmp = this.pointFile(p.id) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(p), { mode: 0o600 });
    fs.renameSync(tmp, this.pointFile(p.id));
    this.cache = null;
    this.thin(root, p.id);
    return { ok: true, id: p.id, n: files.length, missed: missed.length, bytes: s.bytes };
  }

  // Too many points of one folder: the ones AgathOS made by itself go first, then the oldest.
  thin(folder, keep) {
    const mine = this.list().filter((p) => same(p.folder, folder) && p.id !== keep && p.id !== this.pin);
    const order = [...mine.filter((p) => p.why !== 'user').reverse(), ...mine.filter((p) => p.why === 'user').reverse()];
    let extra = mine.length + 1 - this.limits.points;
    for (const p of order) { if (extra-- <= 0) break; try { fs.unlinkSync(this.pointFile(p.id)); } catch (_) { /* gone */ } }
    this.cache = null;
    this.sweep();
  }

  // Copies that no point needs any more.
  sweep() {
    const used = new Set();
    for (const p of this.list()) for (const f of this.read(p.id).files) used.add(f[3]);
    const base = path.join(this.dir, 'objects');
    let names = [];
    try { names = fs.readdirSync(base); } catch (_) { return; }
    for (const n of names) {
      const d = path.join(base, n);
      if (/^tmp-/.test(n)) { try { fs.unlinkSync(d); } catch (_) { /* in use */ } continue; }
      let objs = [];
      try { objs = fs.readdirSync(d); } catch (_) { continue; }
      for (const o of objs) if (!used.has(o)) { try { fs.unlinkSync(path.join(d, o)); } catch (_) { /* in use */ } }
    }
  }

  // ---------- look ----------
  read(id) {
    const none = { files: [] };
    if (!ID.test(String(id))) return none;
    try {
      const p = JSON.parse(fs.readFileSync(this.pointFile(id), 'utf8'));
      if (p.v !== 1 || p.id !== id || typeof p.folder !== 'string' || !Array.isArray(p.files)) return none;
      // A name that leads out of the folder is never used, whoever wrote it in the file.
      p.files = p.files.filter((f) => Array.isArray(f) && typeof f[0] === 'string' && f[0] && !path.isAbsolute(f[0]) && !/^[A-Za-z]:|\\|\0/.test(f[0]) && !f[0].split('/').includes('..') && HASH.test(f[3]));
      return p;
    } catch (_) { return none; }
  }

  list() {
    if (this.cache) return this.cache;
    let names = [];
    try { names = fs.readdirSync(path.join(this.dir, 'points')); } catch (_) { return []; }
    const out = [];
    for (const n of names) {
      const p = /\.json$/.test(n) ? this.read(n.slice(0, -5)) : {};
      if (p.id) out.push({ id: p.id, folder: p.folder, at: p.at, why: p.why, bytes: p.bytes, n: p.files.length, missed: p.nMissed || 0 });
    }
    return (this.cache = out.sort((a, b) => b.at - a.at));
  }

  // What changed since the point: { changed, gone, added }, names only.
  async compare(id) {
    const p = this.read(id);
    if (!p.id) return { ok: false, error: 'gone' };
    if (this.refuse(p.folder)) return { ok: true, id, folder: p.folder, at: p.at, missing: true, changed: [], gone: p.files.map((f) => f[0]), added: [], missed: p.missed || [] };
    const s = await this.scan(p.folder);
    const now = new Map(s.files.map((f) => [key(f.rel), f]));
    const changed = [];
    const gone = [];
    for (const was of p.files) {
      const [rel, size, , hash] = was;
      const f = now.get(key(rel));
      now.delete(key(rel));
      if (!f) { if (!s.big.includes(rel)) gone.push(rel); else changed.push(rel); continue; }
      if (f.size !== size) { changed.push(rel); continue; }
      if (this.untouched(f, was, p.seen)) continue;
      try { if (await this.hashOf(f.full) !== hash) changed.push(rel); } catch (_) { changed.push(rel); }
    }
    return { ok: true, id, folder: p.folder, at: p.at, changed, gone, added: [...now.values()].map((f) => f.rel), missed: p.missed || [] };
  }

  // ---------- put back ----------
  // names: only these files, or everything that changed or is gone.
  restore(id, names) { return this.exclusive('restore', () => this.putBack(id, names)); }

  async putBack(id, names) {
    const p = this.read(id);
    if (!p.id) return { ok: false, error: 'gone' };
    if (!U.exists(p.folder)) fs.mkdirSync(p.folder, { recursive: true });
    const no = this.refuse(p.folder);
    if (no) return { ok: false, error: no };
    const diff = await this.compare(id);
    const want = new Set([...diff.changed, ...diff.gone]);
    const pick = p.files.filter((f) => want.has(f[0]) && (!Array.isArray(names) || names.includes(f[0])));
    if (!pick.length) return { ok: true, n: 0, failed: [] };
    // First a copy of how it is now. Without it nothing is put back.
    this.pin = id;
    let safety;
    try { safety = await this.make(p.folder, 'before'); } finally { this.pin = ''; }
    if (!safety.ok) return safety;
    const saved = new Set(this.read(safety.id).files.map((f) => key(f[0])));
    const gone = new Set(diff.gone);
    const root = fs.realpathSync(p.folder);
    const failed = [];
    let n = 0;
    for (const [rel, , mtime, hash, mode] of pick) {
      this.busy.done++;
      const to = path.join(root, ...rel.split('/'));
      const tmp = `${to}.agathos-${crypto.randomBytes(4).toString('hex')}`;
      try {
        if (!gone.has(rel) && !saved.has(key(rel))) throw new Error('not saved');      // the file of now could not be copied: it is not written over
        // A folder on the way that became a link could lead somewhere else: then this file is left alone.
        fs.mkdirSync(path.dirname(to), { recursive: true });
        const parent = fs.realpathSync(path.dirname(to));
        if (!same(parent, path.dirname(to))) throw new Error('link');
        const st = (() => { try { return fs.lstatSync(to); } catch (_) { return null; } })();
        if (st && !st.isFile()) throw new Error('kind');
        if (await this.hashOf(this.objectFile(hash), tmp) !== hash) throw new Error('damaged');
        try { fs.chmodSync(tmp, mode || 0o644); } catch (_) { /* no rights on this disk */ }
        fs.utimesSync(tmp, new Date(), new Date(mtime));
        fs.renameSync(tmp, to);
        n++;
      } catch (_) {
        try { fs.unlinkSync(tmp); } catch (_e) { /* not made */ }
        failed.push(rel);
      }
    }
    return { ok: failed.length === 0, n, failed, safety: safety.id, error: failed.length ? 'some' : undefined };
  }

  remove(id) {
    if (this.busy || !ID.test(String(id)) || !U.exists(this.pointFile(id))) return false;
    try { fs.unlinkSync(this.pointFile(id)); } catch (_) { return false; }
    this.cache = null;
    this.sweep();
    return true;
  }

  // The best point for a session in this folder: the last one from before it began, otherwise the first one after that.
  near(folder, start) {
    const l = this.list().filter((p) => p.why !== 'before').filter((p) => same(p.folder, folder) || isBelow(folder, p.folder));
    return l.find((p) => p.at <= start + 60000) || l[l.length - 1] || null;
  }
}

module.exports = { RestorePoints, LIMITS, SKIP };
