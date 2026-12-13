# Proofs of a capture

Run the proof of each part that you changed. No proof makes a model call.

| You change | Run |
| --- | --- |
| `steps/` (Compare, Place, Write, Select) | `e2e:steps-capture`, `e2e:shortlist-capture`, `e2e:filter-capture`. The shortlist uses Compare, Place, and Write, and the filter is in this folder |
| `shortlist/` | `e2e:shortlist-capture`, then `e2e:steps-capture` |
| `steps/filter.ts`, `filter*.md` | `e2e:filter-capture` |
| Two calls: `extraction/`, `proposal/` | `e2e -- --stub`, `e2e:repair`, `e2e:remove-file`, and `e2e:ask` |
| The marks, a trimmed Accept | `e2e:review-marks` |
| Accept, an Accept after the handbook changed | `e2e:stale-accept`, `e2e:review-marks`, `e2e:ask` |
| Ask why, rule change, rerun, Retry | `e2e -- --stub`. It also runs `review-loop.ts` and `index-retry.ts` |
| `rules.md`, the parser, `gcontext-rules.md` | `rules-format.ts` ([run it with node](other.md)), `e2e:start` for `GET` and `PUT /rules` |
| The fact index | `e2e:code-index`, `e2e:index`, `e2e:first-index` |
| A reader | `e2e:session-continuation`, `e2e:reader-meta`, and the capture proofs |
| Automatic capture, the queue, the gate, locks | `e2e:automatic`, `e2e:gate` |
| A model runner | `e2e:providers` |
| Traces | `e2e:otlp` |
