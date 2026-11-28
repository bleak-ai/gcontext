# Proposal repair proof

Run by `npm run e2e:repair`. The real answer of group 02 of the gtasks capture of 2026-11-11 (its operations on product/ and
one new file), plus one add after the fact e999 that is not in the handbook. No model call.

Result: all checks pass.

## Checks

- PASS: The replay made one call, with the recorded answer (1 call)
- PASS: The real answer has four operations with no file (add e32, add e7, update e19, update e31)
- PASS: Each of the four gets the file of its fact from the ledger, and applies (add e32 -> product/decisions.md; add e7 -> product/decisions.md; update e19 -> product/features.md; update e31 -> product/features.md)
- PASS: An add with the same id and after keeps after only
- PASS: The add after e32 is the next paragraph after the e32 line in product/decisions.md
- PASS: The add after e7 is the next paragraph after the e7 line in product/decisions.md
- PASS: The updates of e19 and e31 are in product/features.md
- PASS: Only the add after the unknown fact e999 is refused (The add after e999: The fact e999 is not in the handbook.)
- PASS: Its reason is plain words (The add after e999: The fact e999 is not in the handbook.)
- PASS: The other operations of the group apply: the new file, the add with a file, and the update by its span
- PASS: The reason goes to its own piece only (note-after-unknown-fact)
- PASS: No reason holds a { or a path error of node (3 reasons)
- PASS: The review shows every applied operation as applied, with its file
- PASS: The viewer counts 1 change not written, 1 reason, and 1 piece not in the proposal ({"count":1,"reasons":["The add after e999: The fact e999 is not in the handbook."],"lost":1})
- PASS: The line says the count and the lost piece, closed, with Show why
- PASS: An old capture: 2 changes not written, not 14 (2, before the fix the viewer said 14)
- PASS: An old capture: each reason once, one line, no JSON (The "path" argument must be of type string. Received undefined)
- PASS: An old error with no matching operation is cut before its JSON (The "path" argument must be of type string. Received undefined)
- PASS: No viewer line holds a {

## The operations after the apply

| op | file | fact | result |
| --- | --- | --- | --- |
| new_file | plans/known-bugs.md |  | applied |
| add | product/decisions.md | e32 | applied |
| add | product/decisions.md | e7 | applied |
| add | product/decisions.md |  | applied |
| update | product/features.md | e19 | applied |
| update | product/features.md | e31 | applied |
| update | product/features.md |  | applied |
| add |  | e999 | refused: The add after e999: The fact e999 is not in the handbook. |

## The viewer line

New capture: 1 change, 1 piece lost, reasons: The add after e999: The fact e999 is not in the handbook.

```html
<details class="warn-line" role="alert" data-not-written=""><summary><svg/><span class="warn-line-text">1 change could not be written. 1 piece is not in this proposal.</span><span class="warn-line-toggle" data-show-why=""><span class="warn-line-show">Show why</span><span class="warn-line-hide">Hide why</span></span></summary><ul><li>The add after e999: The fact e999 is not in the handbook.</li></ul></details>
```

Old capture (the real errors, saved before the fix): 2 changes, reasons: The "path" argument must be of type string. Received undefined

```html
<details class="warn-line" role="alert" data-not-written=""><summary><svg/><span class="warn-line-text">2 changes could not be written.</span><span class="warn-line-toggle" data-show-why=""><span class="warn-line-show">Show why</span><span class="warn-line-hide">Hide why</span></span></summary><ul><li>The &quot;path&quot; argument must be of type string. Received undefined</li></ul></details>
```

## The diff of product/decisions.md

```diff
diff --git a/before/product/decisions.md b/after/product/decisions.md
index 8d7da2f..341ec6a 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -10,6 +10,8 @@ The agent has the full context of the work, so its update is the most accurate.
 
 There is no hook-based live activity feed for now. The agent decides when to update.
 
+Open: hooks may be allowed for status and for delivering page answers only. Waking an idle agent with an asyncRewake Stop hook is untested.
+
 ## gtasks does not own the steps of a task
 
 The plan and its steps already live in the agent session, the repository, or a tool such as Linear. A second copy in gtasks becomes out of date. gtasks only records what is being done.
@@ -22,7 +24,17 @@ Plain text from agents is long and hard to scan. A page drawn by the UI from fix
 
 The tool is for the author only. This keeps it simple: no accounts and no server to host.
 
+Under question: the user works on the Mac, on a home server, and from the phone. The page binds to 127.0.0.1 and the store is per machine. Any tailnet page needs a write token and is never public.
+
 ## Minimal text and UI
 The user wants minimal text and a minimal UI, so summaries stay short.
 ## Subagents for gtasks work use Opus 5.5, not Codex
 The user's global codex-first rule overrides a prompt that does not say otherwise. So a subagent prompt must state explicitly that Codex must not be used.
+
+## What gtasks must not do
+- No feed of tool calls: the user said "Very important that we don't create noise".
+- Hooks never write phases, summaries, or checks: one false check breaks trust in every checkbox.
+- The page writes only the user's own actions.
+- No model call inside gtasks.
+- No public port.
+- No second session board: Orca and the Claude Code agent view already show sessions.
```
