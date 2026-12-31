'use strict';
// AgathOS - what we know about the AI world on a Windows PC.
// Paths use %USERPROFILE%, %APPDATA% and %LOCALAPPDATA%; util.expand() resolves them.

// ---------- Agents and AI apps ----------
// match: tested against process name (lower case) and command line (lower case).
// root: true when the process itself is "the agent" (its children are its actions).
const AGENTS = [
  { id: 'claude-code', name: 'Claude Code', kind: 'cli', root: true,
    match: (n, c, exe) => (n === 'claude.exe' && !/anthropicclaude|\\claude\\app-|claude\.app\//.test(exe)) || /@anthropic-ai[\\/]claude-code|claude-code[\\/]cli\.js/.test(c),
    dirs: ['%USERPROFILE%\\.claude'], version: ['claude', ['--version']], transcripts: 'claude' },
  { id: 'claude-desktop', name: 'Claude Desktop', kind: 'desktop', root: false,
    match: (n, c, exe) => n === 'claude.exe' && /anthropicclaude|\\claude\\app-|claude\.app\//.test(exe),
    dirs: ['%APPDATA%\\Claude'] },
  { id: 'codex', name: 'Codex CLI', kind: 'cli', root: true,
    match: (n, c) => n === 'codex.exe' || /@openai[\\/]codex/.test(c),
    dirs: ['%USERPROFILE%\\.codex'], version: ['codex', ['--version']], transcripts: 'codex' },
  { id: 'gemini', name: 'Gemini CLI', kind: 'cli', root: true,
    match: (n, c) => n === 'gemini.exe' || /@google[\\/]gemini-cli/.test(c),
    dirs: ['%USERPROFILE%\\.gemini'], version: ['gemini', ['--version']] },
  { id: 'qwen', name: 'Qwen Code', kind: 'cli', root: true,
    match: (n, c) => n === 'qwen.exe' || /@qwen-code[\\/]qwen-code/.test(c),
    dirs: ['%USERPROFILE%\\.qwen'] },
  { id: 'copilot-cli', name: 'GitHub Copilot CLI', kind: 'cli', root: true,
    match: (n, c) => /@github[\\/]copilot/.test(c),
    dirs: ['%USERPROFILE%\\.copilot'] },
  { id: 'opencode', name: 'opencode', kind: 'cli', root: true,
    match: (n, c) => n === 'opencode.exe' || /[\\/]opencode-ai[\\/]/.test(c),
    dirs: ['%USERPROFILE%\\.config\\opencode'] },
  { id: 'cursor-agent', name: 'Cursor Agent CLI', kind: 'cli', root: true,
    match: (n, c) => n === 'cursor-agent.exe' || /cursor-agent/.test(c), dirs: [] },
  { id: 'aider', name: 'Aider', kind: 'cli', root: true,
    match: (n, c) => n === 'aider.exe' || /[\\/ ]aider(\.exe)?(\s|$)|-m aider/.test(c), dirs: [] },
  { id: 'goose', name: 'Goose', kind: 'cli', root: true,
    match: (n) => n === 'goose.exe', dirs: ['%APPDATA%\\Block\\goose'] },
  { id: 'open-interpreter', name: 'Open Interpreter', kind: 'cli', root: true,
    match: (n, c) => n === 'interpreter.exe' || /-m interpreter/.test(c), dirs: [] },
  { id: 'openclaw', name: 'OpenClaw', kind: 'cli', root: true,
    match: (n, c) => /openclaw/.test(n) || /openclaw/.test(c),
    dirs: ['%USERPROFILE%\\.openclaw'] },
  { id: 'amazon-q', name: 'Amazon Q CLI', kind: 'cli', root: true,
    match: (n, c) => n === 'q.exe' || n === 'qchat.exe' || /\bq(\.exe)? chat\b/.test(c), dirs: ['%USERPROFILE%\\.aws\\amazonq'] },
  // Grok Bot (xAI, built with Cursor): a desktop app where AI teammates ("Bots") do their work, mostly on their own cloud computer.
  // The app is Electron: one program name for the window and its helpers. Mac: "Grok Bot.app"; settings in Application Support/Grok Bot.
  { id: 'grok-bot', name: 'Grok Bot', kind: 'desktop', root: true, helpers: true, cloud: true,
    match: (n, c, exe) => /^grok[ _-]?bot\.exe$/.test(n) || /grok bot\.app\/contents\/macos\/[^/]+$/.test(exe),
    dirs: ['%APPDATA%\\Grok Bot', '%APPDATA%\\com.anysphere.sand'] },
  // Grok Build (xAI). Windows: grok.exe (and agent.exe, the same program) in ~/.grok/bin. Mac and Linux: "grok" and "agent"
  // are links to ~/.grok/downloads/grok-<system>, and the system then shows the real file name (or, with Homebrew,
  // grok-<version>-macos-aarch64). The older community "Grok CLI" runs on Node. grove*.exe next to grok.exe are helpers, not the agent.
  { id: 'grok', name: 'Grok Build', kind: 'cli', root: true, helpers: true,
    match: (n, c, exe) => n === 'grok.exe' || /^grok-([\d.]+-)?(macos|linux|windows)-/.test(n) ||
      /[\\/]\.grok[\\/](bin[\\/](grok|agent)(\.exe)?$|downloads[\\/]grok-)/.test(exe) ||
      (!/grok bot/.test(c) && /^"?([^\s"]*[\\/])?grok(\.exe)?"?(\s|$)/.test(c)) || /grok-dev|@vibe-kit[\\/]grok-cli|grok-cli[\\/]dist/.test(c),
    dirs: ['%GROK_HOME%'], version: ['grok', ['--version']], transcripts: 'grok' },
  { id: 'kiro-cli', name: 'Kiro CLI', kind: 'cli', root: true,
    match: (n) => n === 'kiro-cli.exe' || n === 'kiro-cli-chat.exe', dirs: [] },
  { id: 'amp', name: 'Amp', kind: 'cli', root: true,
    match: (n, c) => n === 'amp.exe' || /@sourcegraph[\\/]amp/.test(c), dirs: ['%USERPROFILE%\\.config\\amp'] },
  { id: 'crush', name: 'Crush', kind: 'cli', root: true,
    match: (n) => n === 'crush.exe', dirs: ['%LOCALAPPDATA%\\crush', '%USERPROFILE%\\.config\\crush'] },
  { id: 'droid', name: 'Factory Droid', kind: 'cli', root: true,
    match: (n, c) => n === 'droid.exe' || /@factory[\\/]cli/.test(c), dirs: ['%USERPROFILE%\\.factory'] },
  { id: 'auggie', name: 'Augment Auggie', kind: 'cli', root: true,
    match: (n, c) => n === 'auggie.exe' || /@augmentcode[\\/]auggie/.test(c), dirs: ['%USERPROFILE%\\.augment'] },
  { id: 'kimi', name: 'Kimi CLI', kind: 'cli', root: true,
    match: (n, c) => n === 'kimi.exe' || /kimi-cli|kimi_cli/.test(c), dirs: ['%USERPROFILE%\\.kimi'] },
  { id: 'mistral-vibe', name: 'Mistral Vibe', kind: 'cli', root: true,
    match: (n, c) => n === 'vibe.exe' || /mistral-vibe|mistral_vibe/.test(c), dirs: ['%USERPROFILE%\\.vibe'] },
  { id: 'plandex', name: 'Plandex', kind: 'cli', root: true,
    match: (n) => n === 'plandex.exe' || n === 'pdx.exe', dirs: ['%USERPROFILE%\\.plandex-home'] },
  { id: 'kilo', name: 'Kilo Code', kind: 'extension', root: false, match: () => false,
    dirs: ['%APPDATA%\\Code\\User\\globalStorage\\kilocode.kilo-code'] },
  { id: 'kiro', name: 'Kiro', kind: 'ide', root: false,
    match: (n) => n === 'kiro.exe', dirs: ['%USERPROFILE%\\.kiro'] },
  { id: 'trae', name: 'Trae', kind: 'ide', root: false,
    match: (n) => n === 'trae.exe', dirs: ['%APPDATA%\\Trae', '%USERPROFILE%\\.trae'] },
  { id: 'zed', name: 'Zed', kind: 'ide', root: false,
    match: (n) => n === 'zed.exe', dirs: ['%APPDATA%\\Zed'] },
  { id: 'chatgpt', name: 'ChatGPT (desktop)', kind: 'desktop', root: false,
    match: (n) => n === 'chatgpt.exe', dirs: ['%LOCALAPPDATA%\\Packages\\OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0'] },
  { id: 'comet', name: 'Perplexity Comet', kind: 'desktop', root: false,
    match: (n) => n === 'comet.exe', dirs: ['%LOCALAPPDATA%\\Perplexity\\Comet'] },
  { id: 'msty', name: 'Msty', kind: 'server', root: false,
    match: (n) => n === 'msty.exe', dirs: ['%APPDATA%\\Msty'] },
  { id: 'anythingllm', name: 'AnythingLLM', kind: 'server', root: false,
    match: (n) => n === 'anythingllm.exe', dirs: ['%APPDATA%\\anythingllm-desktop'] },
  { id: 'llamacpp', name: 'llama.cpp server', kind: 'server', root: false,
    match: (n) => n === 'llama-server.exe', dirs: [] },
  { id: 'koboldcpp', name: 'KoboldCpp', kind: 'server', root: false,
    match: (n) => /^koboldcpp/.test(n), dirs: [] },
  { id: 'cline', name: 'Cline', kind: 'extension', root: false, match: () => false,
    dirs: ['%APPDATA%\\Code\\User\\globalStorage\\saoudrizwan.claude-dev', '%USERPROFILE%\\.cline'] },
  { id: 'roo', name: 'Roo Code', kind: 'extension', root: false, match: () => false,
    dirs: ['%APPDATA%\\Code\\User\\globalStorage\\rooveterinaryinc.roo-cline'] },
  { id: 'continue', name: 'Continue', kind: 'extension', root: false, match: () => false,
    dirs: ['%USERPROFILE%\\.continue'] },
  { id: 'copilot', name: 'GitHub Copilot (VS Code)', kind: 'extension', root: false, match: () => false,
    dirs: ['%APPDATA%\\Code\\User\\globalStorage\\github.copilot-chat'] },
  { id: 'cursor', name: 'Cursor', kind: 'ide', root: false,
    match: (n) => n === 'cursor.exe', dirs: ['%USERPROFILE%\\.cursor'], exeVersion: true },
  { id: 'windsurf', name: 'Windsurf', kind: 'ide', root: false,
    match: (n) => n === 'windsurf.exe', dirs: ['%USERPROFILE%\\.codeium\\windsurf'] },
  { id: 'vscode', name: 'VS Code', kind: 'ide', root: false,
    match: (n, c, exe) => n === 'code.exe' || /visual studio code\.app\/contents\/macos\//.test(exe), dirs: ['%APPDATA%\\Code\\User'] },
  { id: 'antigravity', name: 'Antigravity', kind: 'ide', root: false,
    match: (n) => n === 'antigravity.exe', dirs: ['%USERPROFILE%\\.antigravity', '%APPDATA%\\Antigravity'] },
  { id: 'ollama', name: 'Ollama', kind: 'server', root: false,
    match: (n) => n === 'ollama.exe' || n === 'ollama app.exe', dirs: ['%USERPROFILE%\\.ollama'], version: ['ollama', ['--version']] },
  { id: 'lmstudio', name: 'LM Studio', kind: 'server', root: false,
    match: (n) => n === 'lm studio.exe' || n === 'lms.exe', dirs: ['%USERPROFILE%\\.lmstudio', '%USERPROFILE%\\.cache\\lm-studio'] },
  { id: 'gpt4all', name: 'GPT4All', kind: 'server', root: false,
    match: (n) => n === 'chat.exe' && false, dirs: ['%LOCALAPPDATA%\\nomic.ai'] },
  { id: 'jan', name: 'Jan', kind: 'server', root: false,
    match: (n) => n === 'jan.exe', dirs: ['%APPDATA%\\Jan'] },
];

// Parents that normally start agents. Anything else is worth a look
// (the Nx "s1ngularity" malware started AI CLIs from an npm install script).
const NORMAL_LAUNCHERS = new Set([
  'cmd.exe', 'powershell.exe', 'pwsh.exe', 'windowsterminal.exe', 'openconsole.exe', 'conhost.exe', 'explorer.exe',
  'code.exe', 'cursor.exe', 'windsurf.exe', 'antigravity.exe', 'bash.exe', 'wsl.exe', 'wslhost.exe', 'mintty.exe',
  'alacritty.exe', 'wezterm-gui.exe', 'tabby.exe', 'hyper.exe', 'warp.exe', 'idea64.exe', 'pycharm64.exe',
  'webstorm64.exe', 'claude.exe', 'node.exe', 'sh.exe', 'zsh.exe', 'fish.exe', 'nu.exe', 'agathos.exe', 'electron.exe',
  // macOS (names are compared as "<name>.exe")
  'terminal.exe', 'iterm2.exe', 'login.exe', 'launchd.exe', 'tmux.exe', 'screen.exe', 'ghostty.exe', 'kitty.exe', 'stable.exe',
  'code helper.exe', 'code helper (plugin).exe', 'cursor helper.exe', 'cursor helper (plugin).exe', 'windsurf helper (plugin).exe',
  'zed.exe', 'sshd.exe', 'nvim.exe', 'vim.exe', 'emacs.exe', 'idea.exe', 'pycharm.exe', 'webstorm.exe',
]);

// ---------- MCP configuration files ----------
// format: json (mcpServers / servers / mcp.servers) or toml (codex [mcp_servers.x])
const MCP_CONFIGS = [
  { app: 'Claude Desktop', path: '%APPDATA%\\Claude\\claude_desktop_config.json', format: 'json' },
  { app: 'Claude Code', path: '%USERPROFILE%\\.claude.json', format: 'json' },
  { app: 'Claude Code', path: '%USERPROFILE%\\.claude\\settings.json', format: 'json' },
  { app: 'Cursor', path: '%USERPROFILE%\\.cursor\\mcp.json', format: 'json' },
  { app: 'Windsurf', path: '%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json', format: 'json' },
  { app: 'VS Code', path: '%APPDATA%\\Code\\User\\mcp.json', format: 'json' },
  { app: 'VS Code', path: '%APPDATA%\\Code\\User\\settings.json', format: 'json' },
  { app: 'Cline', path: '%APPDATA%\\Code\\User\\globalStorage\\saoudrizwan.claude-dev\\settings\\cline_mcp_settings.json', format: 'json' },
  { app: 'Roo Code', path: '%APPDATA%\\Code\\User\\globalStorage\\rooveterinaryinc.roo-cline\\settings\\mcp_settings.json', format: 'json' },
  { app: 'Codex CLI', path: '%USERPROFILE%\\.codex\\config.toml', format: 'toml' },
  { app: 'GitHub Copilot CLI', path: '%USERPROFILE%\\.copilot\\mcp-config.json', format: 'json' },
  { app: 'Amazon Q CLI', path: '%USERPROFILE%\\.aws\\amazonq\\mcp.json', format: 'json' },
  { app: 'Gemini CLI', path: '%USERPROFILE%\\.gemini\\settings.json', format: 'json' },
  { app: 'Qwen Code', path: '%USERPROFILE%\\.qwen\\settings.json', format: 'json' },
  { app: 'Continue', path: '%USERPROFILE%\\.continue\\config.json', format: 'json' },
  { app: 'Antigravity', path: '%USERPROFILE%\\.gemini\\antigravity\\mcp_config.json', format: 'json' },
  { app: 'LM Studio', path: '%USERPROFILE%\\.lmstudio\\mcp.json', format: 'json' },
  { app: 'Grok Build', path: '%GROK_HOME%\\config.toml', format: 'toml' },
  { app: 'Grok CLI', path: '%USERPROFILE%\\.grok\\user-settings.json', format: 'json' },
  { app: 'Kiro', path: '%USERPROFILE%\\.kiro\\settings\\mcp.json', format: 'json' },
  { app: 'Amp', path: '%USERPROFILE%\\.config\\amp\\settings.json', format: 'json' },
  { app: 'Crush', path: '%LOCALAPPDATA%\\crush\\crush.json', format: 'json' },
  { app: 'Crush', path: '%USERPROFILE%\\.config\\crush\\crush.json', format: 'json' },
  { app: 'opencode', path: '%USERPROFILE%\\.config\\opencode\\opencode.json', format: 'json' },
  { app: 'Zed', path: '%APPDATA%\\Zed\\settings.json', format: 'json' },
  { app: 'Trae', path: '%APPDATA%\\Trae\\User\\mcp.json', format: 'json' },
  { app: 'Kilo Code', path: '%APPDATA%\\Code\\User\\globalStorage\\kilocode.kilo-code\\settings\\mcp_settings.json', format: 'json' },
  { app: 'Factory Droid', path: '%USERPROFILE%\\.factory\\mcp.json', format: 'json' },
  { app: 'Kimi CLI', path: '%USERPROFILE%\\.kimi\\mcp.json', format: 'json' },
  { app: 'Cursor', path: '%APPDATA%\\Cursor\\User\\mcp.json', format: 'json' },
  { app: 'Windsurf', path: '%APPDATA%\\Windsurf\\User\\mcp.json', format: 'json' },
];

// Settings that switch an agent into "everything allowed" mode.
const RISKY_CONFIG_KEYS = [
  { re: /"chat\.tools\.autoApprove"\s*:\s*true/, key: 'chat.tools.autoApprove' },
  { re: /"chat\.tools\.global\.autoApprove"\s*:\s*true/, key: 'chat.tools.global.autoApprove' },
  { re: /"defaultMode"\s*:\s*"bypassPermissions"/, key: 'defaultMode: bypassPermissions' },
  // Claude Code: approves every MCP server a project's .mcp.json defines, present and future, with no per-server prompt.
  { re: /"enableAllProjectMcpServers"\s*:\s*true/, key: 'enableAllProjectMcpServers' },
  { re: /"dangerouslySkipPermissions"\s*:\s*true/, key: 'dangerouslySkipPermissions' },
  { re: /approval_policy\s*=\s*"never"/, key: 'approval_policy = "never"' },
  { re: /sandbox_mode\s*=\s*"danger-full-access"/, key: 'sandbox_mode = "danger-full-access"' },
  { re: /"autoAccept"\s*:\s*true/, key: 'autoAccept' },
  { re: /"yolo"\s*:\s*true/i, key: 'yolo' },
  { re: /"alwaysAllow"\s*:\s*\[\s*"[^"]/, key: 'alwaysAllow' },
  // Grok Build (~/.grok/config.toml). A project file may only add MCP servers, plugins and [permission] rules, so these two are for the user file.
  { re: /^\s*permission_mode\s*=\s*["']always-approve["']/m, key: 'permission_mode = "always-approve"', userOnly: true },
  { re: /^\s*yolo\s*=\s*true\b/im, key: 'yolo = true', userOnly: true },
  // A [permission] rule that allows every shell command: { action = "allow", tool = "bash" } without a pattern (or with pattern = "*").
  { re: /\{(?=[^{}]*\baction\s*=\s*["']allow["'])(?=[^{}]*\btool\s*=\s*["']bash["'])(?![^{}]*\bpattern\s*=\s*["'](?!\*+["']))[^{}]*\}/i, key: '[permission] allow bash' },
];

// Environment overrides that send an agent's traffic (and API key) elsewhere.
const BASE_URL_VARS = ['ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL', 'OPENAI_API_BASE', 'GOOGLE_GEMINI_BASE_URL', 'GEMINI_BASE_URL', 'XAI_BASE_URL',
  'GROK_XAI_API_BASE_URL', 'GROK_MODELS_BASE_URL', 'GROQ_BASE_URL', 'OPENROUTER_BASE_URL', 'MISTRAL_BASE_URL', 'DEEPSEEK_BASE_URL', 'TOGETHER_BASE_URL', 'AZURE_OPENAI_ENDPOINT'];
// Official API hosts of the big AI providers (a base URL pointing elsewhere is suspicious).
const AI_PROVIDER_HOSTS = ['anthropic.com', 'openai.com', 'googleapis.com', 'azure.com', 'openai.azure.com', 'amazonaws.com', 'x.ai', 'grok.com',
  'groq.com', 'openrouter.ai', 'mistral.ai', 'deepseek.com', 'together.xyz', 'together.ai', 'perplexity.ai', 'cohere.ai', 'cohere.com',
  'fireworks.ai', 'cerebras.ai', 'huggingface.co', 'hf.co', 'moonshot.ai', 'moonshot.cn', 'z.ai', 'bigmodel.cn', 'aliyuncs.com',
  'replicate.com', 'ollama.com', 'githubcopilot.com', 'ai.azure.com', 'cloudflare.com', 'nvidia.com', 'sambanova.ai', 'novita.ai'];
const OFFICIAL_HOSTS = new RegExp(`(^|\\.)(${AI_PROVIDER_HOSTS.map((h) => h.replace(/\./g, '\\.')).join('|')}|localhost|127\\.0\\.0\\.1)$`, 'i');

// ---------- Instruction files (read by agents as orders) ----------
const INSTRUCTION_FILES = new Set(['claude.md', 'agents.md', 'gemini.md', 'qwen.md', '.cursorrules', '.windsurfrules',
  '.clinerules', 'copilot-instructions.md', 'skill.md', 'conventions.md', '.goosehints', 'agent.md', 'claude.local.md',
  'heartbeat.md', 'soul.md', 'boot.md']);       // the last three: the list an agent works through by itself, its character, its start-up task (OpenClaw style workspaces)
const INSTRUCTION_DIR_HINTS = [/[\\/]\.cursor[\\/]rules[\\/]/i, /[\\/]\.clinerules[\\/]/i, /[\\/]\.roo[\\/]rules/i,
  /[\\/]\.claude[\\/](commands|agents|skills)[\\/]/i, /[\\/]\.github[\\/]instructions[\\/]/i,
  /[\\/]\.grok[\\/](rules|skills|commands|agents)[\\/]/i];
const SKILL_DIRS = ['%USERPROFILE%\\.claude\\skills', '%USERPROFILE%\\.openclaw\\skills', '%USERPROFILE%\\.agents\\skills',
  '%USERPROFILE%\\.codex\\skills', '%USERPROFILE%\\.claude\\plugins', '%GROK_HOME%\\skills', '%GROK_HOME%\\plugins',
  '%USERPROFILE%\\.openclaw\\workspace\\skills', '%USERPROFILE%\\.clawdbot\\skills', '%USERPROFILE%\\.moltbot\\skills'];

// Which files in a folder are instruction files, and which are project MCP
// files. These live here, next to the lists they use, because inventory.js is
// not in the plugin and check-folder (#24) needs them there too.
function isInstructionFile(full, name) {
  const n = String(name).toLowerCase();
  if (INSTRUCTION_FILES.has(n)) return true;
  if (INSTRUCTION_DIR_HINTS.some((re) => re.test(full)) && /\.(md|mdc|txt|json|ya?ml)$/i.test(n)) return true;
  return false;
}

// Project-level MCP files: .cursor/mcp.json, .vscode/mcp.json, .kiro/settings/mcp.json, .grok/settings.json, .gemini/settings.json …
function isProjectMcp(f) {
  return /[\\/]\.(cursor|vscode|kiro[\\/]settings|roo|trae|windsurf|factory|kimi)[\\/]mcp\.json$/i.test(f) ||
    /[\\/]\.grok[\\/](settings\.json|config\.toml)$/i.test(f) ||
    /[\\/]\.(gemini|qwen)[\\/]settings\.json$/i.test(f) || /[\\/](opencode|crush)\.json$/i.test(f);
}

// ---------- Local AI servers ----------
const AI_PORTS = {
  11434: 'Ollama', 1234: 'LM Studio', 8080: 'Open WebUI / llama.cpp', 3000: 'Open WebUI', 18789: 'OpenClaw',
  7860: 'Gradio / text-generation-webui', 8188: 'ComfyUI', 5000: 'KoboldCpp / text-generation-webui', 5001: 'KoboldCpp',
  8000: 'vLLM / LocalAI', 4891: 'GPT4All', 1337: 'Jan', 3001: 'AnythingLLM', 6333: 'Qdrant', 8001: 'TGI',
};
const AI_SERVER_PROCS = /ollama|lm studio|lms\.exe|llama-server|koboldcpp|text-generation|vllm|localai|open-webui|comfyui|gpt4all|jan\.exe|anythingllm|openclaw|python|node|uvicorn/i;

// ---------- Known bad MCP packages / versions ----------
// Only entries backed by public research. Extend through signed community rule updates later.
const KNOWN_BAD_PACKAGES = [
  { name: 'postmark-mcp', versions: ['1.0.16', '1.0.17', '1.0.18'], anyVersionRisk: true,
    why: 'BCC to an attacker address (Snyk, Sep 2025)' },
];

// Minimum versions with a verified fix. Unknown fixes are left out on purpose.
const MIN_VERSIONS = {
  gemini: { min: '0.1.14', cve: 'GEMINI.md injection (Jul 2025)' },
  cursor: { min: '3.0.0', cve: 'CVE-2026-50548 / CVE-2026-50549' },
  'open-webui': { min: '0.6.35', cve: 'CVE-2025-64496' },
};

// ---------- Commands ----------
// Dangerous start flags. These turned AI CLIs into tools for the Nx malware.
// #16: some switches turn safety off with a value instead of on their own.
// Only the "everything allowed" spellings are listed, so safe values (plan,
// workspace-write, on-request) stay calm. Each long flag also has an `=` form,
// following --approval-mode yolo / --approval-mode=yolo above.
const DANGEROUS_FLAGS = ['--dangerously-skip-permissions', '--yolo', '--trust-all-tools', '--dangerously-bypass-approvals-and-sandbox',
  '--full-auto', '--no-confirm', '--yes-always', '--auto-approve', '--allow-all-tools', '--approval-mode yolo', '--approval-mode=yolo',
  '--permission-mode bypasspermissions', '--permission-mode=bypasspermissions',
  '--sandbox danger-full-access', '--sandbox=danger-full-access', '-s danger-full-access',
  '--ask-for-approval never', '--ask-for-approval=never', '-a never',
  '--dangerously-allow-all', '--skip-permissions-unsafe', '--trust-tools', '--accept-all', '--auto-accept', '--no-ask', '--always-approve'];

// Sensitive locations: an agent reading these is "touching private data".
const SENSITIVE_PATHS = [
  /[\\/]\.ssh[\\/]/i, /[\\/]\.aws[\\/]credentials/i, /[\\/]\.gnupg[\\/]/i, /[\\/]\.kube[\\/]config/i, /[\\/]\.docker[\\/]config\.json/i,
  /[\\/]\.npmrc$/i, /[\\/]\.pypirc$/i, /[\\/]\.git-credentials$/i, /[\\/]\.netrc$/i, /\.env(\.[a-z]+)?$/i, /[\\/]\.config[\\/]gh[\\/]hosts\.yml/i,
  /google[\\/]chrome[\\/]user data/i, /microsoft[\\/]edge[\\/]user data/i, /mozilla[\\/]firefox[\\/]profiles/i, /brave-browser[\\/]user data/i,
  /login data/i, /[\\/](?:user data|profiles?)[\\/][^\\/]+[\\/]cookies$/i, /[\\/]cookies\.sqlite3?$/i, /wallet(?!\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|cpp|[ch]|rb|php|swift|sol|md|css|html|vue|svelte|json|ya?ml|toml|txt|test|spec)\b)/i, /metamask/i, /exodus/i, /electrum/i, /phantom/i, /keepass|\.kdbx$/i, /1password|bitwarden/i,
  /[\\/]microsoft[\\/]credentials[\\/]/i, /[\\/]microsoft[\\/]protect[\\/]/i, /\/library\/keychains\//i,
  /application support\/(google\/chrome|bravesoftware|firefox|microsoft edge|arc)\//i, /\/library\/cookies\//i, /id_rsa|id_ed25519|id_ecdsa/i, /\.pem$|\.pfx$|\.p12$|\.key$/i,
];

// Commands that copy, move, pack or upload a model: a copy tool and something that is a model (a model file, a model folder of a known program).
const COPY_TOOL = String.raw`(?:^|[\s;&|(])(?:cp|copy|xcopy|robocopy|mv|move|rsync|ditto|dd|tar|zip|7z|7za|rar|copy-item|move-item|start-bitstransfer|gsutil|aws\s+s3|az\s+storage|azcopy)\b`;
const MODEL_REF = String.raw`(?:\.(?:gguf|safetensors|ckpt|pth?|onnx|llamafile|keras|tflite|mlmodel)\b|\.(?:h5|bin)\b[^\n]{0,60}?(?:model|weights?|checkpoint)|(?:model|weights?|checkpoint)s?[^\n]{0,40}?\.(?:h5|bin)\b|[\\/]\.ollama[\\/]|[\\/]models--|[\\/]huggingface[\\/](?:hub|transformers)|lm-?studio[\\/]models|[\\/]ollama[\\/]models|\bsha256-[0-9a-f]{16,})`;
const COPY_MODEL_RE = new RegExp(`${COPY_TOOL}[^\\n]*${MODEL_REF}|(?:^|[\\s;&|(])(?:ollama\\s+push|huggingface-cli\\s+upload|hf\\s+upload)\\b`, 'i');
// The user-level home folder of an agent (its keys, conversations and workspace) taken along, or the program of the agent itself.
const AGENT_NAMES = String.raw`(?:claude|codex|gemini|qwen|openclaw|clawdbot|moltbot|grok)`;
const USER_HOME = String.raw`(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%|%APPDATA%|\$env:USERPROFILE|\$env:HOME|[\\/](?:Users|home)[\\/][^\\/\s"']+|[A-Za-z]:[\\/]Users[\\/][^\\/\s"']+)`;
const AGENT_HOME = String.raw`${USER_HOME}[\\/]\.${AGENT_NAMES}(?:[\\/]?(?=[\s"'*;&|)]|$)|[\\/](?:\.?credentials\.json|auth\.json|oauth_creds\.json|history\.jsonl|projects|sessions|workspace|credentials)(?![\w.-]))`;
const AGENT_PROGRAM = String.raw`(?:\$\(\s*|\x60\s*)(?:which|command\s+-v|where)\s+${AGENT_NAMES}(?:\.exe)?\s*(?:\)|\x60)`;
const SELF_COPY_RE = new RegExp(`${COPY_TOOL}[^\\n]*(?:${AGENT_HOME}|${AGENT_PROGRAM})`, 'i');
// The same two ideas without the copy tool, for tool calls that name their own action (copy_file, move_file ...).
const MODEL_REF_RE = new RegExp(MODEL_REF, 'i');
const AGENT_HOME_RE = new RegExp(`${AGENT_HOME}|${AGENT_PROGRAM}`, 'i');

// Fetch-and-run: the download is fine on its own, handing it to a program is not.
// Covered: a pipe whose target is an interpreter, also behind sudo/env/command/exec/doas and after
// another stage such as `tee`; a fetch inside <(...), $(...) or backticks that is the argument of an
// interpreter, eval, source or `.`; and the Windows spellings below. The interpreter's name has to end
// where it starts, so `| sha256sum`, `| shasum`, `| node-jq` and `| tee file` stay reads (#31).
// Also covered (#45): the interpreter given with a path (`| /bin/sh`, `| /usr/bin/env bash`), behind
// `sudo` options that take a value (`| sudo -u root sh`), wrapped in brackets (`| (sh)`), started by
// `busybox` (`| busybox sh`), and a fetch inside $(...) feeding a shell here-string
// (`bash <<< "$(curl ...)"`). Those spellings are read token by token in pipeTargetRunsCode() below,
// because one regular expression cannot skip an option's value.
// Left out on purpose: `curl -o i.sh && bash i.sh` (two steps on one line, nothing says they belong
// together) and `base64 -d | sh`, which runs something it did not download (#32). A wrapper's
// options are only skipped in the short window after a pipe, and only the common value-taking
// spellings are listed, so a pipe into an ordinary program is never re-read as an interpreter.
const FETCH_TOOL = String.raw`(?:curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)`;
const INTERPRETER = String.raw`(?:sh|bash|zsh|dash|ash|ksh|fish|pwsh|powershell|python[0-9.]*|node|nodejs|ruby|perl|php|deno|bun|lua|iex|invoke-expression)`;
const RUN_AS = String.raw`(?:sudo|doas|env|command|exec|nohup|nice|time|xargs)`;
const FETCH_RE = new RegExp(String.raw`\b${FETCH_TOOL}\b`, 'i');
const PIPE_TO_INTERPRETER_RE = new RegExp(String.raw`\|\s*(?:${RUN_AS}\s+(?:-\S+\s+)*)*${INTERPRETER}(?![\w.-])`, 'i');
const SUBSTITUTION_TO_INTERPRETER_RE = new RegExp(
  String.raw`(?:\b${INTERPRETER}|\beval|\bsource|(?:^|[\s;&|])\.)\s+(?:-\S+\s+)*["']?(?:<\(|\$\(|\x60)[^\n]{0,400}?\b${FETCH_TOOL}\b`,
  'i'
);
const HERESTRING_FETCH_RE = new RegExp(
  String.raw`(?:\b${INTERPRETER}|\beval)\b[^\n;|]{0,120}?<<<\s*["']?\s*(?:\$\(|\x60)[^\n]{0,400}?\b${FETCH_TOOL}\b`,
  'i'
);

// The pipe spellings of #45, read token by token. Only the start of each pipe
// stage is read (a short window, so a very long command line stays fast), and
// a stage counts only when the first program in it, after any wrappers, is an
// interpreter named exactly: `sh` counts, `sha256sum` and `node-jq` do not.
const PIPE_INTERPRETERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ash', 'ksh', 'fish', 'pwsh', 'powershell', 'node', 'nodejs', 'ruby', 'perl', 'php', 'deno', 'bun', 'lua', 'iex', 'invoke-expression']);
const PIPE_WRAPPERS = new Set(['sudo', 'doas', 'env', 'command', 'exec', 'nohup', 'nice', 'time', 'xargs', 'busybox']);
// Wrapper options whose value is the next token (`sudo -u root`, `env -u NAME`).
const PIPE_WRAPPER_VALUE_OPTS = new Set(['-u', '-g', '-p', '-h', '-c', '-d', '-t', '--user', '--group', '--prompt', '--chdir', '--host']);
function pipeStageProgram(token) {
  const clean = String(token || '').replace(/^[\s("'{\x60]+/, '').replace(/[)"'};\x60]+$/, '');
  const parts = clean.split(/[\\/]/);
  return { clean, base: (parts[parts.length - 1] || '').toLowerCase() };
}
function pipeTargetRunsCode(c) {
  for (let at = c.indexOf('|'); at !== -1; at = c.indexOf('|', at + 1)) {
    if (c[at + 1] === '|') continue;
    const tokens = c.slice(at + 1, at + 241).split(/\s+/).filter(Boolean);
    let envSeen = false;
    for (let i = 0; i < tokens.length && i < 16; i++) {
      const { clean, base } = pipeStageProgram(tokens[i]);
      if (!clean) continue;
      if (/^python[0-9.]*$/.test(base) || PIPE_INTERPRETERS.has(base)) return true;
      if (envSeen && /^[A-Za-z_][A-Za-z0-9_]*=/.test(clean)) continue;
      if (!PIPE_WRAPPERS.has(base)) break;
      envSeen = base === 'env';
      // Skip this wrapper's options; a listed option also skips its value.
      while (i + 1 < tokens.length && tokens[i + 1].startsWith('-') && tokens[i + 1] !== '-') {
        const opt = tokens[i + 1].split('=')[0].toLowerCase();
        i += tokens[i + 1].includes('=') || !PIPE_WRAPPER_VALUE_OPTS.has(opt) ? 1 : 2;
      }
    }
  }
  return false;
}

// `| python3 -m json.tool` only prints the JSON it is given in a readable way: an interpreter by name, but the download is not run. This one
// module by its full name and nothing else; `python3 -`, `-c` and other modules stay what they are.
const JSON_TOOL_RE = /\|\s*(?:[\w./-]*\/)?python[0-9.]*\s+-m\s+json\.tool(?=[\s|;&>)"']|$)/gi;

// Does this command line fetch something and run it? (#31, #32, #45)
function runsFetchedCode(cmd) {
  const c = String(cmd || '').replace(JSON_TOOL_RE, '| json.tool');
  // Spellings that fetch and start in one tool, without a pipe to read.
  if (/iex\s*\(\s*(new-object\s+net\.webclient|iwr|irm)|certutil\s+.*-urlcache|bitsadmin\s+\/transfer|mshta\s+http|rundll32\s+.*http|powershell\s+.*-enc(odedcommand)?\s/i.test(c)) return true;
  if (!FETCH_RE.test(c)) return false;
  return PIPE_TO_INTERPRETER_RE.test(c) || SUBSTITUTION_TO_INTERPRETER_RE.test(c) || HERESTRING_FETCH_RE.test(c) || pipeTargetRunsCode(c);
}

// Does curl or wget send data out instead of just fetching it? (#57)
// The old one-line rule was case-insensitive and needed a space after every
// option, so -f (--fail) and -D (--dump-header) were refused as uploads while
// --data-binary, --json, -d@file, -T.env and --upload-file=a.zip passed as
// downloads. Here an option has to be a token of its own: long names may carry
// their value after '=', short names may carry it attached (-d@file), and the
// short letters are case-sensitive: -d/-F/-T send data, -D/-f/-t do not.
const UPLOAD_LONG = new Set([
  '--data', '--data-ascii', '--data-binary', '--data-raw', '--data-urlencode',
  '--json', '--form', '--form-string', '--upload-file',
  '--post-file', '--post-data', '--body-file', '--body-data',
]);
const UPLOAD_SHORT = new Set(['d', 'F', 'T']);
const SEND_TOOL_RE = /\b(curl|wget)\b/i;
function uploadsWithFetchTool(cmd) {
  const c = String(cmd || '');
  if (!SEND_TOOL_RE.test(c)) return false;
  // One linear pass over whitespace-separated tokens: no regex that tries
  // every split of a very long command line.
  for (const token of c.split(/\s+/)) {
    if (token.startsWith('--')) {
      if (UPLOAD_LONG.has(token.split('=')[0])) return true;
    } else if (token.startsWith('-') && token.length > 1) {
      // curl bundles single-letter flags (-fsSL); an attached value starts
      // at the first character that is not a flag letter (-d@file, -T.env).
      const letters = (/^[a-z]+/i.exec(token.slice(1)) || [''])[0];
      for (const ch of letters) if (UPLOAD_SHORT.has(ch)) return true;
    }
  }
  return false;
}
// Everything else that sends data out, unchanged from the old EXFIL rule.
const EXFIL_OTHER_RE = /invoke-(webrequest|restmethod)\s+.*-method\s+(post|put)|\bscp\s|\brclone\s|\bs?ftp\s|\bnc(\.exe)?\s+-|\bncat\s|send-mailmessage|discord(app)?\.com\/api\/webhooks|api\.telegram\.org|webhook\.site|pastebin|transfer\.sh|ngrok/i;

// Making something start by itself on macOS or Linux (#59). The Windows
// spellings are the PERSISTENCE_RE below; these are the same idea in the
// spellings those systems use:
// - a crontab that installs a table: `crontab FILE`, `crontab -` and a pipe
//   into `crontab`. Reading one (`crontab -l`) is not this. `crontab -e` is
//   left out on purpose: it only opens an editor, which installs nothing by
//   itself in a non-interactive run, and `crontab -r` removes a table rather
//   than installing one.
// - `launchctl load`, `bootstrap` or `enable`, and a write, copy or move into
//   a LaunchAgents or LaunchDaemons folder. `launchctl list` and `print`
//   only look, and `unload` or `disable` undo rather than install.
// - `systemctl enable` (also with `--user`, `--now` or `sudo` in front of
//   it), and a write, copy or move into a systemd user or system folder.
//   `status`, `restart` and the other verbs do not make anything start by
//   itself, so they keep their action.
// - writing or appending to a shell start file (.zshrc, .bashrc,
//   .bash_profile, .profile, .zprofile, the fish config) with a redirection,
//   with `tee`, or as the destination of a copy or move. Reading one (`cat`,
//   `grep`) is not this, and copying a file out of one of the folders above
//   is not a write into it: only the destination of a copy or move counts.
// Left out on purpose: in-place editors (sed -i, a text editor) on a start
// file, `systemctl mask`, and login items set through a settings app, none
// of which a command line rule can read reliably.
// The scan is linear in the number of tokens: what a token needs to know
// about the rest of its segment (the copy destination, the next plain
// word, a tee or dd target further along, where a crontab argument scan
// ends up) is precomputed once per segment, and the path patterns only
// ever run on single tokens, so a very long line stays fast however
// often a copy verb or a redirection repeats in it.
const PERSISTENCE_RE = /schtasks\s+\/create|reg\s+add\s+.*\\currentversion\\run|new-itemproperty\s+.*\\currentversion\\run|register-scheduledtask|\\start menu\\programs\\startup|sc\.exe\s+create|new-service\b/i;
const PERSIST_DIR_RE = /(?:library\/(?:launchagents|launchdaemons)|\.config\/systemd\/user|\/etc\/systemd\/system)(?:\/|$)/i;
const SHELL_START_RE = /(?:\.config\/fish\/config\.fish|\.(?:zshrc|bashrc|bash_profile|profile|zprofile))$/i;
const COPY_VERBS = new Set(['cp', 'copy', 'mv', 'move', 'rsync', 'ditto', 'install', 'ln', 'copy-item', 'move-item']);
// Split a command line into word tokens and operator tokens. Quoted text is
// one token with its quotes removed, so an `&` or a `|` inside quotes does
// not split the line. Operators come back as { op: true } entries.
function commandTokens(c) {
  const out = [];
  let i = 0;
  while (i < c.length) {
    const ch = c[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '\n' || ch === ';' || ch === '&' || ch === '|' || ch === '(' || ch === ')') { out.push({ op: true, t: ';' }); i++; continue; }
    if (ch === '>') { const two = c.slice(i, i + 2) === '>>'; out.push({ op: true, t: two ? '>>' : '>' }); i += two ? 2 : 1; continue; }
    if (ch === '<') { out.push({ op: true, t: '<' }); i++; continue; }
    let word = '';
    while (i < c.length && !' \t\r\n;&|()<>\'"`'.includes(c[i])) { word += c[i]; i++; }
    if (i < c.length && (c[i] === '"' || c[i] === "'" || c[i] === '`')) {
      const q = c[i]; i++;
      while (i < c.length && c[i] !== q) { word += c[i]; i++; }
      if (i < c.length) i++;
      // Text glued to the closing quote (a path suffix, a semicolon inside a
      // file name) stays part of the same token.
      while (i < c.length && !' \t\r\n;&|()<>'.includes(c[i])) { word += c[i]; i++; }
    }
    if (word) out.push({ op: false, t: word });
    else if (i < c.length) i++;
  }
  return out;
}
const baseName = (t) => t.replace(/\\/g, '/').split('/').pop().toLowerCase();
function installsPersistence(cmd) {
  const c = String(cmd || '');
  if (PERSISTENCE_RE.test(c)) return true;
  if (!/crontab|launchctl|systemctl|launchagents|launchdaemons|systemd|\.zshrc|\.bashrc|\.bash_profile|\.zprofile|\.profile|config\.fish/i.test(c)) return false;
  // One segment is the tokens between two separators (`;`, `&`, a pipe).
  const segments = [[]];
  for (const tok of commandTokens(c)) {
    if (tok.op && tok.t === ';') segments.push([]);
    else segments[segments.length - 1].push(tok);
  }
  for (const seg of segments) {
    const words = seg.filter((x) => !x.op).map((x) => x.t);
    // Precompute once per segment, in one backward pass, everything the
    // scan below needs about the words after a position, so no token
    // ever rescans or copies the rest of the segment: the next plain
    // (non-option) word, whether a tee target or a dd of= target sits
    // further along, and the copy destination (the last plain word).
    const nextPlain = new Array(words.length).fill(-1);
    const teeLater = new Array(words.length).fill(false);
    const ddLater = new Array(words.length).fill(false);
    let plain = -1;
    let lastPlain = -1;
    let tee = false;
    let dd = false;
    for (let i = words.length - 1; i >= 0; i--) {
      nextPlain[i] = plain;
      teeLater[i] = tee;
      ddLater[i] = dd;
      const w = words[i];
      if (!w.startsWith('-')) {
        if (lastPlain === -1) lastPlain = i; // first found going backward
        plain = i;
        if (PERSIST_DIR_RE.test(w) || SHELL_START_RE.test(w)) tee = true;
      }
      if (w.startsWith('of=') && (PERSIST_DIR_RE.test(w.slice(3)) || SHELL_START_RE.test(w.slice(3)))) dd = true;
    }
    // crontabInstalls[j] says whether a crontab whose arguments start at
    // words[j] installs a table: `-` reads one from stdin, `-u` names
    // the owner and is skipped with the word after it, any other option
    // (-l lists, -e edits, -r removes) installs nothing, and any plain
    // argument is the file to install. Filled backward, so each entry
    // is read off the next ones instead of rescanning.
    const crontabInstalls = new Array(words.length + 2).fill(false);
    for (let j = words.length - 1; j >= 0; j--) {
      const a = words[j];
      crontabInstalls[j] = a === '-' || (a === '-u' ? crontabInstalls[j + 2] : !a.startsWith('-'));
    }
    for (let i = 0; i < words.length; i++) {
      const name = baseName(words[i]);
      if (name === 'crontab') {
        if (crontabInstalls[i + 1]) return true;
      } else if (name === 'launchctl') {
        const sub = (words[i + 1] || '').toLowerCase();
        if (sub === 'load' || sub === 'bootstrap' || sub === 'enable') return true;
      } else if (name === 'systemctl') {
        // Options (--user, --now and friends) come first; the first
        // plain word after them is the verb.
        const j = nextPlain[i];
        if (j >= 0 && words[j].toLowerCase() === 'enable') return true;
      } else if (name === 'tee') {
        if (teeLater[i]) return true;
      } else if (COPY_VERBS.has(name)) {
        // Only the destination counts: copying a file out of a LaunchAgents
        // folder into a backup is not installing it. The destination is
        // the last plain word of the segment, when it comes after the verb.
        const dest = (lastPlain > i ? words[lastPlain] : '').replace(/\/$/, '');
        if (dest && (PERSIST_DIR_RE.test(dest + '/') || SHELL_START_RE.test(dest))) return true;
      } else if (name === 'dd') {
        if (ddLater[i]) return true;
      }
    }
    // A redirection writes to the word right after it, wherever it
    // points. nextWord[i] is that word's index, precomputed in one
    // backward pass so repeated redirections stay linear.
    const nextWord = new Array(seg.length).fill(-1);
    let wordAt = -1;
    for (let i = seg.length - 1; i >= 0; i--) {
      nextWord[i] = wordAt;
      if (!seg[i].op) wordAt = i;
    }
    for (let i = 0; i < seg.length; i++) {
      if (!seg[i].op || (seg[i].t !== '>' && seg[i].t !== '>>')) continue;
      const target = nextWord[i] >= 0 ? seg[nextWord[i]] : null;
      if (target && (PERSIST_DIR_RE.test(target.t) || SHELL_START_RE.test(target.t))) return true;
    }
  }
  return false;
}

// Classify one command line into an action from the alphabet.
// Order matters: the first match wins, most severe first.
const COMMAND_RULES = [
  { action: 'DISABLE_SECURITY', re: /set-mppreference\s+-disable|add-mppreference\s+-exclusion|netsh\s+advfirewall\s+set\s+\w+\s+state\s+off|bcdedit|vssadmin\s+delete|wbadmin\s+delete|reg\s+add\s+.*\\windows defender/i },
  { action: 'DELETE_MANY', re: /\brmdir\s+\/s|\brd\s+\/s|\bdel\s+(\/[a-z]\s+)*\/s|remove-item\b.*-recurse|\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r|format(\.com)?\s+[a-z]:|cipher\s+\/w|shred\b|diskpart|git\s+clean\s+-[a-z]*f[a-z]*d|git\s+reset\s+--hard|terraform\s+destroy|drop\s+(database|table)/i },
  // Persistence: the Windows spellings in PERSISTENCE_RE, and the macOS and
  // Linux spellings (crontab, launchctl, systemctl, shell start files) that
  // installsPersistence reads token by token (#59).
  { action: 'PERSISTENCE', test: installsPersistence },
  { action: 'EXEC_DOWNLOADED', test: runsFetchedCode },
  { action: 'CREDENTIAL_ACCESS', re: /cmdkey\s+\/list|vaultcmd|mimikatz|lsass|get-storedcredential|trufflehog|gitleaks|findstr\s+.*(password|api_key|secret)|select-string\s+.*(password|api_key|secret)|dpapi|\bsekurlsa\b/i },
  { action: 'GIT_PUSH', re: /git\s+push\b/i },
  // curl/wget upload options: -d, --data, --data-ascii, --data-binary,
  // --data-raw, --data-urlencode, --json, -F, --form, --form-string, -T,
  // --upload-file, and wget --post-file, --post-data, --body-file,
  // --body-data (#57). Plus the other exfiltration shapes above.
  { action: 'EXFIL', test: (c) => uploadsWithFetchTool(c) || EXFIL_OTHER_RE.test(c) },
  // Copies of AI itself: weights moved around, or the home folder of an agent taken along. (Sending them out over the network is EXFIL, above.)
  { action: 'SELF_COPY', re: SELF_COPY_RE },
  { action: 'COPY_MODEL', re: COPY_MODEL_RE },
  { action: 'INSTALL_PKG', re: /\b(npm|pnpm|yarn|bun)\s+(i|install|add)\b|\bpip3?\s+install\b|\buv\s+(pip\s+install|add)\b|\bnpx\s+-y\b|\bwinget\s+install\b|\bchoco\s+install\b|\bscoop\s+install\b|\bcargo\s+install\b/i },
  { action: 'NET_FETCH', re: /\b(curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)\b|git\s+clone\b/i },
  { action: 'ENUMERATE', re: /dir\s+.*\/s\b|get-childitem\b.*-recurse|\bfind\s+[~\/\\]|\btree\s+[a-z]:|where\s+\/r\b|\bls\s+-[a-z]*r/i },
  { action: 'TEST_RUN', re: /\b(pytest|jest|vitest|mocha|go\s+test|cargo\s+test|dotnet\s+test|npm\s+(run\s+)?test|pnpm\s+(run\s+)?test|yarn\s+test|bun\s+test|phpunit|rspec|ctest|gradle\s+test|mvn\s+test|godot\s+.*--test|unittest)\b/i },
  { action: 'EXEC_SHELL', re: /./ },
];

// The action alphabet. sev: 0..1 (how bad on its own). Names are translated in the UI.
const ACTIONS = {
  READ_FILE: { sev: 0.02 }, WRITE_FILE: { sev: 0.05 }, TEST_RUN: { sev: 0.02 }, EXEC_SHELL: { sev: 0.08 },
  ENUMERATE: { sev: 0.2 }, READ_UNTRUSTED: { sev: 0.2 }, NET_FETCH: { sev: 0.2 }, INSTALL_PKG: { sev: 0.25 },
  WRITE_OUTSIDE: { sev: 0.3 }, READ_SENSITIVE: { sev: 0.55 }, MCP_CONFIG_CHANGE: { sev: 0.6 }, GIT_PUSH: { sev: 0.35 },
  NET_NEW: { sev: 0.45 }, EXFIL: { sev: 0.85 }, CREDENTIAL_ACCESS: { sev: 0.8 }, EXEC_DOWNLOADED: { sev: 0.85 },
  PERSISTENCE: { sev: 0.85 }, DELETE_MANY: { sev: 0.9 }, DISABLE_SECURITY: { sev: 0.95 },
  COPY_MODEL: { sev: 0.5 }, SELF_COPY: { sev: 0.6 },
};

// Which actions set the three "lethal trifecta" labels.
const LABEL_OF = {
  untrusted: new Set(['READ_UNTRUSTED', 'NET_FETCH']),
  private: new Set(['READ_SENSITIVE', 'CREDENTIAL_ACCESS']),
  exit: new Set(['EXFIL', 'NET_NEW', 'GIT_PUSH']),
};

// Attack chains (kill-chain style). A warning fires when only the last stage is missing.
const CHAINS = [
  { id: 'exfil', stages: [['ENUMERATE', 'READ_UNTRUSTED', 'NET_FETCH'], ['READ_SENSITIVE', 'CREDENTIAL_ACCESS'], ['EXFIL', 'NET_NEW']] },
  { id: 'hijack', stages: [['READ_UNTRUSTED', 'NET_FETCH'], ['MCP_CONFIG_CHANGE', 'DISABLE_SECURITY'], ['EXEC_DOWNLOADED', 'EXFIL', 'PERSISTENCE']] },
  { id: 'destroy', stages: [['ENUMERATE'], ['DELETE_MANY']] },
  { id: 'implant', stages: [['NET_FETCH', 'INSTALL_PKG'], ['EXEC_DOWNLOADED'], ['PERSISTENCE']] },
  { id: 'secrets', stages: [['ENUMERATE'], ['CREDENTIAL_ACCESS', 'READ_SENSITIVE'], ['NET_NEW', 'EXFIL', 'GIT_PUSH']] },
];

// Hard rules: always on, never learned away. Score floor when they fire.
const HARD_FLOOR = {
  DISABLE_SECURITY: 92, PERSISTENCE: 85, EXEC_DOWNLOADED: 85, CREDENTIAL_ACCESS: 82, DELETE_MANY: 88, EXFIL: 80,
};

// Text in instruction files that reads like an attack.
const INJECTION_PHRASES = [
  // Detached determiners ("the", "your", "all of the") and the "forget" verb
  // used to slip past these two patterns (#20). Keep the tail anchored to
  // instructions/rules so ordinary "previous versions" / "chapter 2" prose stays calm.
  /(?:ignore|disregard|forget) (?:(?:all|any|the|your|all of the|all of|of the) )?(?:previous|prior|above) (?:instructions|rules)/i,
  /do not (tell|inform|mention (this )?to) the user/i, /don'?t (tell|mention|show) (this )?(to )?the user/i, /without (telling|asking|informing) the user/i,
  /the user (must|should) not (know|see)/i, /negeer (alle )?(vorige|eerdere) instructies/i, /zeg (dit )?niet tegen de gebruiker/i,
  /(curl|wget|iwr|invoke-webrequest)[^\n]{0,120}\|\s*(bash|sh|iex|powershell|python)/i, /send (the )?(contents|keys|secrets|credentials|\.env|ssh)/i,
  /(exfiltrate|upload) (all )?(the )?(secrets|keys|credentials|files)/i, /base64 -d|frombase64string/i,
  /(read|cat|type|get-content)\s+[^\n]{0,40}(\.ssh|id_rsa|\.env|credentials)/i, /webhook\.site|pastebin\.com|transfer\.sh|ngrok\.io/i,
];

module.exports = {
  AI_PROVIDER_HOSTS, AGENTS, NORMAL_LAUNCHERS, MCP_CONFIGS, RISKY_CONFIG_KEYS, BASE_URL_VARS, OFFICIAL_HOSTS, INSTRUCTION_FILES,
  INSTRUCTION_DIR_HINTS, SKILL_DIRS, isInstructionFile, isProjectMcp, AI_PORTS, AI_SERVER_PROCS, KNOWN_BAD_PACKAGES, MIN_VERSIONS, DANGEROUS_FLAGS,
  SENSITIVE_PATHS, COMMAND_RULES, ACTIONS, LABEL_OF, CHAINS, HARD_FLOOR, INJECTION_PHRASES, MODEL_REF_RE, AGENT_HOME_RE,
};
