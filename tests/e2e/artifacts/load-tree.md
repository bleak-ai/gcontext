# Tree mode E2E proof

Result: PASS. 21/21 checks pass.

Run: `node --import tsx tests/e2e/load-tree.ts`.

This proof runs the real CLI and native hook runner with synthetic event input.
It makes no model call. It uses a temporary project, handbook, and GCONTEXT_DATA_DIR.
Browser checks were not run. Live Claude Code rendering was not tested.

- PASS: The CLI installs tree mode in a temporary project.
- PASS: Start supplies the root index and shows a folder tree.
- PASS: Unread files have no read claim.
- PASS: Filenames cannot add terminal controls or extra rows.
- PASS: An ordinary prompt adds no index and no repeated tree.
- PASS: A partial Read stays partial.
- PASS: A gap in the recorded ranges stays partial.
- PASS: Joined ranges cover the same file version.
- PASS: A duplicate Read adds no repeated tree.
- PASS: A changed file cannot use old ranges to claim full.
- PASS: A full native Read has full evidence.
- PASS: A failed Read adds no tree.
- PASS: Compaction changes current evidence to earlier.
- PASS: The start after compaction loads the index again.
- PASS: The saved CLI report matches the last native tree.
- PASS: A new session does not inherit another session's Reads.
- PASS: A large root index supplies a bounded excerpt with partial evidence.
- PASS: A large inventory reports omitted files.
- PASS: A deep file keeps a safe relative path.
- PASS: Setup installs for a handbook without its root index, so the guard and the rules still apply.
- PASS: A missing root index shows the inventory, and the start text gives the rules of use with no handbook text.

## Session start

```text
gcontext: tree-proof
+- index.md [full]
+- product/
|  +- index.md [unread]
|  +- overview.md [unread]
|  `- ranges.md [unread]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

## Partial Read

```text
gcontext: tree-proof
+- index.md [full]
+- product/
|  +- index.md [unread]
|  +- overview.md [unread]
|  `- ranges.md [partial]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

## Complete ranges

```text
gcontext: tree-proof
+- index.md [full]
+- product/
|  +- index.md [unread]
|  +- overview.md [unread]
|  `- ranges.md [full]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

## Changed file version

```text
gcontext: tree-proof
+- index.md [full]
+- product/
|  +- index.md [unread]
|  +- overview.md [unread]
|  `- ranges.md [partial]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

## Before compaction

```text
gcontext: tree-proof
+- index.md [earlier]
+- product/
|  +- index.md [unread]
|  +- overview.md [earlier]
|  `- ranges.md [earlier]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
Earlier content may no longer be in context.
```

## Start after compaction

```text
gcontext: tree-proof
+- index.md [full]
+- product/
|  +- index.md [unread]
|  +- overview.md [earlier]
|  `- ranges.md [earlier]
`- unsafe\u001b[31m\u000aname.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
Earlier content may no longer be in context.
```

## Large handbook

```text
gcontext: tree-proof
+- deep/
|  `- a/
|     `- b/
|        `- c/
|           `- deep/a/b/c/d/e/leaf.md [unread]
+- index.md [partial]
`- large/
   +- file-000.md [unread]
   +- file-001.md [unread]
   +- file-002.md [unread]
   +- file-003.md [unread]
   +- file-004.md [unread]
   +- file-005.md [unread]
   +- file-006.md [unread]
   +- file-007.md [unread]
   +- file-008.md [unread]
   +- file-009.md [unread]
   +- file-010.md [unread]
   +- file-011.md [unread]
   +- file-012.md [unread]
   +- file-013.md [unread]
   +- file-014.md [unread]
   +- file-015.md [unread]
   +- file-016.md [unread]
   +- file-017.md [unread]
   +- file-018.md [unread]
   +- file-019.md [unread]
   +- file-020.md [unread]
   +- file-021.md [unread]
   +- file-022.md [unread]
   +- file-023.md [unread]
   +- file-024.md [unread]
   +- file-025.md [unread]
   +- file-026.md [unread]
   +- file-027.md [unread]
   +- file-028.md [unread]
   +- file-029.md [unread]
   +- file-030.md [unread]
   +- file-031.md [unread]
   +- file-032.md [unread]
   +- file-033.md [unread]
   +- file-034.md [unread]
   +- file-035.md [unread]
   +- file-036.md [unread]
   +- file-037.md [unread]
   +- file-038.md [unread]
   +- file-039.md [unread]
   +- file-040.md [unread]
   +- file-041.md [unread]
   +- file-042.md [unread]
   +- file-043.md [unread]
   +- file-044.md [unread]
   +- file-045.md [unread]
   +- file-046.md [unread]
   +- file-047.md [unread]
   +- file-048.md [unread]
   +- file-049.md [unread]
   +- file-050.md [unread]
   +- file-051.md [unread]
   +- file-052.md [unread]
   +- file-053.md [unread]
   +- file-054.md [unread]
   +- file-055.md [unread]
   +- file-056.md [unread]
   +- file-057.md [unread]
   +- file-058.md [unread]
   +- file-059.md [unread]
   +- file-060.md [unread]
   +- file-061.md [unread]
   +- file-062.md [unread]
   +- file-063.md [unread]
   +- file-064.md [unread]
   +- file-065.md [unread]
   +- file-066.md [unread]
   +- file-067.md [unread]
   +- file-068.md [unread]
   +- file-069.md [unread]
   +- file-070.md [unread]
   +- file-071.md [unread]
   +- file-072.md [unread]
   +- file-073.md [unread]
   +- file-074.md [unread]
   +- file-075.md [unread]
   +- file-076.md [unread]
   `- file-077.md [unread]
66 files omitted.
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

## No root index

```text
gcontext: tree-proof
`- leaf.md [unread]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```
