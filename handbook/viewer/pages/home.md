# The home page and the top bar

On a local viewer the home page is **Your projects** (`ProjectsScreen` in `viewer/src/simple.tsx`), in the look of the project screen: the same tokens, title, lede, and card list (`screen/screen.css`, `CardList` of `screen/kit.tsx`), in the same column of 860 px. One row is one project with a report: its name, its path in mono under it, and at the right "Score 68" and one fact, "7 problems" in red or "No problem" (the card of the project screen says Problems). A row opens the project screen. Under the projects, the page has one row for each handbook that no project row names, such as a project that was just set up: the folder name, its path, its destination, and "2 sessions to review" when some wait. That row opens the first screen of the handbook. Why: the list showed only projects with a report, so it said "No project has been checked yet." while two handbooks were there, and only the typed address `#/handbooks` showed them. Under 640 px the right part of a row goes under the name. With no row at all, the page says "No project yet. To add one, give this sentence to your agent in the folder of the project.", with the setup sentence and Copy for your agent. The address `#/handbooks` was an older list of the same projects with an older score: on a local viewer it now replaces itself with `#/instances`.

With rows in the local list, **Add a project** reveals the same setup sentence and Copy button.

When you return to Your projects after setup, the list reads the catalog and project reports again. The new handbook can open before it has a report.

The standalone handbook toolbar links back to **All projects** on a local viewer and **All handbooks** on a server. Switching between standalone handbooks keeps the current page and clears the old handbook’s file or session selection. Choosing a local handbook without a registered project folder opens its handbook home. The server selector also offers **Start a handbook**.

When the local list has only handbooks, it asks the owner to choose a handbook. On that list, a standalone handbook with zero sessions to review opens its files. A standalone handbook with pending sessions or an unknown status opens Sessions.

If the handbook catalog loads but the project list fails, Your projects shows the error and keeps the available handbook rows. Try again reads the list in place. It shows the empty setup message only after a successful empty result.

On `gcontext serve` there are no projects. `#/instances` and `#/handbooks` show the list of handbooks (`HomePage` in `viewer/src/inspection-workspace.tsx`): "Your handbooks", one row for each handbook with what waits and the last change, "2 to do. Last change today 21:03, automatic.". A handbook with pending sessions opens on Sessions. An empty-start handbook with no registered agent and no pending sessions says "Connect an agent" and opens Agents. Other idle handbooks open on Handbook. An empty server says what a handbook is. The count is the To do count of Sessions: it also holds sessions that are not captured yet, so the line says "to do", not "to review". The list reads again every 30 seconds and when the window gets the focus.

## Read a finished session

Open a session title under **Handbook** > **Changes** to see the lines it added and removed in each file. The page reads the saved copies from when the session finished. It stays useful after someone edits the file again or takes the change back. Each file shows its saved source quote and Keep rule when available. **Undo this change** restores that session's files after confirmation. A later edit to one of them blocks Undo.

If the comparison record is gone, a saved receipt still opens from the session title. It shows the surviving file evidence and source quotes. Undo requires the original change record.
If a shared result fails to open, **Open handbook changes** returns to the saved results for that handbook.

If only the capture folder remains, the session title opens capture details. Select a changed filename under **Changes** to inspect that file.
When Find and change cannot read the configured folder or its selected file, restore access and choose **Try again**. The reader keeps the current filter and selection.
Opening a file on Handbook home adds its address to history. Back and Forward follow the files you opened. Reloading a file opened from Changes keeps its change highlights.

When Changes is empty, the first step depends on how the handbook receives sessions. A registered project shows its capture status. A standalone package inbox links to Sessions so the owner can capture a delivered package. While the first session is being read, Changes tells the owner where its result will appear. If a local session has finished and is queued, Changes says it is waiting to be read. If the first read fails and another attempt is due, Changes gives the reason and explains that gcontext will retry. A local session that finishes without an edit counts toward the sessions with nothing new to keep. Open a dated session title to read what was left out. When several results share a quiet row, expand it to choose one.

The link in the next session opens the same page. A session that kept nothing opens its saved result with the reasons for leaving things out and any related problem. On the project overview, **Latest handbook change** opens the most recent session change still in effect. The project session page links to each change from that session, including another change after the session resumed. A saved problem from the same Claude Code session opens its evidence and, when there is a suggested fix, the proposed line to review. Reading these pages makes no model call.

## Start a handbook

**Start a handbook** asks only a name. The agent asks the purpose and saves the rules, because that is a conversation and not a form. Then the Agents page of the new handbook opens with the Start box. The way from there is in [handbook/start/](../../handbook/start/index.md).

If Agents cannot load its setup data, Try again repeats the read. A failed refresh keeps the last setup instructions visible.

## The top bar

When context-health is missing, the agent shortcut opens the registered handbook at its changes. This also works before the project has its first report.

A project on this machine is one product with one top bar on each of its pages (`HomeTop` in `viewer/src/home.tsx`, through `ProjectBar` in `viewer/src/project-screen.tsx` on the pages of the project). The bar has the brand, then **Projects** / the name of the folder of the project, and five tabs in this order: **Project**, **Handbook**, **Rules**, **Review**, **Agents**. The current tab is marked. The five tabs are always there, with a handbook or not, and from the first view on, while the page still loads: no tab depends on what the bar knows, so nothing moves or appears later. Review has a small count beside it only when sessions wait. Why: a tab showed only when the bar knew its data, so a project with no handbook, a page that loaded, or an empty data folder had a bar with Project alone, and two fixes of one case each did not stop it. While the page loads, the name is the name of the folder from the key of the project (the folder and 6 hex), never the raw key. When the bar does not know the handbook yet, Handbook, Rules, Review, and Agents lead to `#/project/<key>/handbook` (or `rules`, `review`, `agents`). That page opens the real tab as soon as the server names the handbook. For a project with no handbook it is one plain page (`NoHandbook`): its title, "This project has no handbook yet. To set one up, give this sentence to your agent in the folder of the project.", and the setup sentence of the README with Copy for your agent. The list of projects and a handbook of `gcontext serve` have their own bar. The name in the bar is never the long name of the handbook (`local-<folder>-<12 hex>`): that name is only in the tooltip. The name leads to the project screen. The bar has the same parts in the same place on each page, so the brand and the tabs do not move when the person goes from one tab to the next. On Review the button that folds the list of sessions is in that list, at the right of its filter (To do, All), and not in the bar. The tree of the Handbook and the first line of Rules show the name of the folder too, never the long name.

- **Project** is the project screen ([dashboard.md](dashboard.md)). The older Context map and History pages open only by their address, under this tab.
- **Handbook** is the first screen of the handbook: the files and the changes ([handbook.md](handbook.md)). The line under its title has the path, Copy path, and **Find and change**, the way to the older Handbook page with the search of a file, the other displays of the files, Change, Changes, and the fact index. That page opens under the same bar, with Handbook marked. Why a link and no tab: these tools are for a person who already looks at the handbook.
- **Rules** is the Rules page of the handbook ([rules.md](rules.md)).
- **Review** is the page of the sessions that gcontext captured, where the person looks at what each session added and at the proposals that wait ([sessions/](sessions/index.md)). Its count is the To do count of the handbook. The capture pages and Capture history are under Review too.
- **Agents** is the Agents page. A sentence of the Agents page that sends the person to the sessions names the tab Review on a local handbook ("Open it in Review to capture it.", "The sessions it sent stay in Review."), and Sessions on `gcontext serve`.

Why one bar: a project with a handbook was two products. Sessions opened another bar with the long name, other tabs, a second Handbook and a second Rules, and no way back. There is no Advanced link any more: each page has its tab. Why Review and not Sessions: on the project screen, Sessions is the list of Claude Code sessions with what the agent read, so one word named two things.

The name beside **Projects** opens handbook home while the header has only a handbook name. With a known project key it can open Project. If a registry refresh confirms the folder is no longer registered, the name links to handbook home again.

**Projects** is a link to the list of projects, on every page of a project, with and without a handbook, and while a project loads. Why: the only way back was the brand, and a first person did not know it.

In a window under 720 px the bar is two rows: the brand, Projects and the name, and the status, then the tabs, in one line that scrolls sideways. The current tab scrolls into view. A fade shows at each side that has more tabs, from the first view on: the page marks the sides (`useTabEdges`), so it works in a browser with no scroll timeline of CSS. Why: on a phone Rules, Agents, and the count of Review were out of view with no hint. Under 600 px the Handbook page shows the files as an outline (the Tree display), because the Branches map is wider than a phone.

A page of a project that does not open has the same frame as every page: the title, the error, and what can help. A handbook with no project folder on this machine gets a Read handbook files link to its file reader and All projects, and no Try again, because a new try can not help. An address that names no project gets All projects only.

When the page loses its server, one line says so, with the sentence "Open the gcontext viewer of this project." and Copy for your agent. A handbook name that is not on the machine says "This handbook is not on this machine." under the title of the page, with the sentence that sets up gcontext and Copy for your agent, and the way to all projects. It has the form of every error of a page (`PageError`), and its bar has only the brand. No error of these pages tells the person to run a command.

A handbook of `gcontext serve` keeps its own bar: the handbook switch, the four pages Sessions, Handbook, Rules, and Agents, Refresh, and Settings. Settings is read only: it shows the values and the path of `settings.json`. The keys of that file are in [handbook/settings/](../../handbook/settings/index.md).
