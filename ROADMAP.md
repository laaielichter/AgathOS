# Roadmap

Where AgathOS is going, and how far each part is. A part is only called tested on a system when it ran there.

| Part | State | Tested on |
|---|---|---|
| Flight recorder: look back at a session, the agent's log next to what AgathOS saw | merged, not released yet | Windows, Windows on ARM, macOS, Linux (automatic tests) |
| Stop button that checks whether it worked | merged, not released yet | Windows, Windows on ARM (a real program is frozen, resumed and stopped); macOS: the automatic test is waiting for a free machine |

## Next, in this order

1. **Protected work folders**: choose per project where an agent may work, and see at once when it goes outside. Say clearly what is only a warning and what is really blocked.
2. **Restore points**: make one before a big task, and go back to it from the flight recorder.
3. **Agent passport**: version, source, rights, connections and limits of each agent on one card, with what is not known.
4. **Privacy label per agent**: what stays on the computer, what goes out, and what AgathOS cannot tell.
5. **Two agents, one file**: a warning when agents change the same file at the same time.
6. **Fewer false alarms**: measure them on a fixed set of ordinary work first, then lower them.

## What stays as it is

- Local first: no account, no cloud, no telemetry.
- AI programs can read and ask, never decide. No agent can pause, resume, approve or change a setting through AgathOS.
- Scanners without dependencies, MIT licence.

Ideas and reports are welcome in the [issues](https://github.com/laaielichter/AgathOS/issues).
