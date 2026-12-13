import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { AnalysisMark, HealthHandbook, HealthProject, HealthScore } from "../server/contract.js";
import type { DashboardHealthView } from "../server/dashboard-data.js";
import { go } from "./common.tsx";
import { CopyLine, agentLine, count, message, plural, reportDay } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

export type HealthTarget = { instance: string } | { project: string };
const LEVELS = { good: "Good", mixed: "Mixed", poor: "Poor" } as const;

export function useHealth(target: HealthTarget) {
  const key = "instance" in target ? `i:${target.instance}` : `p:${target.project}`;
  const [state, setState] = useState<{ key: string; view: DashboardHealthView | null; error: string | null }>({ key, view: null, error: null });
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try { const view = await workspace<DashboardHealthView>("health", target); if (mine === turn.current) setState({ key, view, error: null }); }
    catch (failure) { if (mine === turn.current) setState((before) => ({ key, view: before.key === key ? before.view : null, error: message(failure) })); }
    // The key names the target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { void load(); }, [load]);
  return { ...(state.key === key ? state : { view: null, error: null }), load, key };
}

export const REASONS: Record<string, (limit: number) => string> = {
  "one-message": () => "One message only, not analyzed",
  "over-limit": (limit) => `Older than the newest ${count(limit)}, not analyzed`,
  "too-long": () => "Too long, not analyzed",
  "not-a-person": () => "Not started by you, not analyzed",
  "no-message": () => "No message from you, not analyzed",
  "fix-session": () => "A session of a fix, not analyzed",
};
// The words of the mark of a session by the estimate (analysisMark of server/contract.ts): the row and the head of the page
// of the session (session-page.tsx) say them the same. null: the estimate does not name the session.
export const WAITS = "Waits for an analysis";
export const markWord = (mark: AnalysisMark, limit: number): string | null => !mark ? null : "waits" in mark ? WAITS : REASONS[mark.reason]?.(limit) ?? "Not analyzed";
export const SETUP = agentLine("setup");
export const SetupLine = ({ main = false }: { main?: boolean }) => <CopyLine text={SETUP} main={main} button={{ "data-dash-setup": "" }} />;

// ---------- the rows of the home page ----------

// The score of each handbook with the folder of its project, and the projects that have a report and no handbook.
// ready: the answer is there.
export type HealthRows = { projects: HealthProject[]; handbooks: Record<string, HealthHandbook>; ready: boolean; received?: boolean };
export function useHealthRows(on: boolean): HealthRows {
  const [rows, setRows] = useState<HealthRows>({ projects: [], handbooks: {}, ready: false });
  // The scores are read again with the list of the home page: every 30 s and when the window gets the focus.
  useEffect(() => {
    if (!on) return;
    let live = true;
    let request = 0;
    const read = async () => {
      const current = ++request;
      try {
        const answer = await workspace<Pick<HealthRows, "projects" | "handbooks">>("health-projects");
        if (live && current === request) setRows({ ...answer, ready: true, received: true });
      } catch {
        if (live && current === request) setRows(before => ({ ...before, ready: true }));
      }
    };
    const again = () => { if (document.visibilityState !== "hidden") void read(); };
    void read();
    const timer = window.setInterval(again, 30000);
    window.addEventListener("focus", again);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener("focus", again); };
  }, [on]);
  return rows;
}
// The score at the right of a row with its level, or the words that there is none. Under it, the day of the report, in
// the words of the Dashboard ("Report of 24 Nov"): a score and suggested changes are the ones of that day, so an old
// report shows at a glance. A report that only counted the files has no day here: nothing of it gets old.
export function RowScore({ score, now }: { score?: HealthScore; now?: Date }) {
  const day = score?.at && (score.score != null || score.scoreEstimate != null || score.fixes > 0) ? reportDay(score.at, now) : "";
  const of = day && <small data-row-report="">Report of {day}</small>;
  return score?.score != null && score.label ? <span className="dash-row-score" data-level={score.label}><b>{score.score}</b><i aria-hidden="true" />{LEVELS[score.label as keyof typeof LEVELS] ?? score.label}{of}</span>
    : score?.scoreEstimate != null ? <span className="dash-row-score" data-score-estimate=""><b>{score.scoreEstimate}</b> Estimate{of}</span>
    : <span className="dash-row-score">No score yet{of}</span>;
}
// The line of a project with no handbook: what its Dashboard has for the person. A line with something to do
// (suggested changes, sessions that wait) is a little brighter than a line with nothing (data-do), as the line of a
// handbook with sessions to review is.
export function projectLine(row: HealthScore): string {
  if (row.fixes > 0) return `${plural(row.fixes, "suggested change", "suggested changes")}.`;
  if (row.waits > 0) return `${row.waits === 1 ? "1 session waits" : `${count(row.waits)} sessions wait`} for an analysis.`;
  return row.score != null || row.scoreEstimate != null ? "No change to suggest." : row.at ? "No session to analyze yet." : "Not looked at yet.";
}
export function ProjectRows({ rows }: { rows: HealthProject[] }) {
  return <Fragment>{rows.map((row) => <button type="button" key={row.key} data-project-row={row.key} title={row.path} onClick={() => go({ screen: "project", key: row.key })}>
    <span className="home-dot" aria-hidden="true" />
    <span><strong>{row.name}</strong><small data-do={row.fixes > 0 || row.waits > 0 ? "" : undefined}>{projectLine(row)}</small></span>
    <RowScore score={row} /><ArrowUpRight size={17} aria-hidden="true" /></button>)}</Fragment>;
}
