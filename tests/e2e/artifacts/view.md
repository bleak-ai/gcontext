# Setup view proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-Xju8xq


## gcontext captures

~~~~text
--- show this to the person, word for word ---
Your captures: http://127.0.0.1:49227/p/local-marketing-agent-db4988fdb2ca
--- end ---
Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.
~~~~

## Session start

~~~~text
Added to your handbook since your last session:
1. Approval for drafts: added to product/decisions.md: “A person approves each draft before publication.” http://127.0.0.1:49227/c/ed28fd7f
2. Delivery receipts: nothing added (1 left out) http://127.0.0.1:49227/c/63211601
3. Session of 29 Nov, 15:26: not captured. gcontext could not find the saved chat of this session. http://127.0.0.1:49227/c/5f1d4bb1
See each capture and why: /gcontext
~~~~
- Passed. The three session start links open the right capture or session
- Passed. 30 requests through the running door and viewer in 61 ms (under 2000 ms)
- Passed. The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403

## gcontext log --capture

~~~~text
Approval for drafts
29 Nov, 15:26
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
- Passed. All worker and viewer PIDs stopped: 57559, 60820, 60792, 60992, 60981, 61376, 61781, 61810

Result: passed.
Fixture workers stopped: 56241, 56246.
