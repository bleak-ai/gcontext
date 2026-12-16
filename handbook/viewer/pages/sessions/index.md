# The page Sessions

A list at the left of the page lists the sessions. The page shows one session in three steps: Session, Capture, Review. On a handbook of the local version the page is **Review**, an item of the sidebar of the project with the To do count ([../home.md](../home.md)). On `gcontext serve` its tab is Sessions.

On a local handbook Review is a page of the project like the others, in the plain look of the approved board `D-Review.dc.html` (phase 3 of the plain redesign, 16 Dec 2026): one slim band with the title **Review** and the line of the sessions to do sits over the list and the session, the browser tab says `<project> · Review`, and the title of the session is a second level. The right pane has two tabs, **Proposal** and **Problems** ([parts.md](parts.md)). `gcontext serve` keeps its own look and has no Problems tab. The buttons of the dock have the form of the other pages of a project: the main one filled, the others small. **Capture history** and **Model calls** are the words on `gcontext serve` too. Some words are only on a local handbook, so `gcontext serve` keeps its own: **Summarize the session** and **Summary** for Preanalyse, and **Sessions to review** for the button that opens the list on a phone. When a search finds nothing in To do, the list points to All. Switching to All keeps the search words.

The tool messages of an agent in a session (`[external_agent_tool_call: Read]` and its result) fold into one grey line, such as "The agent read a file:" with the path in mono, or "What the tool gave back (12 lines)". A click shows the text as it is. This is display only: the saved session does not change.

An address with a handbook that is not on the machine shows the bar, the title **Handbook**, and "This handbook is not on this machine." with Try again and All projects.

In this folder:

- [list.md](list.md): the sidebar: To do, the glyphs, and the capture history.
- [steps.md](steps.md): the three panes, and what each state offers: New, Open, Capturing, Review, Locked, Failed, Discarded.
- [parts.md](parts.md): Preanalyse, the header, the proposal, the Problems tab, marks, a rule change, Model calls.
