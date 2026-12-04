# Log of the goal "clear app"

The goal is in [goal-clear-app.md](goal-clear-app.md). This file says what is done, what is next, and the decisions taken, so a new session can continue.

## Steps

1. [x] This log and the plan.
2. [x] Screen data: questions (now, before the fixes, suggestions from sessions), the map (now and before, with distance), the header (trend, counts, next action), the effect of each fix on the questions. health/src/screen.mjs.
3. [x] Actions: add a question (words or a file), run the questions on the map before the fixes and on the current files with one button. health/src/screen.mjs, viewer/server/screen.ts.
4. [x] The new screen: header, map, failing, watching, questions, working, details. viewer/src/simple.tsx and simple.css, with the frontend-design skill.
5. [ ] Faithmap: add questions from its sessions, one question run, and check every part of the screen with the real data.
6. [ ] Docs: workflow.md, next.md, the README if a line became untrue.
7. [ ] Final check: typecheck, a fresh viewer, one review and its fixes.

## Decisions

- 2026-12-04: "Before your fixes" is the newest saved map made before the first applied fix. With no fix applied, the screen shows only the result now. The questions run on both maps, so the two numbers measure the same questions.
- A question from the sessions is free: it comes from the report (what each session needed, and whether the agent had to search for it). Its expected answer is the file that the session needed. Question generation with a model stays under Details.
- The map counts distance the same way for the map before and the map now: from the start files, one step per link, no step for an @ import. So a change in distance comes from the files, not from the method.
