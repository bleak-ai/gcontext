# Automatic index update proof

2026-11-04. Fixed model replies and real local vectors. No live AI calls or browser checks.

## Result

- Type check: `npm run check` passes.
- Quickstart: `npm run e2e -- --stub` passes three flows. Two normal flows have the same 25 call keys. The third proves the empty rule rerun.
- Index gateway: `npm run e2e:index` passes 27 checks.
- HTTP retry: [index-retry.md](index-retry.md) proves first-capture recovery, unchanged source, and queue order.
- Rule rerun: [review-loop.md](review-loop.md) includes an index failure after the rule is saved, then explicit recovery.
- Performance: both fixture groups pass the limit at 10, 100, and 1,000 files.
- Recorded replay stopped because `extract-de468e04a0734dec.json` was missing. No recording was made. [quickstart.md](quickstart.md) now holds the latest fixed-answer proof.

The index checks cover first creation, reuse, one-line edits, addition, removal, excludes, folder guides, rules, migration, invalid JSON, false spans, invalid vectors, snapshot changes, lock conflicts, acceptance, an empty handbook, and a large file split into two calls.

## Live-test correction

The first live test stopped because the model copied a clause with a final period where the source had a comma. The strict check treated this as changed text. The fixed-answer proof now reproduces that failure.

Code can recover this punctuation-only case when all words match exactly and there is one source occurrence. It stores the exact source substring. Changed words and multiple possible matches still stop publication. The build report records each repair and keeps the original model answer.

The same review found that the changed-line prompt does not request a section. Its section comes from code. Validation now follows that contract. The E2E proof checks a changed-line answer without a section.

The six saved answers from the failed live capture also pass against a temporary copy of its snapshot. They produce 326 facts with one punctuation repair. No new AI call runs. The local result is in `tests/e2e/runs/span-replay-1793794147294/result.json`. Type checks and the full fixed-answer quickstart pass after the correction.

## Performance

Times are milliseconds. The limit is the baseline median plus the greater of 50 ms or 20 percent. A warm proposal has no contributions. It measures staging, index checks, and proposal file work. It does not measure fact selection or live AI latency. The quickstart E2E uses actual contributions for that functional path.

The first fixture has headings only. It ranges from 39 KB to 1.03 MB. The baseline was saved before code changes.

| Files | Baseline median | Current median | Current p95 |
| --- | --- | --- | --- |
| 10 | 12.4 | 16.2 | 18.0 |
| 100 | 48.4 | 58.2 | 60.5 |
| 1,000 | 448.5 | 518.8 | 534.8 |

The second fixture has 10, 100, and 1,000 facts. Each includes a 35 KB file split across two build calls. It uses real local embeddings. Its baseline runs the archived code at `21a3a645`. Initial preparation compares explicit build plus proposal with automatic preparation plus proposal.

| Files | Baseline median | Current median | Current p95 |
| --- | --- | --- | --- |
| 10 | 16.2 | 19.0 | 20.1 |
| 100 | 57.5 | 64.5 | 68.6 |
| 1,000 | 469.3 | 495.2 | 501.1 |

Both fixtures make zero indexing calls and generate zero new vectors on warm runs. The first fixture also checks that the active index file is unchanged.

Equivalent content edits keep the same call count: four calls for the initial fixture, one for a one-line edit, one for a new file, and zero for removal. A guide edit now makes three calls for its affected group, including the split large file. The old code made none. The new check fixes that missing invalidation. All guide vectors are reused.

Initial runs include local model startup and an empty vector cache. Later edits reuse cached vectors. The shared model download cache is already populated. Initial timings are single samples, not speed claims. The old embedding code counts a repeated span twice in the split file. The new code generates its vector once.

The reports record source size, scan time, preparation time, total proposal time, calls, new vectors, and writes to index or vector files. Source size is the size of the included files, not physical disk traffic. Repeated reads can use the OS cache. Stub token counts are zero. Full input prompts and replies stay in the temporary run folders.

## Repeat

`npm run check`

`npm run e2e -- --stub`

`npm run e2e:index`

`npx tsx tests/e2e/index-performance.ts` compares with the saved baseline.

`npx tsx tests/e2e/index-workload.ts` compares the workload with its saved baseline.

To recreate the workload baseline, archive commit `21a3a645` into `tests/e2e/runs/index-baseline-code`. Link its `node_modules` to this checkout. Run `npx tsx tests/e2e/index-workload.ts --baseline`, then run the current workload again. Keep both runs on the same machine. The heading-only baseline needs the earlier code and the benchmark's `--baseline` flag. Do not overwrite either baseline with the new code.

All runs use temporary state under `tests/e2e/runs/`. They preserve source files, snapshots, prompts, answers, and failed revisions. The type check excludes generated run folders.

## Reports

- [index-refresh.json](index-refresh.json): failure checks, measurements, and the latest gateway run path.
- [index-performance.json](index-performance.json): heading-only baseline and current cache-hit measurements.
- [index-workload.json](index-workload.json): initial builds, warm runs, edits, and guide updates with real vectors.

Fact ID removal remains outside this change.
