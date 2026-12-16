# Code and proofs of the viewer

| Page or part | Code | Proof |
| --- | --- | --- |
| The shell of a local project: the sidebar, the path bar, the drawer under 1024 px | `viewer/src/app-shell.tsx`, `viewer/src/app-shell.css`, the tokens in `viewer/src/tokens.css` | `e2e:shell-pages`, `e2e:dashboard` (the sidebar) |
| Frame, home, the list of sessions, the top bar of `gcontext serve` | `viewer/src/inspection-workspace.tsx` | `e2e:automatic`, `e2e:speed` |
| The pieces that the pages of a project share (buttons, lists, the panel, the error, the copy line, numbers and dates, Badge, Segmented, Metric, the table, SidePane) | `viewer/src/page-kit.tsx`, the `page-*` rules of `viewer/src/inspection.css` and the `kit-*` rules of `viewer/src/app-shell.css` ([design/code.md](../design/code.md)) | `e2e:dashboard`, `e2e:context-pages`, `e2e:session-page` |
| Dashboard launch and project scores | `viewer/src/app.tsx`, `viewer/server/route.ts`, `src/local/health-tool.ts`, `viewer/src/project-health.tsx` | `e2e:dashboard` |
| Home (the numbers, How it is computed, Needs your attention, Checks, Problems that cost the most, Activity) | `viewer/src/project-home.tsx`, `viewer/src/project-home.css`, inside the project screen (`useScreen`) | `e2e:project-screen` (part `problems-view`, and the check states of section 1), `e2e:view` (the Activity link to a handbook change) |
| Problems: the table with its filter, the side panel of a row, Edit | `viewer/src/problems/`: `table.tsx` (the page), `panel.tsx` (the panel, the proof, Edit), `parts.tsx` (the parts that take a row and `act` and never call `useScreen`, for Home and the Problems tab of Review: `kindName`, `costText`, `StatusBadge`, `ProblemDiff`, `ProblemActions`), `problems.css` | `e2e:project-screen` (parts `problems-view`, `problems-fix`, `problems-rewrite`, `problems-confirm`) |
| The project screen: Relearning (the intents), Tests, Versions, Map, Sessions, the counts it tells the sidebar (`shellFacts`) | `viewer/src/screen/*` (the shell and `useScreen` in `index.tsx`, the shared parts in `kit.tsx`, one file per tab, the look in `screen.css`), mounted by `viewer/src/project-screen.tsx`; the data of `viewer/server/screen.ts` and `health/src/screen*.mjs` | `e2e:project-screen`, and the fixture `tests/e2e/fixtures/project-screen/screen.json` |
| The list of projects, with the handbooks that no project names | `viewer/src/simple.tsx` (`ProjectsScreen`, `listRows`), `viewer/src/simple.css`, the look of `viewer/src/screen/screen.css` | `e2e:shell-pages` |
| Context map, History | `viewer/src/context-pages.tsx`, `viewer/server/health-context.ts` | `e2e:context-pages` |
| Session | `viewer/src/session-page.tsx`, `viewer/server/session-data.ts` | `e2e:session-page` |
| Session and review page, keys, panes | `viewer/src/session-inspection.tsx`, `handbook-review.tsx`, `capture-page.tsx` (its `ProposalDecision`), the look in `viewer/src/review.css` | `tests/e2e/viewer-inspection.ts` |
| The Problems tab of Review and the problem count of each row | `viewer/src/review-problems.tsx` (the cards from `problems/parts.tsx`), the read only action `review-problems` of `viewer/server/session-problems.ts` | `e2e:shell-pages` |
| Marks, Why, rule change | `viewer/src/review-marks.tsx`, `review-loop.tsx` | `e2e:review-marks`, `tests/e2e/review-loop.ts` |
| Files: the tree, the file in the page with its marked paragraphs, about the file; the Map; all the changes | `viewer/src/files-page.tsx`, `files-page.css`, `HomeScreen`, `MapPage` and `ChangesPage` of `viewer/src/home.tsx`, `FileView` of `handbook-mode.tsx`, the notes of `markdown.tsx`; the reads `home`, `home-marks` (`viewer/server/home.ts`) and `home-about` (`viewer/server/files-about.ts`) | `e2e:public` (checks 133 to 155), `e2e:shell-pages` |
| The older Handbook page, Change, Changes | `viewer/src/handbook-mode.tsx`, `direct-changes.tsx` | `e2e:ask`, `e2e:edit` |
| Displays, visuals | `viewer/src/displays/`, `viewer/server/displays.ts`, `visuals.ts` | `e2e:displays`, `e2e:visuals` |
| Fact index panel | `viewer/src/fact-index.tsx` | `e2e:first-index` |
| Rules, How it works | `viewer/src/rules-page.tsx`, `how-it-works.tsx`, `how-it-works-steps.ts` | `tests/e2e/rules-format.ts` |
| Agents, Start a handbook, Start box | `viewer/src/connection-page.tsx`, `agent-card.tsx`, `client-steps.tsx`, `client-actions.tsx` | `e2e:connection`, `e2e:start` |
| Actions and jobs of the server | `viewer/server/route.ts`, `actions.ts` | `e2e:gate` |

Some files draw old screens that the app does not open now: the older project screen `simple-items.tsx`, `simple-questions.tsx`, `simple-map.tsx`, `simple-types.ts`, `RecordsSection` of `records.tsx`, `rules-tab.tsx`, `texts-page.tsx`, `guided-queue.tsx`, and the Why column of `review-loop.tsx` (`WhyColumn`). A change there does not show. The address keys keep old names: the Agents page is `mode=connection`.

`node --import tsx tests/e2e/viewer-look.ts` starts the viewer on sample data in a temporary folder, with the stub runner. It is for a person to look, not a proof. Which proof goes with which change is in [development/checks/](../../development/checks/index.md).
