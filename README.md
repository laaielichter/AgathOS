<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="The AgathOS mark">

# AgathOS

**The good guardian for AI agents of every kind, and for the people who work with them.**

See every agent on your computer. Let ten of them ask before they do something they cannot undo. Stop them when it goes wrong.

[![Tests](https://github.com/laaielichter/AgathOS/actions/workflows/tests.yml/badge.svg)](https://github.com/laaielichter/AgathOS/actions/workflows/tests.yml)
[![npm](https://img.shields.io/npm/v/agathos-os?color=f0c866&label=npm)](https://www.npmjs.com/package/agathos-os)
[![Release](https://img.shields.io/github/v/release/laaielichter/AgathOS?color=f0c866)](https://github.com/laaielichter/AgathOS/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-f0c866)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/laaielichter/AgathOS?style=social)](https://github.com/laaielichter/AgathOS/stargazers)

**[Download](https://github.com/laaielichter/AgathOS/releases/latest)** · **[Website](https://laaielichter.github.io/AgathOS/)** · **[For agents](docs/agents.md)** · **[All features](docs/features.md)** · **[Contribute](CONTRIBUTING.md)**

![The AgathOS overview](docs/screenshot.png)

*All screenshots in this README show demo data, not a real PC.*

</div>

*Agathos* is Greek for *good*. AgathOS is free and open source, for Windows and macOS; the command line and the hooks for agents also work on Linux.
Nothing leaves your PC: no account, no cloud, no telemetry. The one thing AgathOS asks the internet is whether a newer version is on GitHub: once a
day, without any data about your PC, and one switch (Settings > Updates) turns it off.

## Start in one minute

**For agents.** One command lets the agents on this computer ask before every step. It works without the app, needs Node.js 18 or newer and no key:

```sh
npm install -g agathos-os
agathos connect
```

| Claude Code | Codex | Gemini CLI | Cursor | Copilot CLI | Grok Build | Qwen Code | Factory Droid | Devin | OpenCode | Your own |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | `agathos hook any` |

What the agent hears is a reason and a better way, not only "no". Every answer here came from the program itself:

![AgathOS allows npm test, and stops git reset --hard, rm -rf ~ inside bash -c, and a script piped from curl into a shell](docs/demo.svg)

Try it without installing anything:

```sh
npx -y agathos-os@latest check-action "git reset --hard"
```

The hooks follow the documentation of each maker and are tested with messages in that form; the agents themselves were not run with them yet.
Only the lines of AgathOS are added to the settings of an agent; `agathos connect --dry-run` shows them first and `agathos disconnect --all` takes them away.
An agent that speaks MCP can also ask by itself, and Claude Code has a [plugin](plugins/agathos). See [docs/agents.md](docs/agents.md).

**For people.** [Download the app](https://github.com/laaielichter/AgathOS/releases/latest) for Windows (Intel/AMD or ARM) or macOS (Apple chip or Intel). It
starts watching at once. More ways to install: [Install](#install).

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

| | |
|---|---|
| **Every agent in sight** | Who started it, who signed it, what it is doing now, and a risk score with reasons you can read |
| **No before it happens** | Ten agents ask before each step. Commands are read the way a shell reads them, also inside `bash -c`, `$(...)`, `docker exec`, SQL and PowerShell |
| **A real stop button** | Freeze, resume or stop an agent with everything it started, and see whether it worked |
| **Work limits** | Folders where agents have no business, and folders that are the only place to write |
| **Restore points** | Put back one file or a whole project, for any agent, with or without Git |
| **Flight recorder** | What the agent wrote in its log, next to what AgathOS saw on the disk |
| **Honesty check** | "All tests pass" is compared with the test runs |
| **MCP servers, skills and packages** | Known-bad packages, a server that changes after you approved it, install scripts that steal keys |
| **Hidden instructions** | Invisible characters are found and decoded in instruction files, web text and tool results |
| **Models** | A look inside GGUF, safetensors, ONNX, Keras, NumPy, PyTorch and Ollama files, without running them |
| **Network and keys** | AI servers that are open to the network, look-alike AI addresses, keys in files |
| **Calm** | At most three notifications an hour, *Fix all* with undo, and 20 languages |

AI programs can read and ask, **never decide**: no key can approve, resume or change anything. That stays with you.

**[Everything it does, and what each part cannot do](docs/features.md)**

| | |
|:---:|:---:|
| ![The ID card of an agent](docs/agent-card.png) | ![The Live page](docs/live.png) |
| *The ID card of an agent* | *The Live page: what happens right now* |
| ![A session in the flight recorder](docs/flight.png) | ![The AI shield, on the Boards tab](docs/ai-shield.png) |
| *The flight recorder* | *The AI shield* |

**Next to other tools.** What sandboxes, firewalls, scanners and command guards do better, and when to choose them: [COMPETITION.md](COMPETITION.md).
What people run into with local agents, with links: [115 problems](docs/user-problems.md).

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
npx agathos-os check-folder PATH   # a whole repository, before an agent works in it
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

## Help build it

There are [open issues](https://github.com/laaielichter/AgathOS/issues) for every level, from a first small text fix to a new watcher. Everything is plain Node, the
tests need no install (`node test/run-tests.js`), and questions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) or a
[good first issue](https://github.com/laaielichter/AgathOS/issues?q=is%3Aopen+label%3A%22good+first+issue%22).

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
