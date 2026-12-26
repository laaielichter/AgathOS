'use strict';
// AgathOS - work limits: folders that agents must stay out of, and folders they may write in.
//
// The person makes two lists. "Protected": an agent has no business there, not even to read. "Work folders": when there is at least one,
// an agent should write only in these. The deepest folder wins, so a project inside a protected Documents folder can still be a work folder.
//
// What this can do depends on the agent, and that is never hidden: an agent that asks first (the AgathOS plugin) is refused before the
// step; of any other agent AgathOS reads the step afterwards in its log or its command line, so it can warn and freeze, not prevent.
//
// Only text is compared: the path as the agent wrote it, made whole with its working folder. Nothing is opened. A script that builds a
// path while it runs, or a link that points somewhere else, is not seen.
const fs = require('fs');
const os = require('os');
const U = require('./util');

const FOLD = U.IS_WIN || U.IS_MAC;
const WIN_PATH = /^[A-Za-z]:[\\/]|^\\\\/;

// A path made whole, with forward slashes, without "." and "..", in the letters the system compares with. '' when that cannot be done.
function whole(file, cwd, home = U.HOME) {
  let p = String(file || '').trim();
  if (!p || /[\0\n]/.test(p)) return '';
  p = p.replace(/^(?:~(?=$|[\\/])|\$HOME\b|\$\{HOME\}|\$env:USERPROFILE\b|%USERPROFILE%)/i, () => home);
  if (/^[$%]/.test(p)) return '';                                  // another variable: its value is not known
  if (!/^[\\/]/.test(p) && !WIN_PATH.test(p)) {
    if (!cwd) return '';
    p = `${cwd}/${p}`;
  }
  const s = p.replace(/\\/g, '/');
  const m = /^(\/\/|[A-Za-z]:\/|\/)?(.*)$/.exec(s);
  const out = [];
  for (const part of m[2].split('/')) { if (!part || part === '.') continue; if (part === '..') out.pop(); else out.push(part); }
  let r = (m[1] || '/') + out.join('/');
  // Git Bash writes C:\ as /c/.
  if (U.IS_WIN) r = r.replace(/^\/([A-Za-z])(?=\/|$)/, (_x, d) => `${d}:`);
  return FOLD || WIN_PATH.test(p) ? r.toLowerCase() : r;
}

const inside = (file, dir) => file === dir || file.startsWith(dir.endsWith('/') ? dir : dir + '/');

// The two spellings of a folder: as it was chosen, and where it really is (a Mac writes /tmp and /private/tmp).
function spellings(dir) {
  const a = whole(dir);
  let b = '';
  try { b = whole(fs.realpathSync(dir)); } catch (_) { /* not there now */ }
  return b && b !== a ? [a, b] : a ? [a] : [];
}

// ---------- the paths in a command ----------
const SPLIT = /"([^"]*)"|'([^']*)'|(>>?|\|\|?|&&?|;|\n)|([^\s"'<>|&;]+)/g;
// Commands that change what they are given. TREE: they take along everything below it. LAST: only the last name is changed (cp from to).
const TREE = /^(rm|rmdir|rd|del|erase|shred|mv|move|ren|rename|chmod|chown|remove-item|ri|move-item|mi|rename-item|find)$/i;
const CHANGES = /^(rm|rmdir|rd|del|erase|unlink|shred|mv|move|ren|rename|touch|truncate|mkdir|md|chmod|chown|tee|remove-item|ri|move-item|mi|rename-item|set-content|add-content|clear-content|new-item|ni|out-file)$/i;
const CHANGES_LAST = /^(cp|copy|xcopy|robocopy|rsync|ln|install|ditto|copy-item|cpi)$/i;

// [{ path, write }]: the names in a command that look like a path, each made whole. A "cd" moves the folder for what follows.
function pathsIn(command, cwd) {
  const out = [];
  let dir = cwd || '';
  let words = [];
  let redirect = false;
  const flush = () => {
    let i = 0;
    while (i < words.length && (/^(sudo|doas|env|time|nohup|command)$/i.test(words[i]) || /^[A-Za-z_]\w*=/.test(words[i]))) i++;
    const name = String(words[i] || '').split(/[\\/]/).pop().replace(/\.exe$/i, '');
    const args = words.slice(i + 1).filter((w) => !/^-/.test(w) && !/^\/[A-Za-z?]$/.test(w));
    if (/^(cd|pushd|chdir|set-location|sl)$/i.test(name)) {
      const to = args[0] ? whole(args[0], dir) : '';
      if (to) { out.push({ path: to, write: false, cd: true }); dir = to; }
    } else {
      const all = CHANGES.test(name) || (/^sed$/i.test(name) && words.some((w) => /^-[a-z]*i/i.test(w))) || (/^find$/i.test(name) && words.includes('-delete'));
      const last = CHANGES_LAST.test(name);
      args.forEach((w, k) => {
        const looks = /[\\/]/.test(w) || /^(~|\.\.?$|\$HOME|%USERPROFILE%)/i.test(w) || all || (last && k === args.length - 1);
        if (!looks || /^[a-z][a-z0-9+.-]*:\/\//i.test(w)) return;
        const p = whole(w.replace(/^[A-Za-z][\w-]*=(?=[~/\\$.]|[A-Za-z]:)/, ''), dir);
        if (p) out.push({ path: p, write: all || (last && k === args.length - 1), tree: all && TREE.test(name) });
      });
      if (words[i] && /[\\/]/.test(words[i])) { const p = whole(words[i], dir); if (p) out.push({ path: p, write: false }); }
    }
    words = [];
  };
  for (const m of String(command || '').slice(0, 20000).matchAll(SPLIT)) {
    if (m[3]) {
      if (m[3][0] === '>') { redirect = true; continue; }
      flush();
      redirect = false;
      continue;
    }
    const w = m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[4];
    if (redirect) { redirect = false; if (/^&?\d$|^\/dev\/|^nul$/i.test(w)) continue; const p = whole(w, dir); if (p) out.push({ path: p, write: true }); continue; }
    words.push(w);
    if (out.length > 300) break;
  }
  flush();
  return out;
}

// Where every agent may write whatever the lists say: places for temporary files, and the agent's own settings (those have their own check).
function always(home = U.HOME) {
  const t = [os.tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders', '/dev'].flatMap((d) => (d === os.tmpdir() ? spellings(d) : [whole(d)]));
  return { dirs: [...new Set(t.filter(Boolean))], own: new RegExp(`^${whole(home).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\.[a-z]`, 'i') };
}

class Limits {
  // get(): { protect: [folders], work: [folders] }
  constructor(get) { this.get = get; this.sig = ''; this.list = []; this.free = null; }

  entries() {
    const g = this.get();
    const sig = JSON.stringify([g.protect, g.work]);
    if (sig !== this.sig) {
      this.sig = sig;
      this.list = [...(g.protect || []).map((d) => ['protect', d]), ...(g.work || []).map((d) => ['work', d])].flatMap(([kind, d]) => spellings(d).map((p) => ({ kind, dir: d, p })))
        .sort((a, b) => b.p.length - a.p.length);          // the deepest folder first
      this.free = always();
    }
    return this.list;
  }

  on() { return this.entries().length > 0; }

  // One path: null (fine), or { kind: 'protect' | 'outside', dir, path, write }.
  judge(path, write, tree) {
    const list = this.entries();
    const hit = list.find((e) => inside(path, e.p));
    // A person who protects the whole home folder does not mean the own settings of an agent (~/.claude): those have a check of their own.
    if (hit && hit.kind === 'protect' && this.free.own.test(path) && !this.free.own.test(hit.p + '/')) return null;
    if (hit) return hit.kind === 'protect' ? { kind: 'protect', dir: hit.dir, path, write } : null;
    // A command that deletes or moves a folder takes along what is protected in it.
    if (write && tree) { const under = list.find((e) => e.kind === 'protect' && inside(e.p, path)); if (under) return { kind: 'protect', dir: under.dir, path, write }; }
    if (!write || !list.some((e) => e.kind === 'work')) return null;
    if (this.free.dirs.some((d) => inside(path, d)) || this.free.own.test(path)) return null;
    return { kind: 'outside', dir: '', path, write };
  }

  // One step of an agent: { shell, command, files, write, cwd }. The most serious finding, or null.
  step({ shell, command, files, write, cwd }) {
    if (!this.on()) return null;
    const list = shell ? pathsIn(command, cwd) : (files || []).map((f) => ({ path: whole(f, cwd), write: !!write })).filter((x) => x.path);
    let worst = null;
    const weight = (v) => (v.kind === 'protect' ? 2 : 0) + (v.write ? 1 : 0);
    for (const x of list) { const v = this.judge(x.path, x.write, x.tree); if (v && (!worst || weight(v) > weight(worst))) worst = v; }
    return worst;
  }
}

module.exports = { Limits, whole, pathsIn, inside };
