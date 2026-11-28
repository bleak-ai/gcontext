# Handbook status proof

Repeat: `node --import tsx tests/e2e/load-status.ts`.

This proof runs the CLI and native hook command with fixed event input.
It uses a temporary project and data folder. It makes no model calls.
Live Claude Code rendering is not tested. Browser checks are not run.

- PASS: The CLI installs the native status command.
- PASS: Startup sends only the bounded root index.
- PASS: The status shows the bounded index as partial.
- PASS: The tree includes unread folders when room remains.
- PASS: File names cannot add controls or extra rows.
- PASS: A failed Read cannot create successful read evidence.
- PASS: A successful native Read updates the file state.
- PASS: A read does not send a repeated notification.
- PASS: A native line range stays partial.
- PASS: Ranges of the same file version can cover the file.
- PASS: Ranges from different file versions do not imply a full read.
- PASS: A prompt does not send the index again.
- PASS: Compaction marks prior reads as earlier.
- PASS: A fresh index after compaction has current evidence.
- PASS: A Read of previously sent text keeps its distinct evidence.
- PASS: The prior project status command shows above the reads.
- PASS: A large tree has a row limit and a visible omission count.
- PASS: The terminal width bounds each status row.
- PASS: Very narrow output stays within its width.
- PASS: A different session does not inherit successful reads.
- PASS: Disabling status restores the prior status command.

## Startup

```text
old-status
Handbook status-proof
|- [partial] index.md
|- architecture/
  |- [unread] details.md
  |- [unread] guide.md
  |- [unread] index.md
|- plans/
  |- [unread] index.md
|- [unread] unsafe?[31m?name.md
```

## After compaction

```text
old-status
Handbook status-proof | context uncertain
|- architecture/
  |- [earlier] details.md
  |- [earlier] guide.md
  |- [unknown] index.md
|- [earlier] index.md
|- plans/
  |- [unknown] index.md
|- [unknown] unsafe?[31m?name.md
```

## Bounded tree

```text
old-status
Handbook status-proof | context uncertain
|- [read] index.md
|- architecture/
  |- [earlier] details.md
  |- [earlier] guide.md
  |- [unknown] index.md
|- extra/
  |- [unknown] file-00.md
  |- [unknown] file-01.md
  |- [unknown] file-02.md
  |- [unknown] file-03.md
... 29 more rows
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-status-QN9bTn
