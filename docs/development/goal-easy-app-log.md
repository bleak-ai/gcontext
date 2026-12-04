# Log of the goal "easy app"

The goal is in [goal-easy-app.md](goal-easy-app.md). This file says what is done, what is next, and the decisions taken, so a new session can continue.

## Steps

1. [x] Status line hint: health/bin/line.mjs, called by ~/.claude/gcontext-statusline.py.
2. [ ] Rule check: health/src/rule-check.mjs and `context-health rules`. Run once on Faithmap (Sonnet, last 10 sessions).
3. [ ] Stale pointer check: health/src/stale-pointers.mjs (code and git).
4. [ ] The project screen data: health/src/screen.mjs and `context-health screen <folder>` (JSON): header, Failing, Working, Fixed watching.
5. [ ] The viewer: projects screen and project screen read that JSON. Old tabs go under Details.
6. [ ] Apply fix, Copy prompt, Not a problem. Applied fixes are saved and watched (held or came back).
7. [ ] Check new sessions button and the automatic check after each session run the new checks too.
8. [ ] The status line link and `/gcontext` open the project screen of the viewer.
9. [ ] Setup for a new user, README, docs/product/workflow.md part 1 says where each item went.
10. [ ] Final check: viewer starts, typecheck passes, Faithmap shows the 3 cases. One review at the end.

## Decisions

- 2026-12-04: the new checks live in health/ (plain .mjs, as the rest of health). The viewer reads one JSON object for the project screen, built by health/src/screen.mjs, so the CLI and the viewer show the same thing.
