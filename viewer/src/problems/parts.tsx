// The parts of one problem that Home, the Problems page and (later) Review share
// (handbook/viewer/design/choices/approved/plain-shell.md). They take the row, the project and act, and never call
// useScreen(), so a page outside the project screen can use them too. The data is data.problems
// (health/src/problems.mjs, viewer/src/screen/types.ts ProblemRow).
//
//   kindName, costText   the kind as text, and "Costs 9 points"
//   StatusBadge          Open, Fixed, waiting, Confirmed, Dismissed
//   ProblemDiff          the change: the file and its place, the line it replaces, the new line (editable in Edit)
//   ProblemActions       Apply change, Edit, Not a problem, and after them Undo or Put back, with the result line
import { useState, type ReactNode } from "react";
import { Badge } from "../page-kit.tsx";
import { day } from "../screen/kit.tsx";
import type { ProblemFilter } from "../common.tsx";
import type { ProblemKind, ProblemRow } from "../screen/types.ts";
import "./problems.css";

// Runs an action of viewer/server/screen.ts for the project of the row, then reads the data again. A failure throws.
export type Act = (action: string, body?: Record<string, unknown>) => Promise<unknown>;

// The four kinds, with the sentence of each (approved on 8 Dec 2026).
export const KINDS: Array<{ kind: ProblemKind; name: string; help: string }> = [
  { kind: "ignored", name: "Ignored", help: "Your notes say it. The agent did something else." },
  { kind: "out-of-date", name: "Out of date", help: "Your notes say it, but it is no longer true." },
  { kind: "you-explained", name: "You explained", help: "Your notes did not say it. You had to explain." },
  { kind: "not-found", name: "Not found", help: "Your notes say it. The agent searched the code instead." },
];
export const kindName = (kind: ProblemKind) => KINDS.find((item) => item.kind === kind)?.name ?? kind;

// 17.3 stays 17.3, 4.0 is 4.
export const num = (n: number) => String(Math.round(n * 10) / 10);
export const points = (n: number) => `${num(n)} ${num(n) === "1" ? "point" : "points"}`;
export const costText = (n: number) => `Costs ${points(n)}`;
export const failureText = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

// The status of a row, as the filter of the Problems page names it.
export const STATUS: Record<ProblemRow["status"], { name: string; tone: "warn" | "blue" | "ok" | "plain"; filter: Exclude<ProblemFilter, "all"> }> = {
  open: { name: "Open", tone: "warn", filter: "open" },
  waiting: { name: "Fixed, waiting", tone: "blue", filter: "waiting" },
  held: { name: "Confirmed", tone: "ok", filter: "held" },
  dismissed: { name: "Dismissed", tone: "plain", filter: "dismissed" },
};
export const StatusBadge = ({ row }: { row: ProblemRow }) =>
  <Badge tone={STATUS[row.status].tone} data-problem-status={row.status}>{STATUS[row.status].name}</Badge>;

// The handbook file of a row: where the need is written, else the file of its fix.
export const fileOf = (row: ProblemRow) => row.where.file ?? row.fix?.file ?? null;
// The sessions where it happened, each one once, in order.
export const sessionsOf = (row: ProblemRow) => [...new Set(row.happened.map((item) => item.session))];

export function placeOf(fix: NonNullable<ProblemRow["fix"]>): string {
  return fix.how === "append" ? `${fix.file} · end of the file` : fix.how === "after" ? `${fix.file} · after line ${fix.line}` : `${fix.file} · line ${fix.line}`;
}

// The change: the file and its place, Now (the line it replaces), and the new line. With onChange the new line is a box
// to type in: what it shows is exactly what gets written.
export function ProblemDiff({ fix, value, onChange, id }: { fix: NonNullable<ProblemRow["fix"]>; value: string; onChange?: (text: string) => void; id?: string }) {
  return <div className="pb-chg" data-how={fix.how}>
    <div className="pb-cf">{placeOf(fix)}</div>
    {fix.how === "replace" && fix.now != null && <div className="pb-cl del"><span className="pb-cw" aria-label="Now">-</span><span>{fix.now}</span></div>}
    <div className="pb-cl add"><span className="pb-cw" aria-label={fix.how === "replace" ? "New" : "Add"}>+</span>
      {onChange ? <textarea className="pb-ed" rows={2} value={value} data-new={id} aria-label="The new line. You can edit it."
        onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
        : <span data-final="">{value}</span>}
    </div>
  </div>;
}

// The actions of a row and the line of its result. onEdit opens Edit (the Problems page shows the editable change and the
// ways to rewrite it there); with no onEdit there is no Edit button.
export function ProblemActions({ row, act, onEdit, draftHref }: { row: ProblemRow; act: Act; onEdit?: () => void; draftHref?: (versionId: string) => string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setError(null); setBusy(true);
    try { await work(); } catch (failure) { setError(failureText(failure)); } finally { setBusy(false); }
  };
  const apply = () => run(() => act("screen-problem-apply", { id: row.id, new: row.fix!.new }));
  const dismiss = () => run(() => act("screen-dismiss", { id: row.id }));
  const putBack = () => run(() => act("screen-dismiss", { id: row.id, undo: true }));
  const undo = () => run(() => act("screen-problem-undo", { id: row.id }));
  const where = row.applied?.file ? `${row.applied.file}${row.applied.line ? ` · line ${row.applied.line}` : ""}` : "The file";
  const canFix = row.status === "open" && !!row.fix && !row.proposed;
  let result: ReactNode = null;
  if (row.status === "waiting") result = <>
    <p className="pb-strip" data-strip="applied"><b>Applied{row.applied?.at ? ` on ${day(row.applied.at)}` : ""}.</b> {where} changed, and saved as a new version.{" "}
      {row.applied?.after != null && <button type="button" className="pb-lnk" data-undo={row.id} disabled={busy} onClick={() => void undo()}>Undo</button>}</p>
    <p className="pb-note">It gives back {points(row.pending ?? row.points)} when a later session uses the file without the same problem.</p>
    {row.outsideWindow && <p className="pb-note">The original problem is outside the current score window. This fix stays here until a later session checks the fixed line.</p>}
  </>;
  else if (row.status === "held") result = <p className="pb-strip" data-strip="held"><b>Confirmed{row.held?.at ? ` on ${day(row.held.at)}` : ""}.</b> A later session met the fix, and the problem did not happen again. It gave back {points(row.points)}.</p>;
  else if (row.status === "dismissed") result = <p className="pb-strip" data-strip="dismissed"><b>Not a problem.</b> It no longer counts on the score.{" "}
    <button type="button" className="pb-lnk" data-put-back={row.id} disabled={busy} onClick={() => void putBack()}>Put back</button></p>;
  return <div className="pb-actions" data-actions={row.status}>
    {row.status === "open" && row.cameBack && <p className="pb-strip back" data-strip="came-back"><b>It came back.</b> It happened again{row.cameBack.at ? ` on ${day(row.cameBack.at)}` : ""}, after your fix{row.applied?.at ? ` of ${day(row.applied.at)}` : ""}.</p>}
    {row.status === "open" && row.proposed && <p className="pb-strip" data-strip="proposed"><b>Sent as a proposal.</b> Nothing changed yet. It waits as a draft in Versions.{" "}
      {row.proposed.versionId && draftHref && <a className="pb-lnk" href={draftHref(row.proposed.versionId)}>Open the draft</a>}</p>}
    {row.status === "open" && !row.fix && <p className="pb-note">There is no change to propose for this problem.</p>}
    {result}
    {row.status === "open" && <div className="pb-acts">
      {canFix && <button type="button" className="ps-btn" data-apply={row.id} disabled={busy} onClick={() => void apply()}>Apply change</button>}
      {canFix && onEdit && <button type="button" className="ps-btn ghost" data-edit={row.id} disabled={busy} onClick={onEdit}>Edit</button>}
      <button type="button" className="ps-btn ghost" data-dismiss={row.id} disabled={busy} onClick={() => void dismiss()}>Not a problem</button>
    </div>}
    {canFix && <p className="pb-hint">Apply writes this line and saves a version. You can undo it. No model call.</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}
