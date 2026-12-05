# gcontext: the workflow

Status: approved by the maintainer on 2026-12-04. Part 1 maps what a user meets today. Part 2 is the proposed workflow for each edition (see [editions.md](editions.md)).

## The loop

Every screen and every step must serve one loop:

1. **See** the health of the context at a glance.
2. **Understand** what fails, with the evidence.
3. **Fix** it in a few clicks.
4. **Check** later that the fix worked.

A thing that does not serve one of these four steps is "extra": it is hidden, moved behind a "details" link, or dropped.

## Part 1: what a user met on 2026-12-04, and where each item went

Mark: **loop** = needed for the loop, **extra** = adds mental load without helping the loop, **broken** = named somewhere but did not work, **missing** = the loop needed it and it was not there. **Now** says where the item went after the easy app goal ([goal-easy-app.md](../development/goal-easy-app.md)): kept, on the project screen, under Details, hidden (the code stays, nothing leads to it), fixed, added, or still open.

### Install and setup

| What | Mark | Now |
| --- | --- | --- |
| `npm install -g` of three packages (gcontext, context-health, show-context) | extra | One repo: health/ and show-context/ live in gcontext. Still open: the npm package does not carry them yet, so on this Mac the global commands point to the checkout. |
| context-health needs Node 24, show-context Node 22, gcontext Node 22 and uv | extra | The README gives one list: Node 22, the version that `gcontext doctor` checks, and uv. |
| Handbook `gcontext setup` wizard (5 steps, pasted from gcontext.ai/setup) | loop (handbook) | Kept: the handbook edition. |
| Hooks in `~/.claude/settings.json`, LaunchAgent, `/gcontext`, `/gcontext-show`, Codex skill | loop (handbook) | Kept. `/gcontext` now opens the project screen of any project, with or without a handbook. |
| Older `gcontext init`, `load --on`, `connect`, the plugin, the seed skill | extra | Hidden: the README names only the two setup sentences. The old pages stay in docs/legacy/. |
| Status line: none from setup; old `--status-line` shows handbook reads; my own `gcontext-statusline.py` | broken | Fixed: health/bin/line.mjs prints the hint with a score that is always shown, the sample, and a "view and fix" link. `gcontext setup --basic` adds it, or says the one line to add. |
| Basic setup (health and show context with no handbook) | missing | Added: `gcontext setup --basic`, run by the agent from one pasted sentence. |

### Health (context-health CLI)

| What | Mark | Now |
| --- | --- | --- |
| `context-health [folder]`: the report, with a y/N before model calls | loop | Kept. The check after each session and "Check new sessions" run it. |
| `--old-path`, `--sessions` | loop | Kept in the saved settings of the project. No button on the screen yet. |
| `--config`, `--ignore`, `--intents-model`, `--claude-settings-home`, `--out`, `--cache`, `--verbose`, `--no-save`, `--read-only`, `--estimate` | extra | Hidden: command options only. |
| `context-health fix` (interactive Claude) and `fix --headless` / `fix --apply` (draft, then apply) | loop | Kept: "Apply fix" of a problem from the report runs `fix --headless`, shows the diff, then writes the files. |
| `context-health ui` | loop | Hidden: the viewer is the one app. The hint opens the health page only when the gcontext door does not run. |
| `context-health bench ...` (12 actions) | extra | Hidden: Questions and Details drive them. |
| Analyze when a Claude Code session ends (switch) | loop | Kept and on by default: `context-health check` runs the report and the rule check. The switch is in the header of the project screen. |
| `context-health screen`, `rules`, `check`, `apply`, `dismiss` | added | The data and the actions of the project screen (health/src/screen.mjs). |

### The health view (the Dashboard iframe and report.html)

| What | Mark | Now |
| --- | --- | --- |
| Score with Good/Mixed/Poor | loop | On the project screen, in the header, with its change since the check before. The header also gives the questions now and before your fixes, the failing, working and watching counts, the sessions checked, the last check, the tokens used, and the one next step. |
| Score hidden as "Early findings", "Awaiting evidence", "Not scored yet", "Estimate" | broken | Fixed: the score is always shown, with "early, N sessions" and one sentence of why. |
| "How this is scored" with the arithmetic | extra | Under Details (Context map, full report). |
| "What is wrong" groups: needed but not found, far, broken links, rules missing from files, start files never used | loop | On the project screen: each one is an item of Failing. |
| Rules that agents broke | missing | Added: the rule check (health/src/rule-check.mjs). It judges only the rules that were in the context of the session. |
| Rules that work | missing | Added: Working. A rule works when the two newest sessions that show it obeyed it. |
| Stale pointers (a link or question to a file that is no longer the source) | missing | Added: the stale pointer check (health/src/stale-pointers.mjs), by code and git. |
| Per finding: sessions with the message, "Open in show-context" | loop | On the project screen: each piece of evidence opens its session. |
| "Preview this fix" draft, review diff, apply selected files | loop | On the project screen: "Apply fix". |
| "Copy the fix prompt", "Copy improvement prompt", "Fix in terminal" | loop, but three of them | One "Copy prompt for my agent" on each item. |
| "After the fix" section (only the last fix, only file reach) | loop, too weak | Rebuilt: "Fixed, watching" keeps every applied fix and says "held in N sessions" or "came back in session X". |
| Update report dialog: Refresh locally, Review analysis, Analyze session evidence, Open current report, Inspect requests | extra | Replaced by one "Check new sessions" button. |
| Settings: session limit, old folders, auto analysis | loop | The check switch is in the header. Session limit and old folders stay in the saved settings, with no button yet. |
| Settings: model choice, exclude personal instructions or skills | extra | Hidden. |
| Activity dialog, job list, Inspect requests | extra | Hidden. |
| Context map tab: explorer, zoom, map key, distance groups, largest files | loop (the map), extra (the rest) | The map is on the project screen (goal [clear app](../development/goal-clear-app.md)): each context file in a lane by its distance from the start files, a numbered pin on the files of each failing item, and a switch to the map from before your fixes. The explorer, zoom and largest files stay under Details. |
| History tab: score chart, moves, sessions by week, reports list | extra | Under Details. |
| Map versions: save version, update saved files, version select, refactor context, review struggles wizard | extra | Under Details (Context map). |
| Benchmarks: add question (phrase or file), run, grade by expected file | loop | On the project screen: Questions. Add a question with a few words or a file as the answer, and run all missing answers with one button. They run on the map from before your fixes and on the current files, so the screen says "3 of 8 found, against 1 of 8 before your fixes". Each watched fix shows its effect on them. |
| Benchmarks: generate from project (Opus), generate from intents, import trials, copy prompt to pick questions, compare versions | extra | Under Details (Context map). Added: on the screen, questions suggested from the sessions, free: each file agents needed and had to search for becomes a question with the file as its answer. |
| The React Dashboard in `viewer/src/dashboard*.tsx` | broken | Still not mounted. The new screens are viewer/src/simple.tsx. |

### Show context

| What | Mark | Now |
| --- | --- | --- |
| The page of one session: conversation, reads, sizes, "Where did this come from?" | loop | Kept: every piece of evidence opens it. |
| `/show-context line on/off/file` and its line text | extra | Hidden: the health hint replaces it. |
| `--static`, `--json`, `--last-turn`, `--serve`, many env variables | extra | Hidden. |

### Handbook gcontext

| What | Mark | Now |
| --- | --- | --- |
| Automatic capture at session end, accepted by itself, with undo | loop (handbook) | Kept. |
| "Added since your last session" at session start | loop (handbook) | Kept. |
| Handbook page: changes list with undo, find and change | loop (handbook) | Kept: "Your handbook" on the project screen opens it. |
| Rules page (purpose, keep, drop, writing) | loop (handbook) | Kept: "Your handbook" opens it. |
| Review pane: marks, review loop, guided queue, proposal diff, call inspector, keys | extra | Review, a tab of the top bar of a local handbook, always there. Its count shows only when there is something to review. |
| Agents tab, add agent, test connection, switches | extra | Agents, the last tab of the top bar of a local handbook. |
| Displays (6 built in, paste React code), folder visuals, branches settings | extra | Under Details: they are only on the older handbook page (handbook sessions and review). |
| Fact index button and its panel | extra | Under Details: only on the older handbook page. Still open: it should just run. |
| `gcontext log`, `undo`, `on`, `off`, `doctor`, `uninstall` | loop (handbook) | Kept. |
| `reset`, `restore`, `serve`, `capture`, `build`, `seed-input`, `remember`, `load`, `connect` | extra | Hidden: not in the README. |
| `init`, `list`, `preanalyse`, `accept`, `reject`, `remove` | broken | Removed from the README and from docs/capture. They stay only in docs/legacy/. |
| Dreaming | missing | Still open. |

## Part 2: the proposed workflow

### Basic gcontext

1. **Install once.** One install and one setup step, done by the user's agent from a pasted sentence. It turns on the check after each session and adds the hint to the status line. The user never learns a command name.
2. **Work as usual.** The status line shows the hint: `context 62 · 2 failing · 8 sessions`.
3. **Open the view.** Click the link, or type `/gcontext`. The header says the whole state and the next step. The map shows where each failing item sits. Then come three lists, **Failing**, **Fixed, watching** and **Working**, and the **Questions** that measure the context.
4. **Fix.** Each failing item shows what fails, the evidence from the sessions, and a proposed fix. Click **Apply fix** (gcontext edits the files and shows the diff first), or **Copy prompt for my agent**, or **Not a problem**.
5. **Check.** The fixed item moves to **Fixed, watching**. After each later session it says "held in N sessions" or "came back in session X". If you do not want to wait for sessions, run its benchmark question.

### Handbook gcontext

Steps 1 to 5 of basic, plus:

- The setup step also makes the handbook.
- Sessions add to the handbook by themselves. The view shows a short "Added since your last session" list with undo.
- Dreaming runs in the background. Its changes appear in the same list, and the view checks them like a fix.
