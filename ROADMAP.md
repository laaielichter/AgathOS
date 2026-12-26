# Roadmap

Where AgathOS is going, and how far each part is. A part is only called tested on a system when it ran there.

| Part | State | Tested on |
|---|---|---|
| Flight recorder: look back at a session, the agent's log next to what AgathOS saw | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Stop button that checks whether it worked | merged, not released yet | Windows, Windows on ARM (a real program is frozen, resumed and stopped); macOS: the automatic test is waiting for a free machine |
| Work limits: protected folders and work folders, with per agent what is refused beforehand and what is only a warning | merged, not released yet | see the automatic tests |
| Restore points: go back to how a project was, one file or all of it | merged, not released yet | see the automatic tests |

## Next, in this order

1. **Agent passport**: version, source, rights, connections and limits of each agent on one card, with what is not known.
2. **Privacy label per agent**: what stays on the computer, what goes out, and what AgathOS cannot tell.
3. **Two agents, one file**: a warning when agents change the same file at the same time.
4. **Fewer false alarms**: measure them on a fixed set of ordinary work first, then lower them.

## What stays as it is

- Local first: no account, no cloud, no telemetry.
- AI programs can read and ask, never decide. No agent can pause, resume, approve or change a setting through AgathOS.
- Scanners without dependencies, MIT licence.

Ideas and reports are welcome in the [issues](https://github.com/laaielichter/AgathOS/issues).
