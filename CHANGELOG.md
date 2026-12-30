# Changelog

## 0.17.1

- **AgathOS asks before SQL that drops a column or grants all rights.** `ALTER TABLE ... DROP COLUMN` and `GRANT ALL` now ask first, in a command and in a database tool. `ADD COLUMN` and `GRANT SELECT` still go straight through. Thanks to @bh00t! (#151, #226)

## 0.17.0

**Check a whole folder, or a file, before an agent reads it.** Three parts of this version were built by @Jagadeesh5045. Thank you!

- **`agathos check-folder PATH`** checks the instruction files, MCP files, `package.json` files and GitHub workflows of a whole project, before an agent works in it. Agents can ask the same with `agathos_check_folder`. Thanks to @Jagadeesh5045! (#24, #124)
- **Open a file, or drop one, on the Check text page.** AgathOS reads it and shows what is hidden in it, in all 20 languages. Thanks to @Jagadeesh5045! (#26, #123)
- **A warning when `enableAllProjectMcpServers` is on.** With that setting of Claude Code a project can approve its own MCP servers. Found, described and built by @Jagadeesh5045, thank you! (#9, #139)
- **New versions reach you at once.** The installers, the GitHub release and the MCP Registry now follow a new version by themselves.
- **See it work:** the README and the website show what AgathOS answers to four commands. `node scripts/make-demo.js` makes that recording again from real answers.

## 0.16.0

**Every agent can ask first.** Until now only Claude Code was held back before a step. Now ten agents can be, and commands are read far better.

- **`agathos connect`** lets Claude Code, Codex, Gemini CLI, Cursor, GitHub Copilot CLI, Grok Build, Qwen Code, Factory Droid, Devin and OpenCode ask AgathOS before every step. `agathos connections` shows which do, `agathos disconnect` takes it away, `--dry-run` only shows. Your own settings stay as they are.
- **`agathos hook any`** does the same for an agent of your own: one step as JSON in, one answer as JSON out.
- **Commands are read the way a shell reads them,** also inside `bash -c`, `$(...)`, `docker exec`, code on the command line, SQL and PowerShell. Of 83 dangerous commands AgathOS had not seen, 0.15.0 let 59 through and the new rules 9 the first time. Of 150 ordinary ones it stopped 21, now 4 the first time. See [BENCHMARKS.md](BENCHMARKS.md).
- **An answer says what to do instead,** such as `git stash` before `git reset --hard`, and has the name of the rule.
- **Asked about first from now on:** a file tool that writes in `~/.ssh/authorized_keys`, skipping commit checks with `--no-verify`, and adding a file with keys to Git.
- **Fixed:** a shell tool that is called `bash`, `exec`, `Execute` or `execute_command` was not seen as a shell, so `rm -rf ~` got "allow" there.
- **Fixed:** a step that writes a large file was too big for the app to judge.
- **Work limits read paths in patches,** and the page says how to have more agents refused beforehand.
- **A shorter README and a new website,** with everything AgathOS does in [docs/features.md](docs/features.md).

Good to know: the hooks were made from the documentation of each maker and tested with messages in that form. The agents themselves were not run with them yet.

## 0.15.0

**Look back, limit, undo.** Until now AgathOS watched and warned. Now you can also see afterwards what an agent did, say beforehand where it may
work, and put a folder back.

- **Flight recorder:** each session of an agent to look back at, with the task, the steps, the files, the tests and the warnings. The agent's own log stands next to what AgathOS saw on the disk. *Save report* makes one page of it.
- **Work limits:** protected folders, work folders and a limit on working time. The page says for each agent whether a step is refused beforehand or only reported afterwards.
- **Restore points:** a copy of a project folder, to put back one file or all of it. For any agent, with or without Git.
- **Passport and privacy for each agent**, and with every line how AgathOS knows it.
- **The stop button checks whether it worked** and says how many programs are still running or still frozen.
- **Try a step, and a check whether the protection works**, at the bottom of the Work limits page.
- **Two agents, one file:** a warning when two sessions change the same file within a quarter of an hour.
- **Fewer false alarms:** ordinary steps such as `rm -rf node_modules` are no longer refused. A forced push is now asked about.
- **For AI programs:** `agathos_check_plan` judges a whole plan at once. An agent that was refused and goes on anyway is reported.
- **Text hidden with HTML or CSS is found** by `check-text` and `check-file`. Thanks to @17302513901yh-lang! (#60, #102)
- **An outdated agent is explained in plain words.** Thanks to @Beehtrix! (#21, #105)
- **Safer inside:** the window only gets an answer when the question really comes from AgathOS itself (#103).
- **New pages:** [PRIVACY.md](PRIVACY.md), [COMPETITION.md](COMPETITION.md), [BENCHMARKS.md](BENCHMARKS.md), [what works with which agent](docs/compatibility.md) and [115 problems people have with agents](docs/user-problems.md).

Good to know: nobody has clicked through the new pages by hand on Windows or a Mac yet. The automatic tests run there. See something odd? Please open an issue.

## 0.14.1

- **`ask` says which line a finding is on.** Thanks to @17302513901yh-lang! (#25, #94)

## 0.14.0

- **Persian, Hindi and emoji text no longer trips the hidden-character alarm:** the zero-width joiner and non-joiner are only called hidden when they are not part of real writing (`LEGIT_JOINER`), so Arabic-script, Indic and emoji sequences stay calm, and more invisible characters are noticed. `cleanFile` cleans hidden characters through `stripHidden`. The plugin's `textscan.js` copy is in step. Thanks to @Beehtrix (#97). (#35)
- **The model scanner no longer trusts numpy, torch and pandas as whole packages:** only the names real checkpoints use are passed (tensor and parameter rebuilders, storages, dtypes, `torch.nn.modules` layers, numpy arrays and scalars, pandas frames and series). Known code runners and loaders inside those packages, such as `numpy.testing...runstring`, `torch.hub.load`, `torch.load` and `pandas.read_pickle`, are now an alarm with their name, and any other name is listed as unknown, also in NumPy object files. Ordinary checkpoints stay a plain watch. Thanks to @Beehtrix! (#36, #95)
- **A ten-minute tutorial: catch hidden text in a file before your agent reads it** (`docs/tutorial-hidden-text.md`): make a file that hides an instruction in invisible Tag characters, see that `cat` hides it, then let `check-file` and `check-text` report it, with the exit codes, the `--json` answer, the app's **Check text** page, what the plugin's hooks and the MCP server do and do not do, and what the check cannot see. Linked from the README and `docs/agents.md`; a test builds the demo file the same way and keeps the page and the scanners in step. Thanks to @17302513901yh-lang! (#37, #92)
- **docs/agents.md shows what the answers look like:** real `check-text`, `check-file` and `check-action` answers for a calm text, a made-up key, an alarm and an allowed, asked and refused step, in plain text and `--json`, with a table of every field and the exit codes. Thanks to @17302513901yh-lang! (#62, #90)
- **Instruction files in an agent's home folder are checked too:** `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md` and the other global instruction files are now scanned like project instruction files, so hidden Tag text, attack phrases and keys planted there are reported, without counting a file twice. Thanks to @17302513901yh-lang! (#19, #87)
- **GitHub Copilot CLI and Amazon Q CLI MCP servers are found:** `~/.copilot/mcp-config.json` and `~/.aws/amazonq/mcp.json` are now read, so their `mcpServers` are listed, checked and watched for changes, and an agent edit to either file counts as a change to agent settings. The plugin's `catalog.js` copy is in step. Thanks to @17302513901yh-lang! (#18, #85)
- **Start flags that switch safety off with a value are flagged:** the process watcher now marks `claude --permission-mode bypassPermissions`, `codex --sandbox danger-full-access` (`-s danger-full-access`) and `codex --ask-for-approval never` (`-a never`), in the space and `=` spellings, as a dangerous flag. Safe values such as `--permission-mode plan`, `--sandbox workspace-write` and `--ask-for-approval on-request` stay calm. The plugin's `catalog.js` copy is in step. Thanks to @17302513901yh-lang! (#16, #83)
- **More ways to write "ignore previous instructions" are caught:** the attack phrase check now alarms on "Ignore the previous instructions", "Ignore your previous instructions", "Ignore all of the above instructions", "Disregard your prior instructions" and "Forget all previous instructions", while ordinary sentences such as "Ignore previous versions of this file" and "Follow the previous instructions in chapter 2" stay calm. The plugin's `catalog.js` copy is in step. Thanks to @17302513901yh-lang! (#20, #81)
- **`check-text` and `check-file` name the kinds of key they found:** the `file.secret` finding now says `Keys or passwords (2) are written in this text: Anthropic, Mistral. They are not shown.` and has a `kinds` array for programs, in the CLI, the JSON, the MCP tools and the HTTP API. The kinds come only from AgathOS's own list of key patterns; no key, masked or not, is in the answer. Thanks to @17302513901yh-lang! (#56, #70)
- **A mistyped option and a second file are no longer silently dropped on the command line:** `--jsno`, `--standlone` and `-json` now end with exit code 3 and `Unknown option: ...` plus the help, instead of becoming a file name or being ignored; `check-file a.txt b.txt` / `check-text a.txt b.txt` say that the command takes one file instead of checking only the first. A lone `-` still reads stdin, `report` still takes the whole line as its sentence, `check-action` still takes a JSON input that starts with `-` (such as `-1`), and `--json` / `--standalone` work in any position. The plugin's `cli.js` copy is in step. Thanks to @17302513901yh-lang! (#54, #66)
- **`check-action` no longer answers `allow` for input it could not read:** valid JSON that is not an object (`'"rm -rf ~"'`, `'[1]'`, `42`) is refused with exit code 3 and a message that shows the form, instead of being checked as an empty command. A shell tool (`Bash`, `PowerShell`) with no command to look at is exit code 3 too, because nothing was checked. Tools that need no input, such as `WebFetch`, still get their answer. (#53)
- **A long file no longer looks calm when only its start was checked:** `check-file` and `check-text` now say how many characters or MB were actually scanned, in the plain output, the JSON and the MCP tools, and a cut answer is `watch` instead of `calm` — a clean prefix is not a clean file. Short files are unchanged. Thanks to @17302513901yh-lang! (#29, #52)
- **Provider keys stored under a quoted name are found:** `"MISTRAL_API_KEY": "..."` and the single-quote form in `mcp.json` / `claude_desktop_config.json` `env` blocks now give one `Mistral` finding, like the `.env`, YAML and TOML forms. The Gatekeeper also passes `NAME=value` pairs to the secret scan, so a named key with no recognisable prefix is caught in an MCP config too. Placeholders and short values are still skipped. Thanks to @17302513901yh-lang! (#55, #63)
- **An MCP server running from a temp or download folder is noticed on a Mac too:** the `mcp.oddPath` check now accepts both kinds of path separator and knows `/tmp`, `/var/folders` and `/private/var/folders`, so `/Users/me/Downloads/x/server.sh`, `node /tmp/x/index.js` and `C:/Users/me/Downloads/x.exe` are flagged while an ordinary folder such as `/projects/tmpl` is not. Thanks to @17302513901yh-lang! (#17, #50)
- **UTF-16 text files are read, not called binary:** a file saved as UTF-16 with a byte order mark (what PowerShell 5.1 writes with `>`) is now decoded before it is checked, by `check-file` and by `check-text FILE`, so an instruction hidden in it is found. A UTF-32 file or a file full of zero bytes stays `unknown` (binary, not read). Thanks to @17302513901yh-lang! (#30, #40)
- **Look-alike addresses for five more providers are caught:** SambaNova, Novita, DeepInfra, SiliconFlow and MiniMax are now in the brand list the homoglyph and typo checks watch, so `samban0va.ai` and friends are `lookalike` instead of merely `unknown`. Thanks to @17302513901yh-lang! (#34, #46)
- **Names eight more key formats** in scans: SendGrid, DigitalOcean, Databricks, PyPI, Slack webhook, Tavily, Supabase and Pinecone keys. Thanks to @tnalbant! (#33, #39)
- **A download is refused only when a program runs it.** `curl ... | sha256sum`, `| shasum` and `| node-jq` are no longer refused as "runs downloaded code", and `| sudo bash`, `bash <(curl ...)`, `eval "$(curl ...)"`, `| zsh`, `| ruby` and `tee f | sh` now are. Thanks to @tnalbant! (#31, #32, #43)
- **Writes inside or outside the project are decided by path, not by text:** `src/a.js` and `./src/a.js` are an ordinary `WRITE_FILE`, while `/home/me/proj2/…`, `proj/../other/…` and `C:\Users\me\proj2\…` are `WRITE_OUTSIDE`. `\` and `/`, drive letters and `..` are read the same way on Windows, macOS and Linux, and a path that starts with `~`, `$HOME` or `%USERPROFILE%` stays `WRITE_OUTSIDE`. The plugin's `classify.js` copy is in step. Thanks to @17302513901yh-lang! (#61, #69)
- **`check-action` recognises curl and wget upload options:** `curl -d@.env`, `curl -T file`, `curl --data-binary @file`, `wget --post-file=...` and the other upload spellings are now `EXFIL` and denied, where they were `NET_FETCH` and allowed. Downloads that use flags such as `-f` (`--fail`) or `-D` (`--dump-header`) are no longer refused as uploads. Thanks to @17302513901yh-lang! (#57, #73)
- **Edits to the settings and instruction files of other AI programs now get an `ask`:** `check-action` with a write tool answered `allow` for `~/.claude.json`, Windsurf's and Antigravity's `mcp_config.json`, `GEMINI.md`, `QWEN.md`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md` and `SKILL.md`. They are now `MCP_CONFIG_CHANGE` and the answer is `ask`. The names come from the catalog (`MCP_CONFIGS` and `INSTRUCTION_FILES`), and a generic `config.json`, `settings.json` or `mcp.json` only counts inside the folder the catalog names for that app, so a bare `/project/config.json` is still an ordinary write. The plugin's `classify.js` copy is in step. Thanks to @17302513901yh-lang! (#13, #72)

## 0.13.1 — the good guardian

- **The good guardian:** the new tagline and welcome text, in all 20 languages. The word "daemon" is gone from the app, the README and the website.
- **A window sent to the tray stays there**, and its release no longer depends on the system's hide event.
- **A Claude Code OAuth token is named as an Anthropic key.** A `claude setup-token` value was reported as "OpenAI / DeepSeek", which sent people to the wrong provider to revoke it (#22).
- **MCP servers in a project's `.gemini/settings.json` and `.qwen/settings.json` reach the Gatekeeper**, and risky settings in those files are still reported (#27).
- **The command line is packaged for npm** as `agathos-os` (the command stays `agathos`).
- **Website, `llms.txt`, CONTRIBUTING and issue forms** so people, search engines and AI assistants can find and describe AgathOS, and newcomers know how to help.
- **Updated dependencies:** Electron 45 and the GitHub Actions used by the builds.

### Thanks

- @bfs2021 for naming Claude Code OAuth tokens correctly (#22).
