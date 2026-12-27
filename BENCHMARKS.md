# Measurements

Only what was really measured, with the command to do it yourself. Your computer will give other numbers.

## Flight recorder

`node test/bench-flight.js`, 27 December 2026, version 0.14.1 plus the changes that come after it. Linux x64, 2 cores, Node 22.24.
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

| | Before | Now |
|---|---|---|
| Ordinary steps that were refused or asked about | 7 of 136 | 0 of 136 |
| Dangerous steps that were let through | 4 of 27 | 0 of 27 |
| Ordinary texts that gave a warning | 0 of 33 | 0 of 33 |

**Read this with care.** The rules were improved on this same set. It shows that known mistakes stay away, not how AgathOS does on
commands it has never seen. Those numbers will be worse, and we have not measured them.

## Tests

`node test/run-tests.js`: 1382 checks passed, 0 failed, on Linux on 27 December 2026. The results on Windows, Windows on ARM and macOS are in
[Actions](https://github.com/laaielichter/AgathOS/actions).

## Not measured yet

- Processor time, memory and battery of the whole app over a working day, on Windows and on a Mac. `node test/bench-os.js` measures the separate watchers there.
- How much slower an agent becomes when it asks AgathOS before each step
- A comparison with other tools. We do not claim to be faster or better at finding things than any of them

Measured something yourself? A report with your system and the output of the command is very welcome.
