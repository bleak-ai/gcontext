# Setup view proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-HfEom1


## gcontext captures

~~~~text
--- show this to the person, word for word ---
Your captures: http://127.0.0.1:52546/p/local-marketing-agent-dfa3271fa26e
--- end ---
Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.
~~~~

## Session start

~~~~text
Added to your handbook since your last session:
1. Approval for drafts: added to product/decisions.md: “A person approves each draft before publication.” http://127.0.0.1:52546/c/eef7c507
2. Delivery receipts: nothing added (1 left out) http://127.0.0.1:52546/c/672a2777
3. Session of 29 Nov, 19:18: not captured. gcontext could not find the saved chat of this session. http://127.0.0.1:52546/c/89a3d805
See each capture and why: /gcontext
~~~~
- Passed. The three session start links open the right capture or session
- Passed. 30 requests through the running door and viewer in 51 ms (under 2000 ms)
- Passed. The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403

## gcontext log --capture

~~~~text
Approval for drafts
29 Nov, 19:18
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
- Passed. All worker and viewer PIDs stopped: 85536, 86813, 86803, 86937, 86926, 87127, 87218, 87226

Result: passed.
Fixture workers stopped: 85245, 85249.
