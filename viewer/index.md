# Viewer

The local viewer uses the focus design. Select a session. Each session shows three steps (Session, Capture, Review), the pane of the current step as the main pane, and one action dock at the bottom.

- [src/lib/live.ts](src/lib/live.ts) manages visible page requests and closes hidden event streams.
- [src/home.tsx](src/home.tsx), [server/home.ts](server/home.ts), [server/events.ts](server/events.ts), and [server/local.ts](server/local.ts): the first screen of a handbook of the local version, `#/home/<name>`: the map (the Branches display) and the changes with Undo, live. `gcontext` with no word opens it ([../src/cli/open.ts](../src/cli/open.ts)). The other screens are behind Advanced. An old handbook and `gcontext serve` do not have it. Proof: `npm run e2e:public`, checks 133 to 155.
- [src/inspection-workspace.tsx](src/inspection-workspace.tsx): the handbook switch, the top bar with the to do count on Sessions, the session sidebar with a glyph for each state, its strip of glyphs, the To do filter, the keys `[`, J, and K, the loading state, All done (a check, "Nothing to do", and "Show all sessions"), history, rules library, and settings view.
- [src/session-inspection.tsx](src/session-inspection.tsx): the step track, the pane modes (main pane, side column, strip), the saved pane widths, the key rules, the session page and the capture page with their dock, source details, Preanalyse, source edits, capture progress, and the proposal pane. The Preanalyse block: the description, then Research, Changes, and Topic. It has no Status line and no end state, it does not say that a Preanalyse is out of date, and the full answer stays in the AI call. The other states: a failed capture (the error in the proposal pane and Retry capture in the dock), a session that is still open (Capture off and the reason next to it), and a discarded session (faint steps and Restore). On the capture page: the change stepper in the dock, the hint "Select text to ask why" in the head of the proposal pane, the warning of the changes that could not be written, the rerun row, the marks of the source quotes of every change with the current change lit, and the hover link between a change and its quotes.
- [src/capture-page.tsx](src/capture-page.tsx): `ProposalDecision`, the dock of a capture: the change stepper of the capture page at its start, Reject and Accept with the count of the changes not written next to them, the reason of a rejection, the outcome with its time, Next, and Retry capture of a failed capture. The rest of the file is the older capture page.
- [src/connection-page.tsx](src/connection-page.tsx): the Connection tab of a handbook (one block for each agent, in the template of its client, with the last time that the server saw each call, the Test of an agent, and + Add an agent with the command to copy) and New handbook (a name, what it is for, the clients as cards, and Create).
- [server/connection.ts](server/connection.ts): the actions `connection` (the blocks of one handbook, with the counts of the log that wait in memory and the filled test texts), `connection-check` (the server side of the Test of an agent: it makes only the folder of the sends when it is missing), and `clients` (the cards of New handbook). Read only otherwise.
- [server/create.ts](server/create.ts): the action `handbook-create`: the state folder and the handbook folder of a new handbook, under `GCONTEXT_HANDBOOKS_DIR`. No project, no model call.
- [src/handbook-mode.tsx](src/handbook-mode.tsx) and [src/displays/](src/displays/): the Handbook page. The frame (the title, the Display button, Find a file, and the file panel) is in handbook-mode.tsx. Each built-in display is one file of displays/, listed in [src/displays/index.ts](src/displays/index.ts). The displays of a person compile in the browser ([src/displays/compile.ts](src/displays/compile.ts), sucrase loads at the first one). The instructions of New display are [src/displays/guide.md](src/displays/guide.md). The actions `displays`, `display-save`, and `display-remove` are in [server/displays.ts](server/displays.ts). Proof: `npm run e2e:displays`.
- [src/call-inspector.tsx](src/call-inspector.tsx): exact model inputs, raw answers, call details, and older record states.
- [src/inspection-data.ts](src/inspection-data.ts): reads that retain data on refresh without mixing sessions.
- [src/inspection.css](src/inspection.css): the dark theme, the sidebar strip, the step track, the pane modes, the resize borders, the dock, the Preanalyse block, the failed view, the rerun row, the warning block, replaced and removed text, the quote marks, the small-screen layout, and the review styles.
- [src/handbook-review.tsx](src/handbook-review.tsx): the proposed text, exact selection offsets, retained highlights, the list of the changes with the source quotes of each change, the current change and the changes that the user saw, the Ask why button at a text selection, the Why column connection, and the rerun row: "Rerun after a rule change", the rule that changed (its diff opens in the Why column), and "Compare with previous".
- [src/review-loop.tsx](src/review-loop.tsx): the Why column (the prompt of Ask why and of the rule change in editable fields, their fixed parts, the folded prompts, the answer, the rule diff, and the question of the model), saved reruns, and proposal comparison.
- [src/loader.ts](src/loader.ts): saved capture files and proposal data.
- [server/inspection.ts](server/inspection.ts): call records and Preanalyse snapshots inside a selected capture.
- [server/actions.ts](server/actions.ts): the viewer actions and their validation. `review-prompt` reads the default prompt and the fixed part of the next Ask why or rule change, with no model call.
- [../src/gateway/review/requests.ts](../src/gateway/review/requests.ts): Ask why and the rule proposal. The default instructions are `explain.md` and `propose.md`. The fixed parts are `explain-fixed.md` and `propose-fixed.md`. The server refuses an empty prompt or a prompt over 8000 characters before the call, and a rule change on a locked review.
- [server/route.ts](server/route.ts): local HTTP requests, model-call approval, and jobs. An action needs no Origin, or the http or https address of the same host.
- [src/app.tsx](src/app.tsx) routes both local Dashboard bookmarks to the gcontext project workspace.
- [src/project-screen.tsx](src/project-screen.tsx): the one top bar of every page of a project, then the project screen (screen/) or one of the older views: the map explorer, the history, a session.
- [src/screen/](src/screen/): the project screen. `index.tsx` loads the data of the action `screen`, draws the head (version chip, score chip), the six cards and the title, and gives each view `useScreen()`. `kit.tsx` holds the shared parts (rows that open in place, buttons with their cost, diffs, quotes) and the formats. One file per tab: `intents.tsx`, `problems.tsx`, `tests.tsx`, `versions.tsx`, `lane-map.tsx`, `sessions.tsx`, `score.tsx`. `screen.css` is the look of the prototype, scoped to `.ps`. `types.ts` is the shared data type. In development, `?fixture=1` before the hash shows `tests/e2e/fixtures/project-screen/screen.json`.
- [src/simple.tsx](src/simple.tsx) and [src/simple.css](src/simple.css): the list of projects. The older project screen files `simple-items.tsx`, `simple-questions.tsx`, `simple-map.tsx`, `simple-types.ts` are no longer imported.
- [src/project-health.tsx](src/project-health.tsx) loads project health data and presents scores for the project list.
- [src/dashboard.tsx](src/dashboard.tsx) contains the former dashboard renderer used by the dashboard proof.
- [src/dashboard-benchmarks.tsx](src/dashboard-benchmarks.tsx): the version comparison, question list, benchmark forms, and run controls.
- [src/dashboard-generation.tsx](src/dashboard-generation.tsx): confirmation, progress, and selection of questions generated from a saved version.
- [src/dashboard-requests.tsx](src/dashboard-requests.tsx): the on-demand preview and recorded prompt and input for Dashboard actions.
- [src/dashboard.css](src/dashboard.css): the Dashboard layout on wide and narrow screens.
- [src/dashboard-fix.md](src/dashboard-fix.md): the prompt that gives the project errors to an agent.
- [server/dashboard-bench.ts](server/dashboard-bench.ts): local benchmark actions, saved run records, review of generated drafts, and read-only inspection of model requests.
- [server/dashboard-data.ts](server/dashboard-data.ts): the score, errors and benchmark types shared with the Dashboard.
- [src/page-kit.tsx](src/page-kit.tsx) contains the layout, controls, and formats shared by project pages.
- [src/agent-lines.md](src/agent-lines.md) contains the commands and setup lines a user can copy for their agent.
- [src/keep-place.ts](src/keep-place.ts) saves the open sections and scroll position of a project page.
- [src/context-pages.tsx](src/context-pages.tsx) displays the project map and report history.
- [src/context-pages.css](src/context-pages.css) styles the Context map and History pages.
- [src/context-copy.md](src/context-copy.md) contains the words for the Context map and History pages.
- [src/session-page.tsx](src/session-page.tsx) shows a project session and opens recorded evidence.
- [src/session-page.css](src/session-page.css) styles the session page.
- [server/health.ts](server/health.ts) reads context reports and handles analysis actions.
- [server/health-context.ts](server/health-context.ts) loads the saved map and report history for a project.
- [server/session-data.ts](server/session-data.ts) loads project session data and resolves transcript evidence.
- [../src/local/health-tool.ts](../src/local/health-tool.ts) locates the companion tools and starts local analyses.
- [vite.config.ts](vite.config.ts): the dev server: /fs and /workspace, the host names of GCONTEXT_HOSTS, and, for gcontext serve only, the routes of the connected agents ([../src/gateway/server/](../src/gateway/server/)).
- [../src/models/records.ts](../src/models/records.ts): exact runner records saved before each call and after each answer or failure.
- [../tests/e2e/viewer-inspection.ts](../tests/e2e/viewer-inspection.ts): the HTTP and production-component render proof of each step, without a browser.
- [../tests/e2e/artifacts/viewer-inspection.md](../tests/e2e/artifacts/viewer-inspection.md): the latest render proof and repeat commands.
- ../dev/mockups/viewer-build-checks.md: implementation checks and limits.

Start the viewer with `npm run viewer`. Opening a page makes no model call. Preanalyse, Capture, and Save rule and rerun need an explicit click. Ask, Propose rule change, and Send need a click, or Cmd+Enter or Ctrl+Enter in their own field of the Why column.

Ask why: select text inside one change of the proposal, then click "Ask why" at the selection. A selection across two changes, or outside one change, gets "Select text inside one change". A locked review (accepted, rejected, no change, or a previous proposal) allows Ask why. It does not offer a rule change. The Why column shows the prompt of each call in an editable field, with the fixed part (the answer format and the input) read only. An edit counts for that call only. It never changes `explain.md` or `propose.md`.

Keys: A Accept, R Reject (opens the reason field), N and P the next and the previous change of an open review, J and K the next and the previous session, `[` the sessions strip, and Esc closes the Why column. In a locked review, J opens the next session to do. No key starts a capture or a Preanalyse. No key acts while the focus is in a field. The one exception: Cmd+Enter or Ctrl+Enter in a field of the Why column sends the prompt of that field. In a field of the Why column, Esc leaves the field. Esc again closes the column.

New captures keep their Preanalyse snapshot and all runner attempts. Older records stay readable. The viewer states when an exact input or raw answer was not saved.

The states of a session (build plan Phase 3): New, Capturing, Review, Locked, Failed, and Discarded, plus All done when no session is to do. A failed capture keeps every error text open in the proposal pane. Retry capture of the fact index uses its own retry. A failed rerun with a saved rule reruns that rule change. Else only the last capture of a session offers Retry capture, which starts a new capture of the session. An older failed capture in the history shows Next. Retry capture, Run Preanalyse, and Capture are model calls: they need a click, and no key starts them.

Hover a change in the proposal, and its quotes in the source light up. Hover a quote, and its change lights up. Compare with previous reads the previous capture of the lineage of a rerun (`review-compare`), with no model call.
