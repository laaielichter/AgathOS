'use strict';
// AgathOS - what is wrong with one MCP server definition, with no state.
//
// This is the stateless half of the Gatekeeper checks (#23): the parsing of
// MCP settings files and the checks on a single server definition. It knows
// nothing about approvals, so it never says mcp.new or mcp.changed; the app
// adds those in core/inventory.js, where the person's approvals live. The
// plugin carries a copy of this file, so check-file can run the same checks
// on a settings file someone shared, before it is added anywhere.
// This file only reads values it is given. It starts no program and writes
// no file.
const path = require('path');
const C = require('./catalog');
const { findSecrets } = require('./textscan');
const links = require('./links');

// A temp / download folder in a command line. JSON configs may write a
// Windows path with either kind of slash, while macOS uses /tmp, /var/folders
// and /private/var/folders. Whole path components only: a project folder such
// as /Users/me/projects/tmpl is not a temp folder.
const ODD_PATH_RE = /(?:^|[\\/\s"'])(?:(?:temp|tmp|downloads)(?=[\\/\s"']|$)|(?:private[\\/]var[\\/]folders|var[\\/]folders)(?=[\\/\s"']|$))/i;
const hasOddPath = (text) => ODD_PATH_RE.test(String(text || ''));


// ---------- MCP configs ----------
function tomlVal(v) {
  try { return JSON.parse(v); } catch (_) {}
  if (/^'.*'$/.test(v)) return v.slice(1, -1);
  // TOML allows a comma after the last item of an array.
  if (/^\[.*\]$/.test(v)) {
    const flat = v.replace(/,\s*\]$/, ']');
    try { return JSON.parse(flat); } catch (_) {}
    try { return JSON.parse(flat.replace(/'/g, '"')); } catch (_) {}
  }
  if (/^\{.*\}$/.test(v)) {
    const o = {};
    for (const m of v.slice(1, -1).matchAll(/("?)([\w.-]+)\1\s*=\s*("([^"]*)"|'([^']*)'|[^,]+)/g)) o[m[2]] = m[4] ?? m[5] ?? m[3].trim();
    return o;
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v.replace(/^"|"$/g, '');
}

// Are all brackets of a TOML value closed? (An array or inline table can run over several lines.)
function tomlClosed(s) {
  let depth = 0;
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '\\' && q === '"') i++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
  }
  return depth <= 0;
}

function parseTomlMcp(text) {
  // Minimal TOML subset for [mcp_servers.<name>] tables (Codex CLI, Grok Build).
  const servers = {};
  let cur = null;
  let sub = null;
  const lines = text.split(/\r?\n/);
  const clean = (raw) => raw.replace(/\s+#.*$/, '').trim();
  for (let i = 0; i < lines.length; i++) {
    const line = clean(lines[i]);
    if (!line) continue;
    const t = line.match(/^\[mcp_servers\.("?)([^\]"]+)\1(?:\.(env|headers))?\]$/);
    if (t) { cur = servers[t[2]] = servers[t[2]] || { env: {} }; sub = t[3] || null; continue; }
    if (line.startsWith('[')) { cur = null; continue; }
    if (!cur) continue;
    const kv = line.match(/^("?)([\w.-]+)\1\s*=\s*(.+)$/);
    if (!kv) continue;
    let raw = kv[3].trim();
    while (/^[[{]/.test(raw) && !tomlClosed(raw) && i + 1 < lines.length) raw += ' ' + clean(lines[++i]);
    const val = tomlVal(raw);
    if (sub) { cur[sub] = cur[sub] || {}; cur[sub][kv[2]] = val; } else cur[kv[2]] = val;
  }
  return servers;
}

function serversFromJson(json) {
  if (!json || typeof json !== 'object') return {};
  const out = {};
  const add = (obj) => { if (obj && typeof obj === 'object') Object.assign(out, obj); };
  add(json.mcpServers);
  add(json.servers);
  add(json['amp.mcpServers']);   // Amp
  add(json.context_servers);     // Zed
  if (json.mcp && typeof json.mcp === 'object') {
    if (json.mcp.servers) add(json.mcp.servers);
    // opencode, Crush and Grok CLI: "mcp": { "<name>": { command | url ... } }
    else for (const [n, v] of Object.entries(json.mcp)) if (v && typeof v === 'object' && (v.command || v.url || v.type)) out[n] = v;
  }
  if (json['mcp.servers']) add(json['mcp.servers']);
  // Claude Code keeps per-project servers in ~/.claude.json -> projects[path].mcpServers
  if (json.projects && typeof json.projects === 'object') {
    for (const [proj, p] of Object.entries(json.projects)) {
      if (p && p.mcpServers) for (const [n, s] of Object.entries(p.mcpServers)) out[`${n} (${path.basename(proj)})`] = s;
    }
  }
  // Continue: experimental.modelContextProtocolServers = [{transport:{...}}]
  const cont = json.experimental && json.experimental.modelContextProtocolServers;
  if (Array.isArray(cont)) cont.forEach((s, i) => { out[`server-${i + 1}`] = s.transport || s; });
  return out;
}

function pkgFrom(command, args) {
  const a = (args || []).map(String);
  const cmd = String(command || '').toLowerCase().replace(/\.(cmd|exe)$/, '').split(/[\\/]/).pop();
  if (['npx', 'bunx', 'pnpm', 'yarn', 'uvx', 'pipx'].includes(cmd) || (cmd === 'npm' && a[0] === 'exec')) {
    const spec = a.find((x) => !x.startsWith('-') && x !== 'dlx' && x !== 'exec' && x !== 'run');
    if (!spec) return null;
    const m = spec.match(/^(@?[^@\s]+)(?:@(.+))?$/);
    return m ? { name: m[1], version: m[2] || null, runner: cmd } : null;
  }
  return null;
}

// The checks on one definition. `linkCheck: false` turns off the host-name
// checks, the way the person's setting does in the app.
function checkServer(name, def, { linkCheck = true } = {}) {
  const transport = def.url || def.serverUrl || def.httpUrl ? 'http' : 'stdio';
  // Formats differ per tool: command as string (most), as array (opencode/Crush) or as {path,args} (Zed).
  let command = def.command || '';
  let args = Array.isArray(def.args) ? def.args.map(String) : [];
  if (Array.isArray(command)) { args = command.slice(1).map(String).concat(args); command = String(command[0] || ''); }
  else if (command && typeof command === 'object') { args = (Array.isArray(command.args) ? command.args.map(String) : []).concat(args); command = String(command.path || ''); }
  const url = def.url || def.serverUrl || def.httpUrl || '';
  const env = def.env || def.environment || (def.command && def.command.env) || {};
  const headers = def.headers || {};
  const definition = JSON.stringify({ command, args, url, envKeys: Object.keys(env).sort(), headerKeys: Object.keys(headers).sort() });
  const pkg = pkgFrom(command, args);
  const reasons = [];
  let state = 'calm';
  const bump = (s) => { if (s === 'alarm' || (s === 'watch' && state === 'calm')) state = s; };

  if (pkg) {
    const bad = C.KNOWN_BAD_PACKAGES.find((b) => b.name === pkg.name);
    if (bad && (bad.anyVersionRisk || !pkg.version || bad.versions.includes(pkg.version))) {
      reasons.push({ key: 'mcp.malicious', params: { pkg: pkg.name + (pkg.version ? '@' + pkg.version : '') }, sev: 'alarm' }); bump('alarm');
    }
    if (!pkg.version || /^(latest|next|\*)$/.test(pkg.version)) {
      reasons.push({ key: 'mcp.unpinned', params: { pkg: pkg.name }, sev: 'watch' }); bump('watch');
    }
  }
  // Give findSecrets() the NAME=value pairs, not just the values: providers
  // without a recognisable prefix (Mistral, Cohere, …) are found by their name (#55).
  const envPairs = Object.entries(env).map(([key, value]) => `${key}=${String(value)}`);
  const joined = [command, ...args, url, ...envPairs, ...Object.values(headers).map(String)].join(' ');
  // An MCP server that is itself an agent: the program that calls it hands part of its work to another AI.
  const agentServer = links.agentMcpReason([command, ...args].join(' '));
  if (agentServer) { reasons.push(agentServer); bump('watch'); }
  const secrets = findSecrets(joined);
  if (secrets.length) { reasons.push({ key: 'mcp.inlineSecret', params: { kinds: [...new Set(secrets.map((s) => s.kind))].join(', ') }, sev: 'watch' }); bump('watch'); }
  if (url) {
    let host = '';
    try { host = new URL(url).hostname; } catch (_) {}
    if (/^http:/i.test(url) && !/^(localhost|127\.|\[::1\])/.test(host)) { reasons.push({ key: 'mcp.remoteHttp', params: { host }, sev: 'watch' }); bump('watch'); }
    else reasons.push({ key: 'mcp.remote', params: { host }, sev: 'calm' });
    // A tunnel, a site that only collects what is sent to it, or a name that pretends to be a provider.
    if (linkCheck) for (const r of links.hostReasons(String(host).toLowerCase())) { reasons.push(r); bump(r.sev); }
  }
  if (hasOddPath(joined)) { reasons.push({ key: 'mcp.oddPath', params: {}, sev: 'watch' }); bump('watch'); }
  if (/(curl|wget|iwr|irm)[^|]*\|\s*(bash|sh|iex|powershell)|-enc(odedcommand)?\s/i.test(joined)) {
    reasons.push({ key: 'mcp.shellPipe', params: {}, sev: 'alarm' }); bump('alarm');
  }
  return { name, transport, command, args, url, pkg, definition, state, reasons };
}


module.exports = { tomlVal, tomlClosed, parseTomlMcp, serversFromJson, pkgFrom, checkServer, hasOddPath };
