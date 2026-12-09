# One finished-session trigger proof

All model work uses the setup fixture's fake runner. Every home and data folder is inside the temporary fixture.

- pass: F7: two hook ends make one capture job and one finish note
- pass: F7: the finish note carries the capture join key
- pass: F10: a grown ended session reopens without another SessionStart
- pass: F11: the second capture reads only the three new messages
- pass: Review 7: an upgraded start with no saved size captures its resumed tail
- pass: F21: a busy check lock does not hold the hook for 2.5 seconds
- pass: F13 setup: the fake model builds the first saved answers (0: told check: session aaaaaaaa)
- pass: F13: an automatic check reads the finished session and holds the open session
- pass: F15: a second trigger with no waiting session makes no model call
- pass: F17: the run ledger records the fake call count and model (2 ledger calls, 2 fake calls)
- pass: F22: the screen summary is newer than the completed run
- pass: F9: a finish note that arrives during a run is checked by the same process
- pass: F16 F18: the screen changes from Running to the last completed check without a click (0 then 0)
- pass: The running check skips a task notification and names the session from the first real user message (Prepare the release note)
- pass: F14: a failed session stops after three automatic tries
- pass: Review 4: Retry through the viewer reads only the failed session
- pass: F14 F16: a failed screen stays visible with Retry, then Retry completes that session (0, 0, checked)
- pass: F19: a dead run file does not block the next trigger
- pass: F1: a session quiet for five minutes stays open
- pass: F1 F20: 31 quiet minutes trigger one capture, one note, and one check without a viewer
- pass: F1: a live busy process delays quiet finish, and idle allows it
- pass: F3 F4: a new file time with the same size starts no second finish
- pass: F7: hook end and quiet sweep make one capture and one note
- pass: F8: two sweep callers make one finish
- pass: F6: a session without a start can be checked but is not captured, and a headless run is ignored
- pass: F5: a 25 hour start with no file closes empty and makes no call
- pass: F12: the first sweep counts older sessions and makes no call
- pass: Review 8: Turn on saves the switch without starting a run
- pass: F12 F24: the project switch turns off and on, then Read them reads the named older session once (0: )
- pass: F23: an inactive registered project is skipped
- pass: Review 5: a Codex end queues capture only
- pass: Review 3 and 8: five finished sessions wait with the switch off and turning it on starts no run (waiting: 5, calls: 0, exit codes: 0, 0, 0)
- pass: Review 2 and 3: all five notes get rule and told results with a one-session limit
- pass: Review 10: a bad project is named in the sweep log
- pass: Review 3 and 10: the sweep recovers waiting notes after a bad project
- pass: Review 2: a session that neither check read is skipped
- pass: Review 10: the detached sweep inherits the hook's TypeScript loader
- pass: Review 1: the server returns full progress while the worker starts
- pass: Review 6: the sweep and check share a lock and both updates survive (held: true, child exits: 0, 0)

Capture fake model calls: 10.
Check fake model calls: 83.

All checks pass.
