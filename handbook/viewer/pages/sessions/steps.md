# The steps and the states of a session

A session has three steps in one page: Session, Capture, Review. On a local handbook the steps sit in one line at the right of the title, each with its number until it is done. The pane of the current step is wide. The other panes are narrow columns or strips. On a local handbook the right pane stays a column also in New and Discarded, so its Problems tab can show what the check found. One dock at the bottom holds the actions of the state. Under about 1000 px the page shows one pane and the others as strips. The list of sessions starts as its strip of glyphs under 1000 px, and on a local handbook under 1280 px, because the sidebar of the shell takes 216 px; the key [ opens it. That start is not saved.

| State | What the dock or the page offers |
| --- | --- |
| New | Run Preanalyse, Capture, Discard, Edit source |
| Decide (local) | On a local handbook the dock of a session that waits for a decision has one line before Capture: "Capture reads this session and uses your handbook rules to propose changes for review. Discard leaves the session out." The guide line of Review names the buttons the dock shows: "Accept or Reject" when the waiting sessions already have a proposal, "Capture or Discard" otherwise. In a window of 720 px or less the dock of Review stays at the bottom of the window, so Capture and Discard are in the first screen of a phone. While the list of sessions is open there, the dock stays in its place under the session |
| Open | A package that is not closed: Capture is off, with the reason next to it. Else "open, last message HH:MM" is display only, and Capture works. Review of a local handbook says "Not ended yet, last message HH:MM", the word of its list |
| Capturing | The progress and Stop. In the phase that writes the proposal, Stop is hidden |
| Review | The change stepper, Reject with a reason, Accept |
| Locked (accepted, rejected, no change) | Who decided and when, for an automatic capture also why, and Next |
| Failed | The stage and every error text, open, and Retry capture |
| Discarded | Restore |
