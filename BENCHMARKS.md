# Measurements

Only what was really measured, with the command to do it yourself. Your computer will give other numbers.

## Flight recorder

`node test/bench-flight.js`, 27 December 2026, version 0.15.0. Linux x64, 2 cores, Node 22.24.
The steps are made up; the code that handles them is the real code.

| Agents | Steps | Time | One round of new steps (p99) | Extra memory | On the disk | Steps lost |
|---|---|---|---|---|---|---|
| 1 | 10,000 | 0.09 s | 14 ms | 0.6 MB | 0.1 MB | 0 |
| 10 | 10,000 | 0.20 s | 27 ms | 1.7 MB | 0.8 MB | 0 |
| 50 | 10,000 | 0.36 s | 36 ms | 1.9 MB | 0.9 MB | 0 |
| 100 | 10,000 | 0.38 s | 61 ms | 1.2 MB | 0.4 MB | 0 |
| 10 | 100,000 | 2.6 s | 31 ms | 2.7 MB | 1.3 MB | 0 |
| 10 | 1,000,000 | 27.7 s | 32 ms | 1.8 MB | 1.3 MB | 0 |

One run. An earlier run of the last line on the same kind of machine took 22 seconds, so expect a difference of a quarter between runs.

## How often AgathOS is wrong

`node test/calm-work.js`: a fixed set of ordinary and dangerous steps.

On 29 December 2026 the way commands are read was made anew. For that, 150 ordinary and 83 dangerous commands were written down **before** the
rules for them were made, so the middle column says how AgathOS does on commands it has not seen:

| | 0.15.0 | New rules, first time | Now, after improving on this set |
|---|---|---|---|
| Ordinary commands that were refused or asked about | 21 of 150 | 4 of 150 | 0 of 150 |
| Dangerous commands that were let through | 59 of 83 | 9 of 83 | 1 of 83 (`trash ~`, which can be undone) |

The whole set that is kept, on which the rules were improved:

| | Now |
|---|---|
| Ordinary steps that are refused or asked about | 0 of 288 |
| Dangerous steps that are let through | 0 of 243 |
| Ordinary texts that give a warning | 0 of 33 |

**Read this with care.** We wrote both sets ourselves, so they hold what we could think of. The last table shows that known mistakes stay away, no more.

## How much slower a step becomes

An agent that asks first starts a small program before each step. Linux x64, 2 cores, Node 22, without the app, 29 December 2026: **61 ms** in the
middle, 74 ms for the slowest 5 in 100. Starting Node alone takes 25 to 28 ms of that, judging the command 0.05 ms. The Claude Code plugin works the same way.
Hostile input (15,000 random commands, and commands made to be slow) gave no error; the slowest took half a second.

## Tests

`node test/run-tests.js`: 1384 checks passed, 0 failed, on Linux on 27 December 2026. The results on Windows, Windows on ARM and macOS are in
[Actions](https://github.com/laaielichter/AgathOS/actions).

## Not measured yet

- Processor time, memory and battery of the whole app over a working day, on Windows and on a Mac. `node test/bench-os.js` measures the separate watchers there.
- How much slower a step becomes on Windows and on a Mac, and with the app running
- The hooks inside the agents themselves: only the messages from their documentation were used
- A comparison with other tools. We do not claim to be faster or better at finding things than any of them

Measured something yourself? A report with your system and the output of the command is very welcome.
