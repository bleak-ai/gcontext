// Home (#/project/<key>): the first page of a project. The approved prototype A-Home.dc.html (16 Dec 2026).
//   Numbers     the score (with "How it is computed"), the sessions checked, the open problems, the fixes that wait.
//   Attention   what needs the person: sessions to review, problems to fix, fixes that wait. A line with nothing to do
//               is left out.
//   Checks      the automatic check of the sessions, its switch, and Check now with its calls and model (CheckStatus).
//   Problems    the three open problems that cost the most, and the way to all of them.
//   Activity    only what the data has: fixes applied, confirmed and come back, the last check, and the handbook changes
//               and quiet sessions of the home action. There is no history of the checks and no page of all activity.
// /score opens Home with "How it is computed" open. Opening Home makes no model call.
import { useEffect, useState, type ReactNode } from "react";
import type { HomeView } from "../server/contract.js";
import { routeHash } from "./common.tsx";
import { Metric, Metrics, reportTime, useHandbookTodo } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";
import { useScreen } from "./screen/index.tsx";
import { CheckStatus, plural, uncheckedCount } from "./screen/kit.tsx";
import type { ProblemRow, ScreenData } from "./screen/types.ts";
import { costText, kindName, num, points, sessionsOf } from "./problems/parts.tsx";
import "./project-home.css";

const LEVELS: Record<string, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };
const level = (value: number) => value >= 75 ? "good" : value >= 50 ? "mixed" : "poor";

export function ProjectHome() {
  const { data, place, href } = useScreen();
  const [howOpen, setHowOpen] = useState(place.tab === "score");
  useEffect(() => { if (place.tab === "score") setHowOpen(true); }, [place.tab]);
  const score = data.problems.score;
  const open = data.problems.list.filter((row) => row.status === "open").sort((a, b) => b.points - a.points);
  const waiting = data.problems.list.filter((row) => row.status === "waiting");
  const lost = open.reduce((sum, row) => sum + row.points, 0);
  const notChecked = uncheckedCount(data);
  const checked = score?.sessions ?? 0;
  const hasScore = score?.value != null && score.needs > 0;
  const todo = useHandbookTodo(data.handbook);
  const handbookChanges = useHandbookChanges(data.handbook);
  const attention: Array<{ key: string; title: string; text: ReactNode; action: string; href: string }> = [];
  if (todo && data.handbook) attention.push({ key: "review", title: plural(todo, "session") + " to review", text: "They wait for you in Review.", action: "Open Review", href: routeHash({ screen: "instance", instance: data.handbook }) });
  if (open[0]) attention.push({ key: "problems", title: plural(open.length, "problem") + " to fix", text: <>The biggest: {open[0].title} ({costText(open[0].points).toLowerCase()}).</>, action: "See problems", href: href({ tab: "problems" }) });
  if (waiting.length) attention.push({ key: "waiting", title: `${plural(waiting.length, "fix", "fixes")} ${waiting.length === 1 ? "waits" : "wait"} for a later session`,
    text: "A fix is confirmed when a later session uses the file without the same problem.", action: waiting.length === 1 ? "View fix" : "View fixes", href: href({ tab: "problems", show: "waiting" }) });
  return <div className="home-page" data-home-page="">
    <Metrics>
      <Metric label="Score" value={hasScore ? score!.value : "None"} note={hasScore ? LEVELS[level(score!.value!)] : null}
        more={hasScore ? <button type="button" className="home-link" aria-expanded={howOpen} aria-controls="home-how" data-score-how="" onClick={() => setHowOpen(!howOpen)}>How it is computed</button> : null} />
      <Metric label="Sessions checked" value={checked} note={notChecked ? `${notChecked} not checked` : checked ? "none waiting" : null}
        more={<a href={href({ tab: "sessions" })}>See sessions</a>} />
      <Metric label="Open problems" value={open.length} note={open.length ? `cost ${points(lost)}` : null} />
      <Metric label="Fixes waiting" value={waiting.length} note={waiting.length ? "for a later session" : null} />
    </Metrics>
    {hasScore ? howOpen && <ScoreHow data={data} />
      : <p className="home-noscore" data-score="none">No score yet.{score && score.sessions > 0 && score.needs === 0 && ` gcontext checked ${plural(score.sessions, "session")} and found no rule or fact to score.`}</p>}
    <div className="home-cols">
      <div className="home-main">
        <h2 className="home-h2">Needs your attention</h2>
        <div className="home-card" data-attention="">
          {attention.length ? attention.map((item, index) => <div key={item.key} className="home-todo" data-todo={item.key}>
            <div><div className="home-todo-title">{item.title}</div><div className="home-todo-text">{item.text}</div></div>
            <a className={`ps-btn${index ? " ghost" : ""}`} href={item.href}>{item.action}</a>
          </div>) : <p className="home-none" data-todo="none">Nothing needs you now.</p>}
        </div>
        <h2 className="home-h2">Checks</h2>
        <div className="home-card home-checks"><CheckStatus /></div>
        <div className="home-head"><h2 className="home-h2">Problems that cost the most</h2>{open.length > 0 && <a href={href({ tab: "problems" })} data-all-problems="">All problems</a>}</div>
        {open.length ? <div className="kit-table-frame">
          <table className="kit-table home-costly" data-top-problems="">
            <thead><tr><th scope="col">Problem</th><th scope="col">Kind</th><th scope="col">Seen in</th><th scope="col" className="num">Costs</th></tr></thead>
            <tbody>{open.slice(0, 3).map((row) => <tr key={row.id} data-problem={row.id}>
              <td><a className="home-row-title" href={href({ tab: "problems", open: row.id })}>{row.title}</a></td>
              <td className="home-nowrap">{kindName(row.kind)}</td>
              <td className="home-muted">{seenIn(row, data)}</td>
              <td className="num">{points(row.points)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="home-none home-card">{checked ? "No open problem in your checked sessions." : "No checked session yet."}</p>}
      </div>
      <aside className="home-side">
        <h2 className="home-h2">Activity</h2>
        <Activity data={data} changes={handbookChanges} />
      </aside>
    </div>
  </div>;
}

// The sessions of a problem: the title of its one session, else how many.
function seenIn(row: ProblemRow, data: ScreenData): string {
  const ids = sessionsOf(row);
  if (ids.length !== 1) return plural(ids.length, "session");
  const first = data.sessions.list.find((session) => session.id === ids[0])?.first ?? row.happened[0]?.sessionTitle;
  return first ? (first.length > 60 ? `${first.slice(0, 57).trimEnd()}...` : first) : "1 session";
}

// "How it is computed": the sentence of the needs, the bar, the weights written out, and the points that wait or came back.
const COSTS = [
  { cost: "stepped-in", key: "steppedIn", name: "You stepped in" },
  { cost: "wrong", key: "wrong", name: "It did the wrong thing" },
  { cost: "long", key: "long", name: "It took the long way" },
] as const;
function ScoreHow({ data }: { data: ScreenData }) {
  const score = data.problems.score!;
  const shown = data.problems.list.filter((row) => row.status === "open" || row.status === "waiting");
  const exact = 100 / score.needs;
  const segments = shown.map((row) => ({ row, width: exact * score.weights[row.cost === "stepped-in" ? "steppedIn" : row.cost] * row.occurrences }));
  const kept = Math.max(0, 100 - segments.reduce((sum, segment) => sum + segment.width, 0));
  const by = COSTS.filter(({ key, cost }) => cost !== "long" || score.times[key] > 0).map(({ key, name }) => {
    const per = Math.round(exact * score.weights[key] * 10) / 10;
    return { key, name, times: score.times[key], per, total: Math.round(score.times[key] * per * 10) / 10 };
  });
  return <section className="home-how" id="home-how" aria-label="How the score is computed" data-score={score.value}>
    <p className="home-how-sentence">{score.value} of 100. {score.sentence}</p>
    <div className="home-bar" aria-hidden="true">
      <i className="ok" style={{ width: `${kept}%` }} />
      {segments.map(({ row, width }) => <i key={row.id} data-kind={row.kind} style={{ width: `${width}%` }} title={`${row.title}: ${num(row.points)}`} />)}
    </div>
    <ul className="home-by">{by.map((item) => <li key={item.key} data-cost={item.key}><b>{item.name}</b> <span>{item.per === 0 ? `${plural(item.times, "time")}, ${num(score.lost[item.key])} points lost` : `${item.times} × ${num(item.per)} = ${num(item.total)} points`}</span></li>)}</ul>
    {score.waiting > 0 && <p className="home-how-note">{plural(score.waiting, "fix", "fixes")} waiting: <b>+{num(score.pending)} points</b> when a later session confirms {score.waiting === 1 ? "it" : "them"}.</p>}
    {score.returned > 0 && <p className="home-how-note">Confirmed fixes gave back <b>+{num(score.returned)} points</b>.</p>}
  </section>;
}

// ---------- activity ----------

// The handbook changes and the quiet sessions of the handbook, from the home action (the same read as the Files page).
// No handbook, or no answer (a proof with no server): null, and Activity uses the latest change of the screen data.
function useHandbookChanges(handbook: string | null): HomeView | null {
  const [view, setView] = useState<HomeView | null>(null);
  useEffect(() => {
    if (!handbook) return;
    let live = true;
    workspace<HomeView>("home", { instance: handbook, limit: 8 }).then((answer) => { if (live) setView(answer); }, () => undefined);
    return () => { live = false; };
  }, [handbook]);
  return view;
}

type Line = { key: string; kind: "change" | "fix" | "held" | "back" | "check" | "session"; what: string; detail: ReactNode; at: string | null };
function Activity({ data, changes }: { data: ScreenData; changes: HomeView | null }) {
  const lines: Line[] = [];
  for (const row of data.problems.list) {
    if (row.applied?.at && row.status !== "open") lines.push({ key: `fix:${row.id}`, kind: "fix", what: "Fix applied:", detail: <>{row.title}{row.applied.file ? `, ${row.applied.file}${row.applied.line ? ` line ${row.applied.line}` : ""}` : ""}</>, at: row.applied.at });
    if (row.held?.at) lines.push({ key: `held:${row.id}`, kind: "held", what: "Fix confirmed:", detail: row.title, at: row.held.at });
    if (row.cameBack?.at) lines.push({ key: `back:${row.id}`, kind: "back", what: "Came back:", detail: row.title, at: row.cameBack.at });
  }
  const last = data.check.last;
  if (last) lines.push({ key: "check", kind: "check", what: "Checked:", at: last.at,
    detail: <>{last.sessions.length === 1 && last.title ? last.title : plural(last.sessions.length, "session")}. {plural(last.calls.total, "model call")}.</> });
  const name = data.handbook;
  if (name && changes) {
    for (const change of changes.changes) {
      if (change.kind === "failed" || change.undone) continue;
      lines.push({ key: `change:${change.id}`, kind: "change", what: "Handbook change:", at: change.time,
        detail: <a href={routeHash({ screen: "home", name, ...(change.receipt ? { receipt: change.receipt } : { change: change.id }) })}>{change.title}</a> });
    }
    for (const quiet of changes.quiet) for (const result of quiet.results ?? []) {
      lines.push({ key: `quiet:${result.receipt}`, kind: "session", what: "Session ended:", at: result.time,
        detail: <><a href={routeHash({ screen: "home", name, receipt: result.receipt })}>{result.title}</a>. Nothing added to the handbook.</> });
    }
  }
  // With no answer of the home action, the latest change and the latest quiet session of the screen data, with no time.
  if (name && data.latestChange && !lines.some((line) => line.key === `change:${data.latestChange!.id}`)) lines.push({ key: `change:${data.latestChange.id}`, kind: "change", what: "Handbook change:", at: null,
    detail: <a href={routeHash({ screen: "home", name, change: data.latestChange.id })}>{data.latestChange.title}</a> });
  if (name && data.latestQuiet && !lines.some((line) => line.key === `quiet:${data.latestQuiet!.id}`)) lines.push({ key: `quiet:${data.latestQuiet.id}`, kind: "session", what: "Session ended:", at: null,
    detail: <><a href={routeHash({ screen: "home", name, receipt: data.latestQuiet.id })}>{data.latestQuiet.title}</a>. Nothing added to the handbook.</> });
  // The newest first. A line with no time is the latest of its kind: it goes first.
  lines.sort((a, b) => (b.at ?? "~").localeCompare(a.at ?? "~"));
  if (!lines.length) return <p className="home-none home-card" data-activity="none">Nothing happened yet in this project.</p>;
  return <ul className="home-card home-feed" data-activity="">
    {lines.slice(0, 8).map((line) => <li key={line.key} data-line={line.kind}>
      <span className="home-dot" data-kind={line.kind} aria-hidden="true" />
      <div><div><b>{line.what}</b> {line.detail}</div>{line.at && <div className="home-when">{reportTime(line.at)}</div>}</div>
    </li>)}
  </ul>;
}
