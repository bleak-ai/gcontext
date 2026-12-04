// The two screens of gcontext: the projects, and the body of one project (under the top bar of project-screen.tsx).
// A project screen is a workspace: a short header with the state and the one next step, then one section at a time
// (To fix, Watching, Working, Questions, Map). Each section is a list on the left and the chosen item on the right, so
// the person works through the items without losing the place. The section and the chosen item are kept for the tab of
// the browser, so a visit to a session comes back to the same place. The data comes from `context-health screen`
// (health/src/screen.mjs) through the viewer server (server/screen.ts).
import { useCallback, useEffect, useMemo, useState } from "react";
import { go, routeHash } from "./common.tsx";
import { BrandBar } from "./home.tsx";
import { ContextMap } from "./simple-map.tsx";
import { Empty, FixDetail, FixRow, Panes, RowList, WatchDetail, WatchRow, WorkDetail, WorkRow, useRoutes } from "./simple-items.tsx";
import { QuestionsView, score } from "./simple-questions.tsx";
import { day, errorText, plural, time, tokens, type Screen } from "./simple-types.ts";
import { workspace } from "./workspace.tsx";
import "./simple.css";

type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; sample: string; at: string | null };
const LABEL: Record<string, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };

// ---------- the projects ----------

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

// ---------- one project ----------

type Section = "fix" | "watching" | "working" | "questions" | "map";
type Place = { section: Section; chosen: Partial<Record<Section, string | null>> };

// The section and the chosen items, kept for the tab of the browser.
function usePlace(project: string) {
  const key = `gcontext-place:${project}`;
  const [place, setPlace] = useState<Place>(() => {
    try { const saved = JSON.parse(sessionStorage.getItem(key) ?? "null"); if (saved?.section) return saved; } catch { /* no saved place */ }
    return { section: "fix", chosen: {} };
  });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(place)); } catch { /* the place is not kept */ } }, [key, place]);
  return [place, setPlace] as const;
}

export function ProjectBody({ project, initial }: { project: string; initial?: Screen }) {
  const [screen, setScreen] = useState<Screen | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [place, setPlace] = usePlace(project);
  const [marked, setMarked] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const next = await workspace<Screen>("screen", { project }); setScreen(next); setError(null); return next; }
    catch (failure) { setError(errorText(failure)); return null; }
  }, [project]);
  useEffect(() => { void load(); }, [load]);
  // While a job runs, the screen reads again every 4 seconds.
  const running = screen?.job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [running, load]);
  const routes = useRoutes(screen?.map?.now);
  // The pins of the map: each file of a failing item gets the number of the item in the list.
  const pins = useMemo(() => {
    const out = new Map<string, number[]>();
    screen?.failing.forEach((item, index) => { for (const file of item.files ?? []) out.set(file, [...(out.get(file) ?? []), index + 1]); });
    return out;
  }, [screen]);

  if (!screen) return <main className="s-app s-main">{error ? <p className="s-error">{error}</p> : <p className="s-muted">Reading the project…</p>}</main>;

  const open = (section: Section, chosen?: string | null) => setPlace((before) => ({ section, chosen: chosen === undefined ? before.chosen : { ...before.chosen, [section]: chosen } }));
  const choose = (section: Section) => (id: string | null) => setPlace((before) => ({ ...before, chosen: { ...before.chosen, [section]: id } }));
  const act = async (action: string, body: Record<string, unknown>, done: string) => {
    setNote(null);
    try { await workspace(action, { project, ...body }); setNote(done); await load(); }
    catch (failure) { setNote(errorText(failure)); }
  };
  const openSession = (id: string) => go({ screen: "project", key: project, view: "session", id, transcript: true });
  const showOnMap = (file: string) => { setMarked(file); open("map"); };
  const check = () => act("screen-check", {}, "Checking the new sessions. This takes a few minutes; the page updates by itself.");
  const { failing, watching, working } = screen;
  const pick = <T extends { id: string }>(list: T[], id: string | null | undefined) => list.find((item) => item.id === id) ?? list[0] ?? null;
  const fixing = pick(failing, place.chosen.fix), watched = pick(watching, place.chosen.watching), works = pick(working, place.chosen.working);
  const onFiles = new Set(screen.map?.now.files.map((file) => file.path) ?? []);
  const outside = [...pins.entries()].filter(([file]) => !onFiles.has(file)).map(([path, numbers]) => ({ path, numbers }));
  const q = screen.questions;
  const qNow = q ? score(q.now) : null;
  const tabs: Array<{ id: Section; label: string; count?: string; tone?: string }> = [
    { id: "fix", label: "To fix", count: String(failing.length), tone: failing.length ? "bad" : undefined },
    { id: "watching", label: "Watching", count: String(watching.length) },
    { id: "working", label: "Working", count: String(working.length) },
    ...(q ? [{ id: "questions" as const, label: "Questions", count: qNow?.answered ? `${qNow.found} of ${qNow.answered}` : String(q.list.length) }] : []),
    ...(screen.map ? [{ id: "map" as const, label: "Map" }] : []),
  ];
  const section = tabs.some((tab) => tab.id === place.section) ? place.section : "fix";

  return <main className="s-app s-main s-work">
    <Header screen={screen} onCheck={check} onNext={(id) => id ? open("fix", id) : open("questions")}
      onAuto={(on) => act("screen-auto", { on }, on ? "The check after each session is on." : "The check after each session is off.")} />
    {note && <p className="s-note" role="status">{note}<button type="button" className="s-link" onClick={() => setNote(null)}>Close</button></p>}

    <nav className="w-tabs" aria-label="Sections of the project">
      {tabs.map((tab) => <button key={tab.id} type="button" aria-current={section === tab.id ? "page" : undefined} onClick={() => open(tab.id)} data-tab={tab.id}>
        {tab.label}{tab.count !== undefined && <span className={tab.tone ? `w-count w-count-${tab.tone}` : "w-count"}>{tab.count}</span>}
      </button>)}
      <span className="w-more">
        <a href={routeHash({ screen: "project", key: project, view: "map" })}>Map explorer</a>
        <a href={routeHash({ screen: "project", key: project, view: "history" })}>History</a>
      </span>
    </nav>

    {section === "fix" && (fixing ? <Panes showing={place.chosen.fix != null} onBack={() => choose("fix")(null)}
      list={<RowList label="Problems to fix" rows={failing} chosen={fixing.id} onChoose={choose("fix")} row={(item, index) => <FixRow item={item} number={index + 1} />}
        head={<p className="p-list-note">Worst first. Pick one to see the evidence and the fix.</p>} />}
      detail={<FixDetail key={fixing.id} item={fixing} number={failing.indexOf(fixing) + 1} project={project} job={screen.job} routes={routes} openSession={openSession} onMap={showOnMap}
        onApplied={async (text) => {
          const at = failing.indexOf(fixing);
          setNote(text);
          const next = await load();
          // The next problem opens: the one that took the place of the fixed one.
          const left = next?.failing ?? [];
          choose("fix")(left[Math.min(at, left.length - 1)]?.id ?? null);
        }}
        onDismiss={() => act("screen-dismiss", { id: fixing.id }, "Marked as not a problem. It is at the end of To fix, where you can put it back.")} />} />
      : <Empty title="Nothing to fix right now.">Each session that ends is checked. New problems show here.</Empty>)}
    {section === "fix" && screen.dismissed.length > 0 && <details className="w-dismissed">
      <summary>{plural(screen.dismissed.length, "item")} marked as not a problem</summary>
      <ul>{screen.dismissed.map((item) => <li key={item.id}>{item.title} <span className="s-muted">({day(item.at)})</span>{" "}
        <button type="button" className="s-link" onClick={() => act("screen-dismiss", { id: item.id, undo: true }, "It is back in To fix.")}>Put back</button></li>)}</ul>
    </details>}

    {section === "watching" && (watched ? <Panes showing={place.chosen.watching != null} onBack={() => choose("watching")(null)}
      list={<RowList label="Fixes being watched" rows={watching} chosen={watched.id} onChoose={choose("watching")} row={(item) => <WatchRow item={item} />}
        head={<p className="p-list-note">Each fix you applied, and whether the problem came back.</p>} />}
      detail={<WatchDetail item={watched} openSession={openSession} />} />
      : <Empty title="No fix applied yet.">When you apply a fix, it shows here, and later sessions say whether it held.</Empty>)}

    {section === "working" && (works ? <Panes showing={place.chosen.working != null} onBack={() => choose("working")(null)}
      list={<RowList label="Rules that work" rows={working} chosen={works.id} onChoose={choose("working")} row={(item) => <WorkRow item={item} />}
        head={<p className="p-list-note">Rules agents obey. Keep them as they are.</p>} />}
      detail={<WorkDetail item={works} openSession={openSession} />} />
      : <Empty title="No rule works for sure yet.">A rule shows here when the two newest sessions that had it obeyed it.</Empty>)}

    {section === "questions" && q && <QuestionsView project={project} questions={q} files={screen.map?.now.files.map((file) => file.path) ?? []}
      running={screen.job?.kind === "questions" && screen.job.state === "running"} failed={screen.job?.kind === "questions" && screen.job.state === "failed" ? screen.job.error : null}
      chosen={place.chosen.questions ?? null} onChoose={choose("questions")} openSession={openSession}
      onChanged={async (text) => { if (text) setNote(text); await load(); }} />}

    {section === "map" && screen.map && <div className="w-map">
      <p className="s-lead">Every context file, by how many links an agent follows from the files loaded at the start. A file far away, or that no link reaches, is one agents search for. Click a pin to open its problem.</p>
      <ContextMap map={screen.map} pins={pins} outside={outside} marked={marked} onPin={(number) => { const item = failing[number - 1]; if (item) open("fix", item.id); }} />
    </div>}
  </main>;
}

// One sentence that says the state: the level of the score and what the questions say about the fixes.
function verdict(screen: Screen) {
  const { header, questions } = screen;
  const level = header.score == null ? "No score yet" : `${LABEL[header.label ?? ""] ?? "Scored"} context`;
  if (!questions?.list.length) return `${level}. Add questions to measure whether a fix helps.`;
  const now = score(questions.now);
  if (!now.answered) return `${level}. The questions have not run on the current files yet.`;
  const found = `${now.found} of ${plural(now.answered, "question")} found`;
  // The trend counts only the questions with an answer on both maps, so both numbers measure the same questions.
  const both = questions.before ? questions.list.filter((q) => q.now !== "not-run" && q.before && q.before !== "not-run") : [];
  if (!both.length) return `${level}: ${found}.`;
  const was = both.filter((q) => q.before === "found").length, is = both.filter((q) => q.now === "found").length;
  const move = is > was ? "getting better" : is < was ? "getting worse" : "holding steady";
  const same = both.length === now.answered ? "" : ` (on the ${both.length} questions run on both)`;
  return `${level}, ${move}: ${found}, against ${was} of ${both.length} before your fixes${same}.`;
}

function Header({ screen, onCheck, onAuto, onNext }: { screen: Screen; onCheck: () => void; onAuto: (on: boolean) => void; onNext: (id?: string) => void }) {
  const { header, job, questions } = screen;
  const checking = job?.kind === "check" && job.state === "running";
  const now = questions ? score(questions.now) : null, before = questions?.before ? score(questions.before) : null;
  const next = header.next, trend = header.trend;
  return <section className="h" data-header>
    <div className="h-top">
      <div className="h-title">
        <p className="h-verdict" data-verdict>{verdict(screen)}</p>
        <code className="h-path">{screen.path}</code>
      </div>
      <div className="h-check">
        <button type="button" className="s-button s-button-quiet" onClick={onCheck} disabled={checking} data-check>{checking ? "Checking…" : "Check new sessions"}</button>
        <label className="s-switch"><input type="checkbox" checked={screen.auto} onChange={(event) => onAuto(event.target.checked)} /> Check after each session</label>
      </div>
    </div>
    <div className="h-strip">
      <div className="h-stat h-score" data-level={header.label ?? "none"} title={header.sample.why ?? undefined}>
        <span className="h-label">Score</span>
        <span className="h-value"><b>{header.score ?? "?"}</b>{trend && trend.delta !== 0 && <span className={trend.delta > 0 ? "h-up" : "h-down"} title={`${trend.previous} on ${day(trend.at)}`}>{trend.delta > 0 ? "+" : ""}{trend.delta}</span>}</span>
        <small>{header.sample.text}</small>
      </div>
      <div className="h-stat" data-stat="questions">
        <span className="h-label">Questions found</span>
        <span className="h-value"><b>{now?.answered ? `${now.found} of ${now.answered}` : "none run"}</b></span>
        <small>{before?.answered ? `${before.found} of ${before.answered} before your fixes` : questions?.list.length ? "no run before your fixes" : "no question yet"}</small>
      </div>
      <div className="h-stat h-meta">
        <span className="h-label">Checks</span>
        <span className="h-value"><b>{plural(header.sessions.total ?? header.sessions.checked, "session")}</b></span>
        <small>last on {time(header.checkedAt)}, {tokens(header.tokens)} used</small>
      </div>
      {next && <div className="h-next" data-next={next.kind}>
        <span className="h-label">Next step</span>
        <p>{next.text}</p>
        {next.kind === "fix" && next.id && <button type="button" className="s-button" onClick={() => onNext(next.id)}>Open it</button>}
        {(next.kind === "add-questions" || next.kind === "run-questions") && <button type="button" className="s-button" onClick={() => onNext()}>{next.kind === "add-questions" ? "Add questions" : "Open the run"}</button>}
        {(next.kind === "check" || next.kind === "wait") && <button type="button" className="s-button" onClick={onCheck} disabled={checking}>Check new sessions</button>}
      </div>}
    </div>
    {job?.kind === "check" && job.state === "failed" && <p className="s-error">The last check failed: {job.error}</p>}
  </section>;
}
