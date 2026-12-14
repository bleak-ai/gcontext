// The Expected column of the page of one test (test-page.tsx): the three ways to change the expected answer, and the
// change that was saved. The prototype tests-v1, screens d-20 to d-26. Nothing is written before "Save".
//
// Parts
//   ExpectedEditProvider  holds the editor of one test. The page wraps all its cards in it, so the head cell, the
//                         main card and the action card (test-fix.tsx) share one editor.
//   useExpectedEditor()   { flow, start(start), open(flow), close(), editing }. null outside the page.
//                         start: "menu" | "hand" | "agent" | "ai" | "context". "context" opens the editor by hand with
//                         the line of the file that says the opposite filled in (test.conflict), saved as context-line.
//   startEditor(id, s)    the editor of that test opens on s the next time its page draws (a link from the list).
//                         null clears it. A link that opens a new tab must not set it: see plainClick.
//   EditMenu              the Edit button of the Expected head cell, and its menu of three entries.
//   UseAgentAnswer        "Use this as the expected answer" in the Actual source cell (found-elsewhere, found-now).
//   ExpectedColumn        the bands at the top of the main card: the change that was saved (with Undo), Rewrite
//                         with AI (one sentence, the run, the proposal), and the answer that waits for Save.
//   ExpectedEditor        the editor by hand: the Expected cells become fields, the Actual cells stay.
//
// Each change goes to screen-test-expected-set with the number of the expected answer the page showed (rev).
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, Cost, Icon, TextBtn, Working, day, placeName, plural, shortPath } from "./kit.tsx";
import { AgentTrace, LiveTrace, errorText } from "./test-run.tsx";
import { Band, CellKey, Cells, Md, type CellTone } from "./test-page.tsx";
import type { Expected, ScreenData, Test, TestResult } from "./types.ts";
import "./test-expected.css";

// The way a new expected answer came, as screen-test-expected-set takes it.
export type Way = "by-hand" | "agent-answer" | "ai" | "context-line";
// The fields of the editor by hand. mode file: the quote is the exact words of `file`. words: the owner's words.
export type Draft = { answer: string; points: string[]; mode: "file" | "words"; file: string; quote: string };
// A new expected answer that waits for Save.
export type Proposal = { answer: string; points: string[]; quote: string | null; source: string | null; line: number | null; mine: boolean };
export type Flow =
  | { kind: "menu" }
  | { kind: "hand"; draft: Draft; way: Way }
  | { kind: "propose"; way: Way; label: string; note: string | null; after: Proposal }
  | { kind: "none-marked" }            // the agent's answer, but the point check marked none of the points
  | { kind: "ai" };
export type Start = "menu" | "hand" | "agent" | "ai" | "context";
export type EditorApi = {
  flow: Flow | null; editing: boolean;
  start: (start: Start) => void; open: (flow: Flow | null) => void; close: () => void;
  hidden: string[]; hide: (workId: string) => void; // rewrite rows closed or saved here, before the server says so
};

// The words of each way, in the band of a saved change and in the History of the page.
export const WAYS: Record<string, string> = {
  "by-hand": "edited by hand", "agent-answer": "took the agent's answer", "ai": "rewritten with AI",
  "context-line": "took the line of a file", "accept-file": "accepted another file", "undo": "the last change was undone",
};

// ---------- the editor of one test ----------

const Editor = createContext<EditorApi | null>(null);
export const useExpectedEditor = () => useContext(Editor);

// One start for the next draw of a page, by test id. A link of the list sets it before it goes to the page.
// It lives on globalThis, so a second copy of this module (a dev server that loads it again after a change) shares it.
const NEXT: Map<string, Start> = ((globalThis as { __psStartEditor?: Map<string, Start> }).__psStartEditor ??= new Map());
export function startEditor(testId: string, start: Start | null) { if (start) NEXT.set(testId, start); else NEXT.delete(testId); }
// A click that opens the link in this tab. A click with a key held (a new tab or window) leaves no start behind, so the
// page does not open the editor later, when the person opens it another way.
export const plainClick = (event?: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }) =>
  !event || (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0);

// The editor fields of an expected answer. A test with no points gets one empty point to fill.
export function draftOf(ref: Pick<Proposal, "answer" | "points" | "quote" | "source" | "mine">, files: string[]): Draft {
  return {
    answer: ref.answer ?? "", points: ref.points.length ? [...ref.points] : [""],
    mode: ref.mine || !ref.source ? "words" : "file",
    file: ref.source ?? files[0] ?? "", quote: ref.quote ?? "",
  };
}
const refOf = (test: Test): Proposal => ({
  answer: test.reference.answer ?? test.expected ?? "", points: test.reference.points, quote: test.reference.quote,
  source: test.reference.source ?? test.expectedFile, line: test.reference.line, mine: test.reference.mine,
});
// The files to pick from: the files of the map, and the source of the test when the map has no such file.
const filesOf = (data: ScreenData, test: Test) => {
  const files = data.map?.files.map((file) => file.path) ?? [];
  const source = test.reference.source ?? test.expectedFile;
  return source && !files.includes(source) ? [source, ...files] : files;
};

// The agent's answer as the expected answer: its file and line, and the points that the point check marked. The
// proof of the flow (tests/e2e/project-screen-parts/flow.ts) saves with this and referenceBody, as the page does.
export function agentFlow(test: Test, result: TestResult | null): Flow | null {
  if (!result?.citedFile || !result.answer) return null;
  const quote = result.grade ? result.citations?.find(c => c.path === result.citedFile)?.quote : result.answer;
  if (!quote) return null;
  const points = test.reference.points.filter((_, index) => result.points?.[index] === true);
  if (!points.length) return { kind: "none-marked" };
  return {
    kind: "propose", way: "agent-answer", label: "Take the agent's answer as the expected answer",
    note: points.length < test.reference.points.length ? `The points the check found in the agent's answer: ${points.length} of ${test.reference.points.length}.` : null,
    after: { answer: result.answer, points, quote, source: result.citedFile, line: result.citedLine, mine: false },
  };
}
// The line of the file that says the opposite, in the editor by hand. The line is also its first point, so Save can
// turn on as soon as the quote check finds the words.
function contextFlow(test: Test, files: string[]): Flow | null {
  if (!test.conflict) return null;
  const line = test.conflict.text.replace(/^\s*[-*]\s+/, "").trim();
  return { kind: "hand", way: "context-line", draft: draftOf({ answer: line, points: [line], quote: line, source: test.conflict.file, mine: false }, files) };
}
function flowFor(start: Start, test: Test, result: TestResult | null, files: string[]): Flow | null {
  if (start === "menu") return { kind: "menu" };
  if (start === "ai") return { kind: "ai" };
  if (start === "agent") return agentFlow(test, result);
  if (start === "context") return contextFlow(test, files);
  return { kind: "hand", way: "by-hand", draft: draftOf(refOf(test), files) };
}

export function ExpectedEditProvider({ test, result, children }: { test: Test; result: TestResult | null; children: ReactNode }) {
  const { data } = useScreen();
  const files = filesOf(data, test);
  const [flow, setFlow] = useState<Flow | null>(() => {
    const start = NEXT.get(test.id);
    return start ? flowFor(start, test, result, files) : null;
  });
  // The start is used once. It is cleared after the first draw, so a second draw in development still sees it.
  useEffect(() => { NEXT.delete(test.id); }, [test.id]);
  const [hidden, setHidden] = useState<string[]>([]);
  const api: EditorApi = {
    flow, editing: flow?.kind === "hand",
    start: (start) => setFlow(flowFor(start, test, result, files)),
    open: setFlow, close: () => setFlow(null),
    hidden, hide: (id) => setHidden((now) => [...now, id]),
  };
  return <Editor.Provider value={api}>{children}</Editor.Provider>;
}

// The version the page shows: the quote check and Rewrite with AI read its saved files. With no tested version, the
// newest saved one.
function useVersionId(): string | null {
  const { data, viewed } = useScreen();
  const id = testedOf(data, viewed).id;
  if (id) return id;
  return data.versions.list.filter((version) => !version.draft).sort((a, b) => b.at.localeCompare(a.at))[0]?.id ?? null;
}

// The reference that screen-test-expected-set gets for a new expected answer.
export function referenceBody(after: Proposal) {
  const mine = after.mine || !after.source;
  return { answer: after.answer.trim(), points: after.points.map((point) => point.trim()).filter(Boolean), quote: after.quote?.trim() || null, source: mine ? null : after.source, mine };
}

// Save a new expected answer. rev: the number the page showed, so a second change of an old page is refused. The version
// the page shows goes with it, so the server checks the quote in the same files as the quote check of the page.
function useSave(test: Test) {
  const { act } = useScreen();
  const editor = useExpectedEditor();
  const versionId = useVersionId();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (way: Way, after: Proposal, workId?: string) => {
    setSending(true);
    setError(null);
    try {
      await act("screen-test-expected-set", {
        id: test.id, way, rev: test.reference.rev, ...(versionId ? { versionId } : {}), ...(workId ? { workId } : {}), reference: referenceBody(after),
      });
      if (workId) editor?.hide(workId);
      editor?.close();
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  return { save, sending, error };
}

// ---------- the menu ----------

// The Edit button in the head cell of Expected. Each entry says what it does; Rewrite with AI says its model call.
export function EditMenu({ test, result }: { test: Test; result: TestResult | null }) {
  const editor = useExpectedEditor();
  const box = useRef<HTMLSpanElement>(null);
  const open = editor?.flow?.kind === "menu";
  // The editor is a new object at each draw: the listeners read its close through a ref, so they are added once.
  const close = useRef(editor?.close);
  close.current = editor?.close;
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => { if (box.current && !box.current.contains(event.target as Node)) close.current?.(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close.current?.(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!editor) return null;
  const item = (start: Start, name: string, what: string) =>
    <button type="button" role="menuitem" onClick={() => editor.start(start)} data-edit-entry={start}><span>{name}</span><i>{what}</i></button>;
  return <span className="ps-xe-head" ref={box}>
    <button type="button" className="ps-xe-head-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => editor.open(open ? null : { kind: "menu" })} data-edit-menu={test.id}>
      Edit<Icon name="chev" />
    </button>
    {open && <span className="ps-xe-menu" role="menu" data-edit-menu-open="">
      {item("hand", "Edit by hand", "Change the answer, the points and the source")}
      {result?.citedFile && result.answer ? item("agent", "Use the agent's answer", "Take what the agent answered, with its file") : null}
      {result && !result.citedFile && test.conflict ? item("context", "Use the line of the file", `Take what ${shortPath(test.conflict.file)} says now`) : null}
      {item("ai", "Rewrite with AI", "1 model call (Sonnet)")}
    </span>}
  </span>;
}

// The button in the Actual source cell when the agent found the fact in another file, or the context says it now.
export function UseAgentAnswer({ result }: { result: TestResult }) {
  const editor = useExpectedEditor();
  if (!editor || editor.flow || !result.citedFile || !result.answer) return null;
  if (result.reasonCode !== "update-source" && result.status !== "found-elsewhere" && result.status !== "found-now") return null;
  return <div className="ps-act ps-xe-cell-act"><Btn ghost onClick={() => editor.start("agent")} data={{ "data-use-agent": "" }}>Use this as the expected answer</Btn></div>;
}

// ---------- the bands at the top of the main card ----------

// The expected answer in one cell. full: each point, else the count of points.
function Brief({ value, full }: { value: Proposal; full?: boolean }) {
  const where = value.source && !value.mine ? <code>{value.source}{value.line ? `:${value.line}` : ""}</code> : "your words, no file says it (a gap test)";
  return <>
    <span className="ps-xe-brief"><Md text={value.answer} /></span>
    {full && value.points.length ? <ul className="ps-xe-pts">{value.points.map((point, index) => <li key={index}><Md text={point} /></li>)}</ul> : null}
    <span className="ps-xe-sub">{full ? null : <>{plural(value.points.length, "point")} · </>}{where}</span>
  </>;
}
const fromExpected = (value: Expected): Proposal => ({ answer: value.answer ?? "", points: value.points, quote: value.quote, source: value.source, line: value.line, mine: value.mine });

export function ExpectedColumn({ test }: { test: Test }): ReactNode {
  const editor = useExpectedEditor();
  if (!editor || editor.editing) return null;
  return <>
    <Changed test={test} />
    <Rewrite test={test} />
    {editor.flow?.kind === "propose" && <Propose test={test} flow={editor.flow} />}
    {editor.flow?.kind === "none-marked" && <NoneMarked />}
  </>;
}

// The newest change of the expected answer, with Undo: before and now.
function Changed({ test }: { test: Test }) {
  const { act } = useScreen();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const change = test.changes[test.changes.length - 1];
  if (!change || !change.canUndo) return null;
  const undo = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-expected-undo", { id: test.id, changeId: change.id }); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  return <>
    <Band label="Expected answer changed" data={{ "data-band": "changed" }}
      note={<>{day(change.at)} · {WAYS[change.way] ?? change.way}<button type="button" className="ps-text-btn tight" onClick={() => void undo()} disabled={sending} data-expected-undo={change.id}>Undo</button></>} />
    <Cells sides={null} left={<><CellKey>before</CellKey><Brief value={fromExpected(change.before)} /></>} right={<><CellKey>now</CellKey><Brief value={fromExpected(change.after)} /></>} tones={["old"]} data={{ "data-row": "changed" }} />
    {error && <Cells wide left={<p className="ps-error" role="alert">{error}</p>} />}
  </>;
}

// A new expected answer that waits for Save: before and after, then Save, Edit it by hand, Cancel.
function Propose({ test, flow }: { test: Test; flow: Extract<Flow, { kind: "propose" }> }) {
  const { data } = useScreen();
  const editor = useExpectedEditor()!;
  const { save, sending, error } = useSave(test);
  const toHand = () => editor.open({ kind: "hand", way: flow.way === "ai" ? "ai" : "by-hand", draft: draftOf(flow.after, filesOf(data, test)) });
  return <>
    <Band label={flow.label} data={{ "data-band": "proposal" }} />
    <Cells sides={null} left={<><CellKey>before</CellKey><Brief value={refOf(test)} full /></>} right={<><CellKey>after</CellKey><Brief value={flow.after} full /></>} tones={["old"]} data={{ "data-row": "proposal" }} />
    {flow.note && <Cells wide left={<span className="ps-xe-note">{flow.note}</span>} />}
    <SaveRow onSave={() => void save(flow.way, flow.after)} sending={sending} error={error} label="Save as the expected answer"
      extra={<TextBtn tight onClick={toHand}>Edit it by hand</TextBtn>} onCancel={editor.close} />
  </>;
}

// The agent's answer has none of the points: no answer to take as it is.
function NoneMarked() {
  const editor = useExpectedEditor()!;
  return <>
    <Band label="Take the agent's answer as the expected answer" data={{ "data-band": "proposal" }} />
    <Cells wide data={{ "data-none-marked": "" }} left={<>
      <span className="ps-xe-note">The point check found none of the expected points in the agent's answer, so there is no answer to take as it is. Write it by hand, or let AI rewrite it.</span>
      <div className="ps-act ps-xe-cell-act">
        <Btn ghost onClick={() => editor.start("hand")}>Edit by hand</Btn>
        <Btn ghost onClick={() => editor.start("ai")}>Rewrite with AI</Btn>
        <ActEnd><TextBtn tight onClick={editor.close}>Cancel</TextBtn></ActEnd>
      </div>
    </>} />
  </>;
}

function SaveRow({ onSave, sending, error, label, extra, onCancel, disabled }: {
  onSave: () => void; sending: boolean; error: string | null; label: string; extra?: ReactNode; onCancel: () => void; disabled?: boolean;
}) {
  return <Cells wide data={{ "data-save-row": "" }} left={<>
    <Act>
      <Btn onClick={onSave} disabled={sending || disabled} data={{ "data-expected-save": "" }}>{sending ? "Saving" : label}</Btn>
      <Cost>The old result stays in History.</Cost>
      <ActEnd>{extra}<TextBtn tight onClick={onCancel}>Cancel</TextBtn></ActEnd>
    </Act>
    {error && <p className="ps-error" role="alert" data-expected-error="">{error}</p>}
  </>} />;
}

// Rewrite with AI: one sentence in, one agent run (1 model call, Sonnet), a proposal out. The proposal is a row of
// testWork (test.rewrite), so it is still there after a reload. Cancel discards it.
function Rewrite({ test }: { test: Test }) {
  const { data, act } = useScreen();
  const editor = useExpectedEditor()!;
  const versionId = useVersionId();
  const work = test.rewrite && (test.rewrite.status === "ready" || test.rewrite.status === "failed") && !editor.hidden.includes(test.rewrite.id) ? test.rewrite : null;
  const job = data.job?.kind === "rewrite" && data.job.id === test.id ? data.job : null;
  const running = job?.state === "running";
  const [sentence, setSentence] = useState(work?.sentence ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { save, sending: saving, error: saveError } = useSave(test);
  // Another way that is open (the agent's answer) hides a stored proposal until it closes.
  if (editor.flow?.kind === "propose" || editor.flow?.kind === "none-marked") return null;
  if (!(editor.flow?.kind === "ai" || work || running)) return null;

  const send = async () => {
    if (!versionId) return;
    setSending(true);
    setError(null);
    try { await act("screen-test-rewrite", { id: test.id, versionId, sentence: sentence.trim(), confirmed: true }); }
    catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  const cancel = async () => {
    setError(null);
    if (work) {
      try { await act("screen-test-work-close", { workId: work.id }); editor.hide(work.id); }
      catch (failure) { setError(errorText(failure)); return; }
    }
    editor.close();
  };

  const proposal = work?.status === "ready" && work.proposal ? work.proposal : null;
  const after: Proposal | null = proposal ? {
    answer: proposal.answer, points: proposal.points, mine: !proposal.inContext,
    quote: proposal.inContext ? proposal.quote : proposal.quote ?? work!.sentence,
    source: proposal.inContext ? proposal.source : null, line: proposal.inContext ? work!.quoteCheck?.line ?? null : null,
  } : null;
  const note = !after ? null : after.mine
    ? `No file says it: this ${test.reference.mine ? "stays" : "becomes"} a gap test.${test.conflict ? ` ${test.conflict.file}${test.conflict.line ? `:${test.conflict.line}` : ""} still says the opposite.` : ""}`
    : `The quote is in ${after.source}${after.line ? `, line ${after.line}` : ""}.`;

  return <>
    <Band label="Rewrite with AI" data={{ "data-band": "rewrite" }} />
    <Cells wide data={{ "data-rewrite": test.id }} left={<>
      <label className="ps-xe-label"><CellKey>what is true now, in one sentence</CellKey>
        <input className="ps-xe-field" value={sentence} onChange={(event) => setSentence(event.target.value)} placeholder="Write what the agent must know." autoComplete="off" maxLength={1000} data-rewrite-sentence="" />
      </label>
      {running
        ? <><Working>An agent writes the answer and its points, and looks for the quote in the files. The page updates by itself.</Working>
          {job?.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}</>
        : <Act>
          <Btn ghost={!!work} onClick={() => void send()} disabled={!sentence.trim() || sending || !versionId || data.job?.state === "running"} data={{ "data-rewrite-go": "" }}>
            {sending ? "Starting" : work ? "Rewrite again" : "Rewrite"}</Btn>
          <Cost>1 model call (Sonnet). It reads the files and looks for a quote. The {placeName(data)} does not change.</Cost>
          <ActEnd><TextBtn tight onClick={() => void cancel()} data={{ "data-rewrite-cancel": "" }}>Cancel</TextBtn></ActEnd>
        </Act>}
      {!versionId && <p className="ps-xe-note">Save the files as a version first: the agent reads a saved version.</p>}
      {job?.state === "failed" && job.error && <p className="ps-error" role="alert">The last rewrite failed: {job.error}</p>}
      {error && <p className="ps-error" role="alert" data-rewrite-error="">{error}</p>}
    </>} />
    {work?.status === "failed" && <>
      <Band label="The AI proposes" note="no proposal" tone="bad" />
      <Cells wide left={<span className="ps-xe-note">{work.reason ?? "The agent gave no answer that a file holds."} Nothing changed on the test.</span>} />
    </>}
    {after && work && <>
      <Band label="The AI proposes" data={{ "data-band": "ai-proposal" }} />
      <Cells sides={null} left={<><CellKey>before</CellKey><Brief value={refOf(test)} full /></>} right={<><CellKey>after</CellKey><Brief value={after} full /></>} tones={["old"]} data={{ "data-row": "ai-proposal" }} />
      <Cells wide left={<>
        <span className="ps-xe-note">{note}</span>
        {work.trace?.callId && <AgentTrace project={data.key} trace={{ runId: work.trace.runId, callId: work.trace.callId }} />}
      </>} />
      <SaveRow onSave={() => void save("ai", after, work.id)} sending={saving} error={saveError} label="Save as the expected answer"
        extra={<TextBtn tight onClick={() => editor.open({ kind: "hand", way: "ai", draft: draftOf(after, filesOf(data, test)) })}>Edit it by hand</TextBtn>}
        onCancel={() => void cancel()} />
    </>}
  </>;
}

// ---------- the editor by hand ----------

type Check = { found: boolean; line: number | null } | { error: string };
// Are the words in the file of the version: screen-test-quote-check, a short while after the last key.
function useQuoteCheck(versionId: string | null, draft: Draft): Check | "checking" | null {
  const { read } = useScreen();
  const words = draft.quote.trim();
  const key = `${versionId}\n${draft.file}\n${words}`;
  const [state, setState] = useState<{ key: string; check: Check } | null>(null);
  useEffect(() => {
    if (draft.mode !== "file" || !words || !versionId || !draft.file) return;
    let live = true;
    const timer = window.setTimeout(() => {
      read<{ found?: boolean; line?: number | null }>("screen-test-quote-check", { versionId, file: draft.file, words })
        .then((answer) => { if (live) setState({ key, check: { found: !!answer?.found, line: answer?.line ?? null } }); })
        .catch((failure) => { if (live) setState({ key, check: { error: errorText(failure) } }); });
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
    // read changes after each read of the screen; the check depends only on the words, the file and the version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, draft.mode]);
  if (draft.mode !== "file" || !words || !versionId || !draft.file) return null;
  return state?.key === key ? state.check : "checking";
}

// The Actual side of the editor: the cells the page draws for the answer and the source, as they are.
export type ActualCells = { answer: ReactNode; answerTone?: CellTone; source: ReactNode; sourceTone?: CellTone };

export function ExpectedEditor({ test, actual }: { test: Test; actual: ActualCells }) {
  const { data } = useScreen();
  const editor = useExpectedEditor();
  const versionId = useVersionId();
  const { save, sending, error } = useSave(test);
  const [focusLast, setFocusLast] = useState(false);
  const flow = editor?.flow?.kind === "hand" ? editor.flow : null;
  const draft = flow?.draft ?? null;
  const check = useQuoteCheck(versionId, draft ?? { answer: "", points: [], mode: "words", file: "", quote: "" });
  useEffect(() => {
    if (!focusLast) return;
    const inputs = document.querySelectorAll<HTMLInputElement>("input[data-edit-point]");
    inputs[inputs.length - 1]?.focus();
    setFocusLast(false);
  }, [focusLast]);
  if (!editor || !flow || !draft) return null;
  const set = (change: Partial<Draft>) => editor.open({ ...flow, draft: { ...draft, ...change } });
  const files = filesOf(data, test);
  const found = check !== null && check !== "checking" && "found" in check && check.found;
  const ready = !!draft.answer.trim() && draft.points.some((point) => point.trim()) && !!draft.quote.trim() && (draft.mode === "words" || found);
  const onSave = () => {
    const file = draft.mode === "file";
    void save(flow.way, { answer: draft.answer, points: draft.points, quote: draft.quote, source: file ? draft.file : null, line: null, mine: !file });
  };
  const rows = (text: string) => Math.min(12, Math.max(2, Math.ceil(text.length / 44) + 1));

  let checkLine: ReactNode = null;
  if (draft.mode === "file") {
    checkLine = !versionId ? <span className="ps-faint">No saved version to check the words in.</span>
      : !draft.quote.trim() ? <span className="ps-faint">Paste the exact words of the file.</span>
      : check === "checking" ? <span className="ps-faint">Checking the words in this file...</span>
      : check && "error" in check ? <span className="ps-tp-pt bad" data-quote-check="error"><Icon name="x" />The check did not run: {check.error}</span>
      : found && check && "line" in check ? <span className="ps-tp-pt ok" data-quote-check="found"><Icon name="check" />in this file{check.line ? `, line ${check.line}` : ""}</span>
      : <span className="ps-tp-pt bad" data-quote-check="missing"><Icon name="x" />not in this file. Use the exact words.</span>;
  }

  return <>
    <Band label="Answer" data={{ "data-band": "edit-answer" }} />
    <Cells left={<textarea className="ps-xe-field" value={draft.answer} rows={rows(draft.answer)} onChange={(event) => set({ answer: event.target.value })} aria-label="Expected answer" data-edit-answer="" />}
      right={actual.answer} tones={[undefined, actual.answerTone]} data={{ "data-row": "edit-answer" }} />
    <Band label="Points" data={{ "data-band": "edit-points" }} />
    {draft.points.map((point, index) => <Cells key={index} sides={null} data={{ "data-row": "edit-point" }} left={<span className="ps-xe-pt">
      <input className="ps-xe-field" value={point} onChange={(event) => set({ points: draft.points.map((old, at) => at === index ? event.target.value : old) })} aria-label={`Point ${index + 1}`} autoComplete="off" data-edit-point={index} />
      <button type="button" className="ps-xe-icon-btn" onClick={() => set({ points: draft.points.filter((_, at) => at !== index) })} aria-label="Remove this point"><Icon name="x" /></button>
    </span>} />)}
    <Cells sides={null} left={<TextBtn tight onClick={() => { set({ points: [...draft.points, ""] }); setFocusLast(true); }} data={{ "data-edit-add-point": "" }}>Add a point</TextBtn>} />
    <Band label="Source" data={{ "data-band": "edit-source" }} />
    <Cells data={{ "data-row": "edit-source" }} right={actual.source} tones={[undefined, actual.sourceTone]} left={<>
      <span className="ps-xe-seg" role="radiogroup" aria-label="Where the answer comes from">
        <button type="button" role="radio" aria-checked={draft.mode === "file"} onClick={() => set({ mode: "file" })} data-edit-mode="file">A file and line</button>
        <button type="button" role="radio" aria-checked={draft.mode === "words"} onClick={() => set({ mode: "words" })} data-edit-mode="words">My words</button>
      </span>
      {draft.mode === "file" ? <>
        {files.length
          ? <select className="ps-xe-field ps-xe-file" value={draft.file} onChange={(event) => set({ file: event.target.value })} aria-label="File" data-edit-file="">
            {(files.includes(draft.file) || !draft.file ? files : [draft.file, ...files]).map((file) => <option key={file} value={file}>{file}</option>)}
          </select>
          : <input className="ps-xe-field ps-xe-file" value={draft.file} onChange={(event) => set({ file: event.target.value })} aria-label="File" placeholder="The path of the file" data-edit-file="" />}
        <textarea className="ps-xe-field" value={draft.quote} rows={rows(draft.quote)} onChange={(event) => set({ quote: event.target.value })} aria-label="The exact words in the file" data-edit-quote="" />
        <span className="ps-xe-check">{checkLine}</span>
      </> : <>
        <textarea className="ps-xe-field ps-xe-words" value={draft.quote} rows={rows(draft.quote)} onChange={(event) => set({ quote: event.target.value })} aria-label="Your words" data-edit-quote="" />
        <span className="ps-xe-sub" data-edit-gap="">No file says it yet. The test becomes a gap test.</span>
      </>}
    </>} />
    <Band label="Save" data={{ "data-band": "edit-save" }} />
    <SaveRow onSave={onSave} sending={sending} error={error} label="Save the expected answer" onCancel={editor.close} disabled={!ready} />
  </>;
}
