// The list of projects (#/instances), in the look of the project screen (screen/screen.css, CardList of screen/kit.tsx).
// Each project has its score and its count of problems, and opens the project screen (screen/index.tsx). The rows come
// from the action screen-projects (viewer/server/screen.ts). On a local viewer the list also has each handbook that no
// project row names (a project that was just set up): it opens the first screen of the handbook. gcontext serve has no
// projects: there the address shows the list of handbooks of inspection-workspace.tsx.
import { useEffect, useState } from "react";
import type { Workspace, WorkspaceInstance } from "../server/contract.js";
import { go, replaceRoute, type Route } from "./common.tsx";
import { BrandBar } from "./home.tsx";
import { InspectionWorkspace, removedNow } from "./inspection-workspace.tsx";
import { CopyLine, PageLoading, message as errorText, shortName } from "./page-kit.tsx";
import { SETUP } from "./project-health.tsx";
import { CardList, Icon } from "./screen/kit.tsx";
import { workspace } from "./workspace.tsx";
import "./screen/screen.css";
import "./simple.css";

export type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; sample: string; at: string | null };
// One row of the list: a project with a report, or a handbook with none yet.
type Listed = { id: string; name: string; path: string; score: number | null; label: string | null; fact: string; tone?: "bad"; open: Route; project?: string; handbook?: string };

const tilde = (path: string, home?: string) => home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;
const sessions = (n: number) => `${n} ${n === 1 ? "session" : "sessions"} to review`;

// The rows of the list: the projects first, then each handbook that no project names.
export function listRows(projects: ProjectRow[], instances: WorkspaceInstance[] = [], home?: string): Listed[] {
  const named = new Set(projects.map((row) => row.handbook).filter(Boolean));
  return [
    ...projects.map((row): Listed => ({ id: row.key, name: row.name, path: row.path, score: row.score, label: row.label,
      fact: row.toFix ? `${row.toFix} ${row.toFix === 1 ? "problem" : "problems"}` : row.score == null ? "" : "No problem", tone: row.toFix ? "bad" : undefined,
      open: { screen: "project", key: row.key }, project: row.key })),
    ...instances.filter((item) => !named.has(item.name)).map((item): Listed => ({ id: item.name, name: shortName(item.name), path: tilde(item.handbook, home), score: null, label: null,
      fact: item.problem ?? (item.todo ? sessions(item.todo) : ""), tone: item.problem ? "bad" : undefined,
      open: item.local ? { screen: "home", name: item.name } : { screen: "instance", instance: item.traces }, handbook: item.name })),
  ];
}

// initial: data to show at once (a render on the server, for a check of the page).
export function ProjectsScreen({ initial, route = { screen: "instances" } }: { initial?: { projects: ProjectRow[]; catalog: Workspace }; route?: Extract<Route, { screen: "instances" }> } = {}) {
  const [catalog, setCatalog] = useState<Workspace | null>(initial?.catalog ?? null);
  const [rows, setRows] = useState<ProjectRow[] | null>(initial?.projects ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const fail = (failure: unknown) => { if (live) setError(errorText(failure)); };
    workspace<Workspace>("catalog").then((answer) => {
      if (!live) return;
      setCatalog(answer);
      // gcontext serve has no projects, and the action of their rows.
      if (answer.dashboard) workspace<{ projects: ProjectRow[] }>("screen-projects").then((next) => { if (live) setRows(next.projects); }, fail);
    }, fail);
    return () => { live = false; };
  }, []);
  // The older list of handbooks (#/handbooks) said the same as this one with older words: on a local viewer it is this
  // list now.
  const local = !!catalog?.dashboard;
  useEffect(() => { if (local && route.classic) replaceRoute({ screen: "instances" }); }, [local, route.classic]);
  if (catalog && !catalog.dashboard) return <InspectionWorkspace route={route} />;
  // Until the catalog answers, no title: gcontext serve draws the list of handbooks, with its own title.
  if (!catalog && !error) return <div className="inspection-app home-app"><BrandBar /><main className="ps s-list"><PageLoading /></main></div>;
  const listed = rows && catalog ? listRows(rows, catalog.instances, catalog.home) : null;
  const removedText = removedNow();
  return <div className="inspection-app home-app">
    <BrandBar />
    <main className="ps s-list">
      <h1 className="ps-title">Your projects</h1>
      <p className="ps-lede">Each project gets a score for how well agents find and use its context. Open one to see what fails and fix it.</p>
      {removedText && <p className="inspect-removed" role="status" data-removed-line="">{removedText}</p>}
      {error ? <p className="ps-error" role="alert">{error}</p>
        : !listed ? <PageLoading />
        : !listed.length ? <div className="s-empty" data-home-empty="">
          <p>No project yet. To add one, give this sentence to your agent in the folder of the project.</p>
          <CopyLine text={SETUP} main data-agent-line="" button={{ "data-agent-copy": "" }} />
        </div>
        : <CardList className="s-rows">{listed.map((row) => <button key={row.id} type="button" className="s-row" onClick={() => go(row.open)}
            data-project-row={row.project} data-handbook-row={row.handbook}>
          <span className="s-row-name"><span className="ps-row-title">{row.name}</span><small>{row.path}</small></span>
          <span className="s-row-side">
            <span className="s-score" data-level={row.label ?? "none"}>{row.score == null ? "No score yet" : <>Score <b>{row.score}</b></>}</span>
            {row.fact && <span className={row.tone === "bad" ? "s-fact s-bad" : "s-fact"}>{row.fact}</span>}
          </span>
          <Icon name="chev" className="ps-chev" />
        </button>)}</CardList>}
    </main>
  </div>;
}
