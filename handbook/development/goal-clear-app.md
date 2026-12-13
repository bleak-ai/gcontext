Make the gcontext project screen something a user understands and trusts at first sight, and that clearly shows whether the context got better.

Context: repo ~/Documents/bleak-dev/gcontext-dashboard, branch `one-repo`. The project screen is viewer/src/simple.tsx with data from health/src/screen.mjs. The old context map and the old benchmark views still exist under Details (viewer/src/project-screen.tsx, health/src/ui/page/). Read handbook/product/editions.md, handbook/product/workflow.md and handbook/development/goal-easy-app-log.md first. Test project: ~/Documents/projects/faithmap.

What to build:

1. **Questions, redone around the loop.** Questions are how the user measures the context: a set of questions agents must be able to answer, run before and after a fix, giving one clear number ("8 of 10 found, was 5 of 10 before your fixes"). They come mostly from the user's own sessions (what agents needed and struggled to find), can be added by hand, use a file as the expected answer, and run from the screen with one button. Each fix shows its effect on them.
2. **The map, back on the main screen.** Show the context map (files, links, distance from the start) on the project screen, in a form that explains the findings: where each failing item sits on the map, and what the map looked like before the fixes compared with now.
3. **A header that tells the whole state at a glance:** score and its trend, the question result now vs before, failing / working / watching counts, sessions checked, last check, tokens used, and the one next action.
4. **A much better UI.** It should look and feel like a polished product, not a debug page: clear hierarchy, consistent spacing and type, good empty states, and every item understandable without reading docs. Use the frontend-design skill.

How to work: small steps, commit on `one-repo` after each, never push. Keep a log in handbook/development/goal-clear-app-log.md. No tests, no reviews until the end, then one review and fix what it finds. Ask before any model run beyond one question run on Faithmap. No Codex. Plain English, no en or em dashes. Hide or move, do not delete.

Done when: on Faithmap, the screen shows the question metric before and after fixes, the map with the failing items on it and a before/after view, and the new header; a fresh viewer starts and the typecheck passes; the log lists every step as done.
