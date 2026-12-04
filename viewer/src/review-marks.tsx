// The marks of a review: Good, Bad, and Why on a file, a change, or a selection.
// One button on each file and each change opens one bar at the cursor. A choice in the bar turns the bar
// into one panel at the same place. The marks are saved in review/marks.json of the capture (src/gateway/proposal/
// marks.ts). A mark shows as saved only after the server answers. Accept opens a panel with what it writes.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ListChecks, MessageCircleQuestion, SquareCheckBig, TriangleAlert, X } from "lucide-react";
import { blockKey, markOf as newMark, type Block, type ChangeKind, type Mark, type MarkValue } from "../../src/gateway/proposal/changes.ts";
import type { AcceptPreview, BlockRef, Job, ReviewExplanation, ReviewMarks, ReviewPrompt, ReviewProposal } from "../server/contract.ts";
import { workspace } from "./workspace.tsx";
import { ReviewJob, RuleLines, promptProblem } from "./review-loop.tsx";

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const requestId = () => crypto.randomUUID();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ---------- the store ----------

// What a mark applies to: a whole file, one change, or a selection inside one change, grown to whole blocks. id: the
// viewer ID of the change; it is never saved.
export type MarkTarget = { scope: "file" | "change" | "sel"; file: string; blocks: Block[]; id?: string };
// One change of the proposal for the counts: its viewer ID, its file, and its blocks.
export type MarkChange = { id: string; file: string; blocks: Block[]; kind?: ChangeKind };
// The one floating panel. kind: the bar, the panel of a choice, or the Accept panel. x, y: the anchor; below: the anchor
// to use when the panel does not fit above.
export type Float = { kind: "bar" | "good" | "bad" | "why"; target: MarkTarget; x: number; y: number; below: number };
type Saving = { next: Mark[]; error: string | null };
export type MarksStore = {
  loaded: boolean; error: string | null; open: boolean; hash: string; marks: Mark[]; changes: MarkChange[];
  // saving: a save that waits for the server, or that the server refused (error), with Try again.
  saving: Saving | null;
  markOf: (block: Block) => MarkValue | null; commentOf: (blocks: Block[]) => string;
  apply: (blocks: Block[], value: MarkValue | null, comment?: string) => void; retry: () => void; reload: () => void;
  float: Float | null; show: (float: Float | null) => void;
};
const MarksContext = createContext<MarksStore | null>(null);
export const useMarks = () => useContext(MarksContext);

export const toRef = (block: Block): BlockRef => ({ file: block.file, side: block.side, first: block.first, last: block.last, hashes: block.hashes });

// The marks of one capture. editable: the page allows a change of the marks (an open review). The server also says
// whether the proposal is open; both must agree.
// enabled: false while the capture has no proposal to read; then no mark button shows.
export function MarksProvider({ instance, dir, changes, editable, enabled = true, children }: { instance: string; dir: string; changes: MarkChange[]; editable: boolean; enabled?: boolean; children: ReactNode }) {
  const [state, setState] = useState<{ dir: string; value: ReviewMarks } | null>(null), [error, setError] = useState<string | null>(null), [round, setRound] = useState(0);
  const [saving, setSaving] = useState<Saving | null>(null), [float, setFloat] = useState<Float | null>(null);
  const live = useRef<{ hash: string; busy: boolean }>({ hash: "none", busy: false });
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setError(null);
    workspace<ReviewMarks>("review-marks", { instance, dir }).then((value) => { if (current) { setState({ dir, value }); live.current.hash = value.hash; } })
      .catch((problem) => { if (current) setError(`The marks could not load: ${errorText(problem)}`); });
    return () => { current = false; };
  }, [instance, dir, round, enabled]);
  // The marks of another capture never show here, and a new capture starts with no panel open.
  useEffect(() => { setFloat(null); setSaving(null); }, [dir]);
  const value = state?.dir === dir ? state.value : null;
  const marks = value?.marks ?? [];
  const byKey = useMemo(() => new Map(marks.map((mark) => [blockKey(mark), mark])), [marks]);
  const save = useCallback(async (next: Mark[]) => {
    if (live.current.busy) return;
    live.current.busy = true;
    setSaving({ next, error: null });
    try {
      const saved = await workspace<ReviewMarks>("review-marks", { instance, dir, marks: next, base: live.current.hash });
      live.current.hash = saved.hash;
      setState({ dir, value: saved }); setSaving(null);
    } catch (problem) { setSaving({ next, error: errorText(problem) }); }
    finally { live.current.busy = false; }
  }, [instance, dir]);
  const open = editable && !!value?.open;
  const store: MarksStore = {
    loaded: !!value, error, open, hash: value?.hash ?? "none", marks, changes, saving,
    markOf: (block) => byKey.get(blockKey(block))?.mark ?? null,
    commentOf: (blocks) => blocks.map((block) => byKey.get(blockKey(block))?.comment).find((text) => !!text) ?? "",
    apply: (blocks, mark, comment) => {
      if (!open) return;
      const keys = new Set(blocks.map(blockKey));
      const rest = marks.filter((item) => !keys.has(blockKey(item)));
      void save(mark ? [...rest, ...blocks.map((block) => newMark(block, mark, mark === "bad" ? comment ?? byKey.get(blockKey(block))?.comment : undefined))] : rest);
    },
    retry: () => { if (saving) void save(saving.next); },
    reload: () => setRound((n) => n + 1),
    float, show: setFloat,
  };
  return <MarksContext.Provider value={enabled ? store : null}>{children}{enabled && float && <MarkFloat store={store} float={float} instance={instance} dir={dir} />}</MarksContext.Provider>;
}

// ---------- the trigger ----------

// The words of the button of a file or a change: what Accept does with it. locked: after the decision.
export function triggerWords(blocks: Block[], markOf: (block: Block) => MarkValue | null, locked: boolean): { mark: "good" | "bad" | "mixed" | null; text: string } {
  const bad = blocks.filter((block) => markOf(block) === "bad").length, good = blocks.filter((block) => markOf(block) === "good").length, n = blocks.length;
  if (n && bad === n) return { mark: "bad", text: locked ? "Not written" : "Out" };
  if (n && good === n) return { mark: "good", text: "Good" };
  if (bad) return { mark: "mixed", text: `${bad} of ${n} lines out` };
  if (good) return { mark: "mixed", text: `${good} of ${n} good` };
  return { mark: null, text: "Mark" };
}
// The anchor of a click: the pointer. A click of the keyboard has no pointer, so it takes the middle of the element.
export const anchorOf = (event: { clientX: number; clientY: number }, element: Element) => {
  const rect = element.getBoundingClientRect();
  return event.clientX || event.clientY ? { x: event.clientX, y: event.clientY - 6, below: event.clientY + 6 } : { x: rect.left + rect.width / 2, y: rect.top, below: rect.bottom };
};
const sameTarget = (a: MarkTarget | undefined, b: MarkTarget) => !!a && a.scope === b.scope && a.file === b.file && a.id === b.id && a.blocks.length === b.blocks.length;

// The kind of the panel that a click on the button opens: the panel of its mark, with Undo in view, for a file or a
// change that is all Good or all Bad on an open review. Else the bar.
export const clickKind = (mark: "good" | "bad" | "mixed" | null, open: boolean): Float["kind"] => open && (mark === "good" || mark === "bad") ? mark : "bar";

// The one button of a file or a change. It shows when the pointer is on the change, on the current change, and on a
// marked change. A click opens the bar at the cursor, or the panel of its mark (clickKind); a second click closes it.
export function MarkTrigger({ target, label }: { target: MarkTarget; label: string }) {
  const store = useMarks();
  if (!store || !target.blocks.length) return null;
  const words = triggerWords(target.blocks, store.markOf, !store.open);
  const expanded = !!store.float && sameTarget(store.float.target, target);
  const Icon = words.mark === "bad" ? X : words.mark === "good" ? Check : SquareCheckBig;
  const kind = clickKind(words.mark, store.open);
  return <button type="button" className="mark-trigger" data-mark-trigger={target.scope} data-m={words.mark ?? undefined} aria-haspopup="true" aria-expanded={expanded} aria-label={`${label}: ${words.text}`}
    onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}
    onClick={(event) => { event.stopPropagation(); store.show(expanded && store.float?.kind === kind ? null : { kind, target, ...anchorOf(event, event.currentTarget) }); }}>
    <Icon size={15} aria-hidden="true" /><span>{words.text}</span>
  </button>;
}
// The blocks that the open bar or panel holds: they show a soft ring while it is open.
export const held = (store: MarksStore | null, block: Block) => !!store?.float && store.float.target.blocks.some((item) => blockKey(item) === blockKey(block));

// ---------- the floating panel ----------

// Place a panel at its anchor: centred on it, above it when it fits, else below. Never outside the window.
export function FloatBox({ x, y, below, kind, onClose, children }: { x: number; y: number; below: number; kind: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const place = () => {
    const element = box.current; if (!element) return;
    const w = element.offsetWidth, h = element.offsetHeight, gap = 10;
    const left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2));
    const top = y - gap - h >= 8 ? y - gap - h : Math.min(window.innerHeight - h - 8, below + gap);
    element.style.left = `${left}px`; element.style.top = `${Math.max(8, top)}px`;
  };
  useLayoutEffect(() => {
    place();
    const observer = new ResizeObserver(place); if (box.current) observer.observe(box.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } };
    const down = (event: PointerEvent) => { const at = event.target as Element | null; if (!box.current?.contains(at) && !at?.closest?.("[data-mark-trigger], [data-accept]")) onClose(); };
    document.addEventListener("keydown", key, true); document.addEventListener("pointerdown", down, true);
    return () => { document.removeEventListener("keydown", key, true); document.removeEventListener("pointerdown", down, true); };
  }, [onClose]);
  return createPortal(<div ref={box} className="mark-float" data-kind={kind} data-mark-float={kind} role={kind === "bar" ? "toolbar" : "dialog"} aria-label={kind === "bar" ? "Mark" : undefined} style={{ left: x, top: y }}>{children}</div>, document.body);
}

// The line of a Good or a Bad panel: what Accept does with the lines, and nothing more until Learn rules exists (the
// viewer review, 2026-11-15, item 10). keeps: the lines are removed lines. restores: a replacement.
export const markText = (kind: "good" | "bad", keeps: boolean, restores: boolean) => kind === "good" ? "Written at Accept."
  : keeps ? "Not removed at Accept. The old text stays." : `Not written at Accept.${restores ? " When the whole change is Bad, the previous wording stays." : ""}`;
const scopeWords = (target: MarkTarget) => target.scope === "file" ? `whole file · ${plural(target.blocks.length, "line", "lines")}` : target.scope === "sel" ? plural(target.blocks.length, "line", "lines") : `1 change · ${plural(target.blocks.length, "line", "lines")}`;
const quoteOf = (target: MarkTarget) => target.blocks.slice(0, 4).map((block) => block.text.replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+/, "")).join(" ") + (target.blocks.length > 4 ? " ..." : "");
function PanelHead({ kind, title, target, onClose, icon }: { kind: string; title: string; target?: MarkTarget; onClose: () => void; icon: ReactNode }) {
  return <div className="mark-panel-head" data-k={kind}>{icon}<span>{title}</span>{target && <span className="mark-scope">{scopeWords(target)}</span>}<span className="inspect-spacer" />
    <button type="button" className="inspect-icon" aria-label="Close" onClick={onClose}><X size={16} /></button></div>;
}
// The save of a mark: it waits for the server, or the server refused it, with Try again.
function SaveState({ store }: { store: MarksStore }) {
  if (!store.saving) return null;
  return store.saving.error
    ? <p className="mark-refused" role="alert" data-mark-refused="">{`Not saved: ${store.saving.error}`} <button type="button" className="mark-plain" onClick={store.retry}>Try again</button></p>
    : <p className="mark-wait" role="status"><span className="dock-spinner" aria-hidden="true" />Saving the mark</p>;
}

function MarkFloat({ store, float, instance, dir }: { store: MarksStore; float: Float; instance: string; dir: string }) {
  const close = useCallback(() => store.show(null), [store.show]);
  const { target } = float;
  const pick = (kind: "good" | "bad" | "why") => {
    if (kind !== "why") store.apply(target.blocks, kind);
    store.show({ ...float, kind });
  };
  const undo = () => { store.apply(target.blocks, null); close(); };
  const removed = target.blocks.every((block) => block.side === "before");
  const replaced = store.changes.some((change) => change.kind === "replacement" && change.blocks.some((block) => target.blocks.some((item) => blockKey(item) === blockKey(block))));
  let body: ReactNode;
  if (float.kind === "bar") {
    const marked = triggerWords(target.blocks, store.markOf, !store.open).mark;
    body = <div className="mark-bar">
      {store.open && <><button type="button" data-k="good" data-pick="good" aria-pressed={marked === "good"} onClick={() => pick("good")}><Check size={16} aria-hidden="true" />Good</button>
        <button type="button" data-k="bad" data-pick="bad" aria-pressed={marked === "bad"} onClick={() => pick("bad")}><X size={16} aria-hidden="true" />Bad</button></>}
      <button type="button" data-k="why" data-pick="why" onClick={() => pick("why")}><MessageCircleQuestion size={16} aria-hidden="true" />Why</button>
      <span className="mark-hint">{target.scope === "file" ? "whole file" : target.scope === "sel" ? plural(target.blocks.length, "line", "lines") : "this change"}</span>
    </div>;
  } else if (float.kind === "good") {
    body = <div className="mark-panel">
      <PanelHead kind="good" title="Good" target={target} onClose={close} icon={<Check size={16} aria-hidden="true" />} />
      <blockquote className="mark-quote">{quoteOf(target)}</blockquote>
      <p className="mark-text">{markText("good", false, false)}</p>
      <SaveState store={store} />
      <div className="mark-row"><button type="button" className="mark-plain" disabled={!!store.saving && !store.saving.error} onClick={undo}>Undo</button><span className="inspect-spacer" /><button type="button" className="mark-primary" onClick={close}>Done</button></div>
    </div>;
  } else if (float.kind === "bad") {
    body = <BadPanel store={store} target={target} close={close} undo={undo} keeps={removed} restores={replaced} />;
  } else {
    body = <div className="mark-panel">
      <PanelHead kind="why" title="Why" target={target} onClose={close} icon={<MessageCircleQuestion size={16} aria-hidden="true" />} />
      <blockquote className="mark-quote">{quoteOf(target)}</blockquote>
      <WhyBody key={`${target.scope}:${target.blocks.map(blockKey).join("|")}`} instance={instance} dir={dir} target={target} store={store} onPick={(kind) => pick(kind)} onClose={close} />
    </div>;
  }
  return <FloatBox x={float.x} y={float.y} below={float.below} kind={float.kind} onClose={close}>{body}</FloatBox>;
}

function BadPanel({ store, target, close, undo, keeps, restores }: { store: MarksStore; target: MarkTarget; close: () => void; undo: () => void; keeps: boolean; restores: boolean }) {
  const [comment, setComment] = useState(() => store.commentOf(target.blocks));
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);
  const done = () => {
    // The comment goes with the marks of the blocks. No save when it did not change.
    if (store.open && comment.trim() !== store.commentOf(target.blocks).trim() && target.blocks.every((block) => store.markOf(block) === "bad")) store.apply(target.blocks, "bad", comment);
    close();
  };
  return <div className="mark-panel">
    <PanelHead kind="bad" title="Bad" target={target} onClose={close} icon={<X size={16} aria-hidden="true" />} />
    <blockquote className="mark-quote mark-quote-bad">{quoteOf(target)}</blockquote>
    <p className="mark-text">{markText("bad", keeps, restores)}</p>
    <input ref={field} className="mark-field" placeholder="Why is it bad? (optional)" aria-label="Reason" maxLength={300} value={comment} disabled={!store.open} onChange={(event) => setComment(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); done(); } }} data-mark-comment="" />
    <SaveState store={store} />
    <div className="mark-row"><button type="button" className="mark-plain" disabled={!!store.saving && !store.saving.error} onClick={undo}>Undo</button><span className="inspect-spacer" /><button type="button" className="mark-primary" onClick={done}>Done</button></div>
  </div>;
}

// ---------- Why ----------

// Ask why on the blocks of the target: one model call, on a click. The prompt is the text of explain.md; Edit prompt
// changes it for this one call. After the answer: the answer, the keep line of rules.md that matched, and Good and Bad.
// On an open proposal, the rule change of today stays under the answer until Learn rules replaces it.
function WhyBody({ instance, dir, target, store, onPick, onClose }: { instance: string; dir: string; target: MarkTarget; store: MarksStore; onPick: (kind: "good" | "bad") => void; onClose: () => void }) {
  const selection = useMemo(() => ({ blocks: target.blocks.map(toRef) }), [target]);
  const [prompt, setPrompt] = useState<ReviewPrompt | null>(null), [text, setText] = useState(""), [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [answer, setAnswer] = useState<ReviewExplanation | null>(null);
  useEffect(() => {
    let current = true;
    workspace<ReviewPrompt>("review-prompt", { instance, dir, kind: "explain", selection }).then((value) => { if (current) { setPrompt(value); setText((now) => now || value.instructions); } })
      .catch((problem) => { if (current) setError(`The prompt could not load: ${errorText(problem)}`); });
    return () => { current = false; };
  }, [instance, dir, selection]);
  const problem = prompt ? promptProblem(text, prompt.max) : null;
  const edited = !!prompt && text !== prompt.instructions;
  const ask = async () => {
    if (!prompt || problem || busy) return;
    setBusy(true); setError(null); setEditing(false);
    try { setAnswer(await workspace<ReviewExplanation>("review-explain", { instance, dir, selection, confirmed: true, requestId: requestId(), ...(edited && { instructions: text }) })); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); window.dispatchEvent(new Event("review-model-finished")); }
  };
  const promptField = editing && <>
    <textarea className="mark-field mark-prompt" aria-label="Prompt" spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} data-prompt-field="ask" />
    {problem && <p className="mark-refused" role="alert">{problem}</p>}
    <div className="mark-row"><button type="button" className="mark-plain" disabled={!edited} onClick={() => prompt && setText(prompt.instructions)}>Reset to default</button></div>
  </>;
  const promptLink = <button type="button" className="mark-plain" disabled={!prompt} onClick={() => setEditing((value) => !value)} data-edit-prompt="">{editing ? "Hide prompt" : edited ? "Prompt, edited" : "Edit prompt"}</button>;
  if (busy) return <p className="mark-wait" role="status"><span className="dock-spinner" aria-hidden="true" />Checking why this was proposed</p>;
  if (!answer) return <>
    <p className="mark-text">gcontext checks the selected text against the session and the capture rules to explain why it was proposed.</p>
    {promptField}
    {error && <p className="mark-refused" role="alert">{error}</p>}
    <div className="mark-row">{promptLink}<span className="inspect-spacer" /><button type="button" className="mark-primary" disabled={!prompt || !!problem} onClick={() => void ask()} data-ask=""><MessageCircleQuestion size={16} aria-hidden="true" />Ask</button></div>
  </>;
  return <>
    <p className="mark-answer" data-why-answer="">{answer.answer}</p>
    <div className="mark-rule"><div className="mark-rule-head"><ListChecks size={14} aria-hidden="true" />rules.md, Keeps</div>
      {answer.rules.length ? answer.rules.map((rule) => <p key={rule.id} className="mark-rule-text">{rule.text}</p>) : <p className="mark-text">No keep line matched. The capture used its own judgment.</p>}</div>
    {promptField}
    {error && <p className="mark-refused" role="alert">{error}</p>}
    <SaveState store={store} />
    <div className="mark-row">{editing ? <button type="button" className="mark-plain" disabled={!!problem} onClick={() => void ask()}>Ask again</button> : promptLink}<span className="inspect-spacer" />
      {store.open ? <><button type="button" className="mark-outline" data-k="good" onClick={() => onPick("good")}><Check size={16} aria-hidden="true" />Good</button><button type="button" className="mark-outline" data-k="bad" onClick={() => onPick("bad")}><X size={16} aria-hidden="true" />Bad</button></>
        : <button type="button" className="mark-primary" onClick={onClose}>Done</button>}</div>
    {store.open && <RuleChange instance={instance} dir={dir} explanation={answer} />}
  </>;
}

// The rule change of today, folded under the answer: what should change, the proposed rule, and Save rule and rerun.
// Phase 3 of the plan replaces it with Learn rules.
function RuleChange({ instance, dir, explanation }: { instance: string; dir: string; explanation: ReviewExplanation }) {
  const [comment, setComment] = useState(""), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ReviewProposal | null>(null), [job, setJob] = useState<Job | null>(null);
  const saveId = useRef(requestId());
  const run = async (label: string, action: () => Promise<void>) => { if (busy) return; setBusy(label); setError(null); try { await action(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(null); window.dispatchEvent(new Event("review-model-finished")); } };
  return <details className="mark-fold" data-rule-change="">
    <summary>Change a rule now</summary>
    {job ? <ReviewJob instance={instance} dir={dir} initial={job} onDone={() => window.dispatchEvent(new Event("review-rule-saved"))} /> : <>
      <textarea className="mark-field" rows={2} aria-label="What should change?" placeholder="What should change?" value={comment} disabled={!!busy} onChange={(event) => setComment(event.target.value)} />
      <div className="mark-row"><span className="inspect-spacer" /><button type="button" className="mark-outline" disabled={!!busy || !comment.trim()} onClick={() => void run("Preparing the rule change", async () => {
        setProposal(await workspace<ReviewProposal>("review-propose", { instance, dir, explanationId: explanation.id, comment: comment.trim(), confirmed: true, requestId: requestId() })); saveId.current = requestId();
      })}>Propose rule change</button></div>
      {proposal?.question && <p className="mark-text">{`The model asks: ${proposal.question}`}</p>}
      {proposal?.target && <>
        <div className="mark-rule-head"><ListChecks size={14} aria-hidden="true" />{proposal.target.path}</div>
        <RuleLines before={proposal.before ?? ""} after={proposal.after ?? ""} />
        <div className="mark-row"><span className="inspect-spacer" /><button type="button" className="mark-primary" disabled={!!busy} onClick={() => void run("Saving the rule", async () => {
          setJob(await workspace<Job>("review-save", { instance, dir, proposalId: proposal.id, after: proposal.after, beforeHash: proposal.beforeHash, proposalHash: proposal.proposalHash, requestId: saveId.current, confirmed: true }));
        })}>Save rule and rerun this capture</button></div>
      </>}
    </>}
    {busy && <p className="mark-wait" role="status"><span className="dock-spinner" aria-hidden="true" />{busy}</p>}
    {error && <p className="mark-refused" role="alert">{error}</p>}
  </details>;
}

// ---------- the dock ----------

// The counts of the marks for the dock: the changes left out, the changes trimmed, the Good blocks, and the lines (the
// blocks of all the changes) with the Bad lines among them.
export function markCounts(store: MarksStore | null) {
  const changes = store?.changes ?? [];
  const lines = changes.reduce((sum, change) => sum + change.blocks.length, 0);
  if (!store) return { total: changes.length, out: 0, trimmed: 0, good: 0, lines, badLines: 0 };
  const bad = (change: MarkChange) => change.blocks.filter((block) => store.markOf(block) === "bad").length;
  return {
    total: changes.length,
    out: changes.filter((change) => change.blocks.length > 0 && bad(change) === change.blocks.length).length,
    trimmed: changes.filter((change) => bad(change) > 0 && bad(change) < change.blocks.length).length,
    good: store.marks.filter((mark) => mark.mark === "good").length,
    lines, badLines: changes.reduce((sum, change) => sum + bad(change), 0),
  };
}
// The one count of the dock (the viewer review, 2026-11-15, item 10): the lines that Accept writes, of all the lines of
// the proposal, for example "1 of 2 lines". null when no line is out: Accept writes everything.
export function acceptCount(counts: { lines: number; badLines: number }): string | null {
  return counts.badLines > 0 ? `${counts.lines - counts.badLines} of ${plural(counts.lines, "line", "lines")}` : null;
}
// The dock shows one count, on the Accept button. Here only a marks file that does not load.
export function MarkTally() {
  const store = useMarks();
  return store && !store.loaded && store.error ? <span className="dock-error" role="alert" title={store.error}>{store.error}</span> : null;
}

// ---------- the Accept panel ----------

const OUTCOME_WORD = { written: "Written", trimmed: "Trimmed", "not written": "Not written" } as const;
// The view of the Accept panel: each change with Written, Removed, Trimmed, or Not written, the warnings, and Accept and write.
// fix: mark the link of a warning as Bad too. The proof renders it from fixed values.
export function AcceptView({ preview, busy, error, onAccept, onFix, onClose }: { preview: AcceptPreview | null; busy: boolean; error: string | null; onAccept: () => void; onFix?: (marks: Mark[]) => void; onClose: () => void }) {
  const result = preview?.result;
  return <div className="mark-panel" data-accept-panel="">
    <PanelHead kind="accept" title="Accept" onClose={onClose} icon={<Check size={16} aria-hidden="true" />} />
    {!result ? (error ? null : <p className="mark-wait" role="status"><span className="dock-spinner" aria-hidden="true" />Reading the marks</p>) : <>
      <ul className="mark-list">{result.changes.map((change) => <li key={`${change.file}#${change.index}`} data-outcome={change.outcome}>
        <span className="mark-k" data-k={change.outcome === "written" && change.kind !== "removal" ? "w" : "t"}>{change.outcome === "written" && change.kind === "removal" ? "Removed" : OUTCOME_WORD[change.outcome]}</span>
        <span>{change.file}{change.outcome === "trimmed" ? `, ${change.bad} of ${change.blocks} lines out` : ""}<small>{change.label}</small></span>
      </li>)}</ul>
      {result.warnings.map((warning, index) => <div key={index} className="mark-warn" data-warning={warning.kind}><p><TriangleAlert size={14} aria-hidden="true" />{warning.text}</p>
        {warning.fix && onFix && <div className="mark-row"><button type="button" className="mark-outline" disabled={busy} onClick={() => onFix(warning.fix!)}>Mark the link as bad too</button></div>}</div>)}
    </>}
    {error && <p className="mark-refused" role="alert">{error}</p>}
    <div className="mark-row"><span className="inspect-spacer" /><button type="button" className="mark-primary" data-accept-write="" disabled={busy || !result || result.nothing} onClick={onAccept}><Check size={16} aria-hidden="true" />{result?.nothing ? "Nothing to write" : "Accept and write"}</button></div>
  </div>;
}

// The Accept panel at the Accept button: it reads the result of the saved marks, then Accept sends the hash of the marks
// that it showed. accept: the decision of the dock (the guided queue or one capture).
export function AcceptPanel({ instance, dir, anchor, onClose, accept }: { instance: string; dir: string; anchor: { x: number; y: number; below: number }; onClose: () => void; accept: (marks: string) => Promise<void> }) {
  const store = useMarks();
  const [preview, setPreview] = useState<AcceptPreview | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    setError(null);
    workspace<AcceptPreview>("accept-preview", { instance, dir }).then((value) => { if (current) setPreview(value); }).catch((problem) => { if (current) setError(errorText(problem)); });
    return () => { current = false; };
  }, [instance, dir, store?.hash]);
  const run = async () => {
    if (!preview || busy) return;
    setBusy(true); setError(null);
    try { await accept(preview.hash); onClose(); } catch (problem) { setError(errorText(problem)); } finally { setBusy(false); }
  };
  const fix = store?.open ? (marks: Mark[]) => {
    const blocks = store.changes.flatMap((change) => change.blocks).filter((block) => marks.some((mark) => blockKey(mark) === blockKey(block)));
    store.apply(blocks, "bad");
  } : undefined;
  return <FloatBox {...anchor} kind="accept" onClose={onClose}><AcceptView preview={preview} busy={busy || !!store?.saving} error={error ?? store?.saving?.error ?? null} onAccept={() => void run()} onFix={fix} onClose={onClose} /></FloatBox>;
}
