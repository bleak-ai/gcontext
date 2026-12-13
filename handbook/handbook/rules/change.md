# Change the rules of a handbook

The next capture reads the saved rules. No build and no restart is needed. A capture keeps the rules that it read: a change during a capture fails its proposal with "The rules changed during the capture", and the session stays new: capture it again with the current rules.

| Way | Where |
| --- | --- |
| In the viewer | The page **Rules**, tab **This handbook** |
| In your editor | `~/.gcontext/<name>/rules.md`, then Refresh in the viewer |
| By an agent | `GET /rules/<name>`, then `PUT /rules/<name>` with the version it read: see [agents/contract/handbook/rules.md](../../agents/contract/handbook/rules.md) |
| From a review | Ask why on a passage of a proposal: see [capture/review/rule-change.md](../../capture/review/rule-change.md) |

An agent may change the rules at any time, because a first save that closed the rules was "a friction point ... the rules should be always changed". A change by an agent is in the Changes list of the Handbook tab, with the text before and after, and an Undo.
