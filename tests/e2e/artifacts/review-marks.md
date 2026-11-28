# Review marks proof

Run by `npm run e2e:review-marks`. Three test handbooks with fixed proposals in a temporary data folder
(`/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-review-marks-S0LFYI`). No model call: Ask why is checked by its prompt read only.

Result: all checks pass. Failures of the plan checked: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22.

## Checks

- PASS: A capture with no marks reads as open, with the hash none
- PASS [16]: A new file that is written, with its link marked Bad, gets a warning (architecture/e2e.md is written, but its link in index.md is not written.)
- PASS: The server saves the marks and answers their hash
- PASS: marks.json holds the file, the lines, the hash of each line, the mark, and the comment, never a viewer ID
- PASS [11]: A mark on one of two equal lines marks that line only
- PASS [16]: index.md links to the new file that is not written: a warning with Mark the link as bad too (index.md links to architecture/e2e.md, and that file will not be written.)
- PASS [17]: The list intro with no list under it gets a warning (index.md links to architecture/e2e.md, and that file will not be written. | dev/workflow.md: "Steps before a release:" is written with no text under it.)
- PASS: The panel lists each change as Written, Trimmed, or Not written (architecture/e2e.md#0 not written, dev/workflow.md#0 not written, dev/workflow.md#1 trimmed, dev/workflow.md#2 not written, dev/workflow.md#3 trimmed, dev/workflow.md#4 not written, dev/workflow.md#5 trimmed, index.md#0 written)
- PASS [16]: After the fix, the link warning is gone
- PASS [10]: After a reload, the marks and their hash are the same
- PASS [14]: A mark across two changes is refused, and the marks do not change (The mark on dev/workflow.md, lines 7 to 10 is not on one block of this proposal.)
- PASS [14]: The change split refuses a range that is not one block
- PASS [13]: A mark whose line hash does not match after/ is refused (The mark on dev/workflow.md, lines 7 to 7 does not match the text of the proposal.)
- PASS [21]: A marks save during a capture of the handbook saves, and the marks stay as they were
- PASS [21]: A marks save during the Accept of its own proposal is refused with a message, and the saved marks stay (An Accept of this proposal runs. The mark is not saved, and Accept uses the marks that it read.)
- PASS: Ask why takes the blocks of a change, of a file, and of removed text, with the pieces that wrote them; no model call
- PASS: The prompt text of Ask why stays in explain.md
- PASS [19]: Accept with no marks hash, or with the hash of older marks, is refused and writes nothing (The marks changed after the Accept panel showed them. Open Accept again.)
- PASS: Accept with the hash of the Accept panel writes
- PASS [1]: No Bad block is in the handbook
- PASS [2]: Every block that is not Bad is written
- PASS [3]: A Bad replacement brings back the previous wording; a partly Bad replacement does not
- PASS: A Bad removal keeps the old text
- PASS: The trimmed file has no double blank line and one end of line
- PASS [4]: The fully Bad new file is not created
- PASS [9]: index.md stays as it was: its Bad line is not written
- PASS [5]: The fact index keeps the facts of the written blocks only (e1, e10, e12, e2, e4, e5)
- PASS [5]: No fact of the new file that is not written, and no record of it
- PASS [6]: The restored texts have their live facts back, as current
- PASS [7]: A fact whose span crosses a kept and a left-out block is dropped
- PASS [18]: A Bad heading rename: the kept fact under it has the old section title (Tests)
- PASS [8]: The hash and the line keys of the written file match the fact index
- PASS [9]: The guide fingerprints come from the written handbook, so the next capture needs no build
- PASS: status.json records the written files and the left-out parts with their comments
- PASS [22]: After Accept the marks read as closed, and a save is refused (The proposal is accepted. Its marks are read only.)
- PASS: After Accept, Why still reads its prompt
- PASS [19]: The guided queue refuses Accept with marks that changed after the Accept panel showed them (The marks changed after the Accept panel showed them. Open Accept again.)
- PASS [15]: All parts Bad: the panel says Nothing to write, Accept is refused, and the queue row is not accepted (Every part of the proposal is marked Bad. Nothing to write. Reject the proposal, or undo a mark.)
- PASS [1, 2]: The guided queue accepts with the shown marks: the Bad line is left out (# Notes\n\n- One.\n- Three.\n)
- PASS [12]: The marks file of another proposal is refused at read and in the Accept panel, which Accept reads too (The marks file belongs to another proposal. Move review/marks.json aside to start the marks again.)
- PASS [13]: A marks file that does not match after/ is refused, and Accept writes nothing (The saved marks do not match this proposal: The mark on notes.md, lines 4 to 4 does not match the text of the proposal.)
- PASS [12]: A previous proposal (a rerun replaced it) refuses a save of marks (This is a previous proposal. Its marks are read only.)
- PASS [20]: gcontext accept writes without the Bad line and prints the left-out part with its comment (Accepted. Written into the handbook: notes.md / Left out, marked Bad in the review (1): /   notes.md, lines 5 to 5: - Three. (comment: Not needed.))
- PASS [16, 17]: The Accept panel shows Written, Trimmed, Not written, the warnings, and Mark the link as bad too
- PASS [15]: All parts Bad: the button of the panel says Nothing to write and is off
- PASS: The button of a change carries its mark: Out, Good, Not written, and 2 of 6 lines out (2 of 6 lines out)
- PASS: The dock has one count: the Accept button says writes 1 of 2 lines, and no count when no line is out (1 of 2 lines)
- PASS: A click on an Out or a Good button (a change or a file) opens its panel with Undo; a mixed or unmarked button opens the bar; a locked review opens the bar
- PASS: The Good and Bad panels say only what Accept does, with no Learn rules (Written at Accept. | Not written at Accept. | Not removed at Accept. The old text stays. | Not written at Accept. When the whole change is Bad, the previous wording stays.)
- PASS [15]: All parts Bad: the dock says Every part is out, and that Reject keeps the marks (<span class="dock-state" data-all-out=""><span class="dock-stack"><strong>Every part is out</strong><small>Reject keeps your marks and the reasons.</small></span></span>)

## The Accept panel of the main proposal, after the link fix


```json
[
  {
    "file": "architecture/e2e.md",
    "change": 0,
    "outcome": "not written",
    "bad": 4,
    "blocks": 4
  },
  {
    "file": "dev/workflow.md",
    "change": 0,
    "outcome": "not written",
    "bad": 1,
    "blocks": 1
  },
  {
    "file": "dev/workflow.md",
    "change": 1,
    "outcome": "trimmed",
    "bad": 1,
    "blocks": 2
  },
  {
    "file": "dev/workflow.md",
    "change": 2,
    "outcome": "not written",
    "bad": 1,
    "blocks": 1
  },
  {
    "file": "dev/workflow.md",
    "change": 3,
    "outcome": "trimmed",
    "bad": 1,
    "blocks": 2
  },
  {
    "file": "dev/workflow.md",
    "change": 4,
    "outcome": "not written",
    "bad": 1,
    "blocks": 1
  },
  {
    "file": "dev/workflow.md",
    "change": 5,
    "outcome": "trimmed",
    "bad": 1,
    "blocks": 3
  },
  {
    "file": "index.md",
    "change": 0,
    "outcome": "not written",
    "bad": 1,
    "blocks": 1
  }
]
```

## dev/workflow.md after Accept

```markdown
# Workflow

## Before a commit

- Keep commits small.
- Write a clear message.
- Run `npm run check` before each commit.

## Tests

The E2E proof runs with `npm run e2e`.

## Machines

- The laptop needs a restart each week.
- The server runs the viewer.

## Release

Steps before a release:
```

## gcontext accept

```
Accepted. Written into the handbook: notes.md
Left out, marked Bad in the review (1):
  notes.md, lines 5 to 5: - Three. (comment: Not needed.)
```
