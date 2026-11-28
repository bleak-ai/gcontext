# Change a capture mode

| You change | Do |
| --- | --- |
| The mode of one handbook | `capture` in its `settings.json`, then `gcontext doctor` |
| A prompt of `steps` or `shortlist` | [development/text-changes/](../../development/text-changes/index.md). Write is shared, so run `e2e:steps-capture`, `e2e:shortlist-capture`, and `e2e:filter-capture` |
| A number of `shortlist` | The constants at the top of `src/gateway/shortlist/run.ts`, change the number in [shortlist/steps.md](shortlist/steps.md) and its reason in [thresholds.md](shortlist/thresholds.md). The folder line is `folderMin` (0.5). `MIN_ADDS_FACT` (also 0.5) is the line of the second pass |
| The default mode | `checkSettings` in `src/gateway/state/settings.ts`, [handbook/settings/](../../handbook/settings/index.md), and [the table](table.md) |
| A new mode | The `capture` values in `settings.ts`, `mode.ts`, the branch in `extraction/capture.ts` and `capture-flow.ts`, a proof, and one row in [the table](table.md) |
