# The pages of the viewer

The viewer is the local web app of gcontext. `gcontext viewer` starts it on your machine. `gcontext serve` starts the same app on a server, with the addresses of the connected agents ([server/setup/](../../server/setup/index.md)). Opening a page makes no model call.

In this folder:

- [home.md](home.md): the first page, Start a handbook, and the shell of a project (the sidebar and the path bar)
- [dashboard.md](dashboard.md): the project screen: Home, Problems, the version chip, Relearning (the intents), and which click writes or makes a model call
- [context-map.md](context-map.md): the Context map of a project: what loads at the start, how far the rest is, and what to fix
- [history.md](history.md): the History of a project: the score over time, the saved versions, the benchmarks, and the sessions by week
- [session.md](session.md): the page of one session: what the agent read for each message, with the tokens
- [sessions/](sessions/index.md): rows, capture, and review
- [handbook.md](handbook.md): the files, Change, and Changes with Undo
- [rules.md](rules.md): the two tabs of Rules
- [keys.md](keys.md): the keyboard
- [waiting.md](waiting.md): which click makes a model call, and which waits
- [code.md](code.md): the file and the proof of each page, and old screens that do not open

## The Agents page

It shows one card for each agent, with its rows Read and Write and its switches, then Add agent, the Start box of a new handbook, and Remove handbook. The card, the switches, and the test are in [agents/agents-tab/](../../agents/agents-tab/index.md). The Start box and Remove handbook are in [server/handbooks/](../../server/handbooks/index.md). The look is in [design/choices/approved/rules-agents.md](../design/choices/approved/rules-agents.md).

On a local handbook the page has the width and the buttons of the other pages of a project, and two parts have their own words. The card of the package inbox is **Sessions on this Mac**: "gcontext saves each session of your agents in this project in its own folder on this Mac, not in your project. Each one shows in Review.", with that folder in mono under it, and the time at its right as "Newest session today, 04:27" (under the words in a window of 560 px or less, so the sentence keeps the width of the card). Remove handbook says what is true there: "gcontext forgets this project on this Mac: its sessions, captures, proposals, and settings. The handbook folder stays in your project: `<folder>`. There is no way back." On `gcontext serve` the words stay as they were.
