# Focus read history proof

Repeat: `node --import tsx tests/e2e/load-history.ts`.

The real CLI and native hook processes use temporary projects and state. No live model call or browser check ran.

- PASS: A new turn keeps the previous file under Earlier.
- PASS: Current files are bold and earlier files are dim.
- PASS: An empty turn keeps read history in recent-first order.
- PASS: A repeated file appears once and uses only current read coverage.
- PASS: Details keep the earlier ranges of a file that moved to This turn.
- PASS: A full current Read completes the file without duplicate rows.
- PASS: Compaction marks earlier reads without claiming retained context.
- PASS: Reading after compaction moves one file out of the old group.
- PASS: Details keep pre-compaction ranges separate from new reads.
- PASS: Large groups keep current, earlier, and pre-compaction files visible.
- PASS: Each group reports its exact omitted file count.
- PASS: Color and wide names stay within the terminal width.
- PASS: The full folder tree includes every read file exactly once.
- PASS: The detail report includes ranges omitted from the status.
- PASS: A resumed session uses Before resume for earlier reads.
- PASS: Another session cannot inherit read history.
- PASS: Showing history supplies handbook text only in the start text.

## Current and earlier reads

```text
history
  This turn
    connections/sentry.md
  Earlier
    connections/cloudflare.md
```

## A repeated file moves to This turn

```text
history
  This turn
    connections/cloudflare.md (partial)
  Earlier
    connections/sentry.md
```

## Reads before compaction

```text
history
  This turn: no reads
  Before compaction
    connections/cloudflare.md
    connections/sentry.md
```

## Long history with space for each group

```text
history
  This turn
    current/漢字-long-name.md
    current/file-1.md
    +6 more files
  Earlier
    earlier/file-3.md
    +4 more files
  Before compaction
    connections/sentry.md
```

## Full read tree

```text
history
  This turn
    current/
      漢字-long-name.md
      file-1.md
      file-2.md
      file-3.md
      file-4.md
      file-5.md
      file-6.md
      file-7.md
  Earlier
    earlier/
      file-3.md
      file-2.md
      file-1.md
      file-0.md
    connections/
      cloudflare.md (partial)
  Before compaction
    connections/
      sentry.md
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-history-IiJjf3

The run keeps native-events.json, status.ansi, the project, the handbook, and saved records.
