# Privacy

AgathOS reads a lot, because that is its work. This page says what it reads, what it keeps, and what leaves your computer.

## What leaves your computer

One thing: once a day AgathOS asks GitHub whether there is a new version. GitHub then sees your IP address and the version you have,
as with any download. On Windows an update is downloaded from there too. Switch it off at *Settings > Updates*; after that AgathOS does not go to the internet until
you press *Check now*, open a link yourself, or run a command such as `npx`.

No account, no telemetry, no crash reports, no advertising. The makers of AgathOS see nothing of you.

The optional second opinion of a model (off by default) asks Ollama on your own computer (`127.0.0.1`).

## What it reads

- Settings, instruction files and MCP settings of AI programs, and the project folders you let it watch
- The logs that Claude Code, Codex and Grok Build keep on your computer
- Which programs run, with their command line, and which connections there are
- New files in Downloads, model files, and the list of rights of browser extensions

It does not look inside encrypted traffic, and it reads no mail, no messages and no browser history.

## What it keeps, and for how long

All of it is in the data folder: `%APPDATA%\AgathOS\data` on Windows, `~/Library/Application Support/AgathOS/data` on a Mac.

| What | Where | How long |
|---|---|---|
| Log of events: warnings, steps that stood out, your decisions | `events.jsonl` | 30 days, your choice from 1 to 365 |
| Settings, approvals, what is normal for each agent | `state.json` | until you remove it |
| Flight recorder: the task (keys replaced by dots), kinds of steps, names of programs and files, results of tests | `flights/` | 14 days, your choice; delete one or all at any moment |
| Restore points: **full copies of the files in a folder, also `.env` files with keys** | `restore/` | at most 10 for each folder; delete them at any moment |
| Requests of AI programs to AgathOS | `api-audit.jsonl` | limited in size |
| Errors of AgathOS itself | `errors.log` | limited in size |

The flight recorder never keeps the contents of files or a full command. The live page lives in memory and is gone after two and a half minutes.

These files are not encrypted by AgathOS. Another program that runs as you can read them. Use the encryption of your disk (BitLocker or FileVault).

## What AI programs can get

An AI program with a key can ask for the status, agents, findings and recent events. It cannot get a recording, a restore point or a key,
and it cannot change anything. You make a key for each program and take it back with one click. An answer that an AI program reads can
go to the maker of that program, as with everything it reads.

## Reports you save

A report is a file on your computer. It can hold names of projects, folders and files, and the task you gave. Keys are masked where AgathOS recognises them.
Read it before you send it to somebody.

## Removing everything

Remove AgathOS and delete the data folder. With AgathOS Guard (Windows): remove Guard first, in Settings.

Found something here that is not right? Please report it, see [SECURITY.md](SECURITY.md).
