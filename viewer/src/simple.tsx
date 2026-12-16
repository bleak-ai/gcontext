// The list of projects (#/instances): a plain table (kit-table of page-kit) under the bar with the brand only.
// Each project has its score and its count of problems, and opens the project screen (screen/index.tsx). The rows come
// from the action screen-projects (viewer/server/screen.ts). On a local viewer the list also has each handbook that no
// project row names (a project that was just set up): it opens the first screen of the handbook. gcontext serve has no
// projects: there the address shows the list of handbooks of inspection-workspace.tsx.
import { useEffect, useState } from "react";
import type { Workspace, WorkspaceInstance } from "../server/contract.js";
import { go, routeHash, replaceRoute, type Route } from "./common.tsx";
import { BrandBar } from "./app-shell.tsx";
import { InspectionWorkspace, removedNow } from "./inspection-workspace.tsx";
import { CopyLine, PageLoading, message as errorText, shortName } from "./page-kit.tsx";
import { SETUP } from "./project-health.tsx";
import { Icon } from "./screen/kit.tsx";
import { workspace } from "./workspace.tsx";
import "./screen/screen.css";
import "./simple.css";

export type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; open?: number; sample: string; at: string | null };
// One row of the list: a project with a report, or a handbook with none yet.
type Listed = { id: string; name: string; path: string; score: number | null; label: string | null; fact: string; tone?: "bad"; open: Route; project?: string; handbook?: string };

const tilde = (path: string, home?: string) => home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;
const sessions = (n: number) => `${n} ${n === 1 ? "session" : "sessions"} to review`;
// The problems of a project: the open problems of its last screen, the same count as Problems in the sidebar. toFix,
// the needs that the old score still fails, only for a screen that is older than that count.
const problemsOf = (row: ProjectRow) => row.open ?? row.toFix;

// The rows of the list: the projects first, then each handbook that no project names.
export function listRows(projects: ProjectRow[], instances: WorkspaceInstance[] = [], home?: string): Listed[] {
  const named = new Map<string, number>();
  for (const { handbook } of projects) {
    if (handbook) named.set(handbook, (named.get(handbook) ?? 0) + 1);
  }
  return [
    ...projects.map((row): Listed => ({ id: row.handbook && named.get(row.handbook) === 1 ? `handbook:${row.handbook}` : `project:${row.key}`,
      name: row.name, path: row.path, score: row.score, label: row.label,
      fact: problemsOf(row) ? `${problemsOf(row)} ${problemsOf(row) === 1 ? "problem" : "problems"}` : row.score == null ? "" : "No problem", tone: problemsOf(row) ? "bad" : undefined,
      open: { screen: "project", key: row.key }, project: row.key })),
    ...instances.filter((item) => !named.has(item.name)).map((item): Listed => ({ id: `handbook:${item.name}`, name: shortName(item.name), path: tilde(item.handbook, home), score: null, label: null,
      fact: item.problem ?? (item.todo ? sessions(item.todo) : ""), tone: item.problem ? "bad" : undefined,
      open: item.local ? { screen: "home", name: item.name } : { screen: "instance", instance: item.traces, mode: item.todo === 0 && !item.problem ? "handbook" : undefined }, handbook: item.name })),
  ];
}

// initial: data to show at once (a render on the server, for a check of the page).
export function ProjectsScreen({ initial, route = { screen: "instances" } }: { initial?: { projects: ProjectRow[]; catalog: Workspace }; route?: Extract<Route, { screen: "instances" }> } = {}) {
  const [catalog, setCatalog] = useState<Workspace | null>(initial?.catalog ?? null);
  const [rows, setRows] = useState<ProjectRow[] | null>(initial?.projects ?? null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const answer = await workspace<Workspace>("catalog");
        if (current !== request) return;
        setCatalog(answer);
        if (answer.dashboard) {
          const next = await workspace<{ projects: ProjectRow[] }>("screen-projects");
          if (current !== request) return;
          setRows(next.projects);
        } else {
          // The server handbook list handles its own focus refresh.
          window.removeEventListener("focus", refresh);
        }
        setError(null);
      } catch (failure) {
        if (current === request) setError(errorText(failure));
      }
    };
    window.addEventListener("focus", refresh);
    void refresh();
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  }, [retry]);
  // The older list of handbooks (#/handbooks) said the same as this one with older words: on a local viewer it is this
  // list now.
  const local = !!catalog?.dashboard;
  useEffect(() => { if (local && route.classic) replaceRoute({ screen: "instances" }); }, [local, route.classic]);
  if (catalog && !catalog.dashboard) return <InspectionWorkspace route={route} />;
  // Until the catalog answers, no title: gcontext serve draws the list of handbooks, with its own title.
  if (!catalog && !error) return <div className="inspection-app home-app"><BrandBar /><main className="ps s-list"><PageLoading /></main></div>;
  const listed = catalog && (rows || error) ? listRows(rows ?? [], catalog.instances, catalog.home) : null;
  const removedText = removedNow();
  const setupLine = <CopyLine text={SETUP} main data-agent-line="" button={{ "data-agent-copy": "" }} />;
  return <div className="inspection-app home-app">
    <BrandBar />
    <main className="ps s-list">
      <h1 className="ps-title">Your projects</h1>
      {!!listed?.length && <p className="ps-lede">{listed.some((row) => row.project) ? "Each project gets a score for how well agents find and use its context. Open one to see what fails and fix it." : "Choose a handbook to open it."}</p>}
      {removedText && <p className="inspect-removed" role="status" data-removed-line="">{removedText}</p>}
      {error && <><p className="ps-error" role="alert">{error}</p><button type="button" className="page-act" onClick={() => setRetry((value) => value + 1)}>Try again</button></>}
      {!listed ? !error && <PageLoading />
        : !listed.length ? !error && <div className="s-empty" data-home-empty="">
          <p>No project yet. To add one, give this sentence to your agent in the folder of the project.</p>
          {setupLine}
        </div>
        : <div className="kit-table-frame s-rows"><table className="kit-table s-table">
          <thead><tr><th scope="col">Project</th><th scope="col" className="num">Score</th><th scope="col">To do</th><th scope="col"><span className="visually-hidden">Open</span></th></tr></thead>
          <tbody>{listed.map((row) => <tr key={row.id} onClick={(event) => { if (!(event.target as Element).closest("a")) go(row.open); }}>
            <td><a className="s-row" href={routeHash(row.open)} data-project-row={row.project} data-handbook-row={row.handbook}><span className="s-row-name"><span className="ps-row-title">{row.name}</span><small title={row.path}><bdi dir="ltr">{row.path}</bdi></small></span></a></td>
            <td className="num">{row.project && <span className="s-score" data-level={row.label ?? "none"}>{row.score == null ? "No score yet" : <b>{row.score}</b>}</span>}</td>
            <td>{row.fact && <span className={row.tone === "bad" ? "s-fact s-bad" : "s-fact"}>{row.fact}</span>}</td>
            <td className="s-open">{row.open.screen === "project" ? row.score == null && <span>Open project</span> : <span>{row.open.screen === "instance" && row.open.mode !== "handbook" ? "Open sessions" : "Open handbook"}</span>}<Icon name="chev" className="ps-chev" /></td>
          </tr>)}</tbody>
        </table></div>}
      {!!listed?.length && <details className="s-add-project">
        <summary>Add a project</summary>
        <p>Give this sentence to your agent in the project folder.</p>
        {setupLine}
      </details>}
    </main>
  </div>;
}
