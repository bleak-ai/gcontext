# Setup view proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-StnaVF

- Passed. The installed CLI counts an older session for checking with the configured health tool

## gcontext captures

~~~~text
--- show this to the person, word for word ---
Your project in gcontext: http://127.0.0.1:61781/p/local-marketing-agent-4bd19c4add1d
--- end ---
Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.
~~~~
- Passed. The shortcut opens the registered handbook with the finished session's changed file

## Session start

~~~~text
Added to your handbook since your last session:
1. Approval for drafts: added to product/decisions.md: “A person approves each draft before publication.” http://127.0.0.1:61781/c/c7274e8b
2. Delivery receipts: nothing added (1 left out) http://127.0.0.1:61781/c/85a2e434
3. Session of 16 Dec, 20:42: not captured. gcontext could not find the session record. http://127.0.0.1:61781/c/59558ce5
See each capture and why: /gcontext
~~~~
- Passed. The three session start links open the right capture or session
- Passed. 30 requests through the running door and viewer in 66 ms (under 2000 ms)
- Passed. The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403

## gcontext log --capture

~~~~text
Approval for drafts
16 Dec, 20:42
Added

product/decisions.md
A person approves each draft before publication.
From the session: "A person approves each draft before publication."
Saved because: A decision about the product or the system, with its reason.

Compare the saved lines with gcontext log local-marketing-agent-4bd19c4add1d --capture c7274e8b-0bae-427b-82b2-82d9fe28e42a --diff

Take it back: gcontext undo local-marketing-agent-4bd19c4add1d --change 2026-12-16T20-42-51-682-01
~~~~
- Passed. The notice and Handbook history open the same saved edits, quote and Keep rule after a later edit

## Finished session in the viewer

~~~~text
Approval for drafts

product/decisions.md
@@ -0,0 +1,3 @@
+# Decision
+
+A person approves each draft before publication.

From the session: A person approves each draft before publication.

Why this changed: A decision about the product or the system, with its reason.
~~~~
- Passed. A session with no handbook edit opens its saved reason and its own problem from the next session notice
- Passed. The project overview and session link to the change, and each session shows only its own checked problem
- Passed. The session link opens its evidence and fix, Apply changes the intended line and Undo restores it

## Problem reviewed from the session

~~~~text
Draft published before approval
#/project/marketing-agent-4bd19c/problems/rule%3ACLAUDE.md%3A3?fix=rule%3ACLAUDE.md%3A3
CLAUDE.md
-- Approve each draft.
+- Get written approval before publishing each draft.
Apply wrote the reviewed line. Undo restored the original wording.
~~~~
- Passed. Undo on the change page protects a later edit and keeps the original comparison readable after Undo
- Passed. Restart retries the failed session after its chat becomes available
- Passed. The next free port appears in the start list
- Passed. The saved port stays in use when the first port becomes free
- Passed. All ten ports taken leaves working captures and a reachable fallback page
- Passed. All worker and viewer PIDs stopped: 56544, 56607, 56590, 59148, 59139, 59925, 60065, 60074

Result: passed.
Fixture workers stopped: 56320, 56327.
