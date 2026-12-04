# gcontext: the workflow

Status: approved by the maintainer on 2026-12-04. Part 1 maps what a user meets today. Part 2 is the proposed workflow for each edition (see [editions.md](editions.md)).

## The loop

Every screen and every step must serve one loop:

1. **See** the health of the context at a glance.
2. **Understand** what fails, with the evidence.
3. **Fix** it in a few clicks.
4. **Check** later that the fix worked.

A thing that does not serve one of these four steps is "extra": it is hidden, moved behind a "details" link, or dropped.

## Part 1: what a user meets today (2026-12-04)

Mark: **loop** = needed for the loop, **extra** = adds mental load without helping the loop, **broken** = named somewhere but does not work.

### Install and setup

| What | Mark | Note |
| --- | --- | --- |
| `npm install -g` of three packages (gcontext, context-health, show-context) | extra | One install should be enough. |
| context-health needs Node 24, show-context Node 22, gcontext Node 22 and uv | extra | One requirement list. |
| Handbook `gcontext setup` wizard (5 steps, pasted from gcontext.ai/setup) | loop (handbook) | Needed to make a handbook. |
| Hooks in `~/.claude/settings.json`, LaunchAgent, `/gcontext`, `/gcontext-show`, Codex skill | loop (handbook) | |
| Older `gcontext init`, `load --on`, `connect`, the plugin, the seed skill | extra | Three older setup paths still in docs and code. |
| Status line: none from setup; old `--status-line` shows handbook reads; my own `gcontext-statusline.py` | broken | No pluggable health hint, no link, hides the score on a small sample. |

### Health (context-health CLI)

| What | Mark | Note |
| --- | --- | --- |
| `context-health [folder]`: the report, with a y/N before model calls | loop | |
| `--old-path`, `--sessions` | loop | Needed when a project moved, and to choose the sample. |
| `--config`, `--ignore`, `--intents-model`, `--claude-settings-home`, `--out`, `--cache`, `--verbose`, `--no-save`, `--read-only`, `--estimate` | extra | For tests and the dashboard, not for a user. |
| `context-health fix` (interactive Claude) and `fix --headless` / `fix --apply` (draft, then apply) | loop | The fix step. |
| `context-health ui` | loop | Opens the view. |
| `context-health bench ...` (12 actions) | extra | The view drives them; a user never types them. |
| Analyze when a Claude Code session ends (switch) | loop | The only way the "check" step gets new sessions without the user doing anything. |

### The health view (the Dashboard iframe and report.html)

| What | Mark | Note |
| --- | --- | --- |
| Score with Good/Mixed/Poor | loop | |
| Score hidden as "Early findings", "Awaiting evidence", "Not scored yet", "Estimate" | broken | Breaks the rule "a small sample never hides the score". |
| "How this is scored" with the arithmetic | extra | Behind a link. |
| "What is wrong" groups: needed but not found, far, broken links, rules missing from files, start files never used | loop | But only about finding files. |
| Rules that agents broke | missing | The data is half there (`had` needs, `agent-error` corrections) and never shown. |
| Rules that work | missing | |
| Stale pointers (a link or question to a file that is no longer the source) | missing | Only links to missing files are found. |
| Per finding: sessions with the message, "Open in show-context" | loop | The evidence. |
| "Preview this fix" draft, review diff, apply selected files | loop | |
| "Copy the fix prompt", "Copy improvement prompt", "Fix in terminal" | loop, but three of them | One "Copy prompt for my agent" is enough. |
| "After the fix" section (only the last fix, only file reach) | loop, too weak | Does not say if the problem came back. |
| Update report dialog: Refresh locally, Review analysis, Analyze session evidence, Open current report, Inspect requests | extra | One "Check new sessions" button is enough. |
| Settings: session limit, old folders, auto analysis | loop | |
| Settings: model choice, exclude personal instructions or skills | extra | |
| Activity dialog, job list, Inspect requests | extra | Behind "details". |
| Context map tab: explorer, zoom, map key, distance groups, largest files | extra | Interesting, not needed to fix. |
| History tab: score chart, moves, sessions by week, reports list | extra | Only "did my fix hold" matters, which goes in the main view. |
| Map versions: save version, update saved files, version select, refactor context, review struggles wizard | extra | A second way to edit the context, beside the fix. |
| Benchmarks: add question (phrase or file), run, grade by expected file | loop | The way to test a change before new sessions arrive. |
| Benchmarks: generate from project (Opus), generate from intents, import trials, copy prompt to pick questions, compare versions | extra | Keep one: "Suggest questions from sessions". |
| The React Dashboard in `viewer/src/dashboard*.tsx` | broken | Not mounted. Dead code. |

### Show context

| What | Mark | Note |
| --- | --- | --- |
| The page of one session: conversation, reads, sizes, "Where did this come from?" | loop | The evidence behind a finding. |
| `/show-context line on/off/file` and its line text | extra | Replaced by the health hint. |
| `--static`, `--json`, `--last-turn`, `--serve`, many env variables | extra | Internal. |

### Handbook gcontext

| What | Mark | Note |
| --- | --- | --- |
| Automatic capture at session end, accepted by itself, with undo | loop (handbook) | |
| "Added since your last session" at session start | loop (handbook) | |
| Handbook page: changes list with undo, find and change | loop (handbook) | |
| Rules page (purpose, keep, drop, writing) | loop (handbook) | |
| Review pane: marks, review loop, guided queue, proposal diff, call inspector, keys | extra | With `review: false`, nobody needs it by default. |
| Agents tab, add agent, test connection, switches | extra | Local users have one agent. |
| Displays (6 built in, paste React code), folder visuals, branches settings | extra | |
| Fact index button and its panel | extra | It should just run. |
| `gcontext log`, `undo`, `on`, `off`, `doctor`, `uninstall` | loop (handbook) | |
| `reset`, `restore`, `serve`, `capture`, `build`, `seed-input`, `remember`, `load`, `connect` | extra | |
| `init`, `list`, `preanalyse`, `accept`, `reject`, `remove` | broken | Named in docs, no such command. |
| Dreaming | missing | |

## Part 2: the proposed workflow

### Basic gcontext

1. **Install once.** One install and one setup step, done by the user's agent from a pasted sentence. It turns on the check after each session and adds the hint to the status line. The user never learns a command name.
2. **Work as usual.** The status line shows the hint: `context 62 · 2 failing · 8 sessions`.
3. **Open the view.** Click the link, or type `/gcontext`. The view has three lists: **Failing**, **Working**, **Fixed, watching**.
4. **Fix.** Each failing item shows what fails, the evidence from the sessions, and a proposed fix. Click **Apply fix** (gcontext edits the files and shows the diff first), or **Copy prompt for my agent**, or **Not a problem**.
5. **Check.** The fixed item moves to **Fixed, watching**. After each later session it says "held in N sessions" or "came back in session X". If you do not want to wait for sessions, run its benchmark question.

### Handbook gcontext

Steps 1 to 5 of basic, plus:

- The setup step also makes the handbook.
- Sessions add to the handbook by themselves. The view shows a short "Added since your last session" list with undo.
- Dreaming runs in the background. Its changes appear in the same list, and the view checks them like a fix.
