# The record and Undo of a direct change

- Each change has a record in `~/.gcontext/<name>/changes/<id>/`: `change.json` (the time, the agent, the kind, the paths) and the files before and after. The server saves the record before the files change. It is not git: a handbook folder can be inside a project repository, and gcontext must not commit there.
- **Changes** of the Handbook tab lists the direct changes by day, newest first, with the accepted proposals and the rules changes. Each direct change has **Undo**. An accepted proposal has none there. Undo works only while the files are still as that change left them. Else it says: "Changed again later. Undo the newer change first."
- A move or a remove updates the fact index with no model call, when no capture or build runs at that moment. When the fact index is behind after direct changes, the Handbook tab offers its build. See [handbook/fact-index/](../../../handbook/fact-index/index.md).
- A proposal whose lines moved fails at Accept.
