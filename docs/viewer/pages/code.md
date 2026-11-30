# Code and proofs of the viewer

| Page or part | Code | Proof |
| --- | --- | --- |
| Frame, home, sidebar, top bar | `viewer/src/inspection-workspace.tsx` | `e2e:automatic`, `e2e:speed` |
| Session and review page, keys, panes | `viewer/src/session-inspection.tsx`, `handbook-review.tsx`, `capture-page.tsx` (its `ProposalDecision`) | `tests/e2e/viewer-inspection.ts` |
| Marks, Why, rule change | `viewer/src/review-marks.tsx`, `review-loop.tsx` | `e2e:review-marks`, `tests/e2e/review-loop.ts` |
| Handbook page, Change, Changes | `viewer/src/handbook-mode.tsx`, `direct-changes.tsx` | `e2e:ask`, `e2e:edit` |
| Displays, visuals | `viewer/src/displays/`, `viewer/server/displays.ts`, `visuals.ts` | `e2e:displays`, `e2e:visuals` |
| Fact index panel | `viewer/src/fact-index.tsx` | `e2e:first-index` |
| Rules, How it works | `viewer/src/rules-page.tsx`, `how-it-works.tsx`, `how-it-works-steps.ts` | `tests/e2e/rules-format.ts` |
| Agents, Start a handbook, Start box | `viewer/src/connection-page.tsx`, `agent-card.tsx`, `client-steps.tsx`, `client-actions.tsx` | `e2e:connection`, `e2e:start` |
| Actions and jobs of the server | `viewer/server/route.ts`, `actions.ts` | `e2e:gate` |

Some files draw old screens that the app does not open now: the list screens of `app.tsx`, `records.tsx`, `rules-tab.tsx`, `texts-page.tsx`, `guided-queue.tsx`, and the Why column of `review-loop.tsx` (`WhyColumn`). A change there does not show. The address keys keep old names: the Agents page is `mode=connection`.

`node --import tsx tests/e2e/viewer-look.ts` starts the viewer on sample data in a temporary folder, with the stub runner. It is for a person to look, not a proof. Which proof goes with which change is in [development/checks/](../../development/checks/index.md).
