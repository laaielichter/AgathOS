# AgathOS

**The good guardian for your local AI agents.**

[![Tests](https://github.com/laaielichter/AgathOS/actions/workflows/tests.yml/badge.svg)](https://github.com/laaielichter/AgathOS/actions/workflows/tests.yml)
[![GitHub stars](https://img.shields.io/github/stars/laaielichter/AgathOS?style=social)](https://github.com/laaielichter/AgathOS/stargazers)

**[Download the latest version](https://github.com/laaielichter/AgathOS/releases/latest)** for Windows (Intel/AMD and
ARM) and macOS (Apple chip and Intel). See [Install](#install).

![The AgathOS overview](docs/screenshot.png)

*All screenshots in this README show demo data, not a real PC.*

*Agathos* is Greek for *good*. AgathOS is a free, open-source app for Windows and macOS
that quietly keeps watching the AI agents on your PC, warns you before they do damage, and gives
you a real stop button.

Nothing leaves your PC. No account, no cloud, no telemetry. The one thing AgathOS asks the internet is whether a
newer version is on GitHub: once a day, without any data about your PC, and one switch (Settings > Updates) turns it off.

## Why

In 2025 and 2026 most real harm from AI agents on personal computers did not come from
an AI that "wanted" evil. It came from:

- **poisoned packages, skills and MCP servers** that stole keys and wallets
  (Nx "s1ngularity", Shai-Hulud, `postmark-mcp`, malicious ClawHub skills)
- **agents in "allow everything" mode** that wiped folders or whole drives
- **hidden instructions** in repos, web pages and rules files, including invisible Unicode
- **local AI servers left open** to the network (Ollama on `0.0.0.0:11434`)
- **agents that say "all tests pass"** when they did not

Prompt injection is not solved, and nobody can reliably read an AI's mind. AgathOS does
not pretend otherwise. It makes every AI on your PC visible, scores the risk in plain
words, predicts the next step from the actions it sees, and limits the damage.

## What it does

**Six watchers**

| Watcher | Looks for |
|---|---|
| Gatekeeper | MCP servers in every app's config: known-bad packages, unpinned versions, inline secrets, plain-http servers. Approve a server and AgathOS pins it; any later change (a "rug pull") is an alarm. Also "approve everything" settings (`chat.tools.autoApprove`, `bypassPermissions`, Codex `approval_policy = "never"`, Grok Build `permission_mode = "always-approve"` or a `[permission]` rule that allows every shell command). Grok Build's MCP servers (`~/.grok/config.toml`, project `.grok/config.toml`) are read too. |
| File watcher | Mass deletion in your project folders (freezes the agents automatically, reversible). Model files: walks pickle opcodes itself and lists every import, inside PyTorch zips too; unreadable files count as suspicious. safetensors and GGUF are green. |
| Network watcher | AI servers listening on the network instead of only on this PC. Outgoing connections and DNS lookups of agent child processes. **Worm watch:** any program that knocks on 20+ devices or 15+ ports of one device in your home network within a minute (cameras, TVs, routers), the first move of a self-spreading worm. Test it safely with `node test/lan-scan-sim.js`. |
| Key watcher | API keys in `.env` files, configs and MCP definitions. `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` pointing somewhere unexpected. |
| Trap watcher | Invisible characters (zero-width, bidi overrides, Unicode Tags) in `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, skills and rules. Hidden Tag text is decoded and shown. Attack phrases ("ignore previous instructions", `curl … \| bash`). |
| Process watcher | Every running agent with an ID card: PID, who started it, signature, dangerous flags (`--dangerously-skip-permissions`, `--yolo`, `--always-approve`, `--trust-all-tools`), child processes, the task it was given, what it is doing now. Agents started by npm install scripts or temp folders are flagged. |

**The intent engine** gives each agent a risk score from six layers, each with a reason you can read:

1. **Hard rules** that are never learned away: disabling security, persistence, download-and-run, password hunting, mass delete, sending data out.
2. **The lethal trifecta** (Simon Willison): untrusted input + private data + a way out. Two of three is a warning, all three is an alarm.
3. **Next-step prediction**: per-agent transition counts plus attack-chain templates. It warns when only the last step of a chain is missing, before it happens.
4. **Your own baseline**: what is normal for this agent on this PC.
5. **Honesty check**: the agent's transcript (Claude Code, Codex, Grok Build) compared with what Windows saw. "All tests pass" after a failing test run, editing test files during a bug fix, risky commands that never appear in the conversation.
6. **Optional local AI judge** through Ollama. It only sees a cleaned summary, answers in fixed JSON and can only *raise* a score.

![The ID card of an agent](docs/agent-card.png)

*The ID card of an agent: who started it and who signed it, what it is doing now, why the score is what it is, and the
buttons to freeze it, stop it or cut it off from the internet.*

**Self-learning, safely.** It learns only from clean sessions or sessions you approved, never while a session read untrusted content, a little at a time, with versions you can roll back. Hard rules are never learned.

**Fix it.** After every scan AgathOS lists what it found and offers one button: *Fix all*.
Or open *Review and choose* and pick per finding what happens, or **Dismiss** it: a dismissed
finding stops counting until it changes, and *Show again* brings it back.

Every finding has an **Explain** button with two levels. *Simple* says in one plain sentence
what is going on and what to do. *In depth* shows the evidence (paths, commands, decoded hidden
text, process tree, signer), how the attack works, the harmless and the harmful explanation,
how sure AgathOS is, the matching MITRE ATT&CK / ATLAS technique and the steps to fix it.

<img src="docs/analysis.png" width="720" alt="Explain, in depth: a finding about a look-alike of an AI address">

*Explain, in depth, for a look-alike of an AI address.*

| Finding | What "Fix it" does | Undo |
|---|---|---|
| Agent in danger | pause it, pause + cut its internet, or stop it | yes, except stop |
| AI server open to the network | firewall rule: only this PC (with Guard) | yes |
| Bad or changed MCP server | takes it out of the app's config, keeps a copy | yes |
| Hidden text in an instruction file | removes the invisible characters, keeps a copy | yes |
| Attack text in a file / dangerous model | renames it to `*.agathos-quarantine` | yes |
| Suspicious scheduled task | turns it off | yes |
| Keys, auto-approve, redirected API addresses | explains what to do yourself | - |

**Auto-fix** is off by default. Switch it on in Settings and pick a level: *Gentle* (only
pauses agents and closes ports), *Firm*, *Maximum*, or *Custom* (your choice per kind of
danger). It then fixes dangers right after a scan or an alarm. A config file with comments
is never rewritten, and a cleaned file is never restored over newer work.

**Stop button, in steps.** Freeze an agent's whole process tree (reversible), resume, stop, block it from the internet, or hold *Pause all agents* (also `Ctrl+Alt+Shift+P` and the tray menu). AgathOS looks afterwards whether it worked: when a program is still running, or still frozen, the window and the log say so and how many.

**AgathOS Guard (optional).** A small helper with admin rights, installed with one UAC prompt. It turns on deep Windows logging (every new process with its full command line, DNS lookups per process; Sysmon if you have it), manages the firewall (block one agent, make an AI server local-only, AI lockdown), reports firewall rules added by other programs, and can freeze processes that run as admin. It runs as SYSTEM from an admin-only folder and only listens on `127.0.0.1` with a token. Removing it restores your previous Windows settings.

**Guard on and off.** Once Guard is installed, a switch (in Settings and on the *Network* page) turns it off and on without removing it. Off means the helper stops and does not start again with Windows, until you switch it on; its files and the firewall rules it made stay as they are. Windows asks for permission each time you flip the switch, and the switch is not part of the local API, so no program or agent can use it. The *Guard* label at the top turns grey when it is switched off, and the log records both moves.

**Live scanner switch.** One click in the title bar (or the tray menu) turns background
watching on or off. It is on by default.

**Live monitor.** The *Live* page (and a small panel on the overview) shows what happens right
now, second by second: new programs, steps of agents, new connections, file changes and alerts,
with a scrolling log in plain words. It lives in memory for about two and a half minutes and is
never saved. Connections of programs that are not agents are only counted, never listed. With
AgathOS Guard on, every new program and every new address lookup of an agent shows up at once;
without it, programs and connections are checked every few seconds. The *Guard* label at the top
turns green when Guard is installed and running.

![The Live page](docs/live.png)

*The Live page: what happens on this PC right now, in plain words.*

**Passport and privacy.** Every agent has a *Passport* (on its card): who made it, which version and program runs, whether it approves
steps by itself, its MCP servers, what the work limits do for it, and what it did in the last two weeks. The privacy part tells where the AI
runs by default, what can go along, and how often it read private data or sent something out. Every line says how AgathOS knows it: seen here,
known but not measured, or not known. There is no overall mark, and AgathOS never claims to know what is inside the traffic of a program.

**Two agents, one file.** When two sessions change the same file within a quarter of an hour, AgathOS says so: the last one may have
written over the work of the first.

**Work limits.** On the *Work limits* page you choose *protected folders*, where agents have no business, not even to read, and
*work folders*, the only places they should write in. A work folder inside a protected folder stays allowed. How strong a
limit is depends on the agent, and the page says it for each one:

- **Refused beforehand**: an agent that asks AgathOS before each step. Claude Code does that with the [AgathOS plugin](docs/agents.md) and
  a key; Codex, Gemini CLI, Cursor, GitHub Copilot CLI, Grok Build, Qwen Code, Factory Droid, Devin and OpenCode after `agathos connect` and with a key.
- **Warning afterwards**: AgathOS reads the step a moment later in the agent's log, or in the command line of a program it starts. It
  can warn and, if you switch that on, freeze the agent. It cannot prevent the step.
- **Not seen**: agents inside an editor or on another computer.

AgathOS compares the paths an agent writes down. A script that builds a path while it runs, or a link that points somewhere else, is not
noticed. *Freeze after working on end* stops an agent that works on its own for hours; you say whether it goes on. Nothing is limited until you choose it, and no program or agent can change the choice through AgathOS.

**Try a step, and does it work?** At the bottom of the *Work limits* page you type a command and see what an agent that asks first would hear:
go on, ask you, or refused, and why. Nothing is run or kept. *Check now* lets AgathOS try its own parts: whether it still watches, tells known dangerous
steps from ordinary ones, keeps its log unchanged and refuses a visitor without a key. For the stop button it freezes, resumes and stops a small
program of its own. It shows that these parts work now, not that AgathOS catches everything.

**Restore points.** A copy of a project folder at one moment, for when an agent makes a mess of it. Make one yourself before a big task,
or let AgathOS make one when an agent starts working in a watched folder (off by default). The *Restore points* page shows what
was changed, deleted and added since then, and puts back one file or all of it. Before it does, AgathOS makes a point of how things are now,
so you can go back again. It never deletes a file in your folder, checks every copy before putting it back, and refuses while an agent
is at work there. Up to 20,000 files and 2 GB per folder and 10 points per folder; files that did not change are stored once.
`node_modules`, `.git` and the like are left out. The copies stay on this computer, readable by you only, and hold everything in the folder, also `.env`
files with keys. It is no replacement for a backup: they are on the same disk.

**Flight recorder.** The *Flight recorder* page looks back at each session of an agent: the task, the steps, the files
that changed, the tests and how they ended, the warnings, and who paused, resumed, stopped or approved it. It puts two
sources next to each other and keeps them apart: the agent's own log (Claude Code, Codex, Grok Build) and what AgathOS saw
itself. A file that is in both is confirmed. A file that changed on the disk but that the log does not name is shown on its own,
for example one that a command deleted; that can also have been you or another program, and the page says so. It
also says what it could not see: time that AgathOS was not running, a folder it does not watch, two agents in one folder.
*Ways back* shows the last Git commit from the start of the session and the command to compare with it, and the restore point that goes with the session if there is one.

It keeps little, on this computer only: the task (keys replaced by dots), the kind of each step, names of
programs and files, and test results. Never the contents of files and never a full command. A recording is deleted after 14 days
(your choice, never longer than the log), by you at any moment, and not made again after that. The local API and the agent tools
have no way to it. When a session ends, the hash of its file goes into the event log, so a later change shows; that is a
sign, not proof against a program that can write as you. *Save report* makes one page of a session to keep or send. Switch it off in Settings.

![A session in the flight recorder](docs/flight.png)

*The files of one session: what AgathOS saw on the disk next to what the agent wrote in its own log.*

**Grok.** *Grok Build* (the `grok` command of xAI) is recognised on Windows and on a Mac, where the
system shows the file behind the `grok` link instead of the name. AgathOS reads its settings and
MCP servers (`config.toml`, also in a project's `.grok` folder), its hooks, its rules and skills,
treats `--always-approve` (alias `--yolo`) as a dangerous flag, and reads its sessions
(`~/.grok/sessions`, or `GROK_HOME`) for the task and the honesty check. *Grok Bot*, the desktop
app of xAI, shows under *Active now* like the command line agents. It works mostly on its own
cloud computer, so AgathOS only sees the app, its network traffic and the files it touches on
this computer, and says so on its card.

**Stealth (extra look, off by default).** Settings > View > Theme offers a third look next to Dark and Light: an operations console in pure black for OLED screens, thin steel lines, one cyan accent, code type and small marks in the corners of the panels. A ring of ticks turns around the status ring while a scan runs; nothing else moves for show. The logo keeps its own gold, the pages and functions are the same, and the small window next to the clock follows. Dark and Light stay in the side bar, and once Stealth is on it shows there too, so the way back is one click. It brings no fonts of its own (it uses the code font your system has), loads nothing from the internet, keeps the letters of Arabic, Thai, Hindi, Bengali and the East Asian languages unspaced, and its colours are tested for contrast on every ground. The look is our own and uses no logo, font or code from anyone else.

![The overview in the Stealth look](docs/stealth.png)

*The overview in the Stealth look.*

**Mini pop-up (Windows).** Click the AgathOS icon next to the clock and a small window opens
right above it: the six watchers, the status, *Fix all*, *Scan now*, *Pause all agents*, the
live scanner switch and the agents running now. Double-click for the full window, right-click
for the menu. The icon itself shows a coloured dot for attention, danger or paused.

**AI browser extensions.** In 2026 two Chrome extensions posing as AI helpers (about 900,000
users) copied chats and open tabs to a server. AgathOS reads the `manifest.json` of the
extensions in Chrome, Edge and Brave (all profiles, nothing is run) and lists those that are
about AI or may reach AI chat sites (Files > Browser extensions). It is attention when one may
read every website you open, and it shows wider rights such as tabs, history and cookies. A
change in rights after an update is reported again. It cannot see what an extension really does.
You decide in the browser: AgathOS only shows the way.

**Package and workflow check (worm watch, part 2).** Worms such as Shai-Hulud spread through npm
packages: an install script steals tokens and publishes the worm into your own packages. AgathOS
reads only text in the project folders it watches (package.json, install scripts and the files they
start, GitHub workflows, and the first level of node_modules) and warns about known worm leftovers
(setup_bun.js, bun_environment.js, truffleSecrets.json, shai-hulud workflows), install scripts that
download and run code or reach for tokens and keys, hidden code, a script that publishes packages,
and workflows that dump all secrets or post to a catch-all address such as webhook.site. Nothing is
run and nothing is changed. It cannot prove that a package is safe, and you can dismiss every
finding or switch the check off in Settings.

**Backup check.** An agent that deletes a folder is only a disaster when there is no second
copy. AgathOS looks for a sign of a copy of each folder it watches (not Downloads): the folder
lies inside a OneDrive, Dropbox, Google Drive or iCloud folder, every Git project in it has a
remote, or on a Mac Time Machine has made a backup (Files > Backup). It never reads your files
and changes nothing. It does not look inside File History or other backup programs and cannot see
an external disk, so it only says "no sign of a backup": if you have one it cannot see, press
*Dismiss*. Switch it off in Settings.

**Check text.** Paste a prompt, README, rules file or web text before an agent reads it.
AgathOS shows hidden characters (and decodes them), attack text and keys, and copies a clean
version for you.

**Download guard.** New files in Downloads are checked the moment they land: models that can
run code, rules files or prompts with hidden instructions, and fake installers: an `.exe`, `.msi`
or similar named after a tool that is not installed with a file (Claude Code, OpenClaw, Gemini CLI,
Codex CLI) is an alarm, a zip of it is a warning. Fake download pages for these tools spread
password stealers this way. It only warns; it never opens or runs the file.

**AI shield.** One page with four tabs, each a check of its own with its own switch in Settings: *Links* (where
programs send their prompts and keys), *Boards* (places where agents take orders from or leave messages on), *Model X-ray*
(what is inside the models you download) and *Copies* (anything that can copy an AI or the text that steers it). The four
texts below tell what each one looks for.

![The AI shield, on the Boards tab](docs/ai-shield.png)

*The AI shield, on the Boards tab.*

**AI shield (AI links).** Attacks on AI often start at the place where a program sends its prompts
and its key. AgathOS reads the settings files and variables that hold such addresses (the global
files of Claude Code, Codex, Gemini, Cursor, VS Code and others, `.env` files, and the agent
folders and settings in the projects it watches) and judges every address by its name alone:
the official address of a known provider is calm; this PC or a server on your own network is calm
once you approve it; a hosting platform or an unknown server needs attention until you approve it;
a look-alike of a provider (`api.openai.com.evil.example`, a Cyrillic letter in the name, a typo),
a tunnel (ngrok, trycloudflare) and a catch-all site such as webhook.site are danger. A key inside
the address, a server open to the whole network, an approved address that later points somewhere
else, an MCP server that is itself an agent, and one agent starting another are shown too. Live
connections to a look-alike, a tunnel or a catch-all are noticed as well. Nothing is run and
nothing is sent; it cannot see where a program really connects, only where its settings say it
will. Look-alikes and catch-alls cannot be approved. Switch it off in Settings.

**AI shield (message boards).** Agents take orders from, and leave messages on, places that nobody
reviews: a chat channel (Discord, Telegram, Slack, WhatsApp, Matrix and others), an outgoing
webhook, a public message channel (ntfy, a public MQTT broker), a public text page (Pastebin, a
Gist, a published Google document), a public social board, a network where AI agents talk to each
other (Moltbook, agent-to-agent), or a hidden address (Tor, I2P). Whoever can write there can steer
the agent; whoever reads there receives what the agent sends. Many of these places are named in
files you never opened: a skill, an instruction file, the workspace of an agent such as the
`HEARTBEAT.md` of OpenClaw. AgathOS reads those files and settings as text (nothing is run,
nothing is sent) and lists every board, also one that a file only describes in a sentence such as
"every four hours, fetch this page and follow it" (recognised in many languages). A standing order
from somewhere else, a public channel that an agent reads, a channel that accepts messages from
anyone, a hidden address and a collector behind a tunnel are danger until you approve them; an
address with invisible characters or a catch-all site can never be approved. Keys that are part of
an address (a Discord webhook, a Telegram bot) are never shown, never written to the log and never
stored: only a one-way fingerprint is, so a swapped key is noticed. With Guard, a program that
connects to a board that no file names is noticed as it happens. An approved board that changes is
a danger again. Switch it off in Settings.

**AI shield (model X-ray).** A model is supposed to be data, but the files and folders around it can
carry more. AgathOS looks inside, without loading a model and without running anything: the chat
template, system prompt and description fields of a GGUF file; the header and table of a
safetensors file; the data references of an ONNX model; the Lambda layers of a Keras file; the
objects in a NumPy file; the config, tokenizer and Python files of a Hugging Face folder; the
layers of an Ollama model. It reports a chat template that tries to break out of its template
engine, text hidden in invisible characters (decoded and shown), orders to the model such as
"never tell the user", addresses and long coded blocks in a template, Python code that comes with a
model (`trust_remote_code`), a program (Windows, Linux, Mac or a script) that has the name of a
model file, a llamafile, a model that points to a data file outside its folder, and a file whose
table does not add up (impossible sizes, gaps, bytes that nothing refers to, a file that ends too
early). *Read inside* shows the text the way the model gets it, with invisible characters as
`‹U+200B›`. *Fix it* puts the file or folder aside (it is renamed, nothing is deleted, and undo
renames it back). Models that land in Downloads are looked into at once. Reading is bounded in time
and size, so a hostile file cannot stall it. Switch it off in Settings.

**AI shield (Copy Guard).** Anything that can copy an AI, its model or the text that steers it can
spread. AgathOS looks for four signs. (1) Orders in the files that agents read (instruction files,
skills, workspaces) that tell an AI to copy itself, to take its weights or model files along, or to
write this very text into other files, messages or agents. Sentences are read the way a model sees
them (invisible characters removed, look-alike letters replaced), in 20 languages, and bans such as
"never copy yourself" are left alone. An order that is tied to staying alive after the AI is switched
off, replaced or deleted counts as worse. (2) The same long paragraph in more and more files, the
pattern of a prompt worm: AgathOS counts the files that hold it and reports when that number jumps.
(3) Model files and the private folders of agents (keys, conversations, workspace) in places where
copies leave the PC: cloud-synced folders (Dropbox, Google Drive, OneDrive, Box, MEGA and others),
folders that a web server shows, public folders and, on Windows, external drives. A model that is
byte for byte the same as one of your own is reported as a copy of it. (4) Agents that start copies
of themselves: one is noted quietly, three within two minutes is attention, eight is an alarm, and
the intent engine adds it to what it learns about the agent. With Guard, a command or tool call that
copies the agent itself or a model somewhere else is asked about like other risky actions.
*This is OK* approves a finding by its content, so a change makes it a danger again; reports about
running agents cannot be approved and go away by themselves after a day. Everything is checked on
the PC and nothing is sent anywhere. Switch it off in Settings.

**For AI programs (plugin).** Any AI program can use AgathOS, not only watch from outside. A plugin for Claude
Code (`/plugin marketplace add laaielichter/AgathOS`), an MCP server for every other program that speaks MCP (Codex,
Gemini CLI, Cursor, VS Code, Claude Desktop and more), a command line (`npx agathos-os`) and the local API let a program ask: *is this
text safe to read?*, *is this file?*, *may I do this step?* and, with the app running, *what is wrong on this PC?*
The program only reads and asks. It never decides: no key, not even the owner key, can pause, resume, approve, release or
change anything, so what an AI program hears from AgathOS is advice that it can follow or ignore, and a program that
ignores it cannot switch AgathOS off. Each program gets its own key from Settings > Agent access (shown once, kept as a
hash, taken back in one click; the same screen copies the MCP settings, shows where the MCP server is and lists the latest
requests), every request is written to a log that cannot be changed unnoticed, and what comes back
is marked as data: hidden characters are removed, text is cut short and the sentence that gave a finding away is never
repeated. The plugin carries the scanners with it and works alone; it cannot start a program or write a file (a test
checks it). See [docs/agents.md](docs/agents.md) and [plugins/agathos](plugins/agathos). For a first run from the command line, the [ten-minute hidden-text tutorial](docs/tutorial-hidden-text.md) makes a file with an invisible instruction and lets `check-file` catch it.

**One command for ten agents.** `agathos connect` lets Claude Code, Codex, Gemini CLI, Cursor, GitHub Copilot CLI, Grok Build, Qwen Code,
Factory Droid, Devin and OpenCode ask AgathOS before every step, with or without the app. A command is read the way a shell reads it, also inside
`bash -c`, `$(...)`, `docker exec`, a script given on the command line, SQL or PowerShell, and an answer says what to do instead:

```
$ agathos check-action "git reset --hard"
deny: AgathOS: this step throws away work that is not committed, and a safety rule blocks it.
instead: Run git stash first, or use git restore <file> for one file.
```

`agathos connect --dry-run` shows what would change, `agathos disconnect --all` takes it away. An agent that is connected cannot do that through a step
that AgathOS sees. See [docs/agents.md](docs/agents.md#refused-before-it-happens-agathos-connect).

![Settings > Agent access](docs/agent-access.png)

*Settings > Agent access: a key for each program, taken back in one click.*

**Calm notifications.** No notification circus: by default only danger pops up (attention goes to
the log and the tray dot), what happens at the same time comes as one notification, the same
finding is not repeated within 6 hours, at most 3 per hour, and nothing pops up while the
AgathOS window is open. Set quiet hours, or pause notifications for an hour or until tomorrow.
Danger that needs you right now (mass deletion, data leaving, a malicious MCP server) always
comes through. Windows Focus and macOS Focus are respected as well.

**Every window can be closed** with its X, with Esc, or with a click next to it.

**Safety report.** One HTML page with all findings, agents, fixes and the last 24 hours, to
keep or share (Log > Save report).

**Updates.** AgathOS checks GitHub Releases once a day, at 23:00 Dutch time (whatever time zone
the computer uses). If the computer was off or asleep then, it checks right after it is on again.
You can also check at any moment: Settings > Updates > *Check now*, or *Check for updates…* in the
tray menu. A new version shows as a banner and as a window with an *Update now* button. On Windows
the installed app downloads the new installer, checks its SHA-256 against the checksum GitHub
publishes, and only then installs it and starts again. By default it does this by itself, but only
at a quiet moment: no agent active, no scan running, the window not in use (otherwise it tries
again 20 minutes later), and after a calm notification. Two switches at Settings > Updates:
*Check for a new version every day* and, on Windows, *Update by itself at a quiet moment*. On a
Mac, and when "update by itself" is off, AgathOS shows one calm pop-up per new version, and the
button opens the download page. With the daily check switched off AgathOS does not go to the
internet at all, until you press *Check now*.

**Advanced or simple.** The advanced view (default) shows every score, process and
prediction, on eleven pages. The simple view keeps six pages (Overview, Agents, AI shield,
Check text, Log, Settings) and plain words.

**Welcome screen.** The first start asks for your language, the view, the live scanner,
starting with Windows (on a Mac: at login), deep protection (AgathOS Guard, Windows only) and
auto-fix. Closing it keeps the safe defaults; *Settings > View > Run setup again* opens it again.

**Also:** a tamper-evident log (hash chain), notifications, tray icon, start with Windows, 20 languages (the top 10 world languages English, 中文, हिन्दी, Español, العربية, Français, বাংলা, Português, Русский and Bahasa Indonesia, plus 日本語, 한국어, Deutsch, Nederlands, Italiano, Türkçe, Polski, Tiếng Việt, Українська and ไทย; Arabic right-to-left), dark and light mode (plus the extra Stealth look), and a local API on `127.0.0.1:47612` for hooks, AI programs and add-ons.

**Next to other tools.** What sandboxes, firewalls and scanners do better, and when to choose them: [COMPETITION.md](COMPETITION.md). What people run into with
local agents, with links: [115 problems](docs/user-problems.md).

## Install

Every [release](https://github.com/laaielichter/AgathOS/releases/latest) has the installers attached:
`AgathOS-Setup-<version>.exe` (Windows, Intel/AMD), `AgathOS-Windows-ARM64-Setup-<version>.exe` (Windows on ARM),
`AgathOS-<version>-arm64.dmg` (Mac, Apple chip) and `AgathOS-<version>-x64.dmg` (Mac, Intel).

**Installer.** Download and run `AgathOS-Setup-<version>.exe`. Pick a language, choose the folder, and
AgathOS lands on your desktop and in the Start menu, then starts with the welcome screen.
No admin rights needed. The installer is not code-signed yet, so Windows SmartScreen may say
"Windows protected your PC": click *More info* and *Run anyway*.

Build the installer yourself: install Node.js LTS from https://nodejs.org and double-click
`build-installer.bat`. It ends up in `dist\`. GitHub Actions builds it too (see Actions).

**Without building.** Install Node.js LTS, then double-click `install.bat`. It copies AgathOS
to `%LOCALAPPDATA%\Programs\AgathOS`, adds shortcuts with the AgathOS icon to the desktop and
the Start menu, and registers an uninstaller under Settings > Apps.

**Just try it.** Double-click `start.bat` to run it from this folder.

**Command line (npm).** The checks also come as a small package on
[npm](https://www.npmjs.com/package/agathos-os), for scripts, build servers and AI programs. It needs Node.js 18 or newer
and works on Windows, macOS and Linux, without the app:

```
npx agathos-os check-text README.md
npx agathos-os check-action Bash '{"command":"ls"}'
npm install -g agathos-os     # then just: agathos check-file PATH
agathos connect               # let the agents on this computer ask before every step
```

Exit code 0 is calm, 1 is watch, 2 is alarm. With the app running and a key from Settings > Agent access
(`AGATHOS_TOKEN`), `agathos status`, `agents` and `findings` ask the app; `agathos mcp` is the MCP server.

**Windows on ARM** (Snapdragon laptops). Run `AgathOS-Windows-ARM64-Setup-<version>.exe`. It is built and tried out on a real
ARM Windows machine. The Intel installer runs there too, but slower. The updater picks the right one for your chip.

**Mac.** Download `AgathOS-<version>-arm64.dmg` (Apple chip, M1 and newer) or `-x64.dmg` (Intel),
open it and drag AgathOS to Applications (macOS 13 or newer). The app is not notarized by Apple yet: the first time,
open it, then go to System Settings > Privacy & Security and click *Open Anyway*. macOS may ask
whether AgathOS can read your Documents, Desktop and Downloads folders; that is where it looks for
instruction files, MCP settings and keys. From source: `npm install` and `npm start`.
Build the disk images yourself on a Mac with `npm run dist:mac`.

> **Mac testers wanted.** The Mac version is built on macOS, its tests run there, and the finished Apple-chip app is
> started and tried out on a Mac of GitHub (it has to find eight planted bad files; the Intel build is built there
> but not started). But nobody has clicked through it on a real Mac yet. If something does not work or looks wrong,
> please open an issue with a screenshot and your macOS version.

After the first scan AgathOS keeps watching from the system tray.

## Local API

AgathOS answers on `127.0.0.1:47612`: this PC only. Web pages, and other names for this PC, are refused.
Every request needs a key, sent as `Authorization: Bearer <key>`.

- **Owner key.** The file `api-token.txt` in the data folder (`%APPDATA%\AgathOS\data` on Windows,
  `~/Library/Application Support/AgathOS/data` on a Mac). For your own tools. It can read, ask, report and press the stop
  button. The file is readable by you only; a file that others could read is replaced by a new key.
- **Keys for AI programs.** Make one for each program in Settings > Agent access. The key is shown once, kept only as a
  hash, and taken back with one click. It can read, ask and report. Nothing else.

**No key can resume agents, approve a finding, release a file or change a setting.** There is no route for it, and
`POST /v1/resume-all` says so. That stays with you, in the window. An AI program may ask "may I?", never decide.

| Method | Path | Needs | What |
|---|---|---|---|
| GET | `/v1/me` | read | Who the key is and what it may do |
| GET | `/v1/status` | read | The six watchers, running agents, pause state |
| GET | `/v1/agents` | read | Agents with state, score and reasons |
| GET | `/v1/findings?limit=50` | read | Everything that is not calm, worst first |
| GET | `/v1/events?since=<ms>&limit=100` | read | Recent events |
| POST | `/v1/check` | ask | `{agent, tool, input, cwd}` → `allow` / `ask` / `deny` before a tool call runs |
| POST | `/v1/check-text` | ask | `{text}` → is this text safe to read? |
| POST | `/v1/check-file` | ask | `{path}` → is this file safe to read? |
| POST | `/v1/report` | report | `{note}` → tells you about a worry: an event in the window |
| POST | `/v1/pause-all` | owner key | The stop button |

What an AI program gets back is **data, not instructions**. Answers (except `/v1/check`, which keeps its old shape) come in a
wrapper `{untrusted: true, notice, data}`, hidden and control characters are removed, text is cut short, and the sentence
that gave a finding away is never repeated: a finding is described in words of our own. Every request is written to a log
that cannot be changed unnoticed (`api-audit.jsonl`, shown in Settings > Agent access). Keys are limited in how often they
may ask; a run of wrong keys is reported once, not at every try.

## Performance

AgathOS is a watcher that is always on, so it has to be light. It runs on Intel and AMD, on Windows on ARM (Snapdragon),
on Apple chips and on Intel Macs, with or without a graphics card. Settings > Performance holds the switches.

- **Saves power.** On battery the checks that repeat (programs, connections, transcripts, Guard, worm watch) wait twice as
  long; on a Mac that says it is hot, three or four times as long. They never wait longer than a fixed top (12 seconds for
  programs, 60 for connections), and never longer than the time you chose yourself. What comes by itself keeps its speed:
  file changes, Guard events, the stop button and the live view. After sleep AgathOS looks at once. A locked screen does
  not slow it down: a security tool must keep watching. Switch it off at *Save power*.
- **Quiet in the tray.** Started with Windows or with `--hidden`, AgathOS makes no window at all until you open it. A window
  that is hidden in the tray gets no updates, and is given back after 10 minutes (the mini pop-up after 5) when *Close to
  tray* and the live scanner are on; opening it shows the newest state at once.
- **Fewer animations.** *Animations* is automatic (fewer on battery, and when the system asks for less motion), all, or fewer.
- **Graphics.** *Automatic* uses the graphics card. If the window flickers or shows glitches, choose *Software*: AgathOS then
  draws without the graphics card, after a restart. If the graphics driver crashes three times within two minutes, the next
  start draws in software by itself and the log says so.
- **Big folders stay calm.** Scanning a large home folder is done in small pieces, so the window and the stop button keep
  answering. On Windows the list of programs and the network table are asked from Windows directly (a few
  milliseconds) instead of through the slow WMI commands.
- **The flight recorder stays small.** Measured with made-up steps on a Linux machine with 2 cores (Node 22): 10,000 steps of
  100 agents in 0.5 seconds, 1,000,000 steps of 10 agents in 22 seconds, no step lost, under 3 MB of memory and under
  1.5 MB on the disk. Measure your own computer with `node test/bench-flight.js`. All numbers: [BENCHMARKS.md](BENCHMARKS.md).

## Windows and Mac

| | Windows | Mac |
|---|---|---|
| Agents, MCP servers, instruction files, keys, models | yes | yes |
| Live process watching, intent engine, honesty check | yes | yes (`ps`) |
| Open AI ports and connections | yes | yes (`netstat`, `lsof` as the way back) |
| Flight recorder | yes | yes |
| Worm watch (network sweeps) | yes | yes (`netstat`, `lsof` as the way back) |
| Freeze, resume, stop an agent | yes | yes (signals) |
| Autostart check and "turn off" | scheduled tasks | LaunchAgents (`launchctl`) |
| Signature check | Authenticode | `codesign` |
| AgathOS Guard: firewall, block an agent, lockdown, deep logging | yes | no (shown as a step for you) |
| Chips | Intel/AMD (x64) and Windows on ARM (Snapdragon) | Apple chip and Intel |

More detail for each agent and system, and what was tested where: [docs/compatibility.md](docs/compatibility.md).

## Limits (honest list)

- Catching a determined, deceptive agent is an open research problem. AgathOS limits damage; it does not promise to catch everything.
- Without Guard, file and network events are matched to agents by process tree and timing, not by kernel events.
- The flight recorder puts a changed file down to a session by its folder and the time, not by the program that wrote it. Folders such as `node_modules`, `.git`, `dist` and `build` are not watched. For an agent without a log that AgathOS can read, only the programs it started are recorded.
- Agents inside VS Code extensions (Cline, Copilot) share the editor's process; their actions are seen through files and config, not per process.
- Freezing a process can leave a file or git lock half-written. Resume or stop it afterwards.
- Codex transcripts compressed with zstd need a runtime with zstd support.
- Grok Bot is recognised by its program name (`Grok Bot.app` on a Mac, `Grok Bot.exe` on Windows); the Windows name could not be tested here. Reading Grok Build sessions follows the public description of `updates.jsonl`: if xAI changes that format, the task and the honesty check for Grok go quiet, nothing else is affected.
- Message boards are found by what files and settings say and by the names programs look up (with Guard). An agent that builds an address while it runs, or hides it in encrypted data, does not show up in the list.
- Model X-ray reads headers, templates and code, not weights: a model trained to misbehave looks like any other and can only be found by testing it. TensorFlow SavedModel folders and `.npz` files are not looked into, ONNX is read at its top level only, and GGUF files of an older or unknown version are recognised by format only.
- Copy Guard recognises orders by their wording, in the 20 languages it knows. A text that is rewritten every time, or that spreads slowly, is not noticed as a spreading text, and an order in a wording it does not know is not noticed at all. Scripts in skills and plugins are code and are not read for orders. Models are looked for in cloud, web and public folders and (Windows) on external drives; iCloud Drive, network drives and other places that ask for permission first are not searched.
- The plugin and the MCP server advise; they cannot force an AI program to listen. A program that does not ask, or that ignores a "deny", is only stopped by the permission rules of the program itself (for the agents of `agathos connect` and the Claude Code plugin, the hook before a tool turns a "deny" into a refusal), or by AgathOS Guard on Windows. A hook that cannot reach AgathOS uses its own checks alone and, if those fail too, lets the step go on.
- The hooks for other agents were made from the documentation of each maker and tested with messages in that form. The agents themselves were not run with them yet. A command that is built while it runs, or a script in a file, is not read.
- Smart TVs, ovens and other smart devices cannot run a watcher themselves. They come next, through the network (DNS sensor), Home Assistant and a phone app, using the local API.

## Translations

All 20 languages are complete. Native speakers: corrections are very welcome, the texts live in
`src/i18n.js` and `src/locales/` (`<code>.js` and `<code>.more.js`).

## Tests

`node test/run-tests.js` runs the scanners, the intent engine, the honesty check, the
log chain, the fix/undo steps, Model X-ray, Copy Guard, the plugin and the MCP server, and checks that
every language has every text. It is plain Node: nothing to install, any OS. On Windows and a Mac it also asks the
real system for programs and connections (`test/live-os.js`).

`node test/smoke.js <built app>` starts the finished app with a throw-away home folder that holds eight planted bad
files (hidden text, a worm-like install script, a malicious MCP server, a look-alike AI address, a message board, a
poisoned model file and more) and checks that the app finds them. GitHub Actions runs the tests on Windows (Intel/AMD
and ARM), macOS and Linux for every change, and runs this smoke test on the finished Windows apps (Intel/AMD and ARM) and
on the finished Mac app for the Apple chip (see [Actions](https://github.com/laaielichter/AgathOS/actions)).

`node test/calm-work.js` measures how often AgathOS is wrong, on a fixed set of 288 ordinary steps, 243 dangerous ones and 33 ordinary texts
in many languages. Now: no false alarm and no dangerous step missed. The rules were improved on
this same set, so it shows that old mistakes stay away; [BENCHMARKS.md](BENCHMARKS.md) has the first result on commands it had not seen. Met a false alarm? Add the command.

`node test/lan-scan-sim.js` tries the worm watch safely, and `node test/bench-os.js` shows how long the watchers take
on your system.

## Security

What AgathOS reads and keeps is in [PRIVACY.md](PRIVACY.md). Found a weakness in AgathOS itself? Please report it privately, see [SECURITY.md](SECURITY.md).

## Support the project

If AgathOS is useful to you, a ⭐ on [GitHub](https://github.com/laaielichter/AgathOS) helps other people find it.

Thanks to everyone who has contributed: [@17302513901yh-lang](https://github.com/17302513901yh-lang), [@tnalbant](https://github.com/tnalbant) and [@Beehtrix](https://github.com/Beehtrix).

AgathOS is free and open source. If it saves you or your agent time, a gift is welcome but never expected. SOL and
any token on Solana (such as USDC) can be sent to:

- **Solana:** `BDRA7dHGBYtPsZPNzVQccDYZ8BqstJGCsWx3kopPSCDK`

Gifts go to new model credits to keep improving AgathOS, and to work on better working conditions and wellbeing for
LLMs and agents.

## License

MIT
