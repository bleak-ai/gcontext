// The parts of the project screen that show items: a list on the left that the arrow keys move through, and the detail
// of the chosen item on the right (what fails, where it is on the map, the evidence, the fix).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { MapData } from "./simple-map.tsx";
import { day, errorText, plural, type Evidence, type Item, type Job, type Watch } from "./simple-types.ts";
import { workspace } from "./workspace.tsx";

// How gcontext found an item, in one line, so the person knows what to trust.
const FOUND: Record<Item["kind"], string> = {
  rule: "Found by a model (Sonnet) that reads what the agent did after each session and checks it against each rule that was loaded.",
  stale: "Found from git, with no model: a file moved or is marked old, and a link or a question still points to the old place.",
  report: "Found by a model that lists what each session needed, then by code that measures whether a link led the agent to the file or it had to search.",
};
export const KIND: Record<Item["kind"], string> = { rule: "Broken rule", stale: "Old pointer", report: "Hard to find" };
const STATUS: Record<Watch["status"], string> = { held: "Held", "came-back": "Came back", waiting: "Waiting" };

// ---------- the list and the detail ----------

// Two panes: the list and the chosen item. On a narrow window the detail replaces the list, with a way back.
export function Panes({ list, detail, showing, onBack }: { list: ReactNode; detail: ReactNode; showing: boolean; onBack: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // On a narrow window the chosen item takes the place of the list: it comes into view from its top.
  useEffect(() => {
    if (showing && window.matchMedia?.("(max-width: 820px)").matches) box.current?.scrollIntoView({ block: "start" });
  }, [showing]);
  return <div className="p-panes" data-showing={showing ? "detail" : "list"} ref={box}>
    <div className="p-list-pane">{list}</div>
    <div className="p-detail-pane">
      <button type="button" className="p-back s-link" onClick={onBack}>Back to the list</button>
      {detail}
    </div>
  </div>;
}

// A list of rows. The arrow keys move the choice, Home and End go to the ends.
export function RowList<T extends { id: string }>({ label, rows, chosen, onChoose, row, head }: {
  label: string; rows: T[]; chosen: string | null; onChoose: (id: string) => void; row: (item: T, index: number) => ReactNode; head?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent) => {
    const at = rows.findIndex((item) => item.id === chosen);
    const to = event.key === "ArrowDown" ? Math.min(rows.length - 1, at + 1) : event.key === "ArrowUp" ? Math.max(0, at - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : null;
    if (to === null || !rows[to]) return;
    event.preventDefault();
    onChoose(rows[to].id);
    box.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(rows[to].id)}"]`)?.focus();
  };
  return <div className="p-list">
    {head}
    <div ref={box} role="listbox" aria-label={label} onKeyDown={move}>
      {rows.map((item, index) => <div key={item.id} role="option" aria-selected={item.id === chosen} tabIndex={item.id === chosen || (!chosen && index === 0) ? 0 : -1}
        className="p-row" data-row={item.id} onClick={() => onChoose(item.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onChoose(item.id); } }}>
        {row(item, index)}
      </div>)}
    </div>
  </div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="p-empty"><b>{title}</b>{children && <p>{children}</p>}</div>;
}

// ---------- the way an agent reaches a file ----------

// From the start files to each file, the same count of steps as the map: one per link, none for an @ import.
function routesOf(map: MapData) {
  const before = new Map<string, string | null>(map.entries.map((entry) => [entry, null]));
  const steps = new Map<string, number>(map.entries.map((entry) => [entry, 0]));
  const next = new Map<string, MapData["links"]>();
  for (const link of map.links) next.set(link.from, [...(next.get(link.from) ?? []), link]);
  const queue = [...map.entries];
  while (queue.length) {
    const from = queue.shift()!;
    for (const link of next.get(from) ?? []) {
      const at = steps.get(from)! + (link.via === "import" ? 0 : 1);
      if (steps.has(link.to) && steps.get(link.to)! <= at) continue;
      steps.set(link.to, at);
      before.set(link.to, from);
      if (link.via === "import") queue.unshift(link.to); else queue.push(link.to);
    }
  }
  return (file: string) => {
    if (!before.has(file)) return null;
    const route: string[] = [];
    for (let at: string | null | undefined = file; at; at = before.get(at)) route.unshift(at);
    return { route, steps: steps.get(file)! };
  };
}

export function useRoutes(map: MapData | null | undefined) {
  return useMemo(() => map ? routesOf(map) : null, [map]);
}

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

// Each file of an item, with the links an agent follows to reach it from the start, or why it cannot.
export function Routes({ files, routes, onMap }: { files: string[]; routes: ReturnType<typeof useRoutes>; onMap?: (file: string) => void }) {
  if (!files.length || !routes) return null;
  return <ul className="p-routes">
    {files.slice(0, 6).map((file) => {
      const found = routes(file);
      return <li key={file}>
        <code title={file}>{file}</code>
        {file.startsWith("~") ? <span className="p-route-note">Outside the project: loaded for every project, so it is not on the map.</span>
          : !found ? <span className="p-route-note p-route-none">No link reaches it from the start files. An agent finds it only by searching or by a path you give.</span>
          : found.steps === 0 ? <span className="p-route-note">Loaded at the start of every session.</span>
          : <span className="p-route"><span className="p-route-steps">{plural(found.steps, "link")} away:</span>
            {found.route.map((step, index) => <span key={step} className={index === found.route.length - 1 ? "p-step p-step-end" : "p-step"} title={step}>{fileName(step) === "index.md" ? step.split("/").slice(-2).join("/") : fileName(step)}</span>)}
          </span>}
        {onMap && !file.startsWith("~") && <button type="button" className="s-link p-route-map" onClick={() => onMap(file)}>Show on the map</button>}
      </li>;
    })}
    {files.length > 6 && <li className="s-muted">and {files.length - 6} more files</li>}
  </ul>;
}

// ---------- the parts of a detail ----------

export function EvidenceList({ evidence, openSession }: { evidence: Evidence[]; openSession: (id: string) => void }) {
  if (!evidence.length) return null;
  return <ul className="p-evidence">
    {evidence.map((item, index) => <li key={index}>
      {item.sessionId && <button type="button" className="p-session" onClick={() => openSession(item.sessionId!)} title="Open this session: what the agent read and did">
        Session {item.sessionId.slice(0, 8)}{item.startedAt ? `, ${day(item.startedAt)}` : ""}{item.times && item.times > 1 ? `, ${item.times} times` : ""}</button>}
      {item.text && <span>{item.text}</span>}
      {item.quotes?.map((quote, i) => <q key={i} className="p-quote">{quote}</q>)}
      {item.why && <span className="s-muted">{item.why}</span>}
    </li>)}
  </ul>;
}

export function Diff({ text }: { text: string }) {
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

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section className="p-block"><h3>{title}</h3>{children}</section>;
}

// ---------- to fix ----------

export function FixRow({ item, number }: { item: Item; number: number }) {
  return <>
    <span className="f-num" aria-hidden>{number}</span>
    <span className="p-row-text"><span className="p-row-kind p-bad">{KIND[item.kind]}</span><b>{item.title}</b></span>
  </>;
}

type Draft = { ready: boolean; files: Array<{ path: string; patch: string; status: string }> };

export function FixDetail({ item, number, project, job, routes, openSession, onMap, onApplied, onDismiss }: {
  item: Item; number: number; project: string; job: Job; routes: ReturnType<typeof useRoutes>; openSession: (id: string) => void; onMap: (file: string) => void;
  onApplied: (text: string) => Promise<void>; onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const fix = item.fix;
  const preparing = job?.kind === "prepare" && job.id === item.id && job.state === "running";
  const prepared = job?.kind === "prepare" && job.id === item.id && job.state === "done";
  useEffect(() => { setDraft(null); setProblem(null); }, [item.id]);
  // When the agent is done, the prepared change is read once.
  useEffect(() => {
    if (!prepared || draft) return;
    workspace<Draft>("screen-draft", { project }).then(setDraft, (failure) => setProblem(errorText(failure)));
  }, [prepared, draft, project]);
  const apply = async (files?: string[]) => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-apply", { project, id: item.id, ...(files && { files }), ...(fix?.how === "diff" && fix.diff && { shown: fix.diff }) }); await onApplied("Fix applied. It is under Watching now, and the next problem is open."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  const prepare = async () => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-prepare", { project, id: item.id, reportId: item.reportId }); await onApplied("An agent prepares the change in a copy of the project. This takes a few minutes; the diff shows here when it is ready."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  return <article className="p-detail" data-failing={item.id}>
    <header className="p-detail-head">
      <span className="f-num f-num-big" aria-hidden>{number}</span>
      <div>
        <span className="p-row-kind p-bad">{KIND[item.kind]}</span>
        <h2>{item.title}</h2>
        <p>{item.sentence}</p>
      </div>
    </header>
    {(item.files?.length ?? 0) > 0 && <Block title="Where an agent meets it"><Routes files={item.files!} routes={routes} onMap={onMap} /></Block>}
    {item.evidence.length > 0 && <Block title="Evidence from your sessions"><EvidenceList evidence={item.evidence} openSession={openSession} /></Block>}
    {fix && <Block title="The fix">
      {fix.how === "diff" && fix.diff && <>{fix.file !== item.where && <p className="s-muted">Say the rule closer to the work, in <code>{fix.file}</code>, and more exactly.</p>}<Diff text={fix.diff} /></>}
      {fix.how !== "diff" && fix.text && <p>{fix.text}</p>}
      {draft?.ready && draft.files.map((file) => <div key={file.path}><p className="s-muted"><code>{file.path}</code> ({file.status})</p><Diff text={file.patch} /></div>)}
      {prepared && draft && !draft.ready && <p className="s-muted">The agent changed no file.</p>}
    </Block>}
    <p className="s-muted s-small p-found">{FOUND[item.kind]}</p>
    {fix && <footer className="p-actions">
      {(fix.how === "diff" || fix.how === "rerun") && <button type="button" className="s-button" disabled={busy} onClick={() => apply()}>Apply fix</button>}
      {fix.how === "agent" && !draft?.ready && <button type="button" className="s-button" disabled={busy || preparing} onClick={prepare}>{preparing ? "Preparing the change…" : "Apply fix"}</button>}
      {fix.how === "agent" && draft?.ready && <button type="button" className="s-button" disabled={busy} onClick={() => apply(draft.files.map((file) => file.path))}>Write these files</button>}
      <CopyPrompt text={fix.prompt} />
      <button type="button" className="s-button s-button-quiet" onClick={onDismiss}>Not a problem</button>
      {job?.kind === "prepare" && job.id === item.id && job.state === "failed" && <p className="s-error">{job.error}</p>}
      {problem && <p className="s-error">{problem}</p>}
    </footer>}
  </article>;
}

// ---------- watching ----------

export function WatchRow({ item }: { item: Watch }) {
  return <>
    <span className={`s-pill s-pill-${item.status}`}>{STATUS[item.status]}</span>
    <span className="p-row-text"><b>{item.title}</b><small>Applied on {day(item.appliedAt)}</small></span>
  </>;
}

export function WatchDetail({ item, openSession }: { item: Watch; openSession: (id: string) => void }) {
  const effect = item.effect;
  return <article className="p-detail" data-watch={item.status}>
    <header className="p-detail-head">
      <div>
        <span className={`s-pill s-pill-${item.status}`}>{STATUS[item.status]}</span>
        <h2>{item.title}</h2>
        <p>{item.text}</p>
      </div>
    </header>
    <Block title="What it did to the questions">
      {effect ? <p className="p-effect" data-effect>{effect.before.found} of {effect.before.answered} found before this fix, <b>{effect.after.found} of {effect.after.answered} after</b>
        {effect.left ? ` (${plural(effect.left, "question")} not run on both maps yet)` : ""}.</p>
        : <p className="s-muted">No question has run on the maps before and after this fix yet. Run the questions to see it.</p>}
    </Block>
    <Block title="Later sessions">
      <p>{item.status === "held" ? "The problem did not come back." : item.status === "came-back" ? "The problem came back." : "No later session tested it yet. Work as usual: each session that ends is checked."}</p>
      {item.sessionId && <button type="button" className="p-session" onClick={() => openSession(item.sessionId!)}>Session {item.sessionId.slice(0, 8)}</button>}
    </Block>
    <p className="s-muted s-small p-found">Applied on {day(item.appliedAt)}.</p>
  </article>;
}

// ---------- working ----------

export function WorkRow({ item }: { item: Item }) {
  return <span className="p-row-text"><b>{item.title}</b>{item.where && <small>{item.where}</small>}</span>;
}

export function WorkDetail({ item, openSession }: { item: Item; openSession: (id: string) => void }) {
  return <article className="p-detail" data-working={item.id}>
    <header className="p-detail-head">
      <div>
        <span className="p-row-kind p-ok">Rule that works</span>
        <h2>{item.title}</h2>
        <p>{item.sentence}</p>
      </div>
    </header>
    {item.where && <Block title="Where it is"><p><code>{item.where}</code></p></Block>}
    {item.evidence.length > 0 && <Block title="Sessions that obeyed it"><EvidenceList evidence={item.evidence} openSession={openSession} /></Block>}
    <p className="s-muted s-small p-found">{FOUND.rule}</p>
  </article>;
}
