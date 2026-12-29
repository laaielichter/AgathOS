# What works with which agent, on which system

Words on this page:

| Word | Meaning |
|---|---|
| **refused** | The step is stopped before it happens |
| **seen** | AgathOS notices it itself: a program, a file on the disk, a connection |
| **from the log** | Read a moment later in the log of the agent, so it is what the agent says it did |
| **advice** | The agent can ask, and can ignore the answer |
| **no** | Not possible now |

## By agent

| | Claude Code | Codex, Grok Build | Gemini CLI, Copilot CLI, Qwen Code, Droid, Devin, OpenCode | Other command line agents | Cursor | Other agents inside an editor | Agents in the cloud |
|---|---|---|---|---|---|---|---|
| Recognised while running | seen | seen | seen | seen | the editor, not the agent | the editor, not the agent | no |
| Steps | from the log | from the log | programs they start | programs they start | no | no | no |
| Programs they start | seen | seen | seen | seen | not told apart from the editor | not told apart from the editor | no |
| Files that change in a watched folder | seen | seen | seen | seen | seen, not whose | seen, not whose | no |
| Check of a step | **refused**, with the plugin | **refused**, after `agathos connect` | **refused**, after `agathos connect` | advice, when they speak MCP; **refused** when their maker uses `agathos hook any` | **refused**, after `agathos connect` | advice, when they speak MCP | no |
| Work limits | **refused**, with the plugin and a key; otherwise a warning | **refused**, after `agathos connect` and with a key; otherwise a warning | same; otherwise a warning for what is in a command line | warning, for what is in a command line | **refused**, after `agathos connect` and with a key; otherwise no | no | no |
| Flight recorder | log and disk | log and disk | programs only | programs only | no | no | no |
| Check of claims about tests | yes | yes | no | no | no | no | no |
| Freeze, resume, stop | yes | yes | yes | yes | no | no | no |
| Restore points | yes | yes | yes | yes | yes, made by hand | yes, made by hand | no |

`agathos connect` is in the version after 0.15.0. How it works for each agent is in [agents.md](agents.md#refused-before-it-happens-agathos-connect).
Aider, Goose, Amp and Kiro are among the other command line agents. Cline, Roo Code and Copilot in VS Code are among the other agents inside an editor.
Grok Bot works mostly on a computer of its maker: AgathOS sees the app here, not the work there.

"Seen" goes by looking every few seconds. A program that lives shorter than that can be missed; with AgathOS Guard on Windows, the system reports each new program.

## By system

| | Windows x64 | Windows on ARM | Mac, Apple chip | Mac, Intel | Linux |
|---|---|---|---|---|---|
| App | yes | yes | yes | yes | not supported; it starts from source, for development |
| Command line and MCP server | yes | yes | yes | yes | yes |
| Freeze, resume, stop | yes | yes | yes | yes | no |
| Block one agent from the internet | with Guard | with Guard | no | no | no |
| Report of every new program | with Guard | with Guard | no, every few seconds | no, every few seconds | no |
| Updates by itself | yes | yes | no, a message | no, a message | no |
| Signed by the maker for the system | no | no | no | no | - |

## How it was tested

| | Windows x64 | Windows on ARM | Mac, Apple chip | Mac, Intel | Linux |
|---|---|---|---|---|---|
| Automatic tests | yes | yes | yes, when GitHub has a Mac free | no | yes |
| The hooks for each agent get messages in the form of its documentation | yes | yes | yes, when GitHub has a Mac free | no | yes |
| The agents themselves were run with the hooks | **no** | **no** | **no** | **no** | **no** |
| The finished app is started and has to find eight planted files | yes | yes | yes | no, only built | from source |
| A person clicked through the newest pages | **no** | **no** | **no** | **no** | no |

The lines with "no" are the biggest gaps. Do you have a Mac or a Windows computer and ten minutes? Open each page, and tell us in an
[issue](https://github.com/laaielichter/AgathOS/issues) what looks wrong.
