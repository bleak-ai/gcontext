# Which capture mode runs

| Case | Result |
| --- | --- |
| `capture` is not set | `two-calls` |
| A request of the owner | The `two-calls` path |
| `steps`, `filter`, or `shortlist` with no Jev key | `two-calls`, with a note in the result of the capture |
| The test runners `stub` or `replay`, and `GCONTEXT_JEV_PROVIDER` not set | Counts as no key |
| `filter`: a Jev call fails during the capture | The extraction gets the full session, with a note |
| `steps` or `shortlist`: a Jev call fails after the start | The capture fails and the session stays new. It never changes the mode in silence |
| A wrong value of `GCONTEXT_JEV_PROVIDER` | `filter` and `shortlist`: `two-calls` with a note. `steps`: the capture stops with the error |
| The proposal | It reads the mode from `capture-mode.json` of the capture folder, so the two stages never disagree. A capture folder with no such file is a two-call capture |

The model of every Claude call is `model` of `settings.json` (default `sonnet`), with any mode. Jev uses its own model.

Entry points: `captureMode` in `src/gateway/steps/mode.ts`, and `captureSession` in `src/gateway/capture-flow.ts`.
