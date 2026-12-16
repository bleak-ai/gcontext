# Words that we do not use

Do not use: instance, brief, context tree, unit, domain, ledger, adapter, trace viewer, engine. Most are old names of parts of gcontext. Code still has some of them in file and type names. A user must not see them.

"Session", "conversation", and "row" are not the same: the row is how the viewer shows a conversation. "Turns" is a word of one reader, so the viewer does not say it.

Do not say "hooks" in a text that a user sees. Say "settings in Claude Code and Codex that start it".

Old page names of the viewer (2026-12-16, [plain-shell.md](../../viewer/design/choices/approved/plain-shell.md)). Do not use them as page names:

- "Intents" as a page name. The page is **Relearning**. One item on it may still be called an intent.
- "Handbook" as the name of the page of the handbook files of a local project. The page is **Files**. `gcontext serve` keeps its Handbook page.
- "Project" as the tab of the project screen. The first page is **Home**, and the table of the problems is **Problems**.
- "Findings" for the problems of a session. Say **Problems**.
- "Impact -9" for what a problem costs. Say "Costs 9 points".
- "Fixed, waiting to see" and "Fixed and confirmed" as the groups of the old Problems view. The statuses are **Open**, **Fixed, waiting**, **Confirmed**, **Dismissed** (2026-12-16).
- "top bar" and "tabs" for the shell of a local project. Say the sidebar and its items, and the path bar.
