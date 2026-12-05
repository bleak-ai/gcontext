// The list of projects (#/instances): each project with its score and its count of problems. One project opens the
// project screen (screen/index.tsx). The data comes from the action screen-projects (viewer/server/screen.ts).
import { useEffect, useState } from "react";
import { go } from "./common.tsx";
import { BrandBar } from "./home.tsx";
import { message as errorText } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";
import "./simple.css";

type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; sample: string; at: string | null };
const LABEL: Record<string, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };

// initial: data to show at once (a render on the server, for a check of the page).
export function ProjectsScreen({ initial }: { initial?: ProjectRow[] } = {}) {
  const [rows, setRows] = useState<ProjectRow[] | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    workspace<{ projects: ProjectRow[] }>("screen-projects").then((answer) => { if (live) setRows(answer.projects); }, (failure) => { if (live) setError(errorText(failure)); });
    return () => { live = false; };
  }, []);
  return <div className="inspection-app home-app">
    <BrandBar />
    <main className="s-app s-main">
      <h1 className="s-title">Your projects</h1>
      <p className="s-lead">Each project gets a score for how well agents find and use its context. Open one to see what fails and fix it.</p>
      {error && <p className="s-error">{error}</p>}
      {!rows && !error && <p className="s-muted">Reading the projects…</p>}
      {rows && !rows.length && <div className="s-empty">
        <p>No project has been checked yet.</p>
        <p className="s-muted">Ask your agent: <b>"Set up gcontext for this project"</b>. After your next session ends, the project shows here.</p>
      </div>}
      {rows && rows.length > 0 && <div className="s-rows">
        {rows.map((row) => <button key={row.key} type="button" className="s-row" onClick={() => go({ screen: "project", key: row.key })} data-project-row={row.key}>
          <span className="s-row-name"><b>{row.name}</b><small>{row.path}</small></span>
          <span className="s-score s-score-small" data-level={row.label ?? "none"}><b>{row.score ?? "?"}</b><span>{row.score == null ? "no score yet" : LABEL[row.label ?? ""] ?? row.label}</span></span>
          <span className={row.toFix ? "s-tofix" : "s-muted"}>{row.toFix ? `${row.toFix} to fix` : "nothing to fix"}</span>
          <span className="s-muted">{row.sample}</span>
        </button>)}
      </div>}
    </main>
  </div>;
}
