# Setup view proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-MhOZ8k


## gcontext captures

~~~~text
--- show this to the person, word for word ---
Your captures: http://127.0.0.1:61352/p/local-marketing-agent-b34433f0c92a
--- end ---
Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.
~~~~

## Session start

~~~~text
Added to your handbook since your last session:
1. Approval for drafts: added to product/decisions.md: “A person approves each draft before publication.” http://127.0.0.1:61352/c/7b5de42f
2. Delivery receipts: nothing added (1 left out) http://127.0.0.1:61352/c/4be36465
3. Session of 28 Nov, 13:41: not captured. gcontext could not find the saved chat of this session. http://127.0.0.1:61352/c/6fdfa9d5
See each capture and why: /gcontext
~~~~
- Passed. The three session start links open the right capture or session
- Passed. 30 requests through the running door and viewer in 67 ms (under 2000 ms)
- Passed. The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403

## gcontext log --capture

~~~~text
Approval for drafts
28 Nov, 13:41
Added

product/decisions.md
A person approves each draft before publication.
From the session: "A person approves each draft before publication."
Saved because: A decision about the product or the system, with its reason.
~~~~
- Passed. The shortcuts and old address lead to Sessions. Written and missing-chat links select the existing detail screens.
- Passed. Restart retries the failed session after its chat becomes available
- Passed. The next free port appears in the start list
- Passed. The saved port stays in use when the first port becomes free
- Passed. All ten ports taken leaves working captures and a reachable fallback page
- Passed. All worker and viewer PIDs stopped: 85924, 88051, 88039, 88257, 88247, 88651, 88750, 88780

Result: passed.
Fixture workers stopped: 85560, 85568.
