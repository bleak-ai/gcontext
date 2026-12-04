// The two screens of gcontext: the projects, and one project. A project screen reads from top to bottom: the score,
// what fails (with the evidence and a fix), what works, the fixes that are watched, then folded questions and details.
// The data comes from `context-health screen` (health/src/screen.mjs) through the viewer server (server/screen.ts).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { go, routeHash } from "./common.tsx";
import { workspace } from "./workspace.tsx";
import "./simple.css";

type Evidence = { sessionId?: string; startedAt?: string | null; times?: number; quotes?: string[]; why?: string; kind?: string; text?: string };
type Fix = { how: "diff" | "rerun" | "agent" | "prompt"; file?: string; diff?: string; text?: string; prompt: string; questionId?: string; files?: string[] };
type Item = { id: string; kind: "rule" | "stale" | "report"; reportId?: string; title: string; sentence: string; where?: string; evidence: Evidence[]; fix?: Fix };
type Watch = { id: string; kind: string; title: string; appliedAt: string; status: "held" | "came-back" | "waiting"; text: string; sessionId?: string };
type Job = { kind: "check" | "prepare"; id: string | null; state: "running" | "done" | "failed"; at: string; error: string | null } | null;
type Screen = {
  name: string; root: string; key: string; path: string; edition: "basic" | "handbook"; handbook: string | null; auto: boolean; job: Job;
  header: { score: number | null; label: string | null; sample: { early: boolean; text: string; why: string | null }; tokens: number; checkedAt: string | null; sessions: { checked: number } };
  failing: Item[]; working: Item[]; watching: Watch[]; dismissed: Array<{ id: string; title: string; at: string }>;
};
type ProjectRow = { key: string; name: string; path: string; handbook: string | null; score: number | null; label: string | null; toFix: number; sample: string; at: string | null };

// How gcontext found an item, in one line, so the person knows what to trust.
const FOUND: Record<Item["kind"], string> = {
  rule: "How it was found: after each session, a model (Sonnet) reads what the agent did and checks it against each rule that was loaded in that session.",
  stale: "How it was found: from git, with no model. A file moved or is marked old, and a link or a question still points to the old place.",
  report: "How it was found: a model lists what each session needed, then code measures whether a link led the agent to the file or it had to search.",
};
const LABEL: Record<string, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const day = (at?: string | null) => at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
const time = (at?: string | null) => at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";
const tokens = (n: number) => n >= 1000 ? `${Math.round(n / 1000).toLocaleString("en-US")}k tokens` : `${n} tokens`;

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
      <h1>Your projects</h1>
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

  if (!screen) return <div className="s-app"><Top /><main className="s-main">{error ? <p className="s-error">{error}</p> : <p className="s-muted">Reading the project…</p>}</main></div>;
  const act = async (action: string, body: Record<string, unknown>, done: string) => {
    setNote(null);
    try { await workspace(action, { project, ...body }); setNote(done); await load(); }
    catch (failure) { setNote(errorText(failure)); }
  };
  const openSession = (id: string) => go({ screen: "project", key: project, view: "session", id, transcript: true });
  return <div className="s-app">
    <Top name={screen.name} />
    <main className="s-main">
      <Header screen={screen} onCheck={() => act("screen-check", {}, "Checking the new sessions. This takes a few minutes; the page updates by itself.")}
        onAuto={(on) => act("screen-auto", { on }, on ? "The check after each session is on." : "The check after each session is off.")} />
      {note && <p className="s-note" role="status">{note}</p>}

      <Section title="Failing" count={screen.failing.length} tone="bad"
        lead="Problems agents had in past sessions, worst first. Apply a fix and gcontext watches the next sessions to see if it held.">
        {!screen.failing.length && <p className="s-muted">Nothing fails right now.</p>}
        {screen.failing.map((item) => <FailingItem key={item.id} item={item} project={project} job={screen.job} openSession={openSession}
          onDone={async (text) => { setNote(text); await load(); }} onDismiss={() => act("screen-dismiss", { id: item.id }, "Marked as not a problem. It is under Details.")} />)}
      </Section>

      <Section title="Working" count={screen.working.length} tone="ok" lead="Rules agents obey. Keep them as they are.">
        {!screen.working.length && <p className="s-muted">No rule has been obeyed in two sessions in a row yet.</p>}
        {screen.working.map((item) => <article key={item.id} className="s-item s-item-ok" data-working={item.id}>
          <h3>{item.title}</h3>
          <p>{item.sentence}</p>
          {item.where && <p className="s-muted">In {item.where}</p>}
          <p className="s-muted s-small">{FOUND[item.kind]}</p>
          <EvidenceList evidence={item.evidence} openSession={openSession} />
        </article>)}
      </Section>

      <Section title="Fixed, watching" count={screen.watching.length} tone="new" lead="Each fix you applied, and whether the problem came back in later sessions.">
        {!screen.watching.length && <p className="s-muted">No fix applied yet.</p>}
        {screen.watching.map((item) => <article key={item.id} className="s-item" data-watch={item.status}>
          <h3><span className={`s-pill s-pill-${item.status}`}>{item.status === "held" ? "Held" : item.status === "came-back" ? "Came back" : "Waiting"}</span> {item.title}</h3>
          <p>{item.text}</p>
          {item.sessionId && <button type="button" className="s-link" onClick={() => openSession(item.sessionId!)}>Open session {item.sessionId.slice(0, 8)}</button>}
        </article>)}
      </Section>

      {screen.edition === "handbook" && screen.handbook && <Fold title="Your handbook" lead="What your sessions added to the handbook, with undo, and the rules of the handbook.">
        <p><a className="s-button" href={routeHash({ screen: "home", name: screen.handbook })}>Open what was added, with undo</a>{" "}
          <a className="s-button s-button-quiet" href={routeHash({ screen: "home", name: screen.handbook, tab: "rules" })}>Rules of the handbook</a></p>
      </Fold>}

      <Questions project={project} />

      <Fold title="Details" lead="More views of the same data. You do not need them to fix anything.">
        <ul className="s-details">
          <li><a href={routeHash({ screen: "project", key: project, view: "map" })}>Context map</a>: every context file and how far it is from the start of a session.</li>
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

function Header({ screen, onCheck, onAuto }: { screen: Screen; onCheck: () => void; onAuto: (on: boolean) => void }) {
  const { header, job } = screen;
  const checking = job?.kind === "check" && job.state === "running";
  return <section className="s-header" data-header>
    <div>
      <h1>{screen.name}</h1>
      <p className="s-muted">How well agents find and use the context of this project, from 0 to 100.</p>
    </div>
    <div className="s-header-score">
      <Score score={header.score} label={header.label} />
      <div className="s-sample">
        <b>{header.sample.text}</b>
        {header.sample.why && <span>{header.sample.why}</span>}
      </div>
    </div>
    <div className="s-header-side">
      <button type="button" className="s-button" onClick={onCheck} disabled={checking} data-check>{checking ? "Checking…" : "Check new sessions"}</button>
      <span className="s-muted">Last check {time(header.checkedAt)}. The checks used {tokens(header.tokens)}.</span>
      {job?.kind === "check" && job.state === "failed" && <span className="s-error">The last check failed: {job.error}</span>}
      <label className="s-switch"><input type="checkbox" checked={screen.auto} onChange={(event) => onAuto(event.target.checked)} /> Check after each session</label>
    </div>
  </section>;
}

function Section({ title, count, tone, lead, children }: { title: string; count: number; tone: string; lead: string; children: ReactNode }) {
  return <section className="s-section" data-section={title}>
    <h2><span className={`s-dot s-dot-${tone}`} aria-hidden />{title} <small>{count}</small></h2>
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
        session {item.sessionId.slice(0, 8)}{item.startedAt ? ` · ${day(item.startedAt)}` : ""}{item.times && item.times > 1 ? ` · ${item.times} times` : ""}</button>}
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

function FailingItem({ item, project, job, openSession, onDone, onDismiss }: {
  item: Item; project: string; job: Job; openSession: (id: string) => void; onDone: (text: string) => Promise<void>; onDismiss: () => void;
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
  return <article className="s-item s-item-bad" data-failing={item.id}>
    <h3>{item.title}</h3>
    <p>{item.sentence}</p>
    <p className="s-muted s-small">{FOUND[item.kind]}</p>
    <EvidenceList evidence={item.evidence} openSession={openSession} />
    {fix && <div className="s-fix">
      <h4>The fix</h4>
      {fix.how === "diff" && fix.diff && <><p className="s-muted">{fix.file === item.where ? "" : `Say the rule closer to the work, in ${fix.file}, and more exactly.`}</p><Diff text={fix.diff} /></>}
      {fix.how !== "diff" && fix.text && <p>{fix.text}</p>}
      {draft?.ready && <>{draft.files.map((file) => <div key={file.path}><p className="s-muted">{file.path} ({file.status})</p><Diff text={file.patch} /></div>)}</>}
      {prepared && draft && !draft.ready && <p className="s-muted">The agent changed no file.</p>}
      <div className="s-actions">
        {fix.how === "diff" && <button type="button" className="s-button" disabled={busy} onClick={() => apply()}>Apply fix</button>}
        {fix.how === "rerun" && <button type="button" className="s-button" disabled={busy} onClick={() => apply()}>Apply fix</button>}
        {fix.how === "agent" && !draft?.ready && <button type="button" className="s-button" disabled={busy || preparing} onClick={prepare}>{preparing ? "Preparing the change…" : "Apply fix"}</button>}
        {fix.how === "agent" && draft?.ready && <button type="button" className="s-button" disabled={busy} onClick={() => apply(draft.files.map((file) => file.path))}>Write these files</button>}
        <CopyPrompt text={fix.prompt} />
        <button type="button" className="s-button s-button-quiet" onClick={onDismiss}>Not a problem</button>
      </div>
      {fix.how === "agent" && !draft?.ready && !preparing && <p className="s-muted s-small">Apply fix lets an agent prepare the change in a copy of the project. You see the diff before any file changes.</p>}
      {job?.kind === "prepare" && job.id === item.id && job.state === "failed" && <p className="s-error">{job.error}</p>}
      {problem && <p className="s-error">{problem}</p>}
    </div>}
  </article>;
}

// ---------- questions ----------

type BenchQuestion = { id: string; question: string; expected: string; result?: { status?: string; answer?: string | null } | null; verdict?: string };
type BenchState = { questions?: BenchQuestion[]; versions?: Array<{ id: string; name: string }> } & Record<string, unknown>;

function Questions({ project }: { project: string }) {
  const [state, setState] = useState<BenchState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState(""), [expected, setExpected] = useState("");
  const load = useCallback(() => workspace<BenchState>("health-bench-state", { project }).then(setState, (failure) => setProblem(errorText(failure))), [project]);
  const add = async () => {
    setProblem(null);
    try { await workspace("health-bench-add", { project, question, expected }); setQuestion(""); setExpected(""); await load(); }
    catch (failure) { setProblem(errorText(failure)); }
  };
  const questions = state?.questions ?? [];
  return <details className="s-fold" data-fold="Questions" onToggle={(event) => { if ((event.target as HTMLDetailsElement).open && !state) void load(); }}>
    <summary>Questions</summary>
    <p className="s-lead">Questions a good context must let an agent answer, each with the file or words where the answer is. Run them to test a change before new sessions arrive.</p>
    {problem && <p className="s-error">{problem}</p>}
    {state && !questions.length && <p className="s-muted">No question yet.</p>}
    {questions.length > 0 && <ul className="s-details">{questions.map((q) => <li key={q.id}><b>{q.question}</b> <span className="s-muted">expects "{q.expected}"</span>
      {q.verdict && <span className={`s-pill s-pill-${q.verdict === "found" ? "held" : q.verdict === "missed" ? "came-back" : "waiting"}`}>{q.verdict === "not-run" ? "not run on the current files" : q.verdict}</span>}</li>)}</ul>}
    <div className="s-addq">
      <input placeholder="A question, for example: how do I run the app?" value={question} onChange={(event) => setQuestion(event.target.value)} />
      <input placeholder="Where the answer is: a file or a few words" value={expected} onChange={(event) => setExpected(event.target.value)} />
      <button type="button" className="s-button s-button-quiet" disabled={!question.trim() || !expected.trim()} onClick={add}>Add question</button>
    </div>
    <p className="s-muted s-small">To run the questions, open <a href={routeHash({ screen: "project", key: project, view: "map" })}>Context map</a> under Details and choose Run. A run makes model calls.</p>
  </details>;
}
