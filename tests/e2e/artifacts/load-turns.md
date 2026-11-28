# Focus status by turn proof

Run: `node --import tsx tests/e2e/load-turns.ts`.

Native CLI and hook processes. No live model calls. No browser checks.

- PASS: Focus installs a native status command with a one second refresh.
- PASS: Startup gives the start text with the rules of use and waits for a native Read.
- PASS: A matching prompt leaves the display empty before a Read.
- PASS: Focus sends no text or inline report at a prompt.
- PASS: Native Read adds its exact range to the current turn.
- PASS: An empty turn clears the prior turn without reloading text.
- PASS: A stale status prompt ID cannot restore the earlier report.
- PASS: Reading the same file in a later turn produces a new read record.
- PASS: A duplicate Read in one turn does not duplicate its range.
- PASS: A late read stays out of the current turn.
- PASS: Repeating a matching prompt adds no file to the display.
- PASS: A later turn shows only its native reads.
- PASS: A failed Read does not add a status row.
- PASS: A client without prompt IDs can record reads in its current turn.
- PASS: Identical prompts without IDs still start separate turns.
- PASS: Saved turn boundaries do not copy user prompt text.
- PASS: Compaction clears current reads without supplying text.
- PASS: Resume shows a fresh start instead of an earlier turn.
- PASS: Another session does not inherit the turn report.
- PASS: Old events without turn IDs remain readable.
- PASS: The prior project status command shows above the turn report.
- PASS: The turn report limits rows and columns with a visible omitted count.
- PASS: File names cannot inject terminal controls into the turn report.
- PASS: Narrow terminals keep bounded output.
- PASS: The full session tree keeps evidence from earlier turns.
- PASS: Switching out of focus restores the original status command.
- PASS: Disabling focus restores the original status command.

## First turn

```text
previous
turns
  This turn
    notes/cache.md
    notes/manual.md (partial)
```

## Next turn with no Read

```text
previous
turns
  This turn: no reads
  Earlier
    notes/manual.md (partial)
    notes/cache.md
```

## Native reads in parallel

```text
previous
turns
  This turn
    notes/billing.md
    notes/manual.md (partial)
    notes/api.md
  Earlier
    notes/cache.md
```

## Bounded turn report

```text
previous
turns
  This turn
    extra/unsafe?[31m?name.md
    extra/file-1.md
    extra/file-2.md
    extra/file-3.md
    +6 more files
  Before resume
    notes/manual.md (partial)
    +3 more files
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-turns-HxYCJv
