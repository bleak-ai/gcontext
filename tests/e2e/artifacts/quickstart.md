# The quickstart proof

`npm run e2e` (tests/e2e/quickstart.ts) writes this file. It runs the quickstart of the README from zero to an accepted proposal, on a fictional project (Tides, a tide-times web app) and one synthetic Claude Code session. The model answers come from tests/e2e/answers/, so a run makes no model call, and two runs give the same file.

- `gcontext` is `node bin/gcontext.js` of this repository.
- `<run>` is the run folder under tests/e2e/runs/. It holds the home folder of the run (`<run>/home`), the data folder (`<run>/home/.gcontext`), the project (`<run>/home/code/tides`), and the handbook inside the project (`<run>/home/code/tides/handbook`). `<run, encoded>` is its form in a Claude Code folder name.
- `<repo>` is this repository. `<time>` is the time in a folder name, `<t> s` a duration, `<version>` the version of a tool, and `<hash>` a short git hash.
- Only build, the two preanalyse runs that call the model, and the first capture get the model answers. Every other command gets an empty answers folder, so a model call there fails.

Result: the run stopped at step 6 (capture): exit code 1, not 0. The steps after it did not run. 11 of 13 checks that ran pass.

## Steps

### 1. doctor, with no handbook

```
$ gcontext doctor
```

Exit code: 0

```
ok    Node <version>
ok    uv <version>
ok    claude <version>
ok    claude <version>
ok    gcontext command <path>
ok    data folder <run>/home/.gcontext (missing: gcontext init makes it)

No handbook in <run>/home/.gcontext yet. Run gcontext init in the folder of the project.

Every check passes.
```

### 2. init

```
$ gcontext init --since 2026-10-20
```

Exit code: 0

```
Handbook tides is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ~/.gcontext/tides/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: gcontext viewer
```

### 3. the seed step, by a copy

The test copies tests/e2e/fixture/handbook-seeded/ over the starter handbook, and it removes the setup line from the block of AGENTS.md. It stands for the seed step of the agent, which is not part of the test. The handbook now holds:

- architecture/index.md
- architecture/system.md
- connections/index.md
- connections/noaa.md
- index.md
- plans/index.md
- product/decisions.md
- product/index.md
- product/overview.md

### 4. inbox

```
$ gcontext inbox tides
```

Exit code: 0

```
1 session of tides, from <run>/home/.claude/projects/<run, encoded>-home-code-tides.
0 sessions start before 2026-10-20T00:00:00.000Z (since of settings.json) and do not show.

new        2026-10-20 08:00    15 entries  7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
           Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Capture one: gcontext capture tides <session>
```

### 5. preanalyse, not run

tests/e2e/answers/ holds no recorded answer of a preanalyse call, so this run does not run gcontext preanalyse. The stub run (npm run e2e -- --stub) runs it with a fixed answer. A recording run (npm run e2e -- --record) adds the recorded answer.

### 6. capture

```
$ gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
```

Exit code: 1 (expected 0)

```
The capture failed: Replay: no recorded answer for the call "extract" (<repo>/tests/e2e/answers/extract-f3541c34749694a0.json).
Capture folder: <run>/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-<time>
A failed capture does not take the session: it stays new.
```

Standard error:

```
This capture also updates the fact index with model calls.
Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 3 model calls. Ctrl-C stops it before the proposal.
```

## Checks

| Check | Result |
| --- | --- |
| doctor passes with no handbook | pass |
| init ends with exit code 0 | pass |
| init prints the short output, with the setup of the handbook as the next step | pass |
| the starter handbook is there, with {{name}} replaced | pass |
| rules.md and settings.json exist, with the folders and --since | pass |
| init installs the Claude Code hooks with the guard, and writes no CLAUDE.md | pass |
| the AGENTS.md block was added after the old line | pass |
| the setup line is in the AGENTS.md block, because the handbook is new | pass |
| after the seed step, the AGENTS.md block has no setup line, and both markers stay | pass |
| the first capture starts without a fact index | pass |
| inbox shows the session as new (state new) | pass |
| capture makes a proposal | fail |
| capture creates the first fact index | fail |

The run stopped at step 6 (capture): exit code 1, not 0.
