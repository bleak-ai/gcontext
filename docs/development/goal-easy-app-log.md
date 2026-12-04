# Log of the goal "easy app"

The goal is in [goal-easy-app.md](goal-easy-app.md). This file says what is done, what is next, and the decisions taken, so a new session can continue.

## Steps

1. [x] Status line hint: health/bin/line.mjs, called by ~/.claude/gcontext-statusline.py. The link goes through the door (127.0.0.1:47800/p/<key>) to the project screen.
2. [x] Rule check: health/src/rule-check.mjs and `context-health rules`. Run on Faithmap (Sonnet, last 10 sessions, 6 of them had two messages or more).
3. [x] Stale pointer check: health/src/stale-pointers.mjs (code and git).
4. [x] The project screen data: health/src/screen.mjs and `context-health screen <folder>` (JSON): header, Failing, Working, Fixed watching.
5. [x] The viewer: viewer/src/simple.tsx (projects screen and project screen), viewer/server/screen.ts. Old views are under Details.
6. [x] Apply fix, Copy prompt, Not a problem. Applied fixes are saved in screen-state.json and watched (held, came back, waiting).
7. [x] Check new sessions (`context-health check`) and the check after each session (on by default, src/local/health-tool.ts) run the report and the rule check.
8. [x] The status line link, the door and `/gcontext` (`gcontext captures`) open the project screen.
9. [x] `gcontext setup --basic`, README, docs/product/workflow.md part 1 with a Now column.
10. [x] Final check: typecheck passes, the viewer starts through the door, Faithmap shows its items. One review at the end.

## Decisions

- 2026-12-04: the new checks live in health/ (plain .mjs, as the rest of health). The viewer reads one JSON object for the project screen, built by health/src/screen.mjs, so the CLI and the viewer show the same thing.
- A rule counts for a session only when its text is in the session file (the rule was in the context: CLAUDE.md, a hook that injects the handbook index, a read). This drops verdicts on rules written after the session.
- The rule check sends every user and agent line of the session, and cuts tool calls first. It asks a verdict for every loaded rule line (obeyed, broken or none).
- The rule check judges a step by the reason a rule gives ("because ...", "Reason: ..."), not only by its words.
- A rule goes to Working when the two newest sessions that show it obeyed it, also after an older break. A rule broken in a recent session goes to Failing.
- Two rule lines broken by the same steps are one item.
- A stale question counts only when its answer is on the newest saved map. "Apply fix" saves the current files as a new map, so the question waits for a new run ("rerun").
- The global `gcontext` command is this checkout: ~/.nvm/versions/node/v24.18.0/lib/node_modules/@bleak-ai/gcontext links here. The old install is in ~/.nvm/versions/node/v24.18.0/lib/gcontext-0.2.0-installed. The helper (door and worker) was restarted.

## Faithmap results (2026-12-04)

- Case 1 (python3 against the uv rule): found. Failing, ~/.claude/CLAUDE.md lines 6 and 7, session fc9a7c53, 30 times, with a fix that adds a sharper rule to AGENTS.md.
- Case 2 (stale codebook pointer): found. Failing, with the git move (10b3c2d), the "No prompt and no code reads it" line of handbook/references/index.md, the removed index link, and the question answered on 2026-12-03 on the old map. Apply fix saves a new map.
- Case 3 ("The user runs the experiments and tests"): found under Working, obeyed in fc9a7c53 and 5c0f7adc, never broken. Runs 1 to 4 judged it differently each time (broken in fc9a7c53 for the fake-provider checks of the agent). Run 5 added one general instruction: judge a step by the reason the rule gives (a check that only proves the code runs gives no results for the user to judge). Working also holds four other rules.
- The rule checks used 495,843 tokens over five runs (the check changed between runs). Model calls stopped there.
- Apply fix and Fixed, watching were tested on a copy of Faithmap in the scratch folder, with a separate data folder, so the real files did not change. Held and came back were tested with two made-up later sessions in that copy.

## Checks of the final state

- Apply fix of case 2 ran on the real Faithmap data (2026-12-04): it saved a new map, case 2 left Failing, and Fixed, watching showed it as waiting for a run of the question. No project file changed. The benchmark store and the screen state were then put back from a copy, so case 2 is under Failing again for the owner to apply.
- Both screens were rendered on the server with the real Faithmap data: the project screen has no tabs; the basic edition has Failing, Working, Fixed watching, Questions and Details; the handbook edition adds Your handbook. Cases 1 to 3 are in their sections.
- A fresh viewer started from the final commit on port 4599 and served the pages and the screen data.

- The owner chose to apply case 2 for real and run its question (2026-12-04): Apply fix saved the map "Current files 2026-12-04 12:37", the question ran once with Sonnet (answer graded incorrect: it did not say "group beliefs"), and Fixed, watching shows "Held: the question ran on the current files, with no old link". A first reading said "came back": the stale check matched links by file name, so the link from handbook/references/index.md to the new place counted. It now compares the full path of each link. On the store from before the fix, it still finds case 2.

## Still open (not part of "Done when")

- The npm package does not carry health/ and show-context/ yet.
- Dreaming.
- "Suggest questions from sessions" on the screen, and Run of questions from the screen (today from the Context map under Details).
- Single runs of the rule check give different verdicts for the same rule. A second opinion or a vote would make it steadier.
