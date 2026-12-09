# One finished-session trigger proof

All model work uses the setup fixture's fake runner. Every home and data folder is inside the temporary fixture.

- pass: F7: two hook ends make one capture job and one finish note
- pass: F7: the finish note carries the capture join key
- pass: F10: a grown ended session reopens without another SessionStart
- pass: F11: the second capture reads only the three new messages
- pass: F21: a busy check lock does not hold the hook for 2.5 seconds

Fake model calls: 4.
Health model processes: 0.

All checks pass.
