'use strict';
// AgathOS - the flight recorder: what an agent did in a session, to look back at afterwards.
//
// Two sources are put next to each other and never mixed up:
//   the agent's own log (its transcript)     what the agent says it did
//   what AgathOS saw itself                  programs that started, files that changed on the disk
// A file that is in both is confirmed. A file that changed on the disk while the agent worked but that its log does not name is shown
// as such: often a command did it, but it can also be the person or another program, and the window says so.
//
// Little is kept, on purpose: the task (keys masked, cut short), the kind of each step, the name of the program or the file, and the
// result of tests. Never the contents of a file, never a full command, never what the agent wrote. Warnings and decisions are not copied:
// they stay in the event log and are put next to the steps when a person looks. No key of an AI program gives access to a recording.
//
// One file per session in data/flights/: the first line is the summary (for the list), the second line the rest. When a session ends,
// the hash of its file goes into the event log, so a change made outside AgathOS shows.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const C = require('./catalog');
const T = require('./textscan');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const QUIET_END = 30 * MIN;      // a session without a new step for this long has ended
const FILE_WINDOW = 15 * MIN;    // a file that changes this long after the last step is no longer put down to the session
const EARLY = 5 * 1000;          // and so is one that changed this long before its first line in the log
const HOLD = 60 * 1000;          // a file that belongs to no session yet waits this long: the log of a new session may be read a moment later
const SAVE_EVERY = 15 * 1000;
const MERGE = 15 * 1000;         // a program start this close to the same step in the log is that step
const RUN_GAP = 5 * MIN;         // the same kind of step within this time is one line with a count
const LIMITS = { steps: 1500, files: 2000, tests: 200, flights: 500, queue: 20000, gaps: 50 };
const LOW = new Set(['READ_FILE', 'ENUMERATE', 'EXEC_SHELL', 'TEST_RUN', 'WRITE_FILE', 'NET_FETCH', 'READ_UNTRUSTED']);
const ID = /^[a-f0-9]{12}$/;

// Steps a person (or AgathOS itself) took about an agent. Everything else that is not calm is a warning.
const DECISIONS = new Set(['pause.frozen', 'pause.autoFrozen', 'pause.partial', 'pause.resumed', 'pause.resumeFailed', 'pause.killed', 'pause.killFailed', 'pause.all', 'pause.allResumed', 'agent.approved',
  'fw.blocked', 'fw.blockedShared', 'fw.unblocked', 'fw.lockdown', 'fw.lockdownOff']);
// Events without an agent that touch every agent that was working.
const FOR_ALL = new Set(['pause.all', 'pause.allResumed', 'fw.lockdown', 'fw.lockdownOff']);
const PERSON = new Set(['user', 'tray', 'hotkey']);
const byWho = (by) => (PERSON.has(by) ? 'you' : by === 'api' ? 'key' : by === 'auto' || by === 'massDelete' || by === 'limit' ? 'app' : '');

const FOLD = U.IS_WIN || U.IS_MAC;   // these systems see "A.txt" and "a.txt" as one file
const slash = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
const keyOf = (p) => (FOLD ? slash(p).toLowerCase() : slash(p));

// The part of a path below a folder, with forward slashes, or null when it is not below it. Whole folder names are compared.
function below(file, dir) {
  if (!dir) return null;
  const f = slash(file);
  const d = slash(dir);
  if (!keyOf(f).startsWith(keyOf(d) + '/')) return null;
  return f.slice(d.length + 1);
}

// The name of the program in a command, with its first word for tools that need one ("git commit", "npm test"). Nothing else of the
// command is kept: an address, a password or a file name may be in it.
const TWO_WORDS = /^(git|npm|pnpm|yarn|bun|cargo|go|dotnet|docker|pip|pip3|uv|gh|make|gradle|mvn|kubectl|terraform|brew|apt|winget)$/i;
function programOf(cmd) {
  let s = String(cmd || '').trim();
  for (let i = 0; i < 6; i++) {
    const next = s.replace(/^(?:cd|pushd)\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*/, '')
      .replace(/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+/, '').replace(/^(?:sudo|env|time|nohup|npx)\s+(?!-)/, '').replace(/^&\s*/, '');
    if (next === s) break;
    s = next;
  }
  const m = /^(?:"([^"]+)"|'([^']+)'|(\S+))\s*(\S*)/.exec(s);
  if (!m) return '';
  const name = String(m[1] || m[2] || m[3]).split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, '');
  if (!/^[A-Za-z0-9@._+-]{1,40}$/.test(name)) return '';
  return TWO_WORDS.test(name) && /^[a-z][a-z0-9:-]{0,20}$/.test(m[4]) ? `${name} ${m[4]}` : name;
}

function hostOf(text) {
  try { return new URL(String(text)).hostname.slice(0, 80); } catch (_) { return ''; }
}

// The last commit of the Git project a folder is in, read from the files of Git itself (no program is started). null: no Git project.
function gitOf(dir) {
  let cur = dir;
  for (let i = 0; cur && i < 30; i++) {
    const dot = path.join(cur, '.git');
    const st = U.statSafe(dot);
    if (st) {
      let gd = dot;
      if (st.isFile()) {   // a worktree or a submodule: the file points to the real folder
        const m = /^gitdir:\s*(.+)$/m.exec(U.readText(dot, 4096) || '');
        if (!m) return null;
        gd = path.resolve(cur, m[1].trim());
      }
      const head = (U.readText(path.join(gd, 'HEAD'), 4096) || '').trim();
      const ref = /^ref:\s*(refs\/\S+)$/.exec(head);
      if (!ref) return { commit: /^[a-f0-9]{40,64}$/.test(head) ? head : '', branch: '' };
      const common = (U.readText(path.join(gd, 'commondir'), 4096) || '').trim();
      const base = common ? path.resolve(gd, common) : gd;
      let commit = '';
      for (const b of [gd, base]) {
        const v = (U.readText(path.join(b, ref[1]), 4096) || '').trim();
        if (/^[a-f0-9]{40,64}$/.test(v)) { commit = v; break; }
      }
      if (!commit) {
        for (const line of (U.readText(path.join(base, 'packed-refs'), 4 * 1024 * 1024) || '').split('\n')) {
          const m = /^([a-f0-9]{40,64}) (\S+)$/.exec(line.trim());
          if (m && m[2] === ref[1]) { commit = m[1]; break; }
        }
      }
      return { commit, branch: ref[1].replace(/^refs\/heads\//, '').slice(0, 120) };
    }
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
  return null;
}

const readHeadLine = (file) => {
  const buf = U.readHead(file, 16 * 1024);
  if (!buf) return null;
  const i = buf.indexOf(10);
  if (i < 0) return null;
  try { return JSON.parse(buf.subarray(0, i).toString('utf8')); } catch (_) { return null; }
};

class FlightRecorder {
  // state: what must outlive a restart ({ all: ts, ids: { id: ts } }: recordings a person deleted stay deleted).
  // running(agentId): is a program of this agent running. onEnd({ flight, files, hash }): a session ended and its file is written.
  constructor({ dir, state = {}, enabled = () => true, days = () => 14, roots = () => [], running = () => false, onEnd = null, now = Date.now } = {}) {
    this.dir = dir;
    this.state = state;
    if (!Number.isFinite(state.all)) state.all = 0;
    if (!state.ids || typeof state.ids !== 'object' || Array.isArray(state.ids)) state.ids = {};
    this.enabled = enabled;
    this.days = days;
    this.roots = roots;
    this.running = running;
    this.onEnd = onEnd;
    this.now = now;
    this.open = new Map();      // id -> the whole recording, for sessions that are going on
    this.index = new Map();     // id -> the summary, for every recording
    this.queue = new Map();     // path -> { file, first, at }: files that changed since the last round
    this.overflow = 0;
    this.offSince = 0;          // the scanner is switched off since then
    this.lastPurge = 0;
    this.watchSince = now();
    this.load();
  }

  file(id) { return path.join(this.dir, `${id}.jsonl`); }

  load() {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch (_) { return; }
    for (const n of names) {
      const id = n.replace(/\.jsonl$/, '');
      if (!/\.jsonl$/.test(n) || !ID.test(id)) continue;
      const s = readHeadLine(this.file(id));
      if (s && s.v === 1 && s.id === id && Number.isFinite(s.start) && Number.isFinite(s.last)) this.index.set(id, s);
    }
    this.purge();
    // A session that was going on when AgathOS stopped: the next rounds go on with it, or close it.
    for (const s of [...this.index.values()]) if (!s.end) this.get(s.id);
  }

  // Old recordings go, and the oldest when there are too many.
  purge() {
    this.lastPurge = this.now();
    const cut = this.now() - Math.max(1, this.days()) * DAY;
    const list = [...this.index.values()].sort((a, b) => b.last - a.last);
    list.forEach((s, i) => { if ((s.last < cut || i >= LIMITS.flights) && !this.open.has(s.id)) this.drop(s.id); });
    for (const [id, ts] of Object.entries(this.state.ids)) if (ts < this.now() - 60 * DAY) delete this.state.ids[id];
  }

  drop(id) {
    this.open.delete(id);
    this.index.delete(id);
    try { fs.unlinkSync(this.file(id)); } catch (_) { /* not there */ }
  }

  // ---------- one recording ----------
  // The recording of a session, read back from the disk when it goes on after a restart, or a new one.
  get(id, make) {
    let f = this.open.get(id);
    if (f) return f;
    if (this.index.has(id)) {
      f = this.read(id);
      if (f) {
        // AgathOS was not running (or the session was closed) between the last save and now.
        if (f.savedAt && f.savedAt < this.watchSince) this.gap(f, f.savedAt, this.watchSince);
        this.open.set(id, f);
        return f;
      }
    }
    f = make && make();
    if (!f) return null;
    this.open.set(id, f);
    this.index.set(id, this.summary(f));
    return f;
  }

  read(id) {
    if (!ID.test(String(id))) return null;
    let txt;
    try { txt = fs.readFileSync(this.file(id), 'utf8'); } catch (_) { return null; }
    try {
      const [a, b] = txt.split('\n');
      const f = { ...JSON.parse(a), ...JSON.parse(b) };
      if (f.v !== 1 || f.id !== id || !Array.isArray(f.steps) || !f.files || typeof f.files !== 'object') return null;
      return f;
    } catch (_) { return null; }
  }

  blank(id, kind, agentId, start) {
    return { v: 1, id, kind, agentId, task: '', cwd: '', start, last: start, end: 0, why: '', savedAt: 0, partial: false, watched: false, shared: false,
      git: null, log: '', counts: {}, programs: 0, dropped: 0, nf: 0, filesMore: 0, temp: 0, gaps: [], tests: [], steps: [], files: {}, read: {} };
  }

  gap(f, from, to) {
    if (!(to - from > MIN)) return;
    const g = f.gaps[f.gaps.length - 1];
    if (g && from <= g[1] + 1000) g[1] = Math.max(g[1], to); else f.gaps.push([from, to]);
    if (f.gaps.length > LIMITS.gaps) f.gaps.shift();
  }

  forgotten(id, ts) { return ts <= Math.max(this.state.all, this.state.ids[id] || 0); }

  // ---------- from the agent's log ----------
  // s: the session of transcripts.js. A helper agent has a log of its own; its steps belong to the session that started it.
  sessionFlight(s, ts) {
    const parent = s.parentFile || '';
    const id = parent ? U.sha256(parent).slice(0, 12) : s.id;
    if (this.forgotten(id, ts)) return null;
    const f = this.get(id, () => {
      const x = this.blank(id, 'log', s.agentId, Math.min(ts, s.firstTs || ts));
      x.log = parent || s.file || '';
      x.partial = !!s.tail;
      // Before AgathOS was started nobody looked at the disk.
      this.gap(x, x.start, this.watchSince);
      return x;
    });
    if (!f) return null;
    if (!f.cwd && s.cwd) this.place(f, s.cwd);
    if (!f.task && s.task && !parent) f.task = T.redact(s.task).replace(/\s+/g, ' ').trim().slice(0, 200);
    return f;
  }

  // The folder a session works in, whether AgathOS watches it, and the state of Git at that moment.
  place(f, cwd) {
    f.cwd = String(cwd).slice(0, 1000);
    f.real = '';
    try { const r = fs.realpathSync(f.cwd); if (keyOf(r) !== keyOf(f.cwd)) f.real = r; } catch (_) { /* the folder is not here (any more) */ }
    f.watched = this.roots().some((r) => [f.cwd, f.real].some((d) => d && (keyOf(d) === keyOf(r) || below(d, r) !== null)));
    try { f.git = gitOf(f.cwd); } catch (_) { f.git = null; }
  }

  // One step of the log: { ts, tool, action, detail, files }. files: what an edit tool wrote.
  step(s, x) {
    if (!this.enabled() || !s || !x || !C.ACTIONS[x.action]) return;
    const f = this.sessionFlight(s, x.ts);
    if (!f) return;
    if (x.ts <= (this.resumeAt(f, s.id))) return;      // already recorded before a restart
    if (f.end && x.ts > f.end) { f.end = 0; f.why = ''; }
    if (!f.work || x.ts - f.last > QUIET_END) f.work = x.ts;      // working time starts again after half an hour of rest
    f.counts[x.action] = (f.counts[x.action] || 0) + 1;
    const files = (x.files || []).filter(Boolean).slice(0, 200).map((p) => this.nameOf(f, p));
    let what = files.length === 1 ? files[0] : '';
    if (!what && x.shell) what = programOf(x.detail);
    if (!what && x.action === 'READ_UNTRUSTED') what = hostOf(x.detail);
    if (!what && x.action === 'READ_SENSITIVE' && !x.shell && x.detail) what = this.nameOf(f, x.detail);
    this.addStep(f, x.ts, x.action, what, 'log');
    for (const n of files) this.addFile(f, n, x.ts, 'log', x.edit ? 'edit' : '');
    f.last = Math.max(f.last, x.ts);
    this.mark(f, s.id, x.ts);
  }

  // Where reading stopped before a restart. Only counts for logs that were read before this program started.
  resumeAt(f, sid) {
    if (!f.resume) Object.defineProperty(f, 'resume', { value: { ...f.read }, enumerable: false });
    return f.resume[sid] || 0;
  }

  mark(f, sid, ts) {
    this.resumeAt(f, sid);
    f.read[sid] = Math.max(f.read[sid] || 0, ts);
    f.dirty = true;
  }

  // A test run got its result.
  test(s, t) {
    if (!this.enabled() || !s || !t) return;
    const f = this.sessionFlight(s, t.ts);
    if (!f || f.tests.some((x) => x.ts === t.ts)) return;
    f.tests.push({ ts: t.ts, w: programOf(t.cmd), ok: !t.failed });
    if (f.tests.length > LIMITS.tests) f.tests.shift();
    f.dirty = true;
  }

  nameOf(f, file) {
    const p = String(file);
    for (const d of [f.cwd, f.real]) { const r = below(p, d); if (r !== null) return r.slice(0, 300); }
    return slash(/^([A-Za-z]:|[\\/~])/.test(p) ? U.shortPath(p) : p.replace(/^\.[\\/]/, '')).slice(0, 300);
  }

  // Steps of the same kind close together are one line with a count. n: times in the log, s: times seen by AgathOS.
  addStep(f, ts, a, w, from) {
    const list = f.steps;
    if (from === 'seen') {
      for (let i = list.length - 1; i >= 0 && i > list.length - 40; i--) {
        const x = list[i];
        if (x.a === a && x.s < x.n && ts >= x.t - MERGE && ts <= x.e + MERGE) { x.s++; return true; }
      }
      if (f.kind === 'log') return false;       // a program below a command (a test worker, a compiler) is no step of its own
    }
    const last = list[list.length - 1];
    const n = from === 'log' ? 1 : 0;
    if (last && last.a === a && last.w === w && ts - last.e < RUN_GAP && ts >= last.t) { last.n += n; last.s += 1 - n; last.e = Math.max(last.e, ts); return true; }
    list.push({ t: ts, e: ts, a, n, s: 1 - n, w });
    if (list.length > LIMITS.steps + 250) {
      // Too long: the oldest ordinary steps make room. They stay in the counts.
      let cut = list.length - LIMITS.steps;
      f.steps = list.filter((x) => { if (cut > 0 && LOW.has(x.a)) { cut--; f.dropped += Math.max(x.n, x.s); return false; } return true; });
      if (f.steps.length > LIMITS.steps + 200) { for (const x of f.steps.splice(0, f.steps.length - LIMITS.steps)) f.dropped += Math.max(x.n, x.s); }
    }
    return true;
  }

  // l: times in the log, s: what happened on the disk (added, changed, gone).
  addFile(f, name, ts, from, op) {
    const k = keyOf(name);
    let r = Object.prototype.hasOwnProperty.call(f.files, k) ? f.files[k] : null;
    if (!r) {
      if (k === '__proto__' || f.nf >= LIMITS.files) { f.filesMore++; return; }
      f.nf++;
      r = f.files[k] = { p: name, l: 0, s: '', t: ts, e: ts };
    }
    r.t = Math.min(r.t, ts);
    r.e = Math.max(r.e, ts);
    if (from === 'log') {
      if (op === 'edit' && !r.l && r.s !== 'added') r.d = 1;      // an edit needs a file that was there: it cannot be a new one
      r.l++;
      return;
    }
    if (op === 'gone' && r.s === 'added' && !r.l) { delete f.files[k]; f.nf--; f.temp++; return; }
    if (op === 'added' && r.d) op = 'changed';                    // editors save by putting a new file in the place of the old one
    r.s = op === 'changed' && r.s === 'added' ? 'added' : op === 'added' && (r.s === 'changed' || r.s === 'gone') ? 'changed' : op;
  }

  // ---------- what AgathOS saw itself ----------
  // A file changed in a watched folder. Only the name is kept, until the next round; nothing is read.
  fileSeen(file, type, gone) {
    if (!this.enabled()) return;
    const k = keyOf(file);
    const q = this.queue.get(k);
    const now = this.now();
    if (q) { q.at = now; return; }
    if (this.queue.size >= LIMITS.queue) { this.overflow++; return; }
    this.queue.set(k, { file, first: gone ? 'gone' : type === 'rename' ? 'added' : 'changed', at: now });
  }

  // A program that an agent started. root: the program of the agent itself (for agents without a log).
  programSeen({ agentId, rootPid, started, action, detail, ts, hasLog }) {
    if (!this.enabled() || !agentId || !C.ACTIONS[action]) return;
    const when = ts || this.now();
    if (hasLog) {
      const live = [...this.open.values()].filter((f) => f.kind === 'log' && f.agentId === agentId && !f.end);
      if (live.length === 1) { live[0].programs++; live[0].dirty = true; }
      for (const f of live) if (this.addStepIfKnown(f, when, action)) { f.dirty = true; return; }
      // The log is read a moment later than the program list: keep it for the next round.
      this.waiting = (this.waiting || []).filter((x) => when - x.ts < 60000).slice(-500);
      this.waiting.push({ agentId, ts: when, action });
      return;
    }
    const id = U.sha256(`${agentId}|${rootPid}|${started || 0}`).slice(0, 12);
    if (this.forgotten(id, when)) return;
    const f = this.get(id, () => { const x = this.blank(id, 'proc', agentId, Math.min(when, started || when)); this.gap(x, x.start, this.watchSince); return x; });
    if (f.end && when > f.end) { f.end = 0; f.why = ''; }
    f.counts[action] = (f.counts[action] || 0) + 1;
    f.programs++;
    if (!f.work || when - f.last > QUIET_END) f.work = when;
    this.addStep(f, when, action, programOf(detail), 'seen');
    f.last = Math.max(f.last, when);
    f.dirty = true;
  }

  addStepIfKnown(f, ts, action) { return this.addStep(f, ts, action, '', 'seen'); }

  // The last program of an agent stopped. The session is closed in the next round, after its log was read to the end.
  agentGone(agentId) {
    const ts = this.now();
    for (const f of this.open.values()) if (f.agentId === agentId && !f.end) f.stopAt = ts;
  }

  // The live scanner was switched off or on: in between nobody looked.
  watching(on) {
    if (!on) { if (!this.offSince) this.offSince = this.now(); return; }
    if (!this.offSince) return;
    for (const f of this.open.values()) if (!f.end) { this.gap(f, this.offSince, this.now()); f.dirty = true; }
    this.offSince = 0;
  }

  // The recorder itself was switched. What happens while it is off is not recorded later either.
  switched(on) {
    this.queue.clear();
    if (on) { this.state.all = Math.max(this.state.all, this.now()); this.watchSince = this.now(); return; }
    // Off: what was going on is saved and closed, so that switching it on again starts with the time in between as a gap.
    this.flush();
    for (const f of [...this.open.values()]) if (!f.dirty) this.open.delete(f.id);
  }

  // ---------- each round, right after the logs were read ----------
  async tick() {
    const now = this.now();
    if (now - this.lastPurge > 60 * MIN) this.purge();
    if (!this.enabled()) { this.queue.clear(); return; }
    for (const w of (this.waiting || []).splice(0)) {
      for (const f of this.open.values()) if (f.kind === 'log' && f.agentId === w.agentId && this.addStepIfKnown(f, w.ts, w.action)) { f.dirty = true; break; }
    }
    await this.files();
    for (const f of [...this.open.values()]) {
      if (!f.end && f.stopAt) { f.end = Math.max(f.last, f.stopAt); f.why = 'stopped'; f.dirty = true; }
      else if (!f.end && now - f.last > QUIET_END) { f.end = f.last; f.why = 'quiet'; f.dirty = true; }
      f.stopAt = 0;
      if (f.end) { if (f.dirty) this.close(f); if (!f.dirty) this.open.delete(f.id); } else if (f.dirty && now - (f.savedAt || 0) > SAVE_EVERY) this.save(f);
    }
  }

  // Which sessions a changed file belongs to: the ones that work in its folder and did something shortly before.
  async files() {
    const list = [...this.queue.values()];
    this.queue.clear();
    const lost = this.overflow;
    this.overflow = 0;
    if (lost) for (const f of this.open.values()) if (!f.end) f.filesMore += lost;
    if (!list.length) return;
    const live = [...this.open.values()].filter((f) => f.kind === 'log' && f.cwd && !f.end);
    const now = this.now();
    const hold = (q) => { if (now - q.at < HOLD && this.queue.size < LIMITS.queue && !this.queue.has(keyOf(q.file))) this.queue.set(keyOf(q.file), q); };
    if (!live.length) { list.forEach(hold); return; }
    let n = 0;
    for (const q of list) {
      const hits = [];
      for (const f of live) {
        if (q.at < f.start - EARLY || q.at > f.last + FILE_WINDOW) continue;
        const name = below(q.file, f.cwd) || (f.real ? below(q.file, f.real) : null);
        if (name) hits.push([f, name.slice(0, 300)]);
      }
      if (!hits.length) { hold(q); continue; }
      let st = null;
      try { st = await fs.promises.stat(q.file); } catch (_) { st = null; }
      if (st && !st.isFile()) continue;              // a folder changes when something in it does
      if (++n % 200 === 0) await new Promise((r) => setImmediate(r));
      for (const [f, name] of hits) {
        if (hits.length > 1) f.shared = true;
        f.dirty = true;
        if (st) this.addFile(f, name, q.at, 'seen', q.first === 'gone' ? 'changed' : q.first);
        else if (q.first === 'added' && !Object.prototype.hasOwnProperty.call(f.files, keyOf(name))) f.temp++;   // came and went
        else this.addFile(f, name, q.at, 'seen', 'gone');
      }
    }
  }

  // ---------- on the disk ----------
  summary(f) {
    return { v: 1, id: f.id, kind: f.kind, agentId: f.agentId, task: f.task, cwd: f.cwd, start: f.start, last: f.last, end: f.end, why: f.why, savedAt: f.savedAt,
      nFiles: f.nf + f.filesMore, nTests: f.tests.length, nFailed: f.tests.filter((t) => !t.ok).length, nSteps: Object.values(f.counts).reduce((a, b) => a + b, 0), counts: { ...f.counts }, work: f.work || 0 };
  }

  save(f) {
    f.savedAt = this.now();
    const head = this.summary(f);
    const { v, id, kind, agentId, task, cwd, start, last, end, why, savedAt, dirty, stopAt, nFiles, nTests, nFailed, nSteps, counts, work, ...rest } = f;
    const txt = `${JSON.stringify(head)}\n${JSON.stringify(rest)}\n`;
    try {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(this.file(f.id) + '.tmp', txt, { mode: 0o600 });
      fs.renameSync(this.file(f.id) + '.tmp', this.file(f.id));
    } catch (_) { return ''; }                        // disk full or locked: the next round tries again
    f.dirty = false;
    this.index.set(f.id, head);
    return U.sha256(txt);
  }

  close(f) {
    const hash = this.save(f);
    if (hash && this.onEnd) this.onEnd({ flight: f, files: f.nf + f.filesMore, hash });
  }

  flush() { for (const f of this.open.values()) if (f.dirty) this.save(f); }

  // ---------- for the window ----------
  list(events = []) {
    for (const f of this.open.values()) this.index.set(f.id, this.summary(f));
    return [...this.index.values()].sort((a, b) => b.last - a.last).map((s) => {
      const near = around(s, events);
      return { ...s, path: s.cwd, cwd: U.shortPath(s.cwd), live: this.open.has(s.id) && !s.end, warnings: near.filter((e) => !e.decision).length, decisions: near.filter((e) => e.decision).length };
    });
  }

  view(id, events = []) {
    const f = this.open.get(id) || (this.index.has(id) ? this.read(id) : null);
    if (!f) return null;
    // The seal: the hash that was written in the event log when the session ended.
    let sealed = null;
    if (!this.open.has(id) && f.end) {
      const e = [...events].reverse().find((x) => x.key === 'flight.saved' && x.target && x.target.id === id);
      if (e) { try { sealed = U.sha256(fs.readFileSync(this.file(id), 'utf8')) === e.target.hash; } catch (_) { sealed = false; } }
    }
    const files = Object.values(f.files).map((r) => ({ path: r.p, op: r.s || 'changed', src: r.l && r.s ? 'both' : r.l ? 'log' : 'seen', n: r.l, first: r.t, last: r.e }))
      .sort((a, b) => a.path.localeCompare(b.path));
    return {
      ...this.summary(f), path: f.cwd, cwd: U.shortPath(f.cwd), live: this.open.has(id) && !f.end, sealed, partial: f.partial, watched: f.watched, shared: f.shared,
      twin: [...this.index.values()].some((o) => o.id !== id && o.agentId === f.agentId && o.start < (f.end || Infinity) && (o.end || Infinity) > f.start),
      gaps: f.gaps.filter((g) => !f.end || g[0] < f.end), dropped: f.dropped,
      filesMore: f.filesMore, temp: f.temp, programs: f.programs, git: f.git, log: f.log, counts: f.counts, tests: f.tests, files,
      steps: f.steps.map((x) => ({ ts: x.t, end: x.e, action: x.a, what: x.w, n: Math.max(x.n, x.s), src: x.n && x.s >= x.n ? 'both' : x.n ? 'log' : 'seen' })),
      events: around(this.summary(f), events),
    };
  }

  remove(id) {
    if (!ID.test(String(id)) || !this.index.has(id)) return false;
    this.state.ids[id] = this.now();
    this.drop(id);
    return true;
  }

  clear() {
    const n = this.index.size;
    this.state.all = this.now();
    this.state.ids = {};
    for (const id of [...this.index.keys()]) this.drop(id);
    return n;
  }
}

// The warnings and decisions about this agent during the session, from the event log.
function around(s, events) {
  const to = (s.end || Infinity) + 2 * MIN;
  const out = [];
  for (const e of events) {
    if (e.ts < s.start || e.ts > to) continue;
    const decision = DECISIONS.has(e.key);
    if (e.agentId ? e.agentId !== s.agentId : !FOR_ALL.has(e.key)) continue;
    if (!decision && (!e.sev || e.sev === 'calm')) continue;
    out.push({ ts: e.ts, key: e.key, params: e.params || {}, sev: e.sev, decision, by: decision ? (e.key === 'agent.approved' ? 'you' : byWho(e.params && e.params.by)) : '' });
  }
  return out.slice(-300);
}

module.exports = { FlightRecorder, programOf, gitOf, below, LIMITS, DECISIONS };
