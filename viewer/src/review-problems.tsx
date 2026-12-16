// The Problems tab of Review (phase 3 of the plain redesign, handbook/viewer/pages/sessions/parts.md): the saved problems
// of one session, next to its proposal. The data is the read only action review-problems (viewer/server/session-problems.ts):
// one read for the whole list, with no model call. The cards are the shared parts of problems/parts.tsx, and Apply change
// and Not a problem call the same actions as the Problems page (screen-problem-apply, screen-dismiss). Capture and the
// check stay two processes: a session that the check has not read yet says "Not checked yet." with a link to Home, where
// the check is.
import { createContext, useContext, type ReactNode } from "react";
import type { ReviewProblems } from "../server/session-problems.ts";
import type { ProblemRow } from "./screen/types.ts";
import { routeHash } from "./common.tsx";
import { workspace } from "./workspace.tsx";
import { problemActed } from "./app-shell.tsx";
import { ProblemActions, ProblemDiff, StatusBadge, costText, fileOf, kindName } from "./problems/parts.tsx";
import { plural } from "./page-kit.tsx";

// data: the answer of review-problems, null while it reads or when it failed (error). reload: read it again.
export type ReviewProblemsState = { data: ReviewProblems | null; error: string | null; reload: () => void };
export const ReviewProblemsContext = createContext<ReviewProblemsState | null>(null);
export const useReviewProblems = () => useContext(ReviewProblemsContext);

// The problems of one session row (RecordItem.name), and whether the check has read that session. null: no saved check
// of the project is known here (gcontext serve, a handbook with no project, or the read failed).
export function problemsOf(state: ReviewProblemsState | null, session: string | null | undefined): { checked: boolean; rows: ProblemRow[] } | null {
  if (!state?.data || !session) return null;
  const ids = state.data.sessions[session] ?? [];
  const rows = state.data.problems.filter(row => ids.includes(row.id)).sort((a, b) => b.points - a.points);
  return { checked: state.data.checked.includes(session) || rows.length > 0, rows };
}
// The part of the line of a row in the list: " · 2 problems". No part for a session with no check or with no problem.
export function problemsNote(state: ReviewProblemsState | null, session: string): string | null {
  const found = problemsOf(state, session);
  const open = found?.rows.filter(row => row.status === "open").length ?? 0;
  return found?.checked && open ? plural(open, "problem", "problems") : null;
}
// The count on the tab: the open problems of the session, null when the check has not read it.
export const problemsCount = (state: ReviewProblemsState | null, session: string | null | undefined) => {
  const found = problemsOf(state, session);
  return found?.checked ? found.rows.filter(row => row.status === "open").length : null;
};

// The tab itself. session: the row name of the session that the page shows, null for a capture with no row.
export function ReviewProblemsTab({ session }: { session: string | null | undefined }) {
  const state = useReviewProblems();
  const found = problemsOf(state, session);
  const project = state?.data?.project ?? null;
  const home = project ? routeHash({ screen: "project", key: project }) : null;
  let body: ReactNode;
  if (state?.error) body = <p className="rv-lead" role="alert" data-review-problems="error">{state.error}</p>;
  else if (!state?.data) body = <p className="rv-lead" data-review-problems="loading">Reading the saved checks.</p>;
  else if (state.data.problemError) body = <p className="rv-lead" role="alert" data-review-problems="error">{state.data.problemError}</p>;
  else if (!found?.checked) body = <p className="rv-lead" data-review-problems="unchecked">Not checked yet.{home && <> <a href={home} data-review-check="">Check the sessions on Home</a></>}</p>;
  else if (!found.rows.length) body = <p className="rv-lead" data-review-problems="none">No problems in this session.</p>;
  else body = <>
    <p className="rv-lead" data-review-problems="list">Places in this session where the handbook did not help the agent.</p>
    {found.rows.map(row => <ProblemCard key={row.id} row={row} project={project!} reload={state.reload} />)}
  </>;
  return <div className="ps-tokens ps rv-problems" data-review-problems-tab="">{body}</div>;
}

// One problem: the kind and what it costs, the title, why, the change, and the actions of the Problems page with no Edit
// (Edit, Ask the AI to rewrite it and Send as a proposal stay on the Problems page, behind "Open in Problems").
function ProblemCard({ row, project, reload }: { row: ProblemRow; project: string; reload: () => void }) {
  const act = async (action: string, body: Record<string, unknown> = {}) => { const answer = await workspace(action, { project, ...body }); problemActed(project, action, body); reload(); return answer; };
  const file = fileOf(row);
  return <article className="rv-card" data-review-problem={row.id}>
    <p className="rv-card-top"><span>{kindName(row.kind)}</span>{row.status !== "open" && <StatusBadge row={row} />}<span className="rv-cost" data-cost="">{costText(row.points)}</span></p>
    <h3>{row.title}</h3>
    <p className="rv-why">{row.why}.</p>
    {row.fix && row.status !== "dismissed" ? <ProblemDiff fix={row.fix} value={row.status === "waiting" && row.applied?.after ? row.applied.after : row.fix.new} />
      : file && <p className="rv-file">{file}</p>}
    <ProblemActions row={row} act={act} />
    <a className="rv-open" href={routeHash({ screen: "project", key: project, tab: "problems", open: row.id })} data-review-open={row.id}>Open in Problems</a>
  </article>;
}
