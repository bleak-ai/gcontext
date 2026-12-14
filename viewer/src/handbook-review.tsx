import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, FileMinus2, FilePlus2, FileText, ListChecks, MoreHorizontal, PanelLeft, RefreshCw, X } from "lucide-react";
import type { AdditionReview, ReviewComparison, RuleChange } from "../server/contract.ts";
import { useReviewContext, RulesPopover, PendingReview, ProposalComparison, RuleLines, type ReviewContext } from "./review-loop.tsx";
import { go } from "./common.tsx";
import { workspace } from "./workspace.tsx";
import { wordDiff, type AdditionFile, type CaptureView, type Quote } from "./loader.ts";
import { filePassages, isRemoved, type Block, type ChangeKind, type Passage as FilePassage } from "../../src/gateway/proposal/changes.ts";
import { MarkTrigger, held, triggerWords, useMarks, type MarkTarget } from "./review-marks.tsx";

// The change split (the diff runs, a change, its Markdown blocks) is src/gateway/proposal/changes.ts: Accept uses the
// same code. id and quotes: a change only. id: the file and the place of the change in it. quotes: the source quotes of
// its pieces.
type Passage = FilePassage & { id?: string; quotes?: Quote[] };
// What the Why column shows: the rule change of a rerun. Ask why opens in the panel at the cursor (review-marks.tsx).
export type WhyKind = "why" | "rule";
// The Why column of the capture page. target: its body. head: its pane head, which holds the close button. active:
// open or close the column, with what it shows.
export const ReviewDockContext = createContext<{ target: HTMLElement | null; head?: HTMLElement | null; active: (value: boolean, kind?: WhyKind) => void } | null>(null);
type FileSource = { piece: string; quotes: Quote[]; notes: string[] };
export type HandbookFileModel = {
  path: string; created: boolean; complete: boolean; problem: string | null; passages: Passage[]; sources: FileSource[];
  removed?: boolean; // the proposal removes the whole file (remove_file)
};

type FilePiece = { id: string; operations: { file: string | null; text: string | null; lines?: string[]; old?: string | null }[] };
const bareLine = (line: string) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim();
// The source quotes of one change: the quotes of the pieces whose operation on this file holds a line of the change.
// When no piece matches, the quotes of every piece of the file, as the source column of the file shows them.
function changeQuotes(passage: Passage, path: string, pieces: FilePiece[], capture: CaptureView): Quote[] {
  const removal = !passage.text.trim(), text = removal ? passage.old ?? "" : passage.text;
  const lines = (operation: FilePiece["operations"][number]) => (removal ? (operation.old ?? "").split("\n") : [...(operation.lines ?? []), ...(operation.text ?? "").split("\n")])
    .map(bareLine).filter((line) => line.length > 2);
  const own = pieces.filter((piece) => piece.operations.some((operation) => operation.file === path && lines(operation).some((line) => text.includes(line))));
  return (own.length ? own : pieces).flatMap((piece) => capture.pieces.find((item) => item.id === piece.id)?.quotes ?? []);
}

export function handbookReviewFiles(capture: CaptureView, review: AdditionReview | null): HandbookFileModel[] {
  const addition = capture.addition;
  if (!addition) return [];
  const paths = [...new Set([...addition.changed, ...addition.files.map((file) => file.path)])];
  return paths.map((path) => {
    const file: AdditionFile = addition.files.find((file) => file.path === path) ?? { path, diff: "", added: 0, removed: 0 };
    const created = addition.created.includes(path);
    const pieces: FilePiece[] = review?.pieces.filter((piece) => piece.operations.some((operation) => operation.file === path))
      ?? addition.pieces.filter((piece) => piece.operations.some((operation) => operation.file === path));
    const sources = pieces.map((piece): FileSource => ({
      piece: piece.id, quotes: capture.pieces.find((item) => item.id === piece.id)?.quotes ?? [],
      notes: (capture.description?.notes ?? []).filter((note) => note.piece === piece.id && piece.operations[note.operation]?.file === path).map((note) => note.text),
    }));
    const saved = { path, diff: file.diff, before: file.before, after: file.after, created };
    const parts = filePassages(saved);
    const passages = parts.passages.map((passage, index): Passage => passage.kind === "change" ? { ...passage, id: `${path}#${index}`, quotes: changeQuotes(passage, path, pieces, capture) } : passage);
    return { path, created, complete: parts.complete, problem: parts.problem, passages, sources, ...(isRemoved(saved) && { removed: true }) };
  });
}

// ---------- the walk through the changes ----------

// One change of the proposal, in the order of the files and of the text, with its Markdown blocks for the marks.
export type ReviewChange = { id: string; file: string; quotes: Quote[]; blocks: Block[]; kind?: ChangeKind };
export const reviewChanges = (files: HandbookFileModel[]): ReviewChange[] => files.flatMap((model) => model.passages.flatMap((passage) => passage.kind === "change" && passage.id
  ? [{ id: passage.id, file: model.path, quotes: passage.quotes ?? [], blocks: passage.blocks ?? [], ...(passage.change && { kind: passage.change }) }] : []));
// A request to show a change: n counts the requests. step: the stepper or N and P. click: a click on the change.
export type FocusRequest = { n: number; from: "step" | "click" };
// The current change of a capture page, the changes that the user saw, and the file and the format of the proposal pane.
export type ChangeFocus = {
  changes: ReviewChange[]; at: number; seen: ReadonlySet<string>; file: string | null; tab: "read" | "diff"; request: FocusRequest | null;
  go: (index: number, from: FocusRequest["from"]) => void; setFile: (path: string) => void; setTab: (tab: "read" | "diff") => void;
};
export const ChangeFocusContext = createContext<ChangeFocus | null>(null);
export function useChangeFocus(changes: ReviewChange[]): ChangeFocus {
  const [state, setState] = useState<{ at: string | null; seen: string[]; file: string | null; tab: "read" | "diff"; request: FocusRequest | null }>({ at: null, seen: [], file: null, tab: "read", request: null });
  // The current change keeps its ID when the capture reads again. A change that is not there any more gives the first.
  const at = Math.max(0, changes.findIndex((change) => change.id === state.at));
  const current = changes[at]?.id;
  const seen = useMemo(() => new Set([...state.seen, ...(current ? [current] : [])]), [state.seen, current]);
  const see = (list: string[], id: string) => list.includes(id) ? list : [...list, id];
  return {
    changes, at, seen, file: state.file, tab: state.tab, request: state.request,
    // A step opens the file of the change in the read format. The panes scroll to it after the render.
    go: (index, from) => {
      const change = changes[Math.max(0, Math.min(changes.length - 1, index))];
      if (change) setState((value) => ({ ...value, at: change.id, seen: see(value.seen, change.id), file: change.file, tab: "read", request: { n: (value.request?.n ?? 0) + 1, from } }));
    },
    // A file of the proposal. The current change moves to the first change of that file.
    setFile: (path) => setState((value) => {
      const here = changes.find((change) => change.id === value.at) ?? changes[0];
      const first = here?.file === path ? here : changes.find((change) => change.file === path);
      return { ...value, file: path, ...(first && { at: first.id, seen: see(value.seen, first.id) }) };
    }),
    setTab: (tab) => setState((value) => ({ ...value, tab })),
  };
}

// No HTML is injected. Markdown tokens become React elements. Links remain text and cannot run scripts or load assets.
type Range = { start: number; end: number };
function wordRanges(old: string | null, text: string): Range[] {
  if (old === null) return [];
  let at = 0;
  return wordDiff(old, text).flatMap((run) => {
    if (run.op === "-") return [];
    const start = at; at += run.text.length;
    return run.op === "+" && run.text.trim() ? [{ start, end: at }] : [];
  });
}
function markedText(text: string, offset: number, ranges: Range[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  let at = 0;
  for (const range of ranges) {
    const start = Math.max(0, range.start - offset), end = Math.min(text.length, range.end - offset);
    if (start >= end || end <= at) continue;
    if (start > at) nodes.push(<span data-source-start={offset + at} key={`text-${offset + at}`}>{text.slice(at, start)}</span>);
    nodes.push(<u data-source-start={offset + Math.max(at, start)} className="handbook-revised" data-revised-word key={`${offset}-${start}`}>{text.slice(Math.max(at, start), end)}</u>);
    at = end;
  }
  if (at < text.length) nodes.push(<span data-source-start={offset + at} key={`text-${offset + at}`}>{text.slice(at)}</span>);
  return nodes;
}
function inline(text: string, offset: number, ranges: Range[]): ReactNode[] {
  const pattern = /(`+)([^`]+?)\1|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|\*([^*\n]+)\*/g;
  const nodes: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index!;
    if (start > at) nodes.push(...markedText(text.slice(at, start), offset + at, ranges));
    const key = `${offset}-${start}`;
    if (match[1]) nodes.push(<code key={key}>{markedText(match[2]!, offset + start + match[1].length, ranges)}</code>);
    else if (match[3]) nodes.push(<strong key={key}>{inline(match[3], offset + start + 2, ranges)}</strong>);
    else if (match[4]) nodes.push(<span key={key} className="handbook-reference">{inline(match[4], offset + start + 1, ranges)} <span className="handbook-link-target">({markedText(match[5]!, offset + start + match[4].length + 3, ranges)})</span></span>);
    else nodes.push(<em key={key}>{inline(match[6]!, offset + start + 1, ranges)}</em>);
    at = start + match[0].length;
  }
  if (at < text.length) nodes.push(...markedText(text.slice(at), offset + at, ranges));
  return nodes;
}
// base: the place of the text in the text of its change, for the changed words of a replacement (ranges).
function HandbookText({ text, old = null, base = 0, ranges }: { text: string; old?: string | null; base?: number; ranges?: Range[] }) {
  const changed = ranges ?? wordRanges(old, text), lines = text.split("\n"), offsets: number[] = [];
  let offset = base;
  for (const line of lines) { offsets.push(offset); offset += line.length + 1; }
  const elements: ReactNode[] = [];
  const blockStart = (line: string) => /^(?:\s*$|#{1,6}\s|\s*(?:[-*+] |\d+[.)] )|\s*```|\s*~~~|>\s?|\|)/.test(line);
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!, at = offsets[i]!;
    if (!line.trim()) { i++; continue; }
    const fence = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const from = ++i;
      while (i < lines.length && !lines[i]!.trimStart().startsWith(fence[1]!)) i++;
      const code = lines.slice(from, i).join("\n");
      elements.push(<pre key={at}><code>{markedText(code, offsets[from] ?? at, changed)}</code></pre>);
      if (i < lines.length) i++;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const content = inline(heading[2]!, at + heading[1]!.length + 1, changed);
      elements.push(heading[1]!.length === 1 ? <h2 key={at}>{content}</h2> : <h3 key={at}>{content}</h3>);
      i++; continue;
    }
    const list = /^\s*(?:[-*+] |\d+[.)] )/.exec(line);
    if (list) {
      const ordered = /^\s*\d/.test(line), items: ReactNode[] = [];
      while (i < lines.length) {
        const match = /^(\s*)([-*+]|\d+[.)])\s+(.+)$/.exec(lines[i]!);
        if (!match || /^\d/.test(match[2]!) !== ordered) break;
        const start = offsets[i]! + lines[i]!.length - match[3]!.length;
        items.push(<li key={start} value={ordered ? parseInt(match[2]!, 10) : undefined} style={match[1]!.length ? { marginLeft: `${Math.min(match[1]!.length, 12)}ch` } : undefined}>{inline(match[3]!, start, changed)}</li>);
        i++;
      }
      if (!items.length) { elements.push(<p key={at}>{inline(line, at, changed)}</p>); i++; continue; }
      elements.push(ordered ? <ol key={at}>{items}</ol> : <ul key={at}>{items}</ul>);
      continue;
    }
    if (line.startsWith("|")) {
      const from = i++;
      while (i < lines.length && lines[i]!.startsWith("|")) i++;
      elements.push(<pre key={at}>{markedText(lines.slice(from, i).join("\n"), at, changed)}</pre>);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const match = /^>\s?/.exec(line)!;
      elements.push(<blockquote key={at}>{inline(line.slice(match[0].length), at + match[0].length, changed)}</blockquote>);
      i++; continue;
    }
    const from = i++;
    while (i < lines.length && !blockStart(lines[i]!)) i++;
    elements.push(<p key={at}>{inline(lines.slice(from, i).join("\n"), at, changed)}</p>);
  }
  return <>{elements}</>;
}

// The text of a change, one Markdown block at a time, so that each block shows its mark: a Bad block is struck out
// (Accept does not write it), a Good block has a dot. A block of an open bar or panel has a soft ring.
function ChangeText({ passage }: { passage: Passage }) {
  const store = useMarks();
  const blocks = passage.blocks ?? [];
  if (!blocks.length || !passage.run) return passage.text.trim() ? <HandbookText text={passage.text} old={passage.old} />
    : <div className="handbook-removed" role="group" aria-label="Removed content" data-removed-text=""><HandbookText text={passage.old ?? ""} /></div>;
  const removal = passage.change === "removal";
  const ranges = removal ? [] : wordRanges(passage.old, passage.text);
  // The place of each line of the change in its text, for the changed words.
  const starts: number[] = [];
  let at = 0;
  for (const line of (removal ? passage.old ?? "" : passage.text).split("\n")) { starts.push(at); at += line.length + 1; }
  const first = removal ? passage.run.beforeAt : passage.run.afterAt;
  const items = blocks.map((block) => {
    const mark = store?.markOf(block) ?? null;
    return <div key={`${block.side}:${block.first}`} className="mark-block" data-block={`${block.side}:${block.first}`} data-m={mark ?? undefined} data-hold={held(store, block) ? "" : undefined}>
      <HandbookText text={block.text} base={starts[block.first - 1 - first] ?? 0} ranges={ranges} />
    </div>;
  });
  return removal ? <div className="handbook-removed" role="group" aria-label="Removed content" data-removed-text="">{items}</div> : <>{items}</>;
}

// A change of the proposal. A click on it (not the end of a text selection) makes it the current change. It shows
// the ring of the current change, the check of a change that the user saw, and its one mark button in the corner.
// data-change-at: its place in the list of the changes, the same place that its quotes in the source hold, for the
// hover link.
function ChangeBlock({ passage, file, focus, children }: { passage: Passage; file: string; focus: ChangeFocus | null; children: ReactNode }) {
  const store = useMarks();
  const index = focus && passage.id ? focus.changes.findIndex((change) => change.id === passage.id) : -1;
  const current = index >= 0 && index === focus!.at, seen = index >= 0 && focus!.seen.has(passage.id!);
  const blocks = passage.blocks ?? [];
  const target: MarkTarget = { scope: "change", file, blocks, ...(passage.id && { id: passage.id }) };
  const mark = store && blocks.length ? triggerWords(blocks, store.markOf, !store.open).mark : null;
  const holding = !!store?.float && store.float.target.scope === "change" && store.float.target.id === passage.id;
  return <div className={`handbook-change${!passage.text.trim() ? " handbook-removal" : ""}`} data-handbook-change={passage.old === null ? "addition" : passage.text.trim() ? "replacement" : "removal"}
    data-change-id={passage.id} data-change-at={index >= 0 ? index : undefined} aria-current={current ? "true" : undefined} data-seen={seen ? "" : undefined}
    data-markable={store && blocks.length ? "" : undefined} data-m={mark ?? undefined} data-hold={holding ? "" : undefined}
    onClick={index < 0 ? undefined : (event) => {
      if ((event.target as Element).closest("button, a, summary, .handbook-prior") || !window.getSelection()?.isCollapsed) return;
      focus!.go(index, "click");
    }}>
    {store && <MarkTrigger target={target} label="Mark this change" />}
    {children}
    {seen && <span className="change-seen" aria-hidden="true"><Check size={14} strokeWidth={2.4} /></span>}
  </div>;
}

export function ReviewFileView({ model, showSource, showContext, onToggleSource, onToggleContext, tools, hidden = false }: {
  model: HandbookFileModel; showSource: boolean; showContext: boolean; onToggleSource: () => void; onToggleContext: () => void; tools?: ReactNode; hidden?: boolean;
}) {
  const id = useId(), slash = model.path.lastIndexOf("/"), folder = model.path.slice(0, slash), name = model.path.slice(slash + 1);
  const focus = useContext(ChangeFocusContext), store = useMarks();
  const contextLabel = `${showContext ? "Hide" : "Show"} all unchanged text in ${model.path}`;
  const blocks = model.passages.flatMap((passage) => passage.blocks ?? []);
  const holding = !!store?.float && store.float.target.scope === "file" && store.float.target.file === model.path;
  return <section className={`handbook-file-row${showSource ? " handbook-source-open" : ""}`} data-handbook-file={model.path} data-source-open={showSource} data-context-open={showContext} hidden={hidden}>
    <aside className="handbook-source" id={`${id}-source`} hidden={!showSource} aria-label={`Source for ${model.path}`}>
      {showSource && (model.sources.length ? model.sources.map((source) => <div key={source.piece} data-file-source={source.piece}>
        {source.quotes.length ? source.quotes.map((quote, index) => <blockquote key={index}><p>{quote.text}</p><cite>{quote.part === null ? "Part unknown" : `Part ${quote.part + 1}`}</cite></blockquote>) : <p className="text-bad">No source quote is available for {source.piece}.</p>}
        {source.notes.map((note, index) => <p className="handbook-source-note" key={index}>{note}</p>)}
      </div>) : <p className="text-bad">No matching source quote is available for this file.</p>)}
    </aside>
    <article className="handbook-paper" data-hold={holding ? "" : undefined}>
      <header className="handbook-file-bar">
        {tools && <div className="review-toolbar">{tools}</div>}
        <button type="button" className="handbook-source-toggle" aria-label={`${showSource ? "Hide" : "Show"} source for ${model.path}`} title={showSource ? "Hide source" : "Show source"} aria-expanded={showSource} aria-controls={`${id}-source`} onClick={onToggleSource} data-source-toggle>
          <PanelLeft size={19} aria-hidden="true" />
        </button>
        <span className={`handbook-file-icon${model.created ? " handbook-created" : model.removed ? " handbook-file-removed" : ""}`} role="img" aria-label={model.created ? "New document" : model.removed ? "Removed document" : "Document"} data-file-removed={model.removed ? "" : undefined}>{model.created ? <FilePlus2 size={21} aria-hidden="true" /> : model.removed ? <FileMinus2 size={21} aria-hidden="true" /> : <FileText size={21} aria-hidden="true" />}</span>
        <div className="handbook-file-location">{slash >= 0 && <p>{folder.split("/").join(" / ")}</p>}<h2>{name}</h2></div>
        {store && <span className="handbook-file-mark"><MarkTrigger target={{ scope: "file", file: model.path, blocks, id: model.path }} label="Mark the whole file" /></span>}
      </header>
      <div className="handbook-document" id={`${id}-document`}>
        {model.problem && <p className="handbook-file-problem" role="alert">{model.problem}</p>}
        {model.passages.map((passage, index) => passage.kind === "context"
          ? showContext ? <div key={index} className="handbook-context" data-unchanged title="Click to hide all unchanged text" onClick={onToggleContext}>
            <button type="button" className="handbook-context-label" aria-label={contextLabel} aria-expanded={true} aria-controls={`${id}-document`}>Unchanged text</button><HandbookText text={passage.text} />
          </div> : <button key={index} type="button" className="handbook-context-toggle" aria-label={contextLabel} title={contextLabel} aria-expanded={false} aria-controls={`${id}-document`} onClick={onToggleContext} data-context-toggle><MoreHorizontal size={17} aria-hidden="true" /></button>
          : <ChangeBlock key={index} passage={passage} file={model.path} focus={focus}>
            <ChangeText passage={passage} />
            {passage.old !== null && passage.text.trim() && <details className="handbook-prior" data-previous-wording><summary><ChevronRight size={15} aria-hidden="true" />Previous wording</summary><div className="handbook-previous"><HandbookText text={passage.old} /></div></details>}
          </ChangeBlock>)}
      </div>
    </article>
  </section>;
}
function ReviewFile({ model, tools, hidden }: { model: HandbookFileModel; tools?: ReactNode; hidden?: boolean }) {
  const [showSource, setSource] = useState(false), [showContext, setContext] = useState(false);
  return <ReviewFileView model={model} tools={tools} hidden={hidden} showSource={showSource} showContext={showContext} onToggleSource={() => setSource((open) => !open)} onToggleContext={() => setContext((open) => !open)} />;
}

// A selection that is not inside one change: the popover only says what to select.
type Offer = { left: number; top: number; below: boolean };

// The statuses of a capture whose proposal a user can read: open, accepted, rejected, no change, or a previous proposal.
const READABLE = new Set(["proposed", "accepted", "rejected", "no-change", "superseded"]);
// What the review of a capture allows. ask: Ask why, also on a locked review. change: a mark or a rule change, only on
// an open proposal that no rule change replaced.
export const reviewAllows = (status: string, superseded: boolean) => ({ ask: READABLE.has(status), change: status === "proposed" && !superseded });
// file: the capture page shows one file at a time. The other files stay in the page, hidden.
// A text selection inside one change opens the bar of the marks, grown to whole blocks (review-marks.tsx).
export function HandbookReview({ capture, review, instance = capture.instance ?? "", file }: { capture: CaptureView; review: AdditionReview | null; instance?: string; file?: string }) {
  const files = handbookReviewFiles(capture, review), { context, error: loadError, refresh } = useReviewContext(instance, capture.dir, capture.status);
  // A running capture has no trace yet: the tools load when it ends, without an error.
  const error = capture.status === "running" ? null : loadError;
  const store = useMarks();
  const next = context?.changes.find((change) => change.sourceCapture === capture.dir && change.status === "done" && change.rerun)?.rerun;
  // The capture page has Compare with previous in the rerun row under the head of the proposal pane.
  const tools = context ? <><RulesPopover context={context} dir={capture.dir} />{context.previous && !file && <ProposalComparison instance={instance} dir={capture.dir} />}</> : null;
  const box = useRef<HTMLElement>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  useEffect(() => {
    if (!offer) return;
    const hide = () => setOffer(null);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    const changed = () => { if (window.getSelection()?.isCollapsed) hide(); };
    window.addEventListener("scroll", hide, true); window.addEventListener("resize", hide);
    document.addEventListener("pointerdown", hide, true); document.addEventListener("keydown", key); document.addEventListener("selectionchange", changed);
    return () => {
      window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide);
      document.removeEventListener("pointerdown", hide, true); document.removeEventListener("keydown", key); document.removeEventListener("selectionchange", changed);
    };
  }, [offer]);
  // A selection in the proposal. Inside one change: the bar at the pointer, for the blocks that the selection touches.
  // Across two changes: only the hint. Outside the proposal: nothing.
  const selected = (point: { clientX: number } | null) => {
    if (!store) return;
    const value = window.getSelection(); if (!value || value.isCollapsed || !value.rangeCount || !value.toString().trim()) return;
    const r = value.getRangeAt(0);
    const element = (node: Node) => node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
    const start = element(r.startContainer), end = element(r.endContainer);
    const inside = (item: Element | null) => !!item && !!box.current?.contains(item) && !!item.closest(".handbook-document");
    if (!inside(start) && !inside(end)) return;
    const rect = r.getBoundingClientRect();
    const a = start?.closest(".handbook-change"), b = end?.closest(".handbook-change");
    const prior = !!start?.closest(".handbook-prior") || !!end?.closest(".handbook-prior");
    if (!a || a !== b || prior) {
      const below = rect.top < 64;
      setOffer({ left: Math.min(window.innerWidth - 120, Math.max(120, rect.left + rect.width / 2)), top: below ? rect.bottom + 10 : rect.top - 10, below });
      return;
    }
    const id = a.getAttribute("data-change-id");
    const model = files.find((item) => item.passages.some((passage) => passage.id === id));
    const passage = model?.passages.find((item) => item.id === id);
    if (!model || !passage?.blocks?.length) return;
    const keys = new Set(Array.from(a.querySelectorAll("[data-block]")).filter((node) => value.containsNode(node, true)).map((node) => node.getAttribute("data-block")));
    const blocks = passage.blocks.filter((block) => keys.has(`${block.side}:${block.first}`));
    if (!blocks.length) return;
    value.removeAllRanges();
    store.show({ kind: "bar", target: { scope: "sel", file: model.path, blocks, id: id! }, x: point?.clientX ?? rect.left + rect.width / 2, y: rect.top - 6, below: rect.bottom + 6 });
  };
  return <section className="handbook-review" data-handbook-review aria-label="Changes to the handbook" ref={box}
    onPointerUp={(event) => { const point = { clientX: event.clientX }; window.setTimeout(() => selected(point), 0); }} onKeyUp={(event) => { if (event.shiftKey) selected(null); }}>
    {!file && tools && <div className="review-toolbar">{tools}</div>}
    {context?.pending && <PendingReview instance={instance} dir={capture.dir} change={context.pending} onChange={refresh} />}
    {context?.superseded && <p className="review-version-note">Previous proposal. It cannot be accepted. {next && <button type="button" onClick={() => go({ screen: "capture", instance: capture.dir.split("/").slice(0, -2).join("/"), dir: next, piece: null, step: null })}>Open new proposal</button>}</p>}
    {error && <p role="alert" className="review-error">Review tools could not load: {error} <button type="button" onClick={refresh}>Try again</button></p>}
    {files.map((model) => <ReviewFile key={`${capture.dir}:${model.path}`} model={model} hidden={!!file && model.path !== file} tools={file && model.path === file ? tools : undefined} />)}
    {!files.length && <p className="text-muted-foreground">{capture.status === "running" ? "The changes appear when the capture ends." : "No file changes."}</p>}
    {offer && <span className="ask-popover ask-popover-off" role="status" data-ask-popover data-below={offer.below ? "" : undefined} style={{ left: offer.left, top: offer.top }}>Select text inside one change</span>}
  </section>;
}

// ---------- a rerun ----------

const sameDir = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
// The rule change that made a rerun: the change whose rerun is this capture, else the change of its previous capture.
export const ruleChangeOf = (context: ReviewContext, dir: string): RuleChange | null =>
  context.changes.find((change) => !!change.rerun && sameDir(change.rerun, dir))
  ?? (context.previous ? context.changes.find((change) => sameDir(change.sourceCapture, context.previous!)) : undefined) ?? null;
const savedAt = (date: string) => Number.isNaN(Date.parse(date)) ? "at an unknown time" : `on ${new Date(date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;

// The rule change of a rerun, in the Why column: the file, the changed lines, and when the rule was saved.
export function RuleChangeView({ change }: { change: RuleChange }) {
  return <div className="why-column" data-rule-view=""><div className="why-result">
    <div className="why-rule-head"><ListChecks size={15} aria-hidden="true" />{change.target.path}</div>
    <RuleLines before={change.before} after={change.after} />
    <p className="why-asked">{`${change.target.title}. Saved ${savedAt(change.date)}, from the review of the previous capture.`}</p>
  </div></div>;
}

// Compare with previous: the changes of the open file from the previous proposal of this session to this proposal.
// comparison: the answer of review-compare, which reads the previous capture of the lineage of this capture.
export function ComparisonView({ comparison, file, error = null }: { comparison: ReviewComparison | null; file: string | null; error?: string | null }) {
  if (error) return <div className="rerun-compare" role="alert" data-comparison=""><p className="inspect-error">{`The previous proposal could not load: ${error}`}</p></div>;
  if (!comparison) return <div className="rerun-compare" role="status" data-comparison=""><p className="inspect-note">Loading the previous proposal</p></div>;
  const here = file ? comparison.files.find((item) => item.path === file) : undefined;
  const others = comparison.files.filter((item) => item !== here);
  return <section className="rerun-compare" aria-label="Changes from the previous proposal" data-comparison="">
    {here ? <>
      <div className="rerun-legend"><span className="why-diff-removed">- Previous proposal</span><span className="why-diff-added">+ This proposal</span><span className="rerun-legend-file">{here.path}</span></div>
      <RuleLines before={here.before} after={here.after} />
    </> : <p className="inspect-note" data-comparison-same="">{comparison.files.length ? `${file ?? "This file"} is the same as in the previous proposal.` : "This proposal is the same as the previous proposal."}</p>}
    {others.length > 0 && <p className="inspect-note">{`Other files that changed from the previous proposal: ${others.map((item) => item.path).join(", ")}.`}</p>}
  </section>;
}

// The row under the head of the proposal pane of a rerun: "Rerun after a rule change", the rule that changed, and
// Compare with previous. A click on the rule opens its change in the Why column. Compare reads the previous proposal
// with no model call.
export function RerunRow({ instance, dir, context, files }: { instance: string; dir: string; context: ReviewContext; files: string[] }) {
  const dock = useContext(ReviewDockContext), focus = useContext(ChangeFocusContext), own = useId();
  const change = ruleChangeOf(context, dir);
  const [compare, setCompare] = useState(false), [comparison, setComparison] = useState<ReviewComparison | null>(null), [error, setError] = useState<string | null>(null);
  const [rule, setRule] = useState(false);
  const live = useRef({ rule, dock }); live.current = { rule, dock };
  const file = focus?.file ?? focus?.changes[0]?.file ?? files[0] ?? null;
  // A selection that opens Ask why, a file or a format switch, or the AI call of Preanalyse closes the rule change.
  useEffect(() => {
    if (!rule) return;
    const close = (event: Event) => { if ((event as CustomEvent<string>).detail !== own) setRule(false); };
    window.addEventListener("review-passage-selected", close);
    return () => window.removeEventListener("review-passage-selected", close);
  }, [rule, own]);
  useEffect(() => () => { if (live.current.rule) live.current.dock?.active(false); }, []);
  const toggle = () => {
    const next = !compare;
    setCompare(next);
    if (next && !comparison) { setError(null); workspace<ReviewComparison>("review-compare", { instance, dir }).then(setComparison).catch((problem) => setError(problem instanceof Error ? problem.message : String(problem))); }
  };
  const closeRule = () => { setRule(false); dock?.active(false); };
  const openRule = () => {
    if (rule) { closeRule(); return; }
    window.dispatchEvent(new CustomEvent("review-passage-selected", { detail: own }));
    dock?.active(true, "rule"); setRule(true);
  };
  return <>
    <div className="rerun-row" data-rerun-row="">
      <RefreshCw size={15} aria-hidden="true" /><span>Rerun after a rule change</span>
      {change && <button type="button" className="inspect-text-button rerun-rule" aria-expanded={rule} title={change.target.title} onClick={openRule} data-rerun-rule="">{`${change.target.path} changed`}</button>}
      <span className="inspect-spacer" />
      <button type="button" className="rerun-switch" aria-pressed={compare} onClick={toggle} data-compare=""><span className="rerun-track" aria-hidden="true" />Compare with previous</button>
    </div>
    {compare && <ComparisonView comparison={comparison} file={file} error={error} />}
    {rule && change && dock?.target && createPortal(<RuleChangeView change={change} />, dock.target)}
    {rule && dock?.head && createPortal(<button type="button" className="inspect-icon" title="Close" aria-label="Close the rule change" data-why-close="" onClick={closeRule}><X size={17} /></button>, dock.head)}
  </>;
}
