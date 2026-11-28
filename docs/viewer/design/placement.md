# Where a control goes, and its code

| You change | Code | Styles | Look at first |
| --- | --- | --- | --- |
| The card of an agent: a row, a switch, the menu | `viewer/src/agent-card.tsx`. The texts of a kind are in `clients/<id>/client.json`, because the core never checks a client by its name | `conn-*` in `inspection.css` | [Agent card](choices/approved/rules-agents.md) |
| The Start box, Add agent, Start a handbook | `viewer/src/connection-page.tsx`, `client-steps.tsx` | `conn-*` | [Agent card](choices/approved/rules-agents.md) |
| The header, the dialogs, or the file panel of Handbook | `viewer/src/handbook-mode.tsx`, `direct-changes.tsx` | `display-*`, `ask-*`, `change-*` | [Handbook](choices/approved/handbook.md) |
| A display | `viewer/src/displays/` | `display-*` | [displays/](../displays/index.md) |
| A row of the sessions, the sidebar, the top bar | `viewer/src/inspection-workspace.tsx` | `session-*`, `inspect-*` | [Sessions](choices/approved/sessions.md) |
| The session or review page, the dock, the steps | `viewer/src/session-inspection.tsx`, `capture-page.tsx` | `inspection-*` | [Review](choices/approved/sessions.md) |
| The bar and panel of a mark or Why | `viewer/src/review-marks.tsx` | `mark-*` | [Review](choices/approved/sessions.md) |
| Rules, How it works | `viewer/src/rules-page.tsx`, `how-it-works.tsx` | `rules-*` | [Rules](choices/approved/rules-agents.md) |

Example: a new switch on the card of an agent. Show him the whole card, as it is now, with the switch in 2 or 3 places, in dark: for example a new row under "You allow", and a switch at the right of the Read or Write row. The name of the switch and its one line for on and off are in the prototype. He will reject: a status word, a subtitle, a note on cost (Capture and accept by itself is the only one that has it), a chip, a second test button, an accent bar, a mode that must start and end, and a text that names a client in the core.
