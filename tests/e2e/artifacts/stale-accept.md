# Accept after the handbook changed proof

Run by `npm run e2e:stale-accept`. One test handbook of the local version with review on, in a temporary data folder.
Requests made with Ask, and the Accept of the viewer. The model runner is the stub runner: fixed answers, no model call.

Result: all checks pass.

## Checks

- PASS: Two requests make two proposals: one changes workflow.md, one changes notes.md (proposed ["workflow.md"], proposed ["notes.md"])
- PASS: The second proposal is accepted first: notes.md changes during the review of the first
- PASS [1]: Accept of the first proposal writes it (["workflow.md"])
- PASS [2]: It makes no model call (0 calls)
- PASS [3]: Both changes are in the handbook: the new restart line, and the new standup line
- PASS [4]: The fact index matches every file now, and holds both new facts and neither old one (stale {"changed":[],"gone":[]})
- PASS [5]: The answer and status.json say it in one line (The handbook changed while you reviewed (notes.md). Your proposal changes other files, so it was written as it was.)
- PASS [6]: Undo takes back only this Accept: workflow.md is as before, notes.md keeps the other change (undone request-2026-12-08T23-09-01-272Z-91dc8e9d/capture-2026-12-08T23-09-01)
- PASS [6]: The fact index after Undo matches the files (stale {"changed":[],"gone":[]})
- PASS: Two more requests make two proposals on workflow.md (proposed, proposed)
- PASS: The second one is accepted first: workflow.md changes during the review of the first
- PASS [8]: Accept makes the proposal again with one request call, and accepts it (request)
- PASS [7]: Both changes are in workflow.md: the new server line, and the backups line of the other Accept (# Workflow |  | ## Machines |  | - The laptop needs a restart each week. | - The server runs the viewer and the API. | - Backups run each hour. | )
- PASS [5, 8]: The new proposal is accepted, and the answer and status.json say it in one line (The handbook changed while you reviewed (workflow.md). Your proposal also changes workflow.md, so gcontext made the proposal again on the new files and wrote it.)
- PASS [9]: The old proposal stays in its own folder, as it was (addition-before-remake-2026-12-08T23-09-02-661)
- PASS [4]: The fact index matches every file after the remade Accept (stale {"changed":[],"gone":[]})
- PASS [10]: A remade proposal with no change is not written: Accept says so, and the handbook keeps the hand edit (The handbook changed while you reviewed (workflow.md). gcontext made the proposal again on the new files, and it changes nothing now. The handbook did not change.)
- PASS [11]: With changed rules, Accept still refuses, writes nothing, and makes no call (The rules or settings changed during review. Make a new proposal before accepting.)
- PASS [12]: No claude -p call, and every capture is under the temporary folder

## The answers of Accept

- (a) Accept answer: {"status":"accepted","written":["workflow.md"],"leftOut":[],"note":"The handbook changed while you reviewed (notes.md). Your proposal changes other files, so it was written as it was."}
- (b) Accept answer: {"status":"accepted","written":["workflow.md"],"leftOut":[],"note":"The handbook changed while you reviewed (workflow.md). Your proposal also changes workflow.md, so gcontext made the proposal again on the new files and wrote it."}
- (b2) Accept answer: {"error":"The handbook changed while you reviewed (workflow.md). gcontext made the proposal again on the new files, and it changes nothing now. The handbook did not change."}

## The model calls of the stub runner, by label

request, request, request, request, request, request, request, request

## workflow.md at the end

```markdown
# Workflow

## Machines

- The laptop needs a restart each day.
- The server runs the viewer and the API.
- Backups run each hour.
- The printer is on the second floor.
```
