# One finished-session trigger proof

All model work uses the setup fixture's fake runner. Every home and data folder is inside the temporary fixture.

- pass: F7: two hook ends make one capture job and one finish note
- pass: F7: the finish note carries the capture join key
- pass: F10: a grown ended session reopens without another SessionStart
- pass: F11: the second capture reads only the three new messages
- pass: F21: a busy check lock does not hold the hook for 2.5 seconds
- pass: F13 setup: the fake model builds the first saved answers (0: told check: session aaaaaaaa)
- pass: F13: an automatic check reads the finished session and holds the open session
- pass: F15: a second trigger with no waiting session makes no model call
- pass: F17: the run ledger records the fake call count and model (2 ledger calls, 2 fake calls)
- pass: F22: the screen summary is newer than the completed run
- pass: F9: a finish note that arrives during a run is checked by the same process
- pass: F14: a failed session stops after three automatic tries
- pass: F19: a dead run file does not block the next trigger

Capture fake model calls: 4.
Check fake model calls: 31.

All checks pass.
