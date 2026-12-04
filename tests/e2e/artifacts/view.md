# Setup view proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-tv5rlS


## gcontext captures

~~~~text
--- show this to the person, word for word ---
Your project in gcontext: http://127.0.0.1:59154/p/local-marketing-agent-df8d7ba7c87b
--- end ---
Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.
~~~~

## Session start

~~~~text
Added to your handbook since your last session:
1. Approval for drafts: added to product/decisions.md: “A person approves each draft before publication.” http://127.0.0.1:59154/c/fa96c45c
2. Delivery receipts: nothing added (1 left out) http://127.0.0.1:59154/c/46847174
3. Session of 1 Dec, 09:27: not captured. gcontext could not find the saved chat of this session. http://127.0.0.1:59154/c/47d93499
See each capture and why: /gcontext
~~~~
- Passed. The three session start links open the right capture or session
- Passed. 30 requests through the running door and viewer in 58 ms (under 2000 ms)
- Passed. The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403

## gcontext log --capture

~~~~text
Approval for drafts
1 Dec, 09:27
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
- Passed. All worker and viewer PIDs stopped: 68338, 69781, 69771, 69933, 69925, 70152, 70227, 70246

Result: passed.
Fixture workers stopped: 68042, 68046.
