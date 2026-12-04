// The two screens of gcontext: the projects, and one project. A project screen follows the loop: the header says the
// whole state and the one next action; the map shows where each failing item sits, now and before the fixes; then what
// fails (with the evidence and a fix), the fixes that are watched, the questions that measure the context, what works,
// and the details. The data comes from `context-health screen` (health/src/screen.mjs) through the viewer server
// (server/screen.ts).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { go, routeHash } from "./common.tsx";
import { ContextMap, type ScreenMap } from "./simple-map.tsx";
import { QuestionsSection, score, type Questions } from "./simple-questions.tsx";
import { workspace } from "./workspace.tsx";
import "./simple.css";

type Evidence = { sessionId?: string; startedAt?: string | null; times?: number; quotes?: string[]; why?: string; kind?: string; text?: string };
type Fix = { how: "diff" | "rerun" | "agent" | "prompt"; file?: string; diff?: string; text?: string; prompt: string; questionId?: string; files?: string[] };
type Item = { id: string; kind: "rule" | "stale" | "report"; reportId?: string; title: string; sentence: string; where?: string; files?: string[]; evidence: Evidence[]; fix?: Fix };
type Effect = { before: { found: number; answered: number }; after: { found: number; answered: number }; left?: number } | null;
type Watch = { id: string; kind: string; title: string; appliedAt: string; status: "held" | "came-back" | "waiting"; text: string; sessionId?: string; effect?: Effect };
type Job = { kind: "check" | "prepare" | "questions"; id: string | null; state: "running" | "done" | "failed"; at: string; error: string | null } | null;
type Next = { kind: "add-questions" | "run-questions" | "fix" | "wait" | "check" | "problem"; text: string; id?: string };
type Screen = {
  name: string; root: string; key: string; path: string; edition: "basic" | "handbook"; handbook: string | null; auto: boolean; job: Job;
  header: {
    score: number | null; label: string | null; sample: { early: boolean; text: string; why: string | null }; tokens: number; checkedAt: string | null;
    sessions: { checked: number; total?: number }; trend?: { previous: number; at: string; delta: number } | null;
    counts?: { failing: number; working: number; watching: number }; next?: Next;
  };
  failing: Item[]; working: Item[]; watching: Watch[]; dismissed: Array<{ id: string; title: string; at: string }>;
  questions?: Questions; map?: ScreenMap | null;
};
type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; sample: string; at: string | null };

// How gcontext found an item, in one line, so the person knows what to trust.
const FOUND: Record<Item["kind"], string> = {
  rule: "Found by a model (Sonnet) that reads what the agent did after each session and checks it against each rule that was loaded.",
  stale: "Found from git, with no model: a file moved or is marked old, and a link or a question still points to the old place.",
  report: "Found by a model that lists what each session needed, then by code that measures whether a link led the agent to the file or it had to search.",
};
const KIND: Record<Item["kind"], string> = { rule: "Broken rule", stale: "Old pointer", report: "Hard to find" };
const LABEL: Record<string, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const day = (at?: string | null) => at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
const time = (at?: string | null) => at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";
const tokens = (n: number) => n >= 1000 ? `${Math.round(n / 1000).toLocaleString("en-US")}k tokens` : `${n} tokens`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Top({ name }: { name?: string }) {
  return <header className="s-top">
    <a className="s-brand" href={routeHash({ screen: "instances" })}><i aria-hidden />gcontext</a>
    {name && <><span className="s-sep">/</span><span>{name}</span></>}
  </header>;
}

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
  return <div className="s-app">
    <Top />
    <main className="s-main">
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
          <Score score={row.score} label={row.label} small />
          <span className={row.toFix ? "s-tofix" : "s-muted"}>{row.toFix ? `${row.toFix} to fix` : "nothing to fix"}</span>
          <span className="s-muted">{row.sample}</span>
        </button>)}
      </div>}
    </main>
  </div>;
}

function Score({ score, label, small }: { score: number | null; label: string | null; small?: boolean }) {
  return <span className={small ? "s-score s-score-small" : "s-score"} data-level={label ?? "none"}>
    <b>{score ?? "?"}</b><span>{score == null ? "no score yet" : LABEL[label ?? ""] ?? label}</span>
  </span>;
}

// ---------- one project ----------

export function ProjectView({ project, initial }: { project: string; initial?: Screen }) {
  const [screen, setScreen] = useState<Screen | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setScreen(await workspace<Screen>("screen", { project })); setError(null); }
    catch (failure) { setError(errorText(failure)); }
  }, [project]);
  useEffect(() => { void load(); }, [load]);
  // While a job runs, the screen reads again every 4 seconds.
  const running = screen?.job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [running, load]);
  useEffect(() => { if (screen) document.title = `${screen.name} · gcontext`; }, [screen]);
  // The pins of the map: each file of a failing item gets the number of the item in the list.
  const pins = useMemo(() => {
    const out = new Map<string, number[]>();
    screen?.failing.forEach((item, index) => { for (const file of item.files ?? []) out.set(file, [...(out.get(file) ?? []), index + 1]); });
    return out;
  }, [screen]);

  if (!screen) return <div className="s-app"><Top /><main className="s-main">{error ? <p className="s-error">{error}</p> : <p className="s-muted">Reading the project…</p>}</main></div>;
  const act = async (action: string, body: Record<string, unknown>, done: string) => {
    setNote(null);
    try { await workspace(action, { project, ...body }); setNote(done); await load(); }
    catch (failure) { setNote(errorText(failure)); }
  };
  const openSession = (id: string) => go({ screen: "project", key: project, view: "session", id, transcript: true });
  const show = (id: string) => {
    setOpen(id);
    window.requestAnimationFrame(() => document.getElementById(`item-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const onFiles = new Set(screen.map?.now.files.map((file) => file.path) ?? []);
  const outside = [...pins.entries()].filter(([file]) => !onFiles.has(file)).map(([path, numbers]) => ({ path, numbers }));
  const check = () => act("screen-check", {}, "Checking the new sessions. This takes a few minutes; the page updates by itself.");

  return <div className="s-app">
    <Top name={screen.name} />
    <main className="s-main">
      <Header screen={screen} onCheck={check} onShow={show}
        onAuto={(on) => act("screen-auto", { on }, on ? "The check after each session is on." : "The check after each session is off.")} />
      {note && <p className="s-note" role="status">{note}</p>}

      {screen.map && <Section id="map" title="The context map" lead="Every context file, by how many links an agent follows from the files loaded at the start. A file far away or out of reach is one agents search for. Hover a file to see its links; click a pin to open its problem.">
        <ContextMap map={screen.map} pins={pins} outside={outside} onPin={(number) => { const item = screen.failing[number - 1]; if (item) show(item.id); }} />
      </Section>}

      <Section id="failing" title="Failing" count={screen.failing.length} tone="bad"
        lead="Problems agents had in past sessions, worst first. Apply a fix and gcontext watches the next sessions to see if it held.">
        {!screen.failing.length && <p className="s-empty">Nothing fails right now. New sessions are checked as they end.</p>}
        <ol className="f-list">
          {screen.failing.map((item, index) => <FailingItem key={item.id} number={index + 1} item={item} project={project} job={screen.job} open={open === item.id}
            onToggle={() => setOpen(open === item.id ? null : item.id)} openSession={openSession}
            onDone={async (text) => { setNote(text); await load(); }} onDismiss={() => act("screen-dismiss", { id: item.id }, "Marked as not a problem. It is under Details.")} />)}
        </ol>
      </Section>

      <Section id="watching" title="Fixed, watching" count={screen.watching.length} tone="new" lead="Each fix you applied: whether the problem came back in later sessions, and what it did to the questions.">
        {!screen.watching.length && <p className="s-empty">No fix applied yet. When you apply one, it moves here and later sessions show if it held.</p>}
        <ul className="w-list">{screen.watching.map((item) => <li key={item.id} data-watch={item.status}>
          <span className={`s-pill s-pill-${item.status}`}>{item.status === "held" ? "Held" : item.status === "came-back" ? "Came back" : "Waiting"}</span>
          <div>
            <h3>{item.title}</h3>
            <p>{item.text} <span className="s-muted">Applied on {day(item.appliedAt)}.</span></p>
            {item.effect && <p className="w-effect" data-effect>Questions: {item.effect.before.found} of {item.effect.before.answered} found before this fix, {item.effect.after.found} of {item.effect.after.answered} after{item.effect.left ? ` (${plural(item.effect.left, "question")} not run on both maps yet)` : ""}.</p>}
            {item.sessionId && <button type="button" className="s-link" onClick={() => openSession(item.sessionId!)}>Open session {item.sessionId.slice(0, 8)}</button>}
          </div>
        </li>)}</ul>
      </Section>

      {screen.questions && <Section id="questions" title="Questions" count={screen.questions.list.length} tone="q"
        lead="Questions an agent must be able to answer from your context files. They run on the map from before your fixes and on the current files, so you see if the fixes helped.">
        <QuestionsSection project={project} questions={screen.questions} files={screen.map?.now.files.map((file) => file.path) ?? []}
          running={screen.job?.kind === "questions" && screen.job.state === "running"} openSession={openSession}
          onChanged={async (text) => { if (text) setNote(text); await load(); }} />
        {screen.job?.kind === "questions" && screen.job.state === "failed" && <p className="s-error">The last run failed: {screen.job.error}</p>}
      </Section>}

      <Section id="working" title="Working" count={screen.working.length} tone="ok" lead="Rules agents obey. Keep them as they are.">
        {!screen.working.length && <p className="s-empty">No rule has been obeyed in two sessions in a row yet.</p>}
        <ul className="k-list">{screen.working.map((item) => <li key={item.id} data-working={item.id}>
          <h3>{item.title}</h3>
          <p>{item.sentence}{item.where && <span className="s-muted"> In <code>{item.where}</code>.</span>}</p>
        </li>)}</ul>
      </Section>

      {screen.edition === "handbook" && screen.handbook && <Fold title="Your handbook" lead="What your sessions added to the handbook, with undo, and the rules of the handbook.">
        <p className="s-actions"><a className="s-button" href={routeHash({ screen: "home", name: screen.handbook })}>Open what was added, with undo</a>
          <a className="s-button s-button-quiet" href={routeHash({ screen: "home", name: screen.handbook, tab: "rules" })}>Rules of the handbook</a></p>
      </Fold>}

      <Fold title="Details" lead="More views of the same data. You do not need them to fix anything.">
        <ul className="s-details">
          <li><a href={routeHash({ screen: "project", key: project, view: "map" })}>Map explorer and saved maps</a>: every file of the project, the saved maps, question generation with a model.</li>
          <li><a href={routeHash({ screen: "project", key: project, view: "history" })}>History</a>: the score over time.</li>
          {screen.edition === "handbook" && screen.handbook && <li><a href={routeHash({ screen: "instances", classic: true })}>Handbook sessions and review</a>: the older handbook tools.</li>}
          <li>Folder: <code>{screen.path}</code></li>
        </ul>
        {screen.dismissed.length > 0 && <>
          <h4>Marked as not a problem</h4>
          <ul className="s-details">{screen.dismissed.map((item) => <li key={item.id}>{item.title}{" "}
            <button type="button" className="s-link" onClick={() => act("screen-dismiss", { id: item.id, undo: true }, "It is back under Failing.")}>Put back</button></li>)}</ul>
        </>}
      </Fold>
    </main>
  </div>;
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

function Header({ screen, onCheck, onAuto, onShow }: { screen: Screen; onCheck: () => void; onAuto: (on: boolean) => void; onShow: (id: string) => void }) {
  const { header, job, questions } = screen;
  const checking = job?.kind === "check" && job.state === "running";
  const counts = header.counts ?? { failing: screen.failing.length, working: screen.working.length, watching: screen.watching.length };
  const now = questions ? score(questions.now) : null, before = questions?.before ? score(questions.before) : null;
  const next = header.next;
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const trend = header.trend;
  return <section className="h" data-header>
    <div className="h-top">
      <div>
        <h1 className="s-title">{screen.name}</h1>
        <code className="h-path">{screen.path}</code>
      </div>
      <div className="h-check">
        <button type="button" className="s-button s-button-quiet" onClick={onCheck} disabled={checking} data-check>{checking ? "Checking…" : "Check new sessions"}</button>
        <label className="s-switch"><input type="checkbox" checked={screen.auto} onChange={(event) => onAuto(event.target.checked)} /> Check after each session</label>
      </div>
    </div>
    <p className="h-verdict" data-verdict>{verdict(screen)}</p>
    <div className="h-stats">
      <div className="h-stat h-score" data-level={header.label ?? "none"}>
        <span className="h-label">Score</span>
        <span className="h-value"><b>{header.score ?? "?"}</b>{trend && trend.delta !== 0 && <span className={trend.delta > 0 ? "h-up" : "h-down"} title={`${trend.previous} on ${day(trend.at)}`}>{trend.delta > 0 ? "+" : ""}{trend.delta}</span>}</span>
        <small title={header.sample.why ?? undefined}>{header.sample.text}{trend && trend.delta === 0 ? ", no change" : trend ? ` since ${day(trend.at)}` : ""}</small>
      </div>
      <button type="button" className="h-stat" onClick={() => jump("questions")} data-stat="questions">
        <span className="h-label">Questions found</span>
        <span className="h-value"><b>{now?.answered ? `${now.found} of ${now.answered}` : "none run"}</b></span>
        <small>{before?.answered ? `${before.found} of ${before.answered} before your fixes` : questions?.list.length ? "no run before your fixes" : "no question yet"}</small>
      </button>
      <button type="button" className="h-stat h-bad" onClick={() => jump("failing")} data-stat="failing"><span className="h-label">Failing</span><span className="h-value"><b>{counts.failing}</b></span><small>to fix</small></button>
      <button type="button" className="h-stat h-ok" onClick={() => jump("working")} data-stat="working"><span className="h-label">Working</span><span className="h-value"><b>{counts.working}</b></span><small>keep as is</small></button>
      <button type="button" className="h-stat h-new" onClick={() => jump("watching")} data-stat="watching"><span className="h-label">Watching</span><span className="h-value"><b>{counts.watching}</b></span><small>fixes applied</small></button>
      <div className="h-stat h-meta">
        <span className="h-label">Checks</span>
        <span className="h-value"><b>{plural(header.sessions.total ?? header.sessions.checked, "session")}</b></span>
        <small>last on {time(header.checkedAt)}, {tokens(header.tokens)} used</small>
      </div>
    </div>
    {job?.kind === "check" && job.state === "failed" && <p className="s-error">The last check failed: {job.error}</p>}
    {next && <div className="h-next" data-next={next.kind}>
      <span className="h-next-label">Next step</span>
      <p>{next.text}</p>
      {next.kind === "fix" && next.id && <button type="button" className="s-button" onClick={() => onShow(next.id!)}>Show the fix</button>}
      {(next.kind === "add-questions" || next.kind === "run-questions") && <button type="button" className="s-button" onClick={() => jump("questions")}>{next.kind === "add-questions" ? "Add questions" : "Go to the run"}</button>}
      {(next.kind === "check" || next.kind === "wait") && <button type="button" className="s-button" onClick={onCheck} disabled={checking}>Check new sessions</button>}
    </div>}
  </section>;
}

function Section({ id, title, count, tone, lead, children }: { id: string; title: string; count?: number; tone?: string; lead: string; children: ReactNode }) {
  return <section className="s-section" id={id} data-section={title}>
    <h2>{tone && <span className={`s-dot s-dot-${tone}`} aria-hidden />}{title}{count !== undefined && <small>{count}</small>}</h2>
    <p className="s-lead">{lead}</p>
    {children}
  </section>;
}

function Fold({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return <details className="s-fold" data-fold={title}>
    <summary>{title}</summary>
    <p className="s-lead">{lead}</p>
    {children}
  </details>;
}

function EvidenceList({ evidence, openSession }: { evidence: Evidence[]; openSession: (id: string) => void }) {
  if (!evidence.length) return null;
  return <ul className="s-evidence">
    {evidence.map((item, index) => <li key={index}>
      {item.text && <span>{item.text}</span>}
      {item.sessionId && <button type="button" className="s-link" onClick={() => openSession(item.sessionId!)} title="Open this session in show context">
        Session {item.sessionId.slice(0, 8)}{item.startedAt ? `, ${day(item.startedAt)}` : ""}{item.times && item.times > 1 ? `, ${item.times} times` : ""}</button>}
      {item.quotes?.map((quote, i) => <code key={i} className="s-quote">{quote}</code>)}
      {item.why && <span className="s-muted">{item.why}</span>}
    </li>)}
  </ul>;
}

function Diff({ text }: { text: string }) {
  return <pre className="s-diff">{text.split("\n").map((line, i) => <span key={i} className={line.startsWith("+") && !line.startsWith("+++") ? "s-add" : line.startsWith("-") && !line.startsWith("---") ? "s-del" : "s-ctx"}>{line}{"\n"}</span>)}</pre>;
}

function CopyPrompt({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  return <button type="button" className="s-button s-button-quiet" onClick={async () => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setCopied(true);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }}>{copied ? "Copied" : "Copy prompt for my agent"}</button>;
}

type Draft = { ready: boolean; files: Array<{ path: string; patch: string; status: string }> };

function FailingItem({ number, item, project, job, open, onToggle, openSession, onDone, onDismiss }: {
  number: number; item: Item; project: string; job: Job; open: boolean; onToggle: () => void; openSession: (id: string) => void; onDone: (text: string) => Promise<void>; onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const fix = item.fix;
  const preparing = job?.kind === "prepare" && job.id === item.id && job.state === "running";
  const prepared = job?.kind === "prepare" && job.id === item.id && job.state === "done";
  // When the agent is done, the prepared change is read once.
  useEffect(() => {
    if (!prepared || draft) return;
    workspace<Draft>("screen-draft", { project }).then(setDraft, (failure) => setProblem(errorText(failure)));
  }, [prepared, draft, project]);
  const apply = async (files?: string[]) => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-apply", { project, id: item.id, ...(files && { files }), ...(fix?.how === "diff" && fix.diff && { shown: fix.diff }) }); await onDone("Fix applied. It moved to Fixed, watching."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  const prepare = async () => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-prepare", { project, id: item.id, reportId: item.reportId }); await onDone("An agent prepares the change in a copy of the project. This takes a few minutes."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  const files = item.files ?? [];
  return <li className={open ? "f-item is-open" : "f-item"} id={`item-${item.id}`} data-failing={item.id}>
    <button type="button" className="f-head" aria-expanded={open} onClick={onToggle}>
      <span className="f-num" aria-label={`Item ${number}`}>{number}</span>
      <span className="f-text">
        <span className="f-kind">{KIND[item.kind]}</span>
        <b>{item.title}</b>
        <span className="f-sentence">{item.sentence}</span>
        {files.length > 0 && <span className="f-files">{files.slice(0, 4).map((file) => <code key={file}>{file}</code>)}{files.length > 4 && <span className="s-muted">and {files.length - 4} more</span>}</span>}
      </span>
      <span className="f-toggle" aria-hidden>{open ? "Hide" : "Evidence and fix"}</span>
    </button>
    {open && <div className="f-body">
      <p className="s-muted s-small">{FOUND[item.kind]}</p>
      <EvidenceList evidence={item.evidence} openSession={openSession} />
      {fix && <div className="s-fix">
        <h4>The fix</h4>
        {fix.how === "diff" && fix.diff && <>{fix.file !== item.where && <p className="s-muted">Say the rule closer to the work, in <code>{fix.file}</code>, and more exactly.</p>}<Diff text={fix.diff} /></>}
        {fix.how !== "diff" && fix.text && <p>{fix.text}</p>}
        {draft?.ready && <>{draft.files.map((file) => <div key={file.path}><p className="s-muted"><code>{file.path}</code> ({file.status})</p><Diff text={file.patch} /></div>)}</>}
        {prepared && draft && !draft.ready && <p className="s-muted">The agent changed no file.</p>}
        <div className="s-actions">
          {(fix.how === "diff" || fix.how === "rerun") && <button type="button" className="s-button" disabled={busy} onClick={() => apply()}>Apply fix</button>}
          {fix.how === "agent" && !draft?.ready && <button type="button" className="s-button" disabled={busy || preparing} onClick={prepare}>{preparing ? "Preparing the change…" : "Apply fix"}</button>}
          {fix.how === "agent" && draft?.ready && <button type="button" className="s-button" disabled={busy} onClick={() => apply(draft.files.map((file) => file.path))}>Write these files</button>}
          <CopyPrompt text={fix.prompt} />
          <button type="button" className="s-button s-button-quiet" onClick={onDismiss}>Not a problem</button>
        </div>
        {fix.how === "agent" && !draft?.ready && !preparing && <p className="s-muted s-small">Apply fix lets an agent prepare the change in a copy of the project. You see the diff before any file changes.</p>}
        {job?.kind === "prepare" && job.id === item.id && job.state === "failed" && <p className="s-error">{job.error}</p>}
        {problem && <p className="s-error">{problem}</p>}
      </div>}
    </div>}
  </li>;
}
