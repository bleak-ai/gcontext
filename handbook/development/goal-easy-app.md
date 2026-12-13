Make gcontext an easy application: one clear screen per project that shows the health of the context, what fails, how to fix it in a few clicks, and later whether the fix worked. Today a new user opens the app, sees many tabs and many options, and does not know what to do. When this goal is done, a new user knows what to do on every screen without reading anything else.

## Where things are

- One repo: bleak-ai/gcontext, branch `one-repo`, folder ~/Documents/bleak-dev/gcontext-dashboard. The handbook product is at the root (src/, viewer/). health/ is the old context-health (score, reports, benchmarks, fixes, its own page in health/src/ui/page/). show-context/ shows one session and what it read. agent-trace stays an outside dependency (~/Documents/tools/agent-trace).
- The viewer runs with vite at 127.0.0.1:4543 (`viewer/`, started from `viewer/` with `../node_modules/.bin/vite --host 127.0.0.1 --port 4543 --strictPort`). Its Dashboard tab today is an iframe of health's own page. The React files viewer/src/dashboard*.tsx are not mounted (dead code).
- The approved product docs are the source of truth. Read them first: handbook/product/editions.md (the two editions and the shared rules) and handbook/product/workflow.md (part 1: every command, page, button and option today, marked loop, extra or broken; part 2: the workflow of each edition).
- Already built: health/bin/line.mjs, the status line hint ("context 67 · 5 problems · early, 4 sessions · view and fix" with a link). ~/.claude/gcontext-statusline.py calls it.
- Test project: Faithmap, ~/Documents/projects/faithmap. Its reports are in health/out/faithmap-80e5df/.

## The application to build

One app: the gcontext viewer. The status line link and `/gcontext` open the same screen. The user never needs a command name.

1. **Projects screen.** One row per project: score, "N to fix", sample ("early, 4 sessions"). Click a row to open its project screen. Nothing else.
2. **Project screen**, one page, top to bottom:
   - Header: the score, always shown (a small sample never hides it; it says "early, N sessions" and why in one sentence), the tokens the checks used (never a price), the time of the last check, and one button "Check new sessions".
   - **Failing**: the problems, worst first. Each item says in one sentence what fails, shows the evidence (sessions, the exact command or quote, a link that opens the session in show-context), and a proposed fix as a diff. Buttons: "Apply fix" (shows the diff, then writes the files), "Copy prompt for my agent", "Not a problem".
   - **Working**: rules and links that agents use well, marked "keep as is", with the evidence.
   - **Fixed, watching**: every applied fix, with "held in N sessions since <date>" or "came back in session <id>".
   - Folded at the end: "Questions" (benchmark questions: add by hand, suggest from sessions, run, graded by expected file) and "Details" (everything else that is kept: context map, history, requests, settings).
3. **Handbook edition only:** one more folded section "Your handbook": what was added since the last session with undo, and the rules page. Review, Agents, Displays, Folder visuals and the fact index button go under Details or are hidden.
4. Every item marked "extra" in handbook/product/workflow.md is hidden or moved under Details. Every item marked "broken" is fixed or removed from docs and help. Hide, do not delete code, unless it is dead (not mounted, not called).

## The checks that must exist

- **Rule check** (new): after each session, find the rules the agent had loaded (global and project CLAUDE.md, AGENTS.md, handbook index files) and judge each one as obeyed, broken or not relevant, with the evidence (tool calls, quotes). One model call per session at most, tokens recorded. Broken rules go to Failing with a fix (say it closer and more exactly, or a hook that blocks it). Rules obeyed in several sessions and never broken go to Working. The report already keeps half of this data (`had` needs, `agent-error` corrections in health/src/needs.mjs and intents.mjs); reuse it where it helps.
- **Stale pointer check** (new, by code and git): a link, an index line or a benchmark question that points to a file that was moved, renamed, marked old ("no prompt and no code reads it"), or that sessions open and then leave for another file for the same need.
- **After the fix** (rebuild): each applied fix is saved with its finding. Each later session is checked for the same problem, and the item shows "held" or "came back".
- **Automatic check after each session**: on by default, using the existing SessionEnd path. The project screen shows the tokens it used.
- The score keeps measuring performance (how well agents find and use context). Rules do not get a separate count. Do not redesign the score formula.

## The Faithmap cases the app must find on its own

1. Broken rule: in session fc9a7c53 the agent ran "python3 -" about 25 times. ~/.claude/CLAUDE.md says to use uv run, never python. The rule was loaded. Must appear under Failing with this evidence and a fix.
2. Stale pointer: handbook/product/belief-codebook.md moved to handbook/references/ on 2026-12-04 and no prompt reads it; the model now gets the belief definition from src/faithmap/pipeline/prompts/extract.md. The old index line "Change the shared definition of a belief" was removed in commit 10b3c2d, and the benchmark question "what is the purpose of faith map" was last answered (2026-12-03) through that old link. Must appear under Failing with a fix (rerun or repoint the question).
3. Working rule: "The user runs the experiments and tests" (handbook/index.md, near line 18) was obeyed in sessions f21f05d1, fc9a7c53 and one before. Must appear under Working.

## Setup for a new user

One install and one pasted sentence to the user's agent. Setup turns on the check after each session, adds the hint to the status line (or prints the one line to add for status lines it cannot edit), and installs `/gcontext`. Basic edition: no handbook. Handbook edition: the existing setup wizard. The README shows only this.

## How to work

- Keep a checklist in handbook/development/goal-easy-app-log.md: the steps, what is done, what is next, decisions taken. Update it after each step, so a new session can continue from it.
- Work in small steps. After each step, check it runs on Faithmap with a quick non-browser check (the server answers, the JSON of the project screen holds the expected items, the typecheck passes), then commit on branch `one-repo` with a short message. Never push.
- Judge every screen and every word by one question: does a new user know what to do here? Plain words, one action per item, no jargon (explain a term the first time).
- Speed beats polish. Do not write tests, do not build E2E proofs or artifacts, do not run review passes or reviewer subagents. This overrides the global testing rules.
- Do not use Codex. Claude does all the work; use Claude subagents only when a task needs a worker.
- Real model calls: only the rule check on Faithmap, on its last 10 sessions, with Sonnet, and only when the check changed since the last run. Report the tokens used. No benchmark runs, no Opus, no question generation runs.
- Do not delete files or folders (no rm). Hide or move instead. Dead code may be emptied from imports but the files stay unless git removes them in a commit.
- Do not touch the old repos in ~/Documents/tools/ or ~/Documents/bleak-dev/gcontext-framework.
- Write in plain English, no en or em dashes.

## Done when

- The viewer has one projects screen and one project screen as described. No other top-level tab is visible in the basic edition; the handbook edition has one more folded section.
- The status line link and `/gcontext` open that project screen.
- On Faithmap, the project screen shows on its own: case 1 and case 2 under Failing, each with evidence and a fix that "Apply fix" can write; case 3 under Working.
- After a fix is applied, "Fixed, watching" shows it, and a later session (or a rerun of the check on the existing sessions after the fix date) updates it to "held" or "came back".
- The header shows the score with the sample note and the tokens the checks used, never a price.
- handbook/product/workflow.md part 1 is updated: every item says where it went (kept, under Details, hidden, removed). The README shows only the new setup and the new screen.
- The log file lists every step as done, and the last commit on `one-repo` runs: the viewer starts and the typecheck passes.
