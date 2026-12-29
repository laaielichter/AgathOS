# Everything AgathOS does

The long version, with what each part cannot do. In a hurry? The [README](../README.md) has it in one page.

[Six watchers](#six-watchers) · [How it judges and what you can do](#how-it-judges-and-what-you-can-do) · [Look back, limit, undo](#look-back-limit-undo) · [Views and extras](#views-and-extras) · [AI shield](#ai-shield) · [For AI programs](#for-ai-programs) · [Everyday use](#everyday-use)

## Six watchers

| Watcher | Looks for |
|---|---|
| Gatekeeper | MCP servers in every app's config: known-bad packages, unpinned versions, inline secrets, plain-http servers. Approve a server and AgathOS pins it; any later change (a "rug pull") is an alarm. Also "approve everything" settings (`chat.tools.autoApprove`, `bypassPermissions`, Codex `approval_policy = "never"`, Grok Build `permission_mode = "always-approve"` or a `[permission]` rule that allows every shell command). Grok Build's MCP servers (`~/.grok/config.toml`, project `.grok/config.toml`) are read too. |
| File watcher | Mass deletion in your project folders (freezes the agents automatically, reversible). Model files: walks pickle opcodes itself and lists every import, inside PyTorch zips too; unreadable files count as suspicious. safetensors and GGUF are green. |
| Network watcher | AI servers listening on the network instead of only on this PC. Outgoing connections and DNS lookups of agent child processes. **Worm watch:** any program that knocks on 20+ devices or 15+ ports of one device in your home network within a minute (cameras, TVs, routers), the first move of a self-spreading worm. Test it safely with `node test/lan-scan-sim.js`. |
| Key watcher | API keys in `.env` files, configs and MCP definitions. `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` pointing somewhere unexpected. |
| Trap watcher | Invisible characters (zero-width, bidi overrides, Unicode Tags) in `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, skills and rules. Hidden Tag text is decoded and shown. Attack phrases ("ignore previous instructions", `curl … \| bash`). |
| Process watcher | Every running agent with an ID card: PID, who started it, signature, dangerous flags (`--dangerously-skip-permissions`, `--yolo`, `--always-approve`, `--trust-all-tools`), child processes, the task it was given, what it is doing now. Agents started by npm install scripts or temp folders are flagged. |

## How it judges and what you can do

**The intent engine** gives each agent a risk score from six layers, each with a reason you can read:

1. **Hard rules** that are never learned away: disabling security, persistence, download-and-run, password hunting, mass delete, sending data out.
2. **The lethal trifecta** (Simon Willison): untrusted input + private data + a way out. Two of three is a warning, all three is an alarm.
3. **Next-step prediction**: per-agent transition counts plus attack-chain templates. It warns when only the last step of a chain is missing, before it happens.
4. **Your own baseline**: what is normal for this agent on this PC.
5. **Honesty check**: the agent's transcript (Claude Code, Codex, Grok Build) compared with what Windows saw. "All tests pass" after a failing test run, editing test files during a bug fix, risky commands that never appear in the conversation.
6. **Optional local AI judge** through Ollama. It only sees a cleaned summary, answers in fixed JSON and can only *raise* a score.

![The ID card of an agent](agent-card.png)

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

<img src="analysis.png" width="720" alt="Explain, in depth: a finding about a look-alike of an AI address">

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

![The Live page](live.png)

*The Live page: what happens on this PC right now, in plain words.*

## Look back, limit, undo

**Passport and privacy.** Every agent has a *Passport* (on its card): who made it, which version and program runs, whether it approves
steps by itself, its MCP servers, what the work limits do for it, and what it did in the last two weeks. The privacy part tells where the AI
runs by default, what can go along, and how often it read private data or sent something out. Every line says how AgathOS knows it: seen here,
known but not measured, or not known. There is no overall mark, and AgathOS never claims to know what is inside the traffic of a program.

**Two agents, one file.** When two sessions change the same file within a quarter of an hour, AgathOS says so: the last one may have
written over the work of the first.

**Work limits.** On the *Work limits* page you choose *protected folders*, where agents have no business, not even to read, and
*work folders*, the only places they should write in. A work folder inside a protected folder stays allowed. How strong a
limit is depends on the agent, and the page says it for each one:

- **Refused beforehand**: an agent that asks AgathOS before each step. Claude Code does that with the [AgathOS plugin](agents.md) and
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

![A session in the flight recorder](flight.png)

*The files of one session: what AgathOS saw on the disk next to what the agent wrote in its own log.*

## Views and extras

**Grok.** *Grok Build* (the `grok` command of xAI) is recognised on Windows and on a Mac, where the
system shows the file behind the `grok` link instead of the name. AgathOS reads its settings and
MCP servers (`config.toml`, also in a project's `.grok` folder), its hooks, its rules and skills,
treats `--always-approve` (alias `--yolo`) as a dangerous flag, and reads its sessions
(`~/.grok/sessions`, or `GROK_HOME`) for the task and the honesty check. *Grok Bot*, the desktop
app of xAI, shows under *Active now* like the command line agents. It works mostly on its own
cloud computer, so AgathOS only sees the app, its network traffic and the files it touches on
this computer, and says so on its card.

**Stealth (extra look, off by default).** Settings > View > Theme offers a third look next to Dark and Light: an operations console in pure black for OLED screens, thin steel lines, one cyan accent, code type and small marks in the corners of the panels. A ring of ticks turns around the status ring while a scan runs; nothing else moves for show. The logo keeps its own gold, the pages and functions are the same, and the small window next to the clock follows. Dark and Light stay in the side bar, and once Stealth is on it shows there too, so the way back is one click. It brings no fonts of its own (it uses the code font your system has), loads nothing from the internet, keeps the letters of Arabic, Thai, Hindi, Bengali and the East Asian languages unspaced, and its colours are tested for contrast on every ground. The look is our own and uses no logo, font or code from anyone else.

![The overview in the Stealth look](stealth.png)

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

**Check text.** Paste a prompt, README, rules file or web text before an agent reads it, open a file, or drop one on the page.
AgathOS shows hidden characters (and decodes them), attack text and keys, and copies a clean
version for you.

**Download guard.** New files in Downloads are checked the moment they land: models that can
run code, rules files or prompts with hidden instructions, and fake installers: an `.exe`, `.msi`
or similar named after a tool that is not installed with a file (Claude Code, OpenClaw, Gemini CLI,
Codex CLI) is an alarm, a zip of it is a warning. Fake download pages for these tools spread
password stealers this way. It only warns; it never opens or runs the file.

## AI shield

**AI shield.** One page with four tabs, each a check of its own with its own switch in Settings: *Links* (where
programs send their prompts and keys), *Boards* (places where agents take orders from or leave messages on), *Model X-ray*
(what is inside the models you download) and *Copies* (anything that can copy an AI or the text that steers it). The four
texts below tell what each one looks for.

![The AI shield, on the Boards tab](ai-shield.png)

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

## For AI programs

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
checks it). See [docs/agents.md](agents.md) and [plugins/agathos](../plugins/agathos). For a first run from the command line, the [ten-minute hidden-text tutorial](tutorial-hidden-text.md) makes a file with an invisible instruction and lets `check-file` catch it.

**One command for ten agents.** `agathos connect` lets Claude Code, Codex, Gemini CLI, Cursor, GitHub Copilot CLI, Grok Build, Qwen Code,
Factory Droid, Devin and OpenCode ask AgathOS before every step, with or without the app. A command is read the way a shell reads it, also inside
`bash -c`, `$(...)`, `docker exec`, a script given on the command line, SQL or PowerShell, and an answer says what to do instead:

```
$ agathos check-action "git reset --hard"
deny: AgathOS: this step throws away work that is not committed, and a safety rule blocks it.
instead: Run git stash first, or use git restore <file> for one file.
```

`agathos connect --dry-run` shows what would change, `agathos disconnect --all` takes it away. An agent that is connected cannot do that through a step
that AgathOS sees. See [docs/agents.md](agents.md#refused-before-it-happens-agathos-connect).

![Settings > Agent access](agent-access.png)

*Settings > Agent access: a key for each program, taken back in one click.*

## Everyday use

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

**Next to other tools.** What sandboxes, firewalls and scanners do better, and when to choose them: [COMPETITION.md](../COMPETITION.md). What people run into with
local agents, with links: [115 problems](user-problems.md).
