# 115 problems people have with local AI agents

Collected on 27 December 2026, the answers brought up to date on 29 December 2026, from public issue trackers, with a link to each. It shows what AgathOS does about it today, and what it does not.

| Does AgathOS help? | Problems |
|---|---|
| yes | 22 |
| partly | 50 |
| no | 43 |

How to read it:

- Chosen by hand from about 800 issues that a search per subject gave. It is no measurement of how often a problem happens, and a tracker with more users has more issues.
- The description is ours, from the title of the issue. Not every thread was read to the end, and some problems have been solved by the makers since.
- *Yes* means that there is a part of AgathOS for it, not that it helps in every case. For what a part cannot do, see the [README](../README.md#limits-honest-list).
- A few come from firewalls, because a guard that is always on can learn from them.

## Files that are gone, and going back

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [An agent deleted files in the home folder](https://github.com/anthropics/claude-code/issues/119923) | partly | protected folders, freeze at mass deletion, restore points |
| [A test by a helper agent deleted Windows system files](https://github.com/anthropics/claude-code/issues/119989) | partly | deleting with a full path is refused for an agent that asks first |
| [Asked to reboot a server, an agent took its services apart](https://github.com/openai/codex/issues/59060) | no | AgathOS watches this computer, not a server |
| [An agent lost a collection of notes](https://github.com/google-gemini/gemini-cli/issues/26856) | partly | protected folders, restore points |
| [`git reset --hard` ran every ten minutes](https://github.com/anthropics/claude-code/issues/40710) | partly | refused for an agent that asks first, otherwise an alarm |
| [An undo for changes made by the AI](https://github.com/anthropics/claude-code/issues/353) | yes | restore points |
| [Undo, checkpoint and restore as a feature](https://github.com/anthropics/claude-code/issues/6001) | yes | restore points |
| [Bring `/undo` back](https://github.com/openai/codex/issues/9203) | yes | restore points, for any agent |
| [Go back in the chat and in the code](https://github.com/openai/codex/issues/11626) | partly | the files, not the chat |
| [Undo does not work](https://github.com/openai/codex/issues/3567) | yes | restore points |
| [Undo code](https://github.com/openai/codex/issues/4487) | yes | restore points |
| [Undo should work without a Git project](https://github.com/openai/codex/issues/19205) | yes | restore points need no Git |
| [Undo in the editor extension](https://github.com/openai/codex/issues/2997) | yes | restore points, outside the editor |
| [The list of changes disappears](https://github.com/openai/codex/issues/10503) | partly | the flight recorder lists the files, not the lines |
| [Checkpoints cannot be restored](https://github.com/anthropics/claude-code/issues/15403) | partly | restore points stand apart from them |
| [Edits made with commands switch the checkpoints off](https://github.com/anthropics/claude-code/issues/94657) | yes | a restore point holds the folder, whatever changed it |
| [The agent edits files with commands](https://github.com/anthropics/claude-code/issues/87971) | partly | the flight recorder shows files the log does not name |
| [A file named `nul` appears on Windows](https://github.com/anthropics/claude-code/issues/4928) | no |  |

## Rules that do not hold

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [The agent ignores the instruction file](https://github.com/anthropics/claude-code/issues/7777) | partly | work limits do not depend on what the agent remembers |
| [Keys end up in version control against the rules](https://github.com/anthropics/claude-code/issues/2142) | partly | keys in files are found; adding a file with keys is asked about, for an agent that asks first |
| [Rules ignored and success claimed](https://github.com/anthropics/claude-code/issues/32554) | partly | honesty check of test claims |
| [Forbidden parts of the code are changed](https://github.com/anthropics/claude-code/issues/5516) | partly | protected folders |
| [Commit checks are skipped with `--no-verify`](https://github.com/anthropics/claude-code/issues/40117) | partly | asked about or refused, for an agent that asks first |
| ["Ask first" rules are ignored](https://github.com/openai/codex/issues/62258) | partly | work limits, plan and step checks |
| [The agent quietly does less than asked](https://github.com/openai/codex/issues/62676) | no |  |
| [Deny rules bypassed by another order of options](https://github.com/anthropics/claude-code/issues/18613) | partly | each part of a command is judged by what it does |
| [File rules do not count for commands](https://github.com/anthropics/claude-code/issues/39987) | yes | work limits read the paths in commands |
| [Deny rules bypassed inside `$(...)`](https://github.com/anthropics/claude-code/issues/103241) | partly | what is inside is judged on its own; a command that is built while it runs is not seen |
| [Deny settings are ignored](https://github.com/anthropics/claude-code/issues/27040) | partly | work limits stand apart from them |
| [Deny is ignored when the command is also allowed](https://github.com/anthropics/claude-code/issues/13121) | partly | in the work limits "protected" wins |
| [The editor extension bypasses the rules](https://github.com/anthropics/claude-code/issues/52419) | no | steps inside an editor are not seen, and the page says so |
| [A rule against reading `.env` is not enforced](https://github.com/anthropics/claude-code/issues/24846) | partly | reading keys is asked about first |
| [Judge each part of a compound command](https://github.com/anthropics/claude-code/issues/16561) | yes | every part is judged on its own |

## Too many questions

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Asked again after "always allow"](https://github.com/anthropics/claude-code/issues/11380) | no | AgathOS does not change the questions of an agent |
| [The question is about `cd`, not about the real command](https://github.com/anthropics/claude-code/issues/28240) | no |  |
| [A warning about `rm` in a command without `rm`](https://github.com/anthropics/claude-code/issues/104925) | partly | false alarms are measured on a fixed set |
| [Too many approval questions for one MCP server](https://github.com/openai/codex/issues/13476) | no |  |
| [Constant approval of MCP tools](https://github.com/openai/codex/issues/16911) | no |  |
| ["Allow for this session" is not remembered](https://github.com/openai/codex/issues/4212) | no |  |
| [See the difference before approving](https://github.com/openai/codex/issues/2998) | no |  |
| [A read-only mode](https://github.com/openai/codex/issues/11915) | partly | work folders limit where is written |

## Keys and passwords

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [`.env` is read and keys are written into scripts](https://github.com/anthropics/claude-code/issues/24185) | partly | both are noticed, not prevented for every agent |
| [Keys shown through `grep` and reading](https://github.com/anthropics/claude-code/issues/44868) | partly | reading keys is asked about first |
| [Files such as `.env` are read](https://github.com/openai/codex/issues/13778) | partly | same |
| [`.env` is read although the settings forbid it](https://github.com/anthropics/claude-code/issues/8031) | partly | same |
| [Tries to read `.env` against the instructions](https://github.com/anthropics/claude-code/issues/107031) | partly | same |
| [`.env` is loaded at the start](https://github.com/anthropics/claude-code/issues/5616) | no |  |
| [Live tokens shown from the environment](https://github.com/anthropics/claude-code/issues/69053) | no |  |
| [Keys end up in the logs of the agent](https://github.com/anthropics/claude-code/issues/71654) | no | the recorder keeps none, but does not clean the logs of an agent |

## MCP servers

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Servers keep running after the agent has stopped](https://github.com/anthropics/claude-code/issues/1935) | no |  |
| [Processes pile up after a session](https://github.com/anthropics/claude-code/issues/33947) | no |  |
| [Servers of closed sessions stay behind](https://github.com/anthropics/claude-code/issues/22612) | no |  |
| [Servers appear without a choice of the person](https://github.com/anthropics/claude-code/issues/20412) | partly | a new server in a settings file is reported |
| [Show the full input before approving a tool](https://github.com/openai/codex/issues/24823) | no |  |
| [Editing tools of a server ignore the read-only mode](https://github.com/openai/codex/issues/4152) | partly | work limits read the paths in the input of any tool |
| [Rules for the input of an MCP tool](https://github.com/anthropics/claude-code/issues/29454) | partly | same |
| [A server is not told to stop](https://github.com/openai/codex/issues/26956) | no |  |
| [Orders hidden in the output of a helper agent](https://github.com/anthropics/claude-code/issues/72332) | partly | text checks, and a hook that looks at what tools bring in |

## What the agent says it did

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Tasks reported as done that were not](https://github.com/anthropics/claude-code/issues/119193) | partly | claims about tests are compared with the test runs |
| [Claims about an analysis that was not made](https://github.com/anthropics/claude-code/issues/5701) | no |  |
| [Helper agents report files that were not written](https://github.com/anthropics/claude-code/issues/46755) | yes | the flight recorder puts the log next to the disk |
| ["Resolved" while the defect was still there](https://github.com/anthropics/claude-code/issues/88271) | no |  |
| [False completion costs money](https://github.com/anthropics/claude-code/issues/46908) | partly | claims about tests |
| [A feature reported without looking at it](https://github.com/anthropics/claude-code/issues/49603) | no |  |
| [Repeated untrue reports](https://github.com/anthropics/claude-code/issues/34688) | partly | claims about tests |
| [Deploys and claims nobody can check](https://github.com/anthropics/claude-code/issues/104639) | partly | the session report shows what was seen |
| [Exit code 0 for a command that failed](https://github.com/anthropics/claude-code/issues/90659) | no |  |
| [Made-up messages of the person](https://github.com/anthropics/claude-code/issues/67606) | no |  |

## Stopping

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Goes on after "stop"](https://github.com/anthropics/claude-code/issues/29351) | yes | freeze or stop from outside, and a check that it worked |
| [Escape does not always stop it](https://github.com/anthropics/claude-code/issues/26739) | yes | same |
| [A background agent cannot be interrupted](https://github.com/anthropics/claude-code/issues/18407) | yes | same |
| [A stuck command cannot be interrupted](https://github.com/anthropics/claude-code/issues/23283) | yes | same |
| [The stop button does nothing](https://github.com/anthropics/claude-code/issues/50665) | yes | same |
| [No interruption while a script runs](https://github.com/anthropics/claude-code/issues/33948) | yes | same |
| [A chain of steps cannot be stopped](https://github.com/anthropics/claude-code/issues/43636) | yes | same |
| [The stop button on the phone does not match](https://github.com/openai/codex/issues/55831) | no |  |
| [Escape stops everything at once](https://github.com/anthropics/claude-code/issues/21167) | partly | one agent can be frozen, not one task of it |

## More than one agent

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Sessions cannot be told apart](https://github.com/anthropics/claude-code/issues/41836) | partly | the flight recorder keeps one recording per session |
| [A separate work folder is not used](https://github.com/anthropics/claude-code/issues/33045) | partly | a warning when two sessions change the same file |
| [Settings damaged by five sessions at once](https://github.com/anthropics/claude-code/issues/3117) | no |  |
| [Settings damaged by a race on Windows](https://github.com/anthropics/claude-code/issues/28813) | no |  |
| [Agents take each other's ports](https://github.com/anthropics/claude-code/issues/34385) | no |  |
| [One view of several agents](https://github.com/openai/codex/issues/22321) | yes | the Agents page and the flight recorder |
| [Helper agents do not get the permissions of the person](https://github.com/anthropics/claude-code/issues/18950) | partly | work limits count for helper agents too |
| [Sessions that talk to each other](https://github.com/anthropics/claude-code/issues/24798) | no | that is for a work board, not for a guard |

## Privacy and logs

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Explain what happens with my data](https://github.com/openai/codex/issues/429) | partly | the passport: known, seen here, or not known |
| [Confirm that nothing is sent to others](https://github.com/openai/codex/issues/1322) | no | AgathOS cannot see what is inside the traffic |
| [Asks for access to Desktop, Documents and Downloads](https://github.com/anthropics/claude-code/issues/61233) | partly | protected folders |
| [Something private in a request header](https://github.com/anthropics/claude-code/issues/107757) | no | not visible from outside |
| [Switching off telemetry has side effects](https://github.com/anthropics/claude-code/issues/45381) | no |  |
| [Links in mail are rewritten](https://github.com/anthropics/claude-code/issues/66010) | no |  |
| [Logs are deleted without a word](https://github.com/anthropics/claude-code/issues/59248) | partly | the recorder has its own time, which you choose; it is a summary, not the log |
| [Conversations disappear after 30 days](https://github.com/anthropics/claude-code/issues/62476) | partly | same |
| [Look back after a session](https://github.com/anthropics/claude-code/issues/323) | yes | flight recorder |
| [Logs of hundreds of megabytes](https://github.com/openai/codex/issues/24948) | partly | a recording has a fixed limit; the log of the agent stays as it is |
| [History gone after renaming a folder](https://github.com/anthropics/claude-code/issues/86713) | partly | recordings do not depend on the name of the folder |

## Cost and load

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Stuck for more than an hour on a small change](https://github.com/google-gemini/gemini-cli/issues/22141) | partly | a limit on working time |
| [Limits used up unusually fast](https://github.com/anthropics/claude-code/issues/38335) | no |  |
| [Memory grows to more than 100 GB](https://github.com/anthropics/claude-code/issues/4953) | no |  |
| [129 GB of memory, the system freezes](https://github.com/anthropics/claude-code/issues/11315) | no |  |
| [High load while idle](https://github.com/anthropics/claude-code/issues/19393) | no |  |
| [A process is started every second](https://github.com/openai/codex/issues/25453) | no |  |

## Sandboxes

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [A sandbox for Windows without WSL](https://github.com/anthropics/claude-code/issues/46740) | no | work limits are no sandbox |
| [The sandbox does not start on Windows](https://github.com/openai/codex/issues/10601) | no |  |
| [The sandbox fails when a file is in use](https://github.com/openai/codex/issues/51601) | no |  |
| [A pattern lets a whole command out of the sandbox](https://github.com/anthropics/claude-code/issues/40831) | no |  |
| [The sandbox on Linux is broken](https://github.com/anthropics/claude-code/issues/17727) | no |  |

## Lessons from firewalls

| Problem | Does AgathOS help? | With what |
|---|---|---|
| [Decide per program, not per connection](https://github.com/safing/portmaster/issues/974) | partly | the work limits are per folder; the network part is still per connection |
| [Choose which notifications are shown](https://github.com/safing/portmaster/issues/1499) | yes | level, quiet hours, at most three an hour |
| [The guard itself uses too much processor time](https://github.com/safing/portmaster/issues/422) | partly | checks slow down on battery; the load is measured in a benchmark |
| [Extreme load](https://github.com/safing/portmaster/issues/1294) | partly | same |
| [The window uses processor time all the time](https://github.com/evilsocket/opensnitch/issues/801) | yes | a hidden window gets no updates |
| [Memory grows over time](https://github.com/evilsocket/opensnitch/issues/236) | partly | lists have a fixed limit |
| [Answer a warning with the keyboard](https://github.com/objective-see/LuLu/issues/273) | partly | buttons can be reached with the keyboard, there are no shortcuts |
| [Decide from the notification itself](https://github.com/safing/portmaster/issues/552) | no |  |
