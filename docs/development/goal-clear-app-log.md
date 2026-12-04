# Log of the goal "clear app"

The goal is in [goal-clear-app.md](goal-clear-app.md). This file says what is done, what is next, and the decisions taken, so a new session can continue.

## Steps

1. [x] This log and the plan.
2. [x] Screen data: questions (now, before the fixes, suggestions from sessions), the map (now and before, with distance), the header (trend, counts, next action), the effect of each fix on the questions. health/src/screen.mjs.
3. [x] Actions: add a question (words or a file), run the questions on the map before the fixes and on the current files with one button. health/src/screen.mjs, viewer/server/screen.ts.
4. [x] The new screen: header, map, failing, watching, questions, working, details. viewer/src/simple.tsx and simple.css, with the frontend-design skill.
5. [x] Faithmap: add questions from its sessions, one question run, and check every part of the screen with the real data.
6. [x] Docs: workflow.md, next.md, the README if a line became untrue.
7. [x] Final check: typecheck, a fresh viewer, one review and its fixes.

## Decisions

- 2026-12-04: "Before your fixes" is the newest saved map made before the first applied fix. With no fix applied, the screen shows only the result now. The questions run on both maps, so the two numbers measure the same questions.
- A question from the sessions is free: it comes from the report (what each session needed, and whether the agent had to search for it). Its expected answer is the file that the session needed. Question generation with a model stays under Details.
- The map counts distance the same way for the map before and the map now: from the start files, one step per link, no step for an @ import. So a change in distance comes from the files, not from the method.
- A question run also adds its tokens (read from the recorded traces of the run) to tokens.jsonl, so the header counts them with the checks.

- The review at the end found seven problems, all fixed: a run could answer more than the confirmation showed (the run now gets the confirmed count and refuses when it changed); the trend and the effect of a fix compared different sets of questions (they now count only the questions answered on both maps); two files with the same heading gave one question that could not be added twice; two saved maps made in one minute got the same name; the first screen of a new project had no map; a store that could not be read asked to add questions; and a suggestion said "no link led to it" for a file that a link does reach.

## Faithmap results (2026-12-04)

- The six questions suggested from the sessions were added with the "Add all" button (one click added three, because the test browser closed early; a second click added the other three). Faithmap has 8 questions: 2 by hand from before, 6 from sessions.
- One question run, from the Run button and its confirmation: 14 answers with Sonnet, 7 on the map "Original map" (3 Dec, before the first applied fix) and 7 on "Current files 2026-12-04 12:37". 36 model calls, 114,785 tokens.
- Result: 4 of 8 found now, against 3 of 8 before the fixes. "Which file explains the backend?" moved from missed to found (found by following links now). Belief generation, belief extraction and the setup report were found both times, but by searching. README.md, product decisions and the two hand questions were missed both times.
- The header says "Mixed context, getting better: 4 of 8 questions found, against 3 of 8 before your fixes", with score 67, 9 failing, 5 working, 1 watching, 6 sessions checked, 611k tokens, and the next step "Fix the worst problem".
- The map shows 23 files in five lanes, a numbered pin on the files of each of the 9 failing items, ~/.claude/CLAUDE.md as outside the project, and two moved files as "not a context file now". The before view shows the Original map: the files that moved later are struck through in their old lanes.
- The watched fix (case 2 of the easy app goal) shows "Questions: 3 of 8 found before this fix, 4 of 8 after."
- A copy of the question store from before the run is in the session scratch folder (versions.backup.sqlite). Nothing in the Faithmap project changed.
- On this Mac, the Vite dev viewer cannot load the Geist font files (403), because node_modules of this checkout points to the gcontext checkout, outside the folder Vite serves. The page falls back to the system sans. This is the dev setup only.

## Checks of the final state

- `npm run check` passes with 0 errors on the final commit.
- A fresh viewer started from the final commit on port 4599, served the project screen of Faithmap, and showed the header ("Mixed context, getting better: 4 of 8 questions found, against 3 of 8 before your fixes"), the map with the pins and the before view, and the watched fix with "Questions: 3 of 8 found before this fix, 4 of 8 after."
- `screen` on a new project with an empty data folder shows its map on the first call. `questions-run` with a count other than the confirmed one stops before any model call.
