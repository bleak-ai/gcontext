# Review-loop proof

Run: `npm run e2e -- --stub`.

The real HTTP route and worker processes use fixed model replies. No browser or live model call runs.

- PASS: Opening rules and passages makes no model call.
- PASS: The inspector reads exact extraction and proposal inputs without a model call.
- PASS: The capture keeps its Preanalyse input and raw answer.
- PASS: Session inspection reads Preanalyse and settings without a model call.
- PASS: The session list does not copy full call inputs into every row.
- PASS: The inspector refuses a capture outside the handbook.
- PASS: Older records report missing input without inventing a prompt.
- PASS: The server binds the passage to its file and source piece.
- PASS: Missing confirmation and invalid selection fail before a model call.
- PASS: A failed runner keeps its exact input and error.
- PASS: Ask AI returns the saved matched rule.
- PASS: The inspector includes the exact review prompt and answer.
- PASS: Repeated Ask AI request returns the same answer without a new call.
- PASS: The prompt of Ask why reads with no model call, and its default is the text of explain.md.
- PASS: The fixed part is the text of explain-fixed.md with the saved evidence of the selection.
- PASS: The default prompt that went to the model is the text of the files: the instructions, one line end, and the fixed part.
- PASS: An edited instruction reaches the call record, and the fixed part follows it.
- PASS: A second call without an edit uses the default prompt again.
- PASS: An empty or too long instruction is refused with a plain error, before a request record or a model call.
- PASS: A capture whose before/rules.md has the old form: its review, the Ask why prompt, and the capture page open with no model call.
- PASS: Ask why on that capture answers with the keep line that the capture saved.
- PASS: The model cannot select a file outside the editable rule targets.
- PASS: A rule change cannot add a line with the ID of a line of gcontext: the parser refuses it (secret is a line of gcontext. Remove it from rules.md.).
- PASS: The comment produces an old and new handbook rule comparison.
- PASS: The default rule change prompt is the text of propose.md and propose-fixed.md with the input of the call.
- PASS: An edited rule change instruction reaches its call record, and the fixed part follows it.
- PASS: The answer to a question of the model goes into the input of the next proposal with the saved question; a proposal with no question is refused.
- PASS: The prompt files do not change after edited calls.
- PASS: A concurrent rule edit is not overwritten or sent to a rerun.
- PASS: A live handbook lock blocks the save before writes or calls.
- PASS: A failed rerun retains the approved rule.
- PASS: A failed rerun blocks the current queue item.
- PASS: The original proposal stays superseded with a retry record.
- PASS: The CLI cannot accept the original proposal after the rule save.
- PASS: A locked review refuses a rule change: no rule proposal, no rule change prompt, no rule save, and no model call.
- PASS: A locked review still allows Ask why, with the default prompt.
- PASS: A rule rerun stops on an index failure and keeps the saved rule.
- PASS: Retry makes a new proposal.
- PASS: Retry runs extraction and addition without Preanalyse.
- PASS: Retry preserves the exact saved source.
- PASS: Rule reruns keep the original Preanalyse snapshot.
- PASS: The queue follows the new proposal without advancing to another session.
- PASS: The new proposal records the old capture and saved rule change.
- PASS: Comparison shows the old and new proposed file text.
- PASS: A repeated retry does not create another capture.
- PASS: A folder correction names the folder rule instead of handbook rules.
- PASS: A folder edit reruns the whole capture and preserves the handbook rule.
- PASS: The queue follows the latest proposal after two rule changes.
- PASS: The new capture snapshots both approved rule files.
- PASS: An empty rerun ends without an acceptable proposal.
- PASS: An empty rerun keeps both saved rule edits.
- PASS: A locked review with no change refuses a rule change before any call.
- PASS: The fixed part is in the prompt of every Ask why and every rule proposal call (14 calls).
- PASS: The prompt files are the same at the end of the run.

## Approved rule change

```diff
+ - run-progress: The progress of one run or plan.
```

## Proposal comparison

- connections/harborline.md: previous and new proposal differ.

The temporary run keeps the full source, rule history, proposals, and model call records.
