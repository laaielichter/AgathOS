# AgathOS next to other tools

Looked up on 27 and 29 December 2026 in the public pages linked below. Tools change: when a maker says something else today, the maker is right.
Found a mistake about a tool? Please open an [issue](https://github.com/laaielichter/AgathOS/issues), also when it is yours.

AgathOS is an app that watches the AI agents on one computer, whoever made them, and lets a person look back and step in.
It is **not a sandbox**: it cannot promise that an agent never does something. Several tools below are stronger at one thing, and many go well together with it.

## By kind

| Kind | Examples | What they do better | What AgathOS adds |
|---|---|---|---|
| Sandbox | [Anthropic Sandbox Runtime](https://github.com/anthropic-experimental/sandbox-runtime), [Windows Sandbox](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/), [Sandboxie](https://github.com/sandboxie-plus/Sandboxie) | The system itself holds a program inside the limits. AgathOS cannot do that | Nothing has to be started in a special way. Look back, restore points, several agents on one screen |
| Firewall | [LuLu](https://objective-see.org/products/lulu.html), Little Snitch, [Portmaster](https://github.com/safing/portmaster), [OpenSnitch](https://github.com/evilsocket/opensnitch) | Hold back a connection before it is made and ask you | What the agent was doing at that moment, files, commands, instruction files |
| Scanner of agents, skills and MCP servers | [Snyk Agent Scan](https://github.com/snyk/agent-scan) | More kinds of risks in MCP servers and skills, kept up to date by a company | Keeps watching after the scan, needs no account, sends nothing to a service |
| Guard for commands of agents | [dcg](https://github.com/Dicklesworthstone/destructive_command_guard), [CC Safety Net](https://github.com/kenryu42/cc-safety-net) | Made for this one job. Both work with more agents than AgathOS (among them Amp, Antigravity and Hermes) and take your own rules, with ready sets for cloud tools. In dcg a refused command can be let through once. dcg also names a safer command | Everything else on this page: limits per folder, restore points, a stop button, checks of what tools bring in, MCP servers and models. We did not run them next to AgathOS, so we do not say who catches more |
| Guardrails for makers | [NeMo Guardrails](https://docs.nvidia.com/nemo/guardrails/home.md), [LlamaFirewall](https://arxiv.org/abs/2505.03574), [OpenAI Agents SDK](https://openai.github.io/openai-agents-python/guardrails/) | Built into the program, so they see each prompt, answer and tool call, some with a trained model | Works for programs that you did not write |
| Policy language | [Cedar](https://aws.amazon.com/blogs/security/why-policy-in-amazon-bedrock-agentcore-chose-cedar-for-securing-agentic-workflows/), Open Policy Agent | Exact rules that can be analysed, for a whole company | No rules to write. Two lists of folders and a few switches |
| Flight recorder for agents | [RunWhy](https://github.com/Coratch/runwhy), [agent-flight-recorder](https://github.com/AravindKurapati/agent-flight-recorder), [Flight](https://github.com/lewisnsmith/flight), [Wake](https://github.com/zzzgydi/wake) and more | Whole sessions to search through, tokens and costs | The log of the agent next to what was seen on the disk. A stop button and limits in the same place |
| Protection of the system | Microsoft Defender, Gatekeeper | Known malware, with signatures and a team behind them | Things that are no malware but go wrong with agents. **Never switch these off for AgathOS** |

An idea such as a flight recorder is not unique: there are many. What we did not find in one of the tools above is the combination, for ordinary
users, of agents of several makers, their logs next to the disk, limits, restore points and a stop button that checks itself. We
looked at a limited number of tools, so that is no claim that it does not exist.

## Details that matter when you choose

| Tool | Works on | Licence | Good to know |
|---|---|---|---|
| Anthropic Sandbox Runtime | macOS, Linux; Windows in alpha | Apache-2.0 | Limits files and network for any program you start with it |
| Windows Sandbox | Windows Pro, Enterprise, Education, not Home | part of Windows | Everything in it is gone when you close it |
| Sandboxie | Windows | Classic: GPL-3.0; Plus: its own licence | Can keep copies of a box and put them back |
| LuLu | macOS | GPL-3.0 | Outgoing connections only |
| Portmaster | Windows, Linux | GPL-3.0 | Free core, paid extras |
| OpenSnitch | Linux | GPL-3.0 | Asks at each new connection |
| Snyk Agent Scan | Python, several systems | Apache-2.0 | Needs a Snyk key; names and descriptions of tools and the skills [are shared with Snyk](https://pypi.org/project/snyk-agent-scan/0.4.5/) for the check |
| dcg | Linux, macOS, Windows | its own licence | Written in Rust; Windows through a PowerShell installer |
| CC Safety Net | Windows, macOS, Linux | MIT | Three presets, from standard to paranoid |
| LlamaFirewall | Python | open source | A part of it lets a second model look at the reasoning of the first |
| NeMo Guardrails | Python | Apache-2.0 | Checks on input, dialogue, tools and output |
| **AgathOS** | Windows, macOS; the command line also on Linux | MIT | Refuses beforehand only for agents that ask first, see [compatibility](docs/compatibility.md) |

## When something else is the better choice

- You run code or an agent that you do not trust: use a sandbox or a virtual machine. AgathOS is not enough.
- You want to hold back every connection until you say yes: use a firewall that asks.
- You build an agent yourself: use guardrails in your program.
- You need rules for a whole company, with accounts and proof for an audit: AgathOS is for one computer and one person.

## The OWASP list for agents

The [OWASP Top 10 for Agentic Applications](https://genai.owasp.org/2025-12-09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/) names ten risks.
This is our own estimate, not a certificate, and nobody from OWASP looked at it.

| Risk | AgathOS | With what, and what is missing |
|---|---|---|
| ASI01 Agent goal hijack | partly | Looks for hidden and hijacking text in files and in what tools bring in. A new wording can slip through |
| ASI02 Tool misuse | partly | Judges steps, work limits. Beforehand only for agents that ask |
| ASI03 Identity and privilege abuse | partly | Finds keys in files, reports programs that approve their own steps. No control over accounts online |
| ASI04 Supply chain | partly | MCP servers, skills, models, packages with an install script. It proves nothing about a package that looks clean |
| ASI05 Unexpected code execution | partly | Recognises dangerous commands. No sandbox |
| ASI06 Memory and context poisoning | partly | Watches instruction files and a text that spreads. Not the memory a service keeps |
| ASI07 Insecure communication between agents | partly | Finds message boards. Does not read encrypted traffic |
| ASI08 Cascading failures | partly | Warns when two agents change one file, freezes at mass deletion |
| ASI09 Too much trust of people in agents | partly | Puts claims about tests and files next to what happened. Not every claim can be checked |
| ASI10 Rogue agents | partly | Watching, freezing, stopping. An agent that hides on purpose can be missed |

"Partly" ten times is the honest answer: no tool for one computer solves these.

What people run into, with a link for each: [problems people have with local AI agents](docs/user-problems.md).
