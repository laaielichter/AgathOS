# Roadmap

Where AgathOS is going, and how far each part is. A part is only called tested on a system when it ran there.

| Part | State | Tested on |
|---|---|---|
| Flight recorder: look back at a session, the agent's log next to what AgathOS saw | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Stop button that checks whether it worked | merged, not released yet | Windows, Windows on ARM and macOS (a real program is frozen, resumed and stopped); on Linux AgathOS cannot freeze |
| Work limits: protected folders and work folders, with per agent what is refused beforehand and what is only a warning | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Restore points: go back to how a project was, one file or all of it | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Passport and privacy per agent, with how AgathOS knows each line | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Warning when two agents change the same file | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Fewer false alarms: ordinary steps such as `rm -rf node_modules` are no longer refused | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Session report, a limit on working time, and a check of a whole plan for agents | merged, not released yet | Windows, Windows on ARM, Linux (automatic tests); macOS waits for a free machine |
| Try a step, and a check whether the protection works | merged, not released yet | Windows, Windows on ARM, Linux (automatic tests); macOS waits for a free machine |

## Next, in this order

1. **Try the new pages by hand on a Mac and on Windows.** The automatic tests run there; a person has not looked yet.

## What stays as it is

- Local first: no account, no cloud, no telemetry.
- AI programs can read and ask, never decide. No agent can pause, resume, approve or change a setting through AgathOS.
- Scanners without dependencies, MIT licence.

Ideas and reports are welcome in the [issues](https://github.com/laaielichter/AgathOS/issues).
