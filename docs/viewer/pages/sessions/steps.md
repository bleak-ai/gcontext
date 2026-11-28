# The steps and the states of a session

A session has three steps in one page: Session, Capture, Review. The pane of the current step is wide. The other panes are narrow columns or strips. One dock at the bottom holds the actions of the state. Under about 1000 px the page shows one pane and the others as strips.

| State | What the dock or the page offers |
| --- | --- |
| New | Run Preanalyse, Capture, Discard, Edit source |
| Open | A package that is not closed: Capture is off, with the reason next to it. Else "open, last message HH:MM" is display only, and Capture works |
| Capturing | The progress and Stop. In the phase that writes the proposal, Stop is hidden |
| Review | The change stepper, Reject with a reason, Accept |
| Locked (accepted, rejected, no change) | Who decided and when, for an automatic capture also why, and Next |
| Failed | The stage and every error text, open, and Retry capture |
| Discarded | Restore |
