# Proofs of the viewer

Run the proof of each part that you changed. No proof makes a model call.

| You change | Run |
| --- | --- |
| The local Dashboard handoff, project scores, and the existing dashboard data and action checks | `e2e:dashboard`. A stand-in answers for the context-health command |
| The Context map and History pages of a project (`viewer/server/health-context.ts`, `viewer/src/context-pages.tsx`) | `e2e:context-pages` |
| The page of one session (`viewer/server/session-data.ts`, `viewer/src/session-page.tsx`) | `e2e:session-page` |
| The project screen (`viewer/src/screen/`, `viewer/server/screen.ts`, `health/src/screen*.mjs`): open the screen, open an intent, write a fix, compare two versions, run one test, test on version A and on version B then compare them and use B | `e2e:project-screen`. The fake claude of `health/test/` answers the analysis. After the seven sections, the parts of `tests/e2e/project-screen-parts/` run in a fixed order; `-- --only=<part>` runs one part with no artifact. The [proof artifact](../../../../tests/e2e/artifacts/project-screen.md) records the grade, verified point lines, primary action and calls. The score proof records the part totals, overlapping fix estimates and measured change after writing a link and checking again. The owner flow checks the old file result, a new information run, a saved source update and Undo, a conflict choice, the draft diff and its rerun against the same parent. The fake answers a JSON task from `<answers>/<task>.json` when that file is there |
| The shell around the pages of a project: the top bar with Projects and the fade of its tabs, the list of projects, Review of a local handbook (its filter, its line, the days, the fold of repeated sessions), the line of the dock where the person decides, the card Sessions on this Mac, the one form of dates, and the words file (`viewer/src/home.tsx`, `viewer/src/inspection-workspace.tsx`, `viewer/src/project-screen.tsx`, `viewer/src/session-inspection.tsx`, `viewer/src/connection-page.tsx`) | `e2e:shell-pages`. No server, no model call |
| What the Dashboard reads and decides on the server: which changes fit, the sessions newer than the report, the fold of tool calls, the wait of the session-end hook (`viewer/server/health.ts`, `viewer/src/command-tags.ts`, `src/local/health-tool.ts`) | `e2e:health-data` |
| The speed of the viewer, the row cache | `e2e:speed` |
| The local Sessions list, state words and live updates | `e2e:sessions`. [The proof output](../../../../tests/e2e/artifacts/sessions.md) lists the rows at each stage. |
| The displays of the Handbook page | `e2e:displays` |
| Folder visuals | `e2e:visuals` |
| The steps of a session in the viewer | `viewer-inspection.ts` ([run it with node](other.md)) |
