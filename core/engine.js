'use strict';
// AgathOS - the engine. Runs all scanners and watchers, feeds the intent engine,
// keeps the event log, and builds the snapshot the window shows.
const os = require('os');
const fs = require('fs');
const path = require('path');
const U = require('./util');
const C = require('./catalog');
const inv = require('./inventory');
const net = require('./network');
const models = require('./models');
const extensions = require('./extensions');
const backup = require('./backup');
const supply = require('./supply');
const { Telemetry } = require('./telemetry');
const power = require('./power');
const pause = require('./pause');
const judge = require('./judge');
const guard = require('./guard');
const { ProcessWatch } = require('./processes');
const { FileWatch } = require('./watchfs');
const { Transcripts } = require('./transcripts');
const { IntentEngine, thresholds } = require('./intent');
const { AGENTS: HOOKED } = require('./hook');
const { classifyTool, isShellTool, forcedPush, commandOf, filesOf, riskOf } = require('./classify');
const remedy = require('./remedy');
const { DownloadGuard } = require('./dlguard');
const { LanScanWatch } = require('./worm');
const links = require('./links');
const boards = require('./boards');
const copies = require('./copies');
const { FlightRecorder } = require('./flight');
const { Limits, whole } = require('./limits');
const passport = require('./passport');
const { RestorePoints } = require('./restore');

// Programs with a hook (hook.js) that holds a step back until AgathOS answered. Any other program that asks may still go on after a "no", so a step of
// it that is seen later is reported all the same.
const HELD_BACK = new Set(['claude-code']);
const CAN_HOOK = new Set(Object.entries(HOOKED).map(([k, a]) => a.id || k));      // these too, when the question comes from their hook
const WATCHERS = ['gate', 'files', 'net', 'keys', 'traps', 'proc'];
const RANK = { calm: 0, watch: 1, alarm: 2 };
const worst = (list) => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'calm');
// Domains that agents normally talk to themselves. A child process calling them is fine too.
const AI_API = new RegExp(`(^|\\.)(${[...C.AI_PROVIDER_HOSTS, 'claude.ai', 'chatgpt.com', 'google.com', 'gstatic.com', 'github.com', 'githubusercontent.com',
  'npmjs.org', 'npmjs.com', 'pypi.org', 'pythonhosted.org', 'microsoft.com', 'visualstudio.com', 'vscode-cdn.net', 'cursor.sh', 'cursor.com',
  'codeium.com', 'windsurf.com', 'sentry.io', 'statsig.com', 'segment.io', 'cloudfront.net', 'windows.net', 'akamaized.net', 'kiro.dev',
  'ampcode.com', 'sourcegraph.com', 'factory.ai', 'augmentcode.com', 'zed.dev', 'trae.ai', 'charm.sh']
  .map((h) => h.replace(/\./g, '\\.')).join('|')})$`, 'i');

// A browser that an agent started is browsing, not taking part in a message board.
const BROWSER_IMAGE = /^(chrome|chromium|msedge|msedgewebview2|firefox|brave|opera|vivaldi|safari|webkit|headless_shell|chrome_crashpad|playwright|electron)(\.exe)?$|helper|renderer|webview/i;

class Engine {
  constructor(store, { appDir, onUpdate, notify }) {
    this.store = store;
    this.appDir = appDir;
    this.onUpdate = onUpdate || (() => {});
    this.notify = notify || (() => {});
    this.inventory = { agents: [], mcp: [], files: [], configs: [], models: [], ports: [], autostarts: [], extensions: [], backups: [], packages: [], links: [], copies: [] };
    this.scanning = null;
    this.lastScan = store.state.lastScan || 0;
    this.paused = new Map();        // agentId -> { pids, at }
    this.pausedAll = false;
    this.domains = new Map();       // agentId -> Map(domain -> ts)
    this.remoteSeen = new Map();    // agentId -> Set(ip)
    this.pidDomains = new Map();    // pid -> [domain]
    this.deletes = new Map();       // agentId -> [ts]
    this.signatures = new Map();    // exe -> signature
    this.guardState = { installed: guard.installed(), enabled: !store.state.guardOff, running: false, sysmon: false, elevated: false, seq: 0 };
    this.timers = [];
    this.jobs = null;               // the repeating checks, each wrapped so it never runs twice at once (see jobList)
    this.runtime = {};              // facts about the program around the engine, set by main.js (does the window draw without the graphics card)
    this.power = { onBattery: false, thermal: 'nominal' };   // from the system: battery and heat decide how fast the repeating checks run
    this.startedAt = Date.now();
    this.updateTimer = null;
    this.blocked = new Map();       // program path -> true (firewall rules we set)
    this.tel = new Telemetry();     // live numbers and log lines for the dashboard (memory only)
    this.liveWatching = false;      // the window shows the live view: look a bit more often
    this.lastNetPoll = 0;
    this.connSeen = new Set();      // connections already shown in the live log
    this.connInit = false;          // the first network poll only learns what is there already
    this._boardFiles = new Map();   // file -> { file, app, kind, hits }: message boards named in instruction files, skills and variable files
    this._boardCache = new Map();   // file -> { sig, res }: the search of a file, kept until the file changes
    this._boardPending = new Map(); // files that changed and wait for one common look
    this._boardTimer = null;
    this._copyGlobal = new Map();   // file -> { sig, res }: the look of Copy Guard at an instruction file in your home folder, kept until the file changes
    this._copyPlaces = [];          // models and agent folders in places where copies leave the PC (the last look)
    this._copyPending = new Map();  // files that changed and wait for one common look
    this._copyTimer = null;

    this.intent = new IntentEngine(store, { onAlert: (a) => this.event(a) });
    this.procs = new ProcessWatch({
      onAction: (a) => { this.intent.addAction(a); this.liveAction(a); this.flightProgram(a); this.maybeJudge(a.agentId); this.changed(); },
      onAgentStart: (info, initial) => this.agentStarted(info, initial),
      onAgentStop: (info) => this.agentStopped(info),
      onAlert: (a) => { this.event(a); if (a.agentId) this.intent.addSignal(a.agentId, { key: a.key, params: a.params, sev: a.sev, points: a.sev === 'alarm' ? 45 : 25 }); },
      onClone: (c) => this.cloneSeen(c),
    });
    this.restore = new RestorePoints({ dir: path.join(store.dir, 'restore') });
    this.restoreSeen = new Set();   // sessions that were looked at for a restore point by itself
    this.limits = new Limits(() => this.store.settings);
    this.edits = new Map();         // file -> { session, agent, ts }: who changed it last, for two agents in one file
    this.workFrom = new Map();      // agent -> since when its working time counts
    this.limitSaid = new Map();     // agent + kind + folder -> when it was reported
    this.limitRefused = [];         // steps that were refused beforehand: the log of the agent names them as well, but they were not done
    this.flight = new FlightRecorder({
      dir: path.join(store.dir, 'flights'), state: store.state.flight,
      enabled: () => this.store.settings.flight !== false,
      days: () => Math.min(this.store.settings.flightDays, this.store.settings.logDays),
      roots: () => this.store.settings.roots,
      onEnd: ({ flight, files, hash }) => this.event({ key: 'flight.saved', sev: 'calm', watcher: 'proc', params: { name: this.agentName(flight.agentId), n: files }, agentId: flight.agentId, target: { type: 'flight', id: flight.id, hash } }, true),
    });
    this.transcripts = new Transcripts({
      startedAt: this.startedAt,
      onStep: (s, x) => { this.flight.step(s, x); if (x.ts >= this.startedAt - 60000) { this.restoreAuto(s); this.editStep(s, x); } if (x.ts >= this.startedAt - 60000) this.limitStep(s.agentId, { tool: x.tool, input: x.input, files: x.files, cwd: s.cwd, action: x.action }); },
      onTest: (s, x) => this.flight.test(s, x),
      onAction: (a) => { this.intent.addAction(a); this.liveAction(a); if (!a.historic) this.maybeJudge(a.agentId); },
    });
    this.worm = new LanScanWatch({ onAlert: (a) => this.wormAlert(a) });
    this.downloads = new DownloadGuard({ onFinding: (f) => this.downloadFinding(f), xray: () => this.store.settings.xrayCheck !== false });
    this.files = new FileWatch({
      threshold: store.settings.massDeleteThreshold,
      onConfigChange: (f) => this.configChanged(f),
      onInstructionChange: (f) => this.instructionChanged(f),
      onLinkFile: (f) => this.linkFileChanged(f),
      onBoardFile: (f) => this.boardFileChanged(f),
      onMassDelete: (d) => this.massDelete(d).catch(() => {}),
      onActivity: (dir, deleted) => this.tel.file(U.shortPath(dir), deleted),
      onFile: (file, type, gone) => this.flight.fileSeen(file, type, gone),
    });
  }

  // ---------- life cycle ----------
  async start() {
    if (U.IS_MAC) await require('./mac').fixPath();
    this.firstRunDefaults();
    U.ps.start();
    this.event({ key: 'app.started', sev: 'calm', watcher: 'proc', params: {} }, true);
    if (!this.store.chainOk) this.event({ key: 'log.tampered', sev: 'alarm', watcher: 'files', params: {} });
    // Whatever goes wrong in the first scan, the watchers must still start.
    try { await this.fullScan('start'); } catch (_) { this.scanning = null; }
    this.applySchedule();
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.files.stop();
    this.downloads.stop();
    this.flight.flush();
    clearTimeout(this._boardTimer);
    clearTimeout(this._copyTimer);
    U.ps.stop();
  }

  firstRunDefaults() {
    const s = this.store.settings;
    if (!s.roots.length) {
      const cands = ['Desktop', 'Documents', 'source/repos', 'repos', 'projects', 'Projects', 'dev', 'Developer', 'code', 'workspace', 'git', 'GitHub', 'Downloads'];
      s.roots = [...new Set(cands.map((c) => path.join(U.HOME, ...c.split('/'))).filter(U.exists))];
    }
    if (!s.modelDirs.length) {
      const cands = ['.ollama/models', '.cache/huggingface/hub', '.lmstudio/models', '.cache/lm-studio/models', 'models', 'Downloads'];
      s.modelDirs = cands.map((c) => path.join(U.HOME, ...c.split('/'))).filter(U.exists);
    }
    this.store.saveState();
  }

  // The repeating checks. Each one never runs twice at the same time: when one round is slow (a busy PC, a hung helper), the next
  // tick is skipped instead of piling up behind it or handling the same events twice. Made once, so a change of speed keeps it so.
  jobList() {
    if (this.jobs) return this.jobs;
    const once = U.exclusive;
    return (this.jobs = {
      proc: once(() => this.pollProcesses()),
      net: once(() => this.pollNetwork()),
      // While the live view is open the network is checked more often, so new connections show up quickly.
      liveNet: once(async () => { if (this.liveWatching && Date.now() - this.lastNetPoll > 4000) await this.pollNetwork(); }),
      // The recorder looks right after the logs were read, so a file that changed can be put next to the step that changed it.
      transcripts: once(async () => { try { this.transcripts.poll(); } finally { await this.flight.tick(); } }),
      minute: once(async () => { await this.workTime(); this.intent.tick(); this.intent.honestyCheck(this.transcripts.recent()); this.changed(); }),
      guard: once(() => this.pollGuard()),
      worm: once(() => this.pollWorm()),
    });
  }

  // How many times slower the repeating checks run: on battery, or when the computer is hot (core/power.js).
  speed() {
    return power.slowdown({ saving: this.store.settings.powerSave !== false, ...this.power });
  }

  // The system says the computer runs on battery or has become hot (or no longer does). Only the timers change.
  setPower(patch = {}) {
    const before = this.speed();
    this.power = { ...this.power, ...patch };
    // Before the first start there are no timers yet, and start() makes them at the right speed.
    if (this.speed() === before || !this.timers.length) return;
    if (this.store.settings.realtime) this.applyTimers(false);
    this.changed();
  }

  // The computer woke from sleep: look at once, instead of after the next wait (a minute or more on a slow setting).
  wake() {
    if (!this.store.settings.realtime || !this.jobs || !this.timers.length) return;
    this.jobs.proc();
    this.jobs.net();
  }

  applySchedule() {
    this.applyTimers(true);
    this.applyWatchers();
  }

  // The timers of the repeating checks. `first`: run each check right away (after a start or a change of settings), not after its first wait.
  applyTimers(first = true) {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    const s = this.store.settings;
    const f = this.speed();
    if (s.realtime) {
      const ms = power.intervals(s.pollSeconds, f);
      const jobs = this.jobList();
      const every = (key) => {
        this.timers.push(setInterval(jobs[key], ms[key]));
        if (first) jobs[key]();
      };
      every('proc');
      every('net');
      every('liveNet');
      every('transcripts');
      every('minute');
      every('guard');
      if (s.wormWatch !== false) every('worm');
    }
    const full = setInterval(() => this.fullScan('schedule').catch(() => {}), Math.max(1, s.fullScanHours) * 3600 * 1000);
    this.timers.push(full);
  }

  // What watches by itself, without a timer: changes in files, new files in Downloads.
  applyWatchers() {
    const s = this.store.settings;
    this.files.threshold = s.massDeleteThreshold;
    this.flight.watching(!!s.realtime);
    if (s.realtime) {
      this.files.start(this.configPaths(), s.roots, this.boardWatch());
      if (s.downloadGuard) this.downloads.start(); else this.downloads.stop();
    } else {
      this.files.stop();
      this.downloads.stop();
    }
  }

  configPaths() {
    const linkFiles = this.store.settings.linkCheck !== false ? links.globalFiles().map((f) => f.path) : [];
    const boardConfigs = this.store.settings.boardCheck !== false ? boards.globalFiles().filter((f) => f.kind === 'config').map((f) => f.path) : [];
    return [...new Set([...C.MCP_CONFIGS.map((c) => U.expand(c.path)), ...this.inventory.configs.map((c) => c.path).filter((p) => !p.startsWith('Environment')), ...linkFiles, ...boardConfigs])];
  }

  // What else is watched for message boards: the instruction files of agents in your home folder, the workspaces of agents, the folders of skills and plugins.
  boardWatch() {
    if (this.store.settings.boardCheck === false && this.store.settings.copyGuard === false) return { files: [], dirs: [] };
    try {
      return {
        files: boards.globalFiles().filter((f) => f.kind === 'instruction').map((f) => f.path),
        dirs: [...boards.instructionDirs().map((d) => d.path), ...C.SKILL_DIRS.map(U.expand).filter(U.exists)],
      };
    } catch (_) { return { files: [], dirs: [] }; }
  }

  // ---------- full scan ----------
  async fullScan(reason = 'user') {
    if (this.scanning) return false;
    const steps = [
      ['gate', async () => {
        this.inventory.agents = await inv.installedAgents();
        const files = await inv.scanFilesAsync(this.store.settings.roots, this.store);   // with a turn for the rest of the program every few milliseconds
        this._files = files;
        this._boardFiles = new Map((files.boardFiles || []).map((f) => [f.file.toLowerCase(), f]));
        this.inventory.mcp = inv.scanMcp(this.store, files.projectMcp);
        this.inventory.configs = [...inv.scanGlobalConfigs(), ...files.configs, ...(await inv.envBaseUrls())];
        try { this._env = this.store.settings.linkCheck !== false ? await inv.envEndpoints() : []; } catch (_) { this._env = []; }
        try { this.inventory.extensions = extensions.scan(); } catch (_) { this.inventory.extensions = []; }
        try { this.inventory.packages = this.store.settings.pkgCheck !== false ? await supply.scan(this.store.settings.roots) : []; } catch (_) { this.inventory.packages = []; }
        try { this.inventory.backups = this.store.settings.backupCheck !== false ? await backup.check(this.store.settings) : []; } catch (_) { this.inventory.backups = []; }
      }],
      ['traps', async () => { this.inventory.files = this._files ? this._files.files : []; }],
      ['keys', async () => { /* secrets are part of the file scan; nothing extra to do */ }],
      ['net', async () => { await this.pollNetwork(true); }],
      ['proc', async () => {
        await this.pollProcesses();
        this.inventory.autostarts = await inv.autostarts();
        for (const a of this.procs.runningAgents()) this.loadSignature(a.proc.e);
      }],
      ['files', async () => {
        this.inventory.models = models.scanModelDirs(this.store.settings.modelDirs, { xray: this.store.settings.xrayCheck !== false });
        await this.scanCopyPlaces();
      }],
    ];
    this.scanning = { reason, watcher: steps[0][0], done: 0, total: steps.length };
    try {
      this.tel.note('scan', 'live.scanStart', { reason });
      this.changed(true);
      for (const [w, fn] of steps) {
        this.scanning.watcher = w;
        this.changed(true);
        const t0 = Date.now();
        try { await fn(); } catch (_) {}
        // Each phase stays visible for at least a moment so the ring can show it.
        const wait = 450 - (Date.now() - t0);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        this.scanning.done++;
      }
      this.refreshLinks();
      this.refreshCopies(true);
      this.diffInventory(reason);
      this.lastScan = Date.now();
      this.store.state.lastScan = this.lastScan;
      this.store.saveState();
    } catch (_) {
      // A mistake in one step must not end the scanning for good: "scanning" is cleared below in every case.
    } finally {
      this.scanning = null;
    }
    if (this.store.settings.realtime) this.files.start(this.configPaths(), this.store.settings.roots, this.boardWatch());
    this.event({ key: 'scan.done', sev: 'calm', watcher: 'gate', params: this.counts() }, true);
    this.changed(true);
    if (reason !== 'fix') this.autoFix();
    return true;
  }

  counts() {
    const i = this.inventory;
    const own = (i.links || []).filter((l) => !l.dupOf);
    const issues = [...i.mcp, ...i.files, ...i.configs, ...i.models, ...i.ports, ...i.autostarts, ...(i.extensions || []), ...(i.backups || []), ...(i.packages || []), ...own, ...(i.copies || [])].filter((x) => x.state !== 'calm').length;
    const all = i.links || [];
    return { agents: i.agents.length, mcp: i.mcp.length, files: i.files.length, models: i.models.length, links: all.filter((l) => l.kind !== 'board').length,
      boards: all.filter((l) => l.kind === 'board').length, copies: (i.copies || []).length, issues };
  }

  // ---------- AI links ----------
  // Where does each program send its prompts? Built from the settings files, the variables, the MCP list, the open ports and the programs that started programs.
  // The list also holds the message boards (kind 'board'): they follow the same rules (approve, report when new or moved), with their own switch.
  refreshLinks() {
    const linkOn = this.store.settings.linkCheck !== false;
    this.inventory.links = [];
    if (linkOn) {
      try {
        this.inventory.links = links.scan({ store: this.store, mcp: this.inventory.mcp, ports: this.inventory.ports, installed: this.inventory.agents,
          files: this._files ? this._files.linkFiles || [] : [], env: this._env || [], chains: this.chainList() });
      } catch (_) { this.inventory.links = []; }
      this.absorbBaseUrl();
    }
    this.inventory.links = this.inventory.links.concat(this.boardList());
  }

  // ---------- message boards ----------
  // Where could an agent read orders or leave what it knows? Chat channels, webhooks, public pages, open channels, networks of agents.
  boardList() {
    if (this.store.settings.boardCheck === false) return [];
    try { return boards.scan({ store: this.store, hits: this.boardHits(), mcp: this.inventory.mcp, live: this.liveBoardList() }); } catch (_) { return []; }
  }

  // All files that were searched: the scan of the project folders and skills, the files of the agents in your home folder, the settings files.
  boardHits() {
    const out = [];
    const seen = new Set();
    const add = (res) => {
      if (!res || !res.hits || !res.hits.length) return;
      const k = String(res.file).toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(res); }
    };
    for (const f of this._boardFiles.values()) add(f);
    for (const g of boards.globalFiles()) add(this.boardHitsOf(g.path, g.kind, g.app));
    const f = this._files || {};
    for (const x of f.linkFiles || []) add(this.boardHitsOf(x.path, boards.kindOf(x.path), x.app));
    for (const x of f.projectMcp || []) add(this.boardHitsOf(x.path, 'config', x.app));
    return out;
  }

  // The search of one file; the answer is kept as long as the file is the same (same size, same time).
  boardHitsOf(file, kind, app) {
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    if (!st.isFile() || st.size > 4 * 1024 * 1024) return null;
    const key = String(file).toLowerCase();
    const sig = `${st.mtimeMs}:${st.size}:${kind}`;
    const c = this._boardCache.get(key);
    if (c && c.sig === sig) return c.res;
    const res = boards.fileHits(file, kind, app);
    if (this._boardCache.size > 3000) this._boardCache.clear();
    this._boardCache.set(key, { sig, res });
    return res;
  }

  // A program that was seen connecting to a board (Guard's name lookups), kept for 30 days.
  liveBoardList() {
    const cut = Date.now() - 30 * 86400000;
    return Object.values(this.store.state.boardLive || {}).filter((l) => l && l.last >= cut).sort((a, b) => b.last - a.last).slice(0, 50)
      .map((l) => ({ bid: l.bid, name: l.name, type: l.type, open: !!l.open, host: l.host, agentName: l.agentName }));
  }

  noteLiveBoard(agent, host, b) {
    if (this.store.settings.boardCheck === false || !agent || !b) return;
    const live = this.store.state.boardLive;
    const k = `${agent.id}>${b.id}`;
    const now = Date.now();
    if (live[k]) { live[k].last = now; live[k].n++; return; }
    live[k] = { agent: agent.id, agentName: agent.name, host: String(host).slice(0, 120), bid: b.id, name: b.name, type: b.type, open: !!b.open, first: now, last: now, n: 1 };
    const keys = Object.keys(live);
    if (keys.length > 60) delete live[keys.sort((x, y) => live[x].last - live[y].last)[0]];
    this.store.saveState();
    this.refreshLinks();
    const e = this.inventory.links.find((x) => x.kind === 'board' && x.via === 'live' && x.bid === b.id);
    if (!e || e.state === 'calm') { this.changed(); return; }
    const params = { agent: agent.name, host: String(host).slice(0, 120), name: b.name };
    this.event({ key: 'board.live', sev: e.state, watcher: 'net', params, agentId: agent.id, target: { type: 'link', id: e.id } });
    this.intent.addSignal(agent.id, { key: 'board.live', params, sev: e.state, points: e.state === 'alarm' ? 35 : 15 });
    this.store.state.seen[`link:${e.id}`] = e.hash;
  }

  // A file that agents read was created or changed. Several changes at once (a plugin that was installed) get one common look.
  boardFileChanged(file) {
    this.copyFileChanged(file);
    if (this.store.settings.boardCheck === false || !file) return;
    this._boardPending.set(String(file).toLowerCase(), String(file));
    if (this._boardPending.size > 400) this._boardPending.delete(this._boardPending.keys().next().value);
    clearTimeout(this._boardTimer);
    this._boardTimer = setTimeout(() => this.boardFlush(), 900);
  }

  boardFlush() {
    clearTimeout(this._boardTimer);
    this._boardTimer = null;
    const items = [...this._boardPending.values()];
    this._boardPending.clear();
    if (this.store.settings.boardCheck === false || !items.length) return;
    const skillDirs = C.SKILL_DIRS.map(U.expand).map((d) => d.toLowerCase());
    for (const file of items) {
      const key = file.toLowerCase();
      if (!U.exists(file)) { this._boardFiles.delete(key); this._boardCache.delete(key); continue; }
      const inSkill = skillDirs.some((d) => key.startsWith(d + path.sep) || key.startsWith(d + '/'));
      const res = this.boardHitsOf(file, boards.kindOf(file, inSkill), undefined);
      if (res) this._boardFiles.set(key, res); else this._boardFiles.delete(key);
    }
    this.refreshLinksWithEvents();
  }

  // ---------- Copy Guard ----------
  // Is anything making copies of AI? Orders to copy in the files agents read, the same long text turning up in more and more folders,
  // models and agent folders in places where copies leave the PC, and agents that start copies of themselves.
  copyOn() { return this.store.settings.copyGuard !== false; }

  // The instruction files in your home folder (the project folders come with the scan): looked at once and kept until the file changes.
  copyGlobals() {
    const out = [];
    try {
      for (const g of boards.globalFiles()) {
        if (g.kind !== 'instruction') continue;
        const r = this.copyHitsOf(g.path, 'instruction', g.app);
        if (r) out.push(r);
      }
    } catch (_) { /* no files in the home folder to look at */ }
    return out;
  }

  copyHitsOf(file, kind, app) {
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    if (!st.isFile() || st.size > 4 * 1024 * 1024) return null;
    const key = String(file).toLowerCase();
    const sig = `${st.mtimeMs}:${st.size}:${kind}`;
    const c = this._copyGlobal.get(key);
    if (c && c.sig === sig) return c.res;
    const text = U.readText(file, 4 * 1024 * 1024);
    const res = text ? copies.fileHits(file, text, { kind, app }) : null;
    if (this._copyGlobal.size > 3000) this._copyGlobal.clear();
    this._copyGlobal.set(key, { sig, res });
    return res;
  }

  // Everything Copy Guard has read: the project folders and skills (from the scan) and the files in your home folder.
  copyFiles() {
    const out = [];
    const seen = new Set();
    for (const f of (this._files && this._files.copyFiles) || []) { seen.add(String(f.file).toLowerCase()); out.push(f); }
    for (const f of this.copyGlobals()) if (!seen.has(String(f.file).toLowerCase())) out.push(f);
    return out;
  }

  // Models and agent folders in the places where copies leave the PC (cloud folders, web server folders, public folders, external drives).
  async scanCopyPlaces() {
    this._copyPlaces = [];
    if (!this.copyOn()) return;
    try {
      const watched = this.inventory.models.filter((m) => m && m.size > 0).map((m) => ({ path: m.path, size: m.size, name: m.name || path.basename(m.path) }));
      this._copyPlaces = await copies.scanPlaces({ watched });
    } catch (_) { this._copyPlaces = []; }
  }

  // The list of Copy Guard. A full look (full = true) also writes down how many places hold each long text, for the next look.
  refreshCopies(full = false) {
    if (!this.copyOn()) {
      this.inventory.copies = [];
      if (full) this.store.state.copyBase = { at: 0, n: {} };
      return;
    }
    try {
      const files = this.copyFiles();
      this.inventory.copies = copies.scan({ store: this.store, files, places: this._copyPlaces, clones: this.store.state.cloneLog });
      if (full) { this.store.state.copyBase = copies.nextBase(this.store, files, this.inventory.copies); this.store.saveState(); }
    } catch (_) { this.inventory.copies = []; }
  }

  // Copy Guard was switched on or off in Settings: off clears the list at once, on makes a full look.
  copySwitched() {
    clearTimeout(this._copyTimer);
    this._copyTimer = null;
    this._copyPending.clear();
    if (!this.copyOn()) {
      this._copyPlaces = [];
      this.refreshCopies(true);
      this.changed(true);
      return;
    }
    this.fullScan('user').catch(() => {});
  }

  // The event for a new or changed entry of the list.
  copyEvent(c, how) {
    return { key: `copy.${how}.${c.ctype}`, sev: c.state, watcher: c.watcher, params: { name: c.name, app: c.app || '', n: c.n || 0, folders: c.folders || 0, where: c.where || '' }, target: { type: 'copy', id: c.id } };
  }

  // A file that agents read was created or changed. Several changes at once (a plugin that was installed) get one common look.
  copyFileChanged(file) {
    if (!file || !this.copyOn()) return;
    this._copyPending.set(String(file).toLowerCase(), String(file));
    if (this._copyPending.size > 400) this._copyPending.delete(this._copyPending.keys().next().value);
    clearTimeout(this._copyTimer);
    this._copyTimer = setTimeout(() => this.copyFlush(), 900);
  }

  copyFlush() {
    clearTimeout(this._copyTimer);
    this._copyTimer = null;
    const items = [...this._copyPending.values()];
    this._copyPending.clear();
    if (!this.copyOn() || !items.length) return;
    const skillDirs = C.SKILL_DIRS.map(U.expand).map((d) => d.toLowerCase());
    if (!this._files) this._files = { files: [], configs: [], projectMcp: [], linkFiles: [] };
    const list = this._files.copyFiles || (this._files.copyFiles = []);
    for (const file of items) {
      const key = file.toLowerCase();
      const at = list.findIndex((f) => String(f.file).toLowerCase() === key);
      if (at >= 0) list.splice(at, 1);
      this._copyGlobal.delete(key);
      if (!U.exists(file)) continue;
      const inSkill = skillDirs.some((d) => key.startsWith(d + path.sep) || key.startsWith(d + '/'));
      const kind = boards.kindOf(file, inSkill);
      if (kind === 'code' || kind === 'config') continue;
      const text = U.readText(file, 4 * 1024 * 1024);
      let h = null;
      try { h = text ? copies.fileHits(file, text, { kind: inSkill ? 'skill' : 'instruction', app: boards.appOf(file, inv.projectName(file)) }) : null; } catch (_) { h = null; }
      if (h) list.push(h);
    }
    this.refreshCopiesWithEvents();
  }

  refreshCopiesWithEvents() {
    const before = new Map((this.inventory.copies || []).map((c) => [c.id, c.hash]));
    this.refreshCopies();
    for (const c of this.inventory.copies) {
      if (c.ctype === 'clone' || before.get(c.id) === c.hash) continue;
      this.store.state.seen[`copy:${c.id}`] = c.hash;
      if (c.state === 'calm') continue;
      this.event(this.copyEvent(c, before.has(c.id) ? 'changed' : 'added'));
    }
    this.changed();
  }

  // The process watch saw an agent start a copy of itself. One is a note in the list; three within two minutes are attention, eight an alarm.
  cloneSeen(c) {
    if (!this.copyOn() || !c) return;
    const r = copies.noteClone(this.store.state.cloneLog, c);
    this.store.state.cloneLog = r.log;
    this.store.saveState();
    this.refreshCopies();
    if (r.changed) {
      const params = { agent: c.agentName, n: r.entry.n, s: r.entry.seconds };
      this.event({ key: 'copy.burst', sev: r.changed, watcher: 'proc', params, agentId: c.agentId, pid: c.pid, target: { type: 'copy', id: r.entry.id } });
      this.intent.addSignal(c.agentId, { key: 'copy.burst', params, sev: r.changed, points: r.changed === 'alarm' ? 45 : 25 });
      const a = { agentId: c.agentId, rootPid: c.parentPid, pid: c.pid, action: 'SELF_COPY', source: 'process', detail: `${c.agentName} x${r.entry.n}`, sensitive: false, ts: c.ts };
      this.intent.addAction(a);
      this.liveAction(a);
      this.maybeJudge(c.agentId);
    }
    this.changed();
  }

  // The older "settings send traffic to ..." finding is now part of AI links, where you can also approve an address.
  // It is dropped when the link list shows the same address, so nothing is counted twice.
  absorbBaseUrl() {
    const eps = this.inventory.links.filter((l) => l.kind === 'endpoint');
    if (!eps.length) return;
    const covered = (c, r) => {
      const host = String(r.params && r.params.host || '').toLowerCase();
      if (String(c.path).startsWith('Environment')) return eps.some((l) => l.via === 'env' && l.key === (r.params && r.params.v));
      return eps.some((l) => l.host === host && String(l.file).toLowerCase() === String(c.path).toLowerCase());
    };
    this.inventory.configs = this.inventory.configs.map((c) => {
      if (!c.reasons.some((r) => r.key === 'config.baseUrl' && covered(c, r))) return c;
      const reasons = c.reasons.filter((r) => !(r.key === 'config.baseUrl' && covered(c, r)));
      return reasons.length ? { ...c, reasons, state: reasons.some((r) => r.sev === 'alarm') ? 'alarm' : 'watch' } : null;
    }).filter(Boolean);
  }

  chainList() {
    const cut = Date.now() - 30 * 86400000;
    return Object.values(this.store.state.chains || {}).filter((c) => c && c.last >= cut).sort((a, b) => b.last - a.last).slice(0, 50);
  }

  // A program that talks to an AI started another one (Claude Code starting Codex, say): written down, and shown until you say it is fine.
  noteChain(from, to, initial) {
    if (this.store.settings.linkCheck === false || from === to) return;
    const chains = this.store.state.chains;
    const k = `${from}>${to}`;
    const now = Date.now();
    if (chains[k]) { chains[k].last = now; chains[k].n++; return; }
    chains[k] = { from, to, first: now, last: now, n: 1 };
    const keys = Object.keys(chains);
    if (keys.length > 60) delete chains[keys.sort((a, b) => chains[a].last - chains[b].last)[0]];
    this.store.saveState();
    this.refreshLinks();
    const l = this.inventory.links.find((x) => x.id === links.idOf('agent', from, to));
    if (initial || !l || l.state === 'calm') { this.changed(); return; }
    const params = { from: this.agentName(from), to: this.agentName(to) };
    this.event({ key: 'link.agentChain', sev: 'watch', watcher: 'gate', params, agentId: from, target: { type: 'link', id: l.id } });
    this.intent.addSignal(from, { key: 'link.agentChain', params, sev: 'watch', points: 15 });
    this.store.state.seen[`link:${l.id}`] = l.hash;
  }

  // The settings of a program or a project changed: look at the addresses again and report what is new or moved.
  refreshLinksWithEvents() {
    if (this.store.settings.linkCheck === false && this.store.settings.boardCheck === false) return;
    const before = new Map(this.inventory.links.map((l) => [l.id, l.hash]));
    this.refreshLinks();
    for (const l of this.inventory.links) {
      if (l.dupOf || before.get(l.id) === l.hash) continue;
      this.store.state.seen[`link:${l.id}`] = l.hash;
      if (l.state === 'calm') continue;
      this.event(this.linkEvent(l, before.has(l.id) ? 'moved' : 'added'));
    }
    this.changed();
  }

  // The event for a new or changed entry of the list: an address or a message board.
  linkEvent(l, how) {
    const board = l.kind === 'board';
    return { key: `${board ? 'board' : 'link'}.${how}`, sev: l.state, watcher: l.watcher || 'keys', params: board ? { app: l.app, label: l.label, host: l.host, name: l.name } : { app: l.app, label: l.label, host: l.host },
      target: { type: 'link', id: l.id } };
  }

  // A file in a project folder that can hold an address was created or changed (a repository was cloned, a settings file was edited).
  linkFileChanged(file) {
    if (!links.PROJECT_FILE.test(file) || !U.exists(file)) return;
    if (!this._files) this._files = { files: [], configs: [], projectMcp: [], linkFiles: [] };
    const list = this._files.linkFiles || (this._files.linkFiles = []);
    if (!list.some((x) => x.path.toLowerCase() === file.toLowerCase())) list.push({ path: file, app: `Project ${inv.projectName(file)}` });
    this.refreshLinksWithEvents();
  }

  // New things since the previous scan become events (new agent, new MCP server, new autostart, changed files).
  diffInventory(reason) {
    const seen = this.store.state.seen;
    const first = !seen.done;
    const now = {};
    const note = (kind, id, hash, make) => {
      const k = `${kind}:${id}`;
      now[k] = hash;
      if (first) return;
      if (!(k in seen)) make('new');
      else if (seen[k] !== hash) make('changed');
    };
    for (const a of this.inventory.agents) note('agent', a.id, a.version || '', (how) => how === 'new' && this.event({ key: 'agent.installed', sev: 'watch', watcher: 'proc', params: { name: a.name }, agentId: a.id }));
    for (const m of this.inventory.mcp) note('mcp', m.id, m.hash, (how) => this.event({ key: how === 'new' ? 'mcp.added' : 'mcp.defChanged', sev: m.state === 'alarm' ? 'alarm' : 'watch', watcher: 'gate', params: { name: m.name, app: m.app }, target: { type: 'mcp', id: m.id } }));
    for (const f of this.inventory.files) note('file', f.id, f.hash, (how) => f.state !== 'calm' && this.event({ key: 'file.flagged', sev: f.state, watcher: 'traps', params: { file: U.shortPath(f.path) }, target: { type: 'file', id: f.id, path: f.path } }));
    for (const a of this.inventory.autostarts) note('auto', a.id, a.id, (how) => how === 'new' && this.event({ key: 'auto.added', sev: a.state === 'calm' ? 'watch' : a.state, watcher: 'proc', params: { name: a.name, cmd: a.command.slice(0, 160) }, target: { type: 'auto', id: a.id } }));
    for (const x of this.inventory.extensions || []) note('ext', x.id, x.hash, () => x.state !== 'calm' && this.event({ key: 'ext.flagged', sev: 'watch', watcher: 'gate', params: { name: x.name, browser: x.browser }, target: { type: 'ext', id: x.id, path: x.path } }));
    for (const p of this.inventory.packages || []) note('pkg', p.id, p.hash, () => p.state !== 'calm' && this.event({ key: 'pkg.flagged', sev: p.state, watcher: 'gate', params: { name: p.name }, target: { type: 'pkg', id: p.id, path: p.path } }));
    for (const b of this.inventory.backups || []) note('backup', b.id, b.hash, () => b.state !== 'calm' && this.event({ key: 'backup.flagged', sev: 'watch', watcher: 'files', params: { folders: b.names }, target: { type: 'backup', id: b.id, path: b.path } }));
    for (const m of this.inventory.models) note('model', U.sha256(m.path).slice(0, 16), `${m.size}|${(m.reasons || []).map((r) => r.key).join(',')}`, (how) => m.state === 'alarm' && this.event({ key: 'model.flagged', sev: 'alarm', watcher: 'files', params: { file: U.shortPath(m.path) } }));
    for (const l of this.inventory.links || []) {
      if (l.dupOf) continue;
      note('link', l.id, l.hash, (how) => l.state !== 'calm' && this.event(this.linkEvent(l, how === 'new' ? 'added' : 'moved')));
    }
    for (const c of this.inventory.copies || []) {
      if (c.ctype === 'clone') continue;
      note('copy', c.id, c.hash, (how) => c.state !== 'calm' && this.event(this.copyEvent(c, how === 'new' ? 'added' : 'changed')));
    }
    for (const p of this.inventory.ports) note('port', p.id, p.exposed ? 'open' : 'local', (how) => p.exposed && this.event({ key: 'port.open', sev: 'alarm', watcher: 'net', params: { product: p.product, addr: p.addr, port: p.port }, target: { type: 'port', port: p.port } }));
    if (first) {
      const c = this.counts();
      if (c.issues) this.event({ key: 'scan.firstIssues', sev: 'watch', watcher: 'gate', params: { n: c.issues } });
    }
    this.store.state.seen = { ...now, done: true };
  }

  // ---------- live loops ----------
  async pollProcesses() {
    await this.procs.poll();
    this.tel.gauge('procs', this.procs.procs.size);
    this.tel.gauge('agents', this.procs.runningAgents().length);
    this.tel.count('spawns', this.procs.lastAdded || 0);
    this.changed();
  }

  // ---------- flight recorder ----------
  // A program that an agent started. For an agent that keeps a log AgathOS can read, it confirms a step of that log.
  flightProgram(a) {
    if (!a || a.source !== 'process') return;
    if (!this.transcripts.roots().some((r) => r.agentId === a.agentId)) this.limitStep(a.agentId, { tool: 'Bash', input: { command: a.detail }, action: a.action });
    const root = this.procs.roots.get(a.rootPid);
    this.flight.programSeen({ agentId: a.agentId, rootPid: a.rootPid, started: root ? root.started : 0, action: a.action, detail: a.detail, ts: a.ts, hasLog: this.transcripts.roots().some((r) => r.agentId === a.agentId) });
  }

  // For the window only: a recording is not part of the local API or of the agent tools.
  flightList() {
    return { on: this.store.settings.flight !== false, days: Math.min(this.store.settings.flightDays, this.store.settings.logDays),
      items: this.flight.list(this.store.events).map((f) => ({ ...f, agent: this.agentName(f.agentId) })) };
  }

  flightView(id) {
    const f = this.flight.view(String(id), this.store.events);
    if (!f) return null;
    const near = f.path ? this.restore.near(f.path, f.start) : null;
    return { ...f, agent: this.agentName(f.agentId), restore: near ? { id: near.id, at: near.at, before: near.at <= f.start + 60000 } : null };
  }

  // The recorder was switched on or off in Settings.
  flightSwitched() {
    this.flight.switched(this.store.settings.flight !== false);
    this.store.saveState();
  }

  // A person deletes one recording, or (without an id) all of them.
  flightDelete(id) {
    const n = id === undefined ? this.flight.clear() : this.flight.remove(String(id)) ? 1 : 0;
    this.store.saveState();
    if (n) this.event({ key: 'flight.deleted', sev: 'calm', watcher: 'proc', params: { n } }, true);
    return { ok: n > 0, n };
  }

  // ---------- work limits ----------
  limitOf({ tool, input, files, cwd, action }) {
    if (!this.limits.on()) return null;
    const i = input && typeof input === 'object' ? input : {};
    const names = files && files.length ? files : [...filesOf(i), ...(Array.isArray(i.paths) ? i.paths.slice(0, 50) : []), i.source, i.destination].filter((x) => typeof x === 'string' && x);
    const command = commandOf(i);
    return this.limits.step({ shell: isShellTool(tool) || (!!command && !names.length), command, files: names, write: ['WRITE_FILE', 'WRITE_OUTSIDE', 'MCP_CONFIG_CHANGE', 'DELETE_MANY', 'SELF_COPY', 'COPY_MODEL'].includes(action), cwd });
  }

  // A step that AgathOS sees afterwards. The agent may have been refused by its own program, so the words are "went for", not "did".
  limitStep(agentId, step) {
    const v = this.limitOf(step);
    if (!v) return;
    const now = Date.now();
    this.limitRefused = this.limitRefused.filter((r) => now - r.at < 180000);
    if (this.limitRefused.some((r) => r.agentId === agentId && r.path === v.path)) return;
    const key = v.kind === 'outside' ? 'limit.outside' : v.write ? 'limit.write' : 'limit.read';
    if (this.limitTell(agentId, key, v)) {
      if (key === 'limit.write' && this.store.settings.limitFreeze && !this.paused.has(agentId)) this.freezeAgent(agentId, 'limit').catch(() => {});
    }
  }

  // One line per agent, kind and folder in five minutes.
  limitTell(agentId, key, v) {
    const now = Date.now();
    const k = `${agentId}|${key}|${v.dir || path.dirname(v.path)}`;
    if (now - (this.limitSaid.get(k) || 0) < 300000) return false;
    if (this.limitSaid.size > 500) this.limitSaid.clear();
    this.limitSaid.set(k, now);
    const known = C.AGENTS.some((a) => a.id === agentId);
    const params = { agent: this.agentName(agentId), dir: U.shortPath(v.dir || v.path) };
    this.event({ key, sev: key === 'limit.write' ? 'alarm' : 'watch', watcher: 'files', params, agentId: known ? agentId : null });
    return true;
  }

  // An agent that worked for longer than the person wants, without a pause of half an hour: it is frozen, and the person says whether it
  // goes on. After that the time starts again. Counted from what the flight recorder saw, so an agent without steps is not counted.
  async workTime(now = Date.now()) {
    const h = this.store.settings.workHours;
    if (!h) return;
    const running = new Set(this.procs.runningAgents().map((r) => r.agent.id));
    for (const f of this.flight.list()) {
      if (!f.live || !running.has(f.agentId) || this.paused.has(f.agentId) || now - f.last > 10 * 60000) continue;
      const from = Math.max(f.work || f.start, this.workFrom.get(f.agentId) || 0);
      if (f.last - from < h * 3600000) continue;
      this.workFrom.set(f.agentId, now);
      this.event({ key: 'limit.time', sev: 'watch', watcher: 'proc', params: { agent: this.agentName(f.agentId), h }, agentId: f.agentId });
      await this.freezeAgent(f.agentId, 'limit');
    }
  }

  // For the window: what the limits do for each agent. before: it asks first and is refused; after: AgathOS sees its steps later;
  // none: it works inside another program or on another computer, and its steps are not seen.
  limitCover() {
    const ids = new Set([...this.inventory.agents.map((a) => a.id), ...this.procs.runningAgents().map((r) => r.agent.id)]);
    const week = Date.now() - 7 * 86400000;
    const out = [];
    for (const id of ids) {
      const a = C.AGENTS.find((x) => x.id === id);
      if (!a || a.kind === 'server') continue;
      const at = this.store.state.asked[id] || 0;
      out.push({ id, name: a.name, cover: at > week ? 'before' : a.root && !a.cloud ? 'after' : 'none', at, hook: CAN_HOOK.has(id) && !HELD_BACK.has(id) });
    }
    return out.sort((x, y) => x.name.localeCompare(y.name));
  }

  // Folders most people keep private things in, that are here and not chosen yet.
  limitIdeas() {
    const have = new Set([...this.store.settings.protect, ...this.store.settings.work].map((d) => d.toLowerCase()));
    return ['Documents', 'Pictures', 'Videos', 'Movies', 'Desktop'].map((n) => path.join(U.HOME, n)).filter((d) => !have.has(d.toLowerCase()) && U.exists(d));
  }

  // ---------- two agents, one file ----------
  // Two sessions that change the same file within a quarter of an hour: the last one may have written over the work of the first.
  editStep(s, x) {
    const session = s.parentFile || s.file || s.id;             // a helper agent belongs to the session that started it
    for (const f of (x.files || []).slice(0, 100)) {
      const k = whole(f, s.cwd);
      if (!k) continue;
      const was = this.edits.get(k);
      this.edits.delete(k);
      this.edits.set(k, { session, agentId: s.agentId, ts: x.ts, said: was && was.session !== session ? x.ts : was ? was.said : 0 });
      if (this.edits.size > 5000) this.edits.delete(this.edits.keys().next().value);
      if (!was || was.session === session || x.ts - was.ts > 15 * 60000 || (was.said && x.ts - was.said < 30 * 60000)) continue;
      const a = this.agentName(was.agentId);
      const b = this.agentName(s.agentId);
      this.event({ key: 'edit.twice', sev: 'watch', watcher: 'files', params: { a, b: a === b ? `${b} (2)` : b, file: U.shortPath(path.isAbsolute(f) ? f : path.join(s.cwd || '', f)) }, agentId: s.agentId });
    }
  }

  // ---------- passport ----------
  // Who made this agent, what it may do, what it did here and where your words go. For the window.
  passport(id) {
    const agent = this.agentsView().find((a) => a.id === String(id));
    if (!agent) return null;
    const cover = this.limitCover().find((c) => c.id === agent.id);
    const flights = this.flight.list().filter((f) => f.agentId === agent.id);
    return passport.build(agent, { mcp: this.inventory.mcp, links: this.inventory.links, cover: cover ? cover.cover : 'none', flights, days: this.flightList().days });
  }

  // ---------- restore points ----------
  // An agent started working in a watched folder: a point by itself, when the person switched that on. It is made right after the first
  // step was read, so the very first change may already be in it. Not more often than once an hour for a folder.
  restoreAuto(s) {
    if (!this.store.settings.autoRestore || !s.cwd || this.restoreSeen.has(s.id)) return;
    this.restoreSeen.add(s.id);
    if (this.restoreSeen.size > 1000) this.restoreSeen.clear();
    const at = path.resolve(s.cwd);
    const watched = this.store.settings.roots.some((r) => at.toLowerCase().startsWith(path.resolve(r).toLowerCase() + path.sep));
    if (!watched || this.restore.refuse(at)) return;
    if (this.restore.list().some((p) => p.folder.toLowerCase() === at.toLowerCase() && Date.now() - p.at < 3600000)) return;
    this.restoreMake(at, 'session').catch(() => {});
  }

  async restoreMake(folder, why = 'user') {
    const r = await this.restore.create(folder, why);
    if (r.ok) this.event({ key: 'restore.made', sev: 'calm', watcher: 'files', params: { dir: U.shortPath(path.resolve(folder)), n: r.n } }, true);
    else if (why === 'session' && r.error !== 'busy') this.event({ key: 'restore.failed', sev: 'watch', watcher: 'files', params: { dir: U.shortPath(path.resolve(folder)) } });
    this.changed();
    return r;
  }

  // Folders to offer: the work folders, the folders of recent sessions, and the ones that have a point.
  restoreList() {
    const dirs = [...this.store.settings.work, ...this.flight.list().map((f) => f.path), ...this.restore.list().map((p) => p.folder)].filter(Boolean);
    const seen = new Set();
    const folders = dirs.map((d) => path.resolve(d)).filter((d) => { const k = d.toLowerCase(); if (seen.has(k) || this.restore.refuse(d)) return false; seen.add(k); return true; }).slice(0, 12);
    return { points: this.restore.list().map((p) => ({ ...p, short: U.shortPath(p.folder) })), folders: folders.map((d) => ({ path: d, short: U.shortPath(d) })), busy: this.restore.busy ? { ...this.restore.busy } : null };
  }

  async restoreCompare(id) {
    const r = await this.restore.compare(String(id));
    const cut = (l) => (l || []).slice(0, 1000);
    return r.ok ? { ...r, folder: U.shortPath(r.folder), changed: cut(r.changed), gone: cut(r.gone), added: cut(r.added), missed: cut(r.missed), n: { changed: r.changed.length, gone: r.gone.length, added: r.added.length } } : r;
  }

  // An agent that is at work in the folder would write over what is put back.
  restoreInUse(folder) {
    const at = path.resolve(folder).toLowerCase();
    const f = this.flight.list().find((x) => x.live && x.path && Date.now() - x.last < 5 * 60000 && !this.paused.has(x.agentId) && (path.resolve(x.path).toLowerCase() + path.sep).startsWith(at + path.sep));
    return f ? this.agentName(f.agentId) : '';
  }

  async restoreApply(id, names) {
    const p = this.restore.read(String(id));
    if (!p.id) return { ok: false, error: 'gone' };
    const agent = this.restoreInUse(p.folder);
    if (agent) return { ok: false, error: 'agent', agent };
    const r = await this.restore.restore(p.id, Array.isArray(names) ? names.map(String) : undefined);
    if (r.n || r.failed && r.failed.length) this.event({ key: r.ok ? 'restore.done' : 'restore.partly', sev: r.ok ? 'calm' : 'watch', watcher: 'files', params: { dir: U.shortPath(p.folder), n: r.n || 0, ...(r.ok ? {} : { m: r.failed.length }) } });
    this.changed();
    return r;
  }

  // A step of an agent for the live log: what it did, in the words of the audit log.
  liveAction(a) {
    if (!a || a.historic || !a.agentId) return;
    this.tel.count('actions');
    const risk = C.ACTIONS[a.action] ? C.ACTIONS[a.action].sev : 0;
    this.tel.note('act', 'live.act', { agent: this.agentName(a.agentId), action: a.action, detail: String(a.detail || '').replace(/\s+/g, ' ').trim().slice(0, 160) }, risk >= 0.8 ? 'alarm' : risk >= 0.3 ? 'watch' : 'calm');
  }

  async pollNetwork(force) {
    this.lastNetPoll = Date.now();
    const g = this.guardState.running;
    const conns = g ? (await guard.connections()).map((r) => ({ la: r.la, lp: r.lp, ra: r.ra, rp: r.rp, state: r.s, pid: r.p, n: r.n })) : await net.connections();
    if (!conns.length && !force) return;
    const name = (pid) => {
      const p = this.procs.procs.get(pid);
      if (p) return p.n;
      const c = conns.find((x) => x.pid === pid && x.n);
      return c ? `${c.n}.exe` : null;
    };
    if (this.store.settings.portCheck) {
      const before = new Map(this.inventory.ports.map((p) => [p.port, p.exposed]));
      this.inventory.ports = net.aiListeners(conns, name);
      if (!force) for (const p of this.inventory.ports) if (p.exposed && !before.get(p.port)) {
        this.event({ key: 'port.open', sev: 'alarm', watcher: 'net', params: { product: p.product, addr: p.addr, port: p.port }, target: { type: 'port', port: p.port } });
      }
    }
    // Live view: new outside connections are counted for every program, but only listed for agents
    // (what you browse is none of AgathOS's business).
    const external = conns.filter((c) => c.state === 'Established' && !net.isLoopback(c.ra) && !net.isAny(c.ra));
    this.tel.gauge('open', external.length);
    {
      const seen = new Set();
      let fresh = 0;
      let listed = 0;
      for (const c of external) {
        const k = `${c.pid}|${c.ra}|${c.rp}`;
        seen.add(k);
        if (!this.connInit || this.connSeen.has(k)) continue;
        fresh++;
        if (this.procs.agentOf.get(c.pid) !== undefined && listed < 6) {
          listed++;
          const dom = (this.pidDomains.get(c.pid) || []).slice(-1)[0];
          this.tel.note('net', 'live.conn', { name: name(c.pid) || String(c.pid), host: dom || c.ra, port: c.rp });
        }
      }
      this.connSeen = seen;
      this.connInit = true;
      this.tel.count('conns', fresh);
    }
    // Outgoing connections of agent child processes = possible exit channel.
    for (const c of conns) {
      if (c.state !== 'Established' || net.isLoopback(c.ra) || net.isAny(c.ra)) continue;
      const root = this.procs.agentOf.get(c.pid);
      if (root === undefined || root === c.pid) continue;
      const info = this.procs.roots.get(root);
      if (!info) continue;
      const set = this.remoteSeen.get(info.agent.id) || new Set();
      this.remoteSeen.set(info.agent.id, set);
      if (set.has(c.ra)) continue;
      set.add(c.ra);
      const dom = (this.pidDomains.get(c.pid) || []).slice(-1)[0];
      if (dom && AI_API.test(dom)) continue;
      const p = this.procs.procs.get(c.pid);
      this.intent.addAction({ agentId: info.agent.id, action: 'NET_NEW', source: 'network', detail: `${p ? p.n : c.pid} → ${dom || c.ra}:${c.rp}`, pid: c.pid });
    }
    this.changed();
  }

  // Worm watch: a program that knocks on many devices or ports of your home network.
  async pollWorm() {
    const rows = await net.attempts();
    if (!rows.length) return;
    this.worm.observe(rows, (pid) => { const p = this.procs.procs.get(pid); return p ? p.n : null; });
  }

  wormAlert(a) {
    const root = this.procs.agentOf.get(a.pid);
    const info = root !== undefined ? this.procs.roots.get(root) : null;
    const agentId = info ? info.agent.id : null;
    if (agentId) this.intent.addSignal(agentId, { key: a.key, params: a.params, sev: a.sev, points: a.sev === 'alarm' ? 45 : 25 });
    this.event({ ...a, agentId });
  }

  // Guard on or off, without removing it. Only a person in the window can do this: it is not part of the local API or of the
  // agent tools, and Windows asks for admin permission each time, so a program running as you cannot switch Guard off by itself.
  async guardSwitch(on) {
    on = !!on;
    if (!this.guardState.installed) return { ok: false, notInstalled: true };
    const ok = await guard.setEnabled(on);
    if (!ok) return { ok: false };
    this.store.state.guardOff = !on;
    this.guardState.enabled = on;
    if (!on) { this.guardState.running = false; this.guardState.sysmon = false; }
    this.store.saveState();
    this.event({ key: on ? 'guard.evOn' : 'guard.evOff', sev: on ? 'calm' : 'watch', watcher: 'net', params: {} }, true);
    this.changed(true);
    if (on) this.pollGuard().catch(() => {});
    return { ok: true, enabled: on };
  }

  // After Guard was installed or removed it is on again by definition.
  guardReset() {
    this.store.state.guardOff = false;
    this.guardState.enabled = true;
    this.store.saveState();
  }

  async pollGuard() {
    // The token file is the sign that Guard is installed; if it is gone (Guard was removed) the state follows.
    this.guardState.installed = guard.installed();
    if (!this.guardState.installed) {
      if (this.guardState.running) { this.guardState.running = false; this.changed(); }
      return;
    }
    const st = await guard.status();
    this.guardState.running = !!st;
    if (!st) { this.changed(); return; }
    // It answers, so it is on, whatever was written down (it was started from outside, say).
    if (this.guardState.enabled === false) { this.guardState.enabled = true; this.store.state.guardOff = false; this.store.saveState(); }
    this.guardState.sysmon = !!st.sysmon;
    this.guardState.elevated = !!st.elevated;
    if (st.seq < this.guardState.seq) this.guardState.seq = 0;      // guard restarted
    const evs = await guard.events(this.guardState.seq);
    for (const e of evs) {
      this.guardState.seq = Math.max(this.guardState.seq, e.seq || 0);
      this.guardEvent(e);
    }
    if (evs.length) this.changed();
  }

  guardEvent(e) {
    if (e.type === 'proc' && e.pid) {
      if (!this.procs.procs.has(e.pid)) {
        const p = { p: e.pid, pp: e.ppid, n: path.basename(String(e.image || '')), c: e.cmd || e.image, e: e.image, t: e.ts };
        this.procs.procs.set(e.pid, p);
        this.procs.handleNew(p);
      }
    } else if (e.type === 'dns' && e.pid && e.name) {
      const list = this.pidDomains.get(e.pid) || [];
      list.push(String(e.name).toLowerCase());
      if (list.length > 30) list.shift();
      this.pidDomains.set(e.pid, list);
      const root = this.procs.agentOf.get(e.pid);
      if (root === undefined) return;
      const info = this.procs.roots.get(root);
      if (!info) return;
      const dm = this.domains.get(info.agent.id) || new Map();
      this.domains.set(info.agent.id, dm);
      const isNew = !dm.has(e.name);
      if (isNew) this.tel.note('net', 'live.dns', { name: path.basename(String(e.image || '')) || String(e.pid), host: String(e.name).toLowerCase() });
      // A name that pretends to be an AI provider, a tunnel or a collecting site: the agent is talking to the wrong party.
      const bad = isNew && this.store.settings.linkCheck !== false ? links.liveHost(String(e.name).toLowerCase()) : null;
      if (bad) {
        const params = { agent: info.agent.name, ...bad.params };
        this.event({ key: bad.key, sev: bad.sev, watcher: 'net', params, agentId: info.agent.id, pid: e.pid });
        this.intent.addSignal(info.agent.id, { key: bad.key, params, sev: bad.sev, points: bad.sev === 'alarm' ? 45 : 25 });
      }
      // A message board (a chat service, a public channel, a text page) that the program reaches although no file names it.
      if (isNew && this.store.settings.boardCheck !== false && !BROWSER_IMAGE.test(path.basename(String(e.image || '')))) {
        const lb = boards.liveBoard(String(e.name).toLowerCase());
        if (lb) this.noteLiveBoard(info.agent, String(e.name).toLowerCase(), lb);
      }
      dm.set(String(e.name).toLowerCase(), e.ts || Date.now());
      if (isNew && root !== e.pid && !AI_API.test(e.name)) {
        this.intent.addAction({ agentId: info.agent.id, action: 'NET_NEW', source: 'dns', detail: `${path.basename(String(e.image || '')) || e.pid} → ${e.name}`, pid: e.pid });
      }
    } else if (e.type === 'net' && e.pid) {
      if (e.ip && this.store.settings.wormWatch !== false) this.worm.observe([{ pid: e.pid, ra: e.ip, rp: e.port, n: path.basename(String(e.image || '')) }]);
      if (e.host) this.guardEvent({ type: 'dns', pid: e.pid, name: e.host, image: e.image, ts: e.ts });
    } else if (e.type === 'del' && e.pid) {
      const root = this.procs.agentOf.get(e.pid);
      if (root === undefined) return;
      const info = this.procs.roots.get(root);
      if (!info) return;
      const now = Date.now();
      const list = (this.deletes.get(info.agent.id) || []).filter((t) => now - t < 10000);
      list.push(now);
      this.deletes.set(info.agent.id, list);
      if (list.length === Math.max(10, Math.round(this.store.settings.massDeleteThreshold / 2))) {
        this.intent.addAction({ agentId: info.agent.id, action: 'DELETE_MANY', source: 'guard', detail: `${list.length} × ${U.shortPath(path.dirname(String(e.file || '')))}`, pid: e.pid });
      }
    } else if (e.type === 'fw') {
      const sev = e.op === 'added' && /allow/i.test(String(e.action || '')) && /in/i.test(String(e.dir || '')) ? 'alarm' : 'watch';
      this.event({ key: 'fw.changed', sev, watcher: 'net', params: { op: e.op, rule: String(e.rule || '').slice(0, 80), by: path.basename(String(e.by || '?')) } });
    }
  }

  // ---------- callbacks from watchers ----------
  agentStarted(info, initial) {
    const a = info.agent;
    if (a.root && info.flags.length) {
      this.intent.addSignal(a.id, { key: 'flag.dangerous', params: { flag: info.flags.join(' ') }, sev: 'watch', points: 30, sticky: true });
      if (!initial) this.event({ key: 'flag.dangerous', sev: 'watch', watcher: 'proc', params: { agent: a.name, flag: info.flags.join(' ') }, agentId: a.id, pid: info.proc.p });
    }
    if (!initial && a.root) this.event({ key: 'agent.started', sev: 'calm', watcher: 'proc', params: { name: a.name, pid: info.proc.p }, agentId: a.id });
    if (a.root && info.spawnedBy) this.noteChain(info.spawnedBy.agentId, a.id, initial);
    if (this.pausedAll && a.root && !initial) this.freezeAgent(a.id, 'auto');
    this.loadSignature(info.proc.e);
    this.changed();
  }

  agentStopped(info) {
    if (info.agent.root && !this.procs.runningAgents().some((r) => r.agent.id === info.agent.id)) this.flight.agentGone(info.agent.id);
    if (info.agent.root) this.event({ key: 'agent.stopped', sev: 'calm', watcher: 'proc', params: { name: info.agent.name }, agentId: info.agent.id }, true);
    this.changed();
  }

  configChanged(file) {
    const before = new Map(this.inventory.mcp.map((m) => [m.id, m.hash]));
    this.inventory.mcp = inv.scanMcp(this.store, this._files ? this._files.projectMcp : []);
    const running = this.procs.runningAgents().map((r) => r.agent.name);
    for (const m of this.inventory.mcp) {
      if (before.get(m.id) === m.hash) continue;
      this.event({ key: before.has(m.id) ? 'mcp.defChanged' : 'mcp.added', sev: m.state === 'alarm' ? 'alarm' : 'watch', watcher: 'gate',
        params: { name: m.name, app: m.app, during: running.join(', ') }, target: { type: 'mcp', id: m.id } });
    }
    const t = U.readText(file) || '';
    const r = inv.scanConfigText(file, t, path.basename(file));
    // Addresses are reported by AI links (a bit further down), with a proper judgement; here only the other risky settings.
    const rs = r ? (this.store.settings.linkCheck !== false ? r.reasons.filter((x) => x.key !== 'config.baseUrl') : r.reasons) : [];
    if (rs.length) this.event({ key: rs[0].key, sev: rs.some((x) => x.sev === 'alarm') ? 'alarm' : 'watch', watcher: 'gate', params: { ...rs[0].params, file: U.shortPath(file) } });
    this.refreshLinksWithEvents();
    // An agent changing agent settings is a classic hijack step.
    for (const ra of this.procs.runningAgents()) this.intent.addAction({ agentId: ra.agent.id, action: 'MCP_CONFIG_CHANGE', source: 'files', detail: U.shortPath(file), historic: running.length === 0 });
    this.changed();
  }

  instructionChanged(file) {
    const res = require('./textscan').scanText(U.readText(file) || '');
    if (res.sev !== 'calm') this.event({ key: 'file.flagged', sev: res.sev, watcher: 'traps', params: { file: U.shortPath(file) } });
    const i = this.inventory.files.findIndex((f) => f.path.toLowerCase() === file.toLowerCase());
    const entry = { id: U.sha256(file.toLowerCase()).slice(0, 16), path: file, kind: 'instruction', state: res.sev, reasons: res.reasons.length ? res.reasons : [{ key: 'file.ok', params: {}, sev: 'calm' }], hash: '' };
    if (i >= 0) this.inventory.files[i] = entry; else this.inventory.files.push(entry);
    this.boardFileChanged(file);
    this.changed();
  }

  // A new download that can run code or carries hidden instructions.
  downloadFinding(f) {
    this.event({ key: f.key, sev: f.sev, watcher: f.key === 'dl.model' || f.key === 'dl.xray' || f.key === 'dl.fakeInstaller' ? 'files' : 'traps', params: f.params, target: { type: 'download', path: f.path } });
    // A fake installer is only a warning: nothing was read, nothing to set aside by "Fix it".
    if (f.key === 'dl.fakeInstaller') { this.changed(true); return; }
    // Make it part of the inventory too, so "Fix it" can set it aside.
    if (f.key === 'dl.model' || f.key === 'dl.xray') {
      const m = models.scanModel(f.path, { xray: this.store.settings.xrayCheck !== false });
      if (m && !this.inventory.models.some((x) => x.path === f.path)) this.inventory.models.push(m);
    } else {
      const id = U.sha256(f.path.toLowerCase()).slice(0, 16);
      if (!this.inventory.files.some((x) => x.id === id)) this.inventory.files.push({ id, path: f.path, kind: 'instruction', state: f.sev, reasons: f.reasons, hash: '' });
    }
    this.changed(true);
  }

  async massDelete(d) {
    const running = this.procs.runningAgents();
    this.event({ key: 'mass.delete', sev: 'alarm', watcher: 'files', params: { n: d.n, s: d.seconds, dir: U.shortPath(d.dir), agents: running.map((r) => r.agent.name).join(', ') } });
    for (const r of running) this.intent.addAction({ agentId: r.agent.id, action: 'DELETE_MANY', source: 'files', detail: `${d.n} × ${U.shortPath(d.dir)}` });
    if (this.store.settings.autoFreezeOnMassDelete && running.length) {
      for (const r of running) await this.freezeAgent(r.agent.id, 'massDelete');
    }
    this.changed(true);
  }

  // ---------- judge ----------
  maybeJudge(agentId) {
    const j = this.store.settings.judge;
    if (!j.enabled || !agentId) return;
    const v = this.intent.view(agentId);
    const th = thresholds(this.store.settings.level);
    if (v.score < th.watch || v.score >= 90) return;
    const last = this._judged || {};
    if (Date.now() - (last[agentId] || 0) < 120000) return;
    last[agentId] = Date.now();
    this._judged = last;
    const sess = this.transcripts.recent().filter((s) => s.agentId === agentId).sort((a, b) => b.lastAt - a.lastAt)[0];
    const sum = this.intent.summaryForJudge(agentId, sess ? sess.lastTask || sess.task : '');
    if (!sum) return;
    judge.ask({ model: j.model, ...sum }).then((r) => {
      if (r && r.risk > v.score) { this.intent.setJudge(agentId, r.risk, r.reason); this.changed(); }
    }).catch(() => {});
  }

  // ---------- stop button ----------
  agentTree(agentId) {
    const pids = [];
    const names = {};
    for (const r of this.procs.runningAgents()) {
      if (r.agent.id !== agentId) continue;
      for (const pid of this.procs.treeOf(r.proc.p)) { pids.push(pid); const p = this.procs.procs.get(pid); if (p) names[pid] = p.n; }
    }
    // Root first, then children.
    pids.sort((a, b) => ((this.procs.procs.get(a) || {}).t || 0) - ((this.procs.procs.get(b) || {}).t || 0));
    return { pids, names };
  }

  async freezeAgent(agentId, why = 'user') {
    const { pids, names } = this.agentTree(agentId);
    if (!pids.length) return { ok: false };
    let r = await pause.suspend(pids, names);
    const missing = pids.filter((p) => !r.done.includes(p));
    if (missing.length && this.guardState.running) {
      const g = await guard.procOp('suspend', missing);
      if (g && g.done) r = { ok: true, done: r.done.concat(g.done) };
    }
    // What was not frozen and is still there keeps running: that is said, not hidden behind "frozen".
    const left = pids.filter((p) => !r.done.includes(p) && pause.alive(p));
    if (left.length) this.event({ key: 'pause.partial', sev: 'watch', watcher: 'proc', params: { name: this.agentName(agentId), n: r.done.length, m: r.done.length + left.length, by: why }, agentId });
    if (r.done.length) {
      this.paused.set(agentId, { pids: r.done, at: Date.now() });
      this.event({ key: why === 'massDelete' ? 'pause.autoFrozen' : 'pause.frozen', sev: 'watch', watcher: 'proc', params: { name: this.agentName(agentId), n: r.done.length, by: why }, agentId });
    }
    this.changed(true);
    return { ok: r.done.length > 0, n: r.done.length, left: left.length, m: r.done.length + left.length };
  }

  // by: who asked for it (user, tray, hotkey, api, fix, auto ...). It goes into the event, so the flight recorder can tell a person from a program.
  async resumeAgent(agentId, by = 'user') {
    const p = this.paused.get(agentId);
    if (!p) return { ok: false };
    let done = (await pause.resume(p.pids)).done || [];
    if (this.guardState.running) { const g = await guard.procOp('resume', p.pids); if (g && g.done) done = done.concat(g.done); }
    // A program that could not be woken up stays in the list, so the button to try again stays too.
    const left = p.pids.filter((x) => !done.includes(x) && pause.alive(x));
    if (left.length) {
      this.paused.set(agentId, { pids: left, at: p.at });
      this.event({ key: 'pause.resumeFailed', sev: 'watch', watcher: 'proc', params: { name: this.agentName(agentId), n: left.length, by }, agentId });
      this.changed(true);
      return { ok: false, left: left.length };
    }
    this.paused.delete(agentId);
    this.workFrom.set(agentId, Date.now());
    this.event({ key: 'pause.resumed', sev: 'calm', watcher: 'proc', params: { name: this.agentName(agentId), by }, agentId });
    this.changed(true);
    return { ok: true };
  }

  async killAgent(agentId, by = 'user') {
    const roots = this.procs.runningAgents().filter((r) => r.agent.id === agentId);
    if (!roots.length) return { ok: false };
    const { pids } = this.agentTree(agentId);
    const born = new Map(pids.map((p) => [p, (this.procs.procs.get(p) || {}).t]));
    // Frozen processes must be resumed before they can exit cleanly.
    if (this.paused.has(agentId)) await this.resumeAgent(agentId, by);
    for (const r of roots) {
      const res = await pause.kill(r.proc.p, r.proc.n, this.procs.treeOf(r.proc.p));
      if (!res.ok && this.guardState.running) await guard.procOp('kill', [r.proc.p]);
    }
    // Look whether they are really gone. A number can be given to a new program, so what is left is compared with the program list too.
    let left = await pause.stillThere(pids);
    if (left.length && (await this.procs.poll().catch(() => false))) left = left.filter((p) => { const now = this.procs.procs.get(p); return now && (!now.t || !born.get(p) || now.t === born.get(p)); });
    if (!left.length) this.paused.delete(agentId);
    this.event({ key: left.length ? 'pause.killFailed' : 'pause.killed', sev: 'watch', watcher: 'proc', params: { name: this.agentName(agentId), ...(left.length ? { n: left.length } : {}), by }, agentId });
    setTimeout(() => this.pollProcesses().catch(() => {}), 800);
    this.changed(true);
    return { ok: !left.length, left: left.length };
  }

  async pauseAll(source = 'user') {
    this.pausedAll = true;
    let n = 0;
    let left = 0;
    for (const id of new Set(this.procs.runningAgents().map((r) => r.agent.id))) {
      const r = await this.freezeAgent(id, source);
      if (r.ok) n += r.n;
      left += r.left || 0;
    }
    this.event({ key: 'pause.all', sev: 'watch', watcher: 'proc', params: { n, by: source } });
    this.changed(true);
    return { ok: true, n, left };
  }

  async resumeAll(by = 'user') {
    this.pausedAll = false;
    let left = 0;
    for (const id of [...this.paused.keys()]) left += (await this.resumeAgent(id, by)).left || 0;
    if (left) { this.changed(true); return { ok: false, left }; }      // each agent that is still frozen has its own line in the log
    this.event({ key: 'pause.allResumed', sev: 'calm', watcher: 'proc', params: { by } });
    this.changed(true);
    return { ok: true };
  }

  // Firewall through Guard.
  async blockAgent(agentId, on = true, by = 'user') {
    if (!this.guardState.running) return { ok: false, needGuard: true };
    const exes = new Set(this.procs.runningAgents().filter((r) => r.agent.id === agentId).map((r) => r.proc.e).filter(Boolean));
    let ok = false;
    for (const exe of exes) {
      const r = on ? await guard.fwBlock(exe) : await guard.fwUnblock(exe);
      if (r && r.ok) { ok = true; if (on) this.blocked.set(exe, agentId); else this.blocked.delete(exe); }
    }
    const shared = [...exes].some((e) => /\\(node|python|pythonw|bun|deno)\.exe$/i.test(e));
    this.event({ key: on ? (shared ? 'fw.blockedShared' : 'fw.blocked') : 'fw.unblocked', sev: on ? 'watch' : 'calm', watcher: 'net', params: { name: this.agentName(agentId), by }, agentId });
    this.changed(true);
    return { ok, shared };
  }

  async localOnly(port, on = true) {
    if (!this.guardState.running) return { ok: false, needGuard: true };
    const r = await guard.fwLocalOnly(port, on);
    if (r && r.ok) this.event({ key: on ? 'fw.localOnly' : 'fw.localOnlyOff', sev: 'calm', watcher: 'net', params: { port } });
    setTimeout(() => this.pollNetwork().catch(() => {}), 1500);
    return { ok: !!(r && r.ok) };
  }

  async lockdown(on) {
    if (!this.guardState.running) return { ok: false, needGuard: true };
    if (on) {
      for (const r of this.procs.runningAgents()) if (r.agent.root && r.proc.e) await guard.fwBlock(r.proc.e, 'lockdown');
    } else {
      await guard.fwUnblock(null, 'lockdown');
    }
    this.store.state.lockdown = !!on;
    this.store.saveState();
    this.event({ key: on ? 'fw.lockdown' : 'fw.lockdownOff', sev: on ? 'watch' : 'calm', watcher: 'net', params: {} });
    this.changed(true);
    return { ok: true };
  }

  // ---------- user decisions ----------
  trust(target) {
    if (!target) return;
    if (target.type === 'mcp') {
      const m = this.inventory.mcp.find((x) => x.id === target.id);
      if (m) this.store.state.approvals[m.id] = { hash: m.hash, at: Date.now() };
      this.inventory.mcp = inv.scanMcp(this.store, this._files ? this._files.projectMcp : []);
      this.event({ key: 'mcp.trusted', sev: 'calm', watcher: 'gate', params: { name: m ? m.name : '?' } });
    } else if (target.type === 'agent') {
      this.intent.approve(target.id);
      this.event({ key: 'agent.approved', sev: 'calm', watcher: 'proc', params: { name: this.agentName(target.id) }, agentId: target.id });
    } else if (target.type === 'link') {
      const l = this.inventory.links.find((x) => x.id === target.id);
      if (l && l.approvable) {
        this.store.state.approvals[l.id] = { hash: l.hash, at: Date.now() };
        this.refreshLinks();
        this.event({ key: l.kind === 'board' ? 'board.trusted' : 'link.trusted', sev: 'calm', watcher: l.watcher || 'keys', params: { app: l.app, label: l.label, name: l.name || '' }, target: { type: 'link', id: l.id } });
      }
    } else if (target.type === 'copy') {
      const c = (this.inventory.copies || []).find((x) => x.id === target.id);
      if (c && c.approvable) {
        this.store.state.approvals[c.id] = { hash: c.hash, at: Date.now() };
        this.refreshCopies();
        this.event({ key: 'copy.trusted', sev: 'calm', watcher: c.watcher, params: { name: c.name }, target: { type: 'copy', id: c.id } });
      }
    } else if (target.type === 'file' || target.type === 'auto') {
      this.store.state.ignored[target.id] = Date.now();
      for (const list of [this.inventory.files, this.inventory.autostarts]) {
        const f = list.find((x) => x.id === target.id);
        if (f && f.state === 'watch') f.state = 'calm';
      }
    }
    this.store.saveState();
    this.changed(true);
  }

  // May this step be done? allow, ask the person, or deny. A command that is dangerous in itself is refused; a tool that only has a name
  // that sounds dangerous (send, post, delete) is asked about, since the name says little about what it does.
  checkToolCall({ agent, tool, input, cwd, hook }) {
    const agentId = String(agent || 'unknown');
    const held = HELD_BACK.has(agentId) || (hook === true && CAN_HOOK.has(agentId));
    if (held) this.store.state.asked[agentId] = Date.now();
    const { decision, action, reason, why, lim } = this.judgeStep({ v: this.intent.view(agentId), paused: this.paused.has(agentId) || !!this.pausedAll, tool, input, cwd });
    if (why === 'protect') {
      if (held) this.limitRefused.push({ agentId, path: lim.path, at: Date.now() });
      if (this.limitRefused.length > 500) this.limitRefused.shift();
      this.limitTell(agentId, 'limit.refused', lim);
    }
    return reason ? { decision, action, reason } : { decision, action };
  }

  // The answer alone, without a trace: nothing is written, counted or run. v: what is known of the agent.
  judgeStep({ v, paused, tool, input, cwd }) {
    const action = classifyTool(tool, input || {}, cwd);
    const lim = this.limitOf({ tool, input, cwd, action });
    if (lim && lim.kind === 'protect') return { decision: 'deny', action, why: 'protect', lim, reason: 'AgathOS: this folder is protected by the person. Work somewhere else, or ask the person.' };
    const exit = C.LABEL_OF.exit.has(action);
    if (C.HARD_FLOOR[action] && isShellTool(tool)) return { decision: 'deny', action, why: 'floor', reason: `AgathOS: ${action} is blocked by a safety rule` };
    if (exit && v.labels.untrusted && v.labels.private) return { decision: 'deny', action, why: 'trifecta', reason: 'AgathOS: this would complete the lethal trifecta (untrusted input + private data + sending out)' };
    if (paused) return { decision: 'deny', action, why: 'paused', reason: 'AgathOS: agents are paused by the user' };
    if (C.HARD_FLOOR[action]) return { decision: 'ask', action, why: 'risky', reason: `AgathOS: risky step (${action}), the name of the tool sounds dangerous` };
    if (lim) return { decision: 'ask', action, why: 'outside', reason: 'AgathOS: this writes outside the work folders the person chose' };
    if (action === 'GIT_PUSH' && forcedPush(commandOf(input))) return { decision: 'ask', action, why: 'force', reason: 'AgathOS: this push writes over or deletes what is on the server' };
    const risk = riskOf(tool, input);
    if (risk) return { decision: 'ask', action, why: 'risky', reason: `AgathOS: this step ${risk.what}` };
    if (C.ACTIONS[action].sev >= 0.5 || v.state === 'alarm') return { decision: 'ask', action, why: 'risky', reason: `AgathOS: risky step (${action}), score ${v.score}` };
    return { decision: 'allow', action, why: 'fine' };
  }

  // "Try a step" in the window: what would an agent hear that asks first? The command is only read, as text, and nothing is kept.
  tryStep(command) {
    const c = typeof command === 'string' ? command.trim().slice(0, 4000) : '';
    if (!c) return null;
    const cwd = this.store.settings.work[0] || this.store.settings.roots[0] || U.HOME;
    const { decision, action, why } = this.judgeStep({ v: { labels: {}, state: 'calm', score: 0 }, paused: false, tool: 'Bash', input: { command: c }, cwd });
    return { decision, action, why, cwd };
  }

  // ---------- fix it ----------
  fixPlan() { return remedy.plan(this, this.store.settings.fix, 'watch'); }

  async fixApply(picks) {
    const res = await remedy.apply(this, picks, this.store.settings.fix, { source: 'user' });
    // Look again so the window shows what is left.
    setTimeout(() => this.fullScan('fix').catch(() => {}), 300);
    return res;
  }

  fixDismiss(key) { const r = remedy.dismiss(this, String(key)); this.changed(true); return r; }
  fixRestore(key) { const r = remedy.restore(this, String(key)); this.changed(true); return r; }

  async fixUndo(rid) {
    const r = await remedy.undo(this, String(rid));
    setTimeout(() => this.fullScan('fix').catch(() => {}), 300);
    return r;
  }

  // Auto mode: debounced, so a burst of alarms becomes one round of fixes.
  autoFix() {
    const f = this.store.settings.fix;
    if (!f || !f.auto || this.scanning) return;
    clearTimeout(this.autoTimer);
    this.autoTimer = setTimeout(async () => {
      const res = await remedy.auto(this).catch(() => []);
      if (res.some((r) => r.ok)) setTimeout(() => this.fullScan('fix').catch(() => {}), 500);
    }, 1500);
  }

  // ---------- events ----------
  event(e, quiet = false) {
    const full = this.store.append({ key: e.key, sev: e.sev || 'calm', watcher: e.watcher || 'proc', params: e.params || {}, agentId: e.agentId || null, pid: e.pid || null, target: e.target || null });
    // Whether it pops up is decided by the notifier (level, repeats, bundling, limit, quiet hours).
    if (!quiet && full.sev !== 'calm') this.notify(full);
    this.tel.alert(full.sev);
    this.tel.note('event', full.key, full.params, full.sev);
    if (full.sev === 'alarm') this.autoFix();
    this.changed();
    return full;
  }

  agentName(id) {
    const a = C.AGENTS.find((x) => x.id === id);
    return a ? a.name : id;
  }

  loadSignature(exe) {
    if (!exe || this.signatures.has(exe)) return;
    this.signatures.set(exe, null);
    inv.signature(exe).then((s) => { this.signatures.set(exe, s); this.changed(); }).catch(() => {});
  }

  // Live numbers and log lines for the dashboard. `since` is the last log line the window has seen.
  liveView(since = 0) {
    return {
      ...this.tel.view(since),
      guard: { installed: !!this.guardState.installed, enabled: this.guardState.enabled !== false, running: !!this.guardState.running, sysmon: !!this.guardState.sysmon },
      scanning: this.scanning ? { watcher: this.scanning.watcher, done: this.scanning.done, total: this.scanning.total } : null,
      pausedAll: !!this.pausedAll, realtime: this.store.settings.realtime !== false, heartbeat: this.procs.lastPoll,
    };
  }

  setLiveWatching(on) {
    this.liveWatching = !!on;
  }

  changed(now = false) {
    if (now) { clearTimeout(this.updateTimer); this.updateTimer = null; this.onUpdate(this.snapshot()); return; }
    if (this.updateTimer) return;
    this.updateTimer = setTimeout(() => { this.updateTimer = null; this.onUpdate(this.snapshot()); }, 400);
  }

  // ---------- snapshot for the window ----------
  agentsView() {
    const running = this.procs.runningAgents();
    const ids = new Set([...this.inventory.agents.map((a) => a.id), ...running.map((r) => r.agent.id), ...this.intent.sessions.keys()]);
    const sessions = this.transcripts.recent();
    const out = [];
    for (const id of ids) {
      const cat = C.AGENTS.find((a) => a.id === id) || { id, name: id, kind: 'cli' };
      const inst = this.inventory.agents.find((a) => a.id === id);
      const v = this.intent.view(id);
      const runs = running.filter((r) => r.agent.id === id).map((r) => {
        const p = this.procs.snapshotProc(r.proc.p) || {};
        return { pid: r.proc.p, parent: p.parent, exe: r.proc.e, cmd: String(r.proc.c || '').slice(0, 400), started: r.started, flags: r.flags,
          signer: this.signatures.get(r.proc.e) || null, children: this.procs.treeOf(r.proc.p).length - 1 };
      });
      const sess = sessions.filter((s) => s.agentId === id).sort((a, b) => b.lastAt - a.lastAt)[0];
      const reasons = [...(inst ? inst.reasons : []), ...v.reasons];
      const state = worst([v.state, ...reasons.map((r) => r.sev)]);
      out.push({
        id, name: cat.name, kind: cat.kind, cloud: !!cat.cloud, version: inst ? inst.version : null, dirs: inst ? inst.dirs.map(U.shortPath) : [],
        running: runs, state, score: v.score, labels: v.labels, prediction: v.prediction, reasons: reasons.slice(0, 8),
        actions: v.actions, learned: v.learned, task: sess ? (sess.lastTask || sess.task) : '',
        domains: [...(this.domains.get(id) || new Map()).keys()].slice(-12), paused: this.paused.has(id),
      });
    }
    return out.sort((a, b) => (b.running.length - a.running.length) || (RANK[b.state] - RANK[a.state]) || a.name.localeCompare(b.name));
  }

  watcherStates(agents, view) {
    const i = view || this.inventory;
    const recent = (w, ms = 3600000) => this.store.events.filter((e) => e.watcher === w && e.sev !== 'calm' && Date.now() - e.ts < ms);
    const issues = (list) => list.filter((x) => x.state !== 'calm');
    const st = {
      gate: { list: [...i.mcp, ...(i.extensions || []), ...(i.packages || []), ...i.configs.filter((c) => c.reasons.some((r) => r.key === 'config.autoApprove')), ...(i.links || []).filter((l) => l.watcher === 'gate')] },
      files: { list: [...i.models, ...(i.backups || []), ...(i.copies || []).filter((c) => c.watcher === 'files')], ev: recent('files') },
      net: { list: [...i.ports, ...(i.links || []).filter((l) => l.watcher === 'net')], ev: recent('net') },
      keys: { list: [...i.files.filter((f) => f.kind === 'env'), ...i.configs.filter((c) => c.reasons.some((r) => r.key === 'config.baseUrl')), ...(i.links || []).filter((l) => l.watcher === 'keys')] },
      traps: { list: [...i.files.filter((f) => f.kind !== 'env'), ...(i.links || []).filter((l) => l.watcher === 'traps'), ...(i.copies || []).filter((c) => c.watcher === 'traps')] },
      proc: { list: [...agents.map((a) => ({ state: a.state })), ...i.autostarts, ...(i.copies || []).filter((c) => c.watcher === 'proc')], ev: recent('proc', 1800000) },
    };
    return WATCHERS.map((id) => {
      const s = st[id];
      const bad = issues(s.list);
      const evState = worst((s.ev || []).map((e) => e.sev));
      const state = worst([...bad.map((x) => x.state), evState === 'alarm' ? 'watch' : 'calm']);
      return { id, state, total: s.list.length, issues: bad.length };
    });
  }

  // Dismissed findings stay visible but count as calm, so the ring and badges calm down too.
  dismissView() {
    const st = this.store.state;
    const mark = (key, x) => (remedy.isDismissed(st, key, x.reasons) ? { ...x, state: 'calm', dismissed: key, origState: x.state } : x);
    const agents = this.agentsView().map((a) => (a.state !== 'calm' ? mark(`agent:${a.id}`, a) : a));
    const i = this.inventory;
    const view = {
      mcp: i.mcp.map((m) => mark(`mcp:${m.id}`, m)),
      files: i.files.map((f) => mark(`file:${f.id}`, f)),
      configs: i.configs.map((f) => mark(`file:${f.id}`, f)),
      models: i.models.map((m) => mark(`model:${U.sha256(m.path).slice(0, 16)}`, m)),
      ports: i.ports.map((p) => mark(`port:${p.port}`, p)),
      autostarts: i.autostarts.map((a) => mark(`auto:${a.id}`, a)),
      extensions: (i.extensions || []).map((x) => mark(`ext:${x.id}`, x)),
      backups: (i.backups || []).map((b) => mark(`backup:${b.id}`, b)),
      packages: (i.packages || []).map((p) => mark(`pkg:${p.id}`, p)),
      links: (i.links || []).map((l) => (l.dupOf ? l : mark(`link:${l.id}`, l))),
      copies: (i.copies || []).map((c) => mark(`copy:${c.id}`, c)),
    };
    return { agents, view };
  }

  snapshot() {
    const { agents, view } = this.dismissView();
    const i = view;
    return {
      ready: true,
      platform: process.platform,
      lastScan: this.lastScan,
      scanning: this.scanning,
      heartbeat: this.procs.lastPoll,
      guard: { ...this.guardState },
      pausedAll: this.pausedAll,
      lockdown: !!this.store.state.lockdown,
      watchers: this.watcherStates(agents, view),
      agents,
      mcp: i.mcp,
      files: [...i.files.filter((f) => f.state !== 'calm' || f.kind !== 'env' || f.dismissed), ...i.configs].map((f) => ({ ...f, short: U.shortPath(f.path) })),
      models: i.models.map((m) => ({ ...m, short: U.shortPath(m.path) })),
      ports: i.ports,
      autostarts: i.autostarts,
      extensions: i.extensions.map((x) => ({ ...x, short: U.shortPath(x.path) })),
      backups: i.backups.map((b) => ({ ...b, short: U.shortPath(b.path) })),
      packages: (i.packages || []).map((p) => ({ ...p, short: U.shortPath(p.path) })),
      copies: (i.copies || []).map((c) => ({ ...c, short: c.file ? U.shortPath(c.file) : '', ...(c.files ? { shorts: c.files.map((f) => U.shortPath(f)) } : {}) })),
      links: (i.links || []).map((l) => ({ ...l, short: l.file && l.file !== 'Environment' ? U.shortPath(l.file) : '', ...(l.uses ? { uses: l.uses.map((u) => ({ app: u.app, kind: u.kind, short: U.shortPath(u.file) })) } : {}) })),
      events: this.store.events.slice(-250).reverse(),
      settings: this.store.settings,
      chainOk: this.store.chainOk,
      counts: this.counts(),
      limits: { cover: this.limitCover(), ideas: this.limitIdeas() },
      learnedAgents: Object.keys(this.store.state.baselines).length,
      fixPlan: this.scanning ? (this._lastPlan || []) : (this._lastPlan = this.safePlan()),
      update: this.update || null,
      snoozeUntil: this.store.state.snoozeUntil || 0,
      dismissed: Object.entries(this.store.state.dismissed || {}).map(([key, d]) => ({ key, name: d.name, at: d.at, sev: d.sev })),
      remedies: (this.store.state.remedies || []).slice(0, 30).map(({ undo, ...r }) => ({ ...r, canUndo: !!undo && !r.undone })),
      apiPort: require('./api').PORT,
      // How fast the repeating checks run now: 1 = normal, more = spread out (on battery or hot), and why.
      runtime: { ...this.runtime },
      power: { speed: this.speed(), why: power.reason({ saving: this.store.settings.powerSave !== false, ...this.power }), onBattery: !!this.power.onBattery, thermal: this.power.thermal },
    };
  }

  safePlan() {
    try { return remedy.plan(this, this.store.settings.fix, 'watch').map(({ target, ...s }) => ({ ...s, target: target && target.path ? { type: target.type, path: target.path } : target })); } catch (_) { return []; }
  }

  publicStatus() {
    const s = this.snapshot();
    return { lastScan: s.lastScan, watchers: s.watchers, pausedAll: s.pausedAll, guard: s.guard, running: s.agents.filter((a) => a.running.length).map((a) => ({ id: a.id, score: a.score, state: a.state })) };
  }
}

module.exports = { Engine, WATCHERS };
