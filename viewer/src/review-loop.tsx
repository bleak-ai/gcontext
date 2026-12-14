import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, ArrowLeft, ChevronRight, ListChecks, MessageCircleQuestion, RotateCcw } from "lucide-react";
import { answerJson, workspace } from "./workspace.tsx";
import { go } from "./common.tsx";
import type { Job } from "../server/contract.ts";

import type { ReviewContext, ReviewPrompt, ReviewSelection, RuleChange, ReviewExplanation as Explanation, ReviewProposal as RuleProposal } from "../server/contract.ts";
export type { ReviewContext, ReviewSelection } from "../server/contract.ts";
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const requestId = () => crypto.randomUUID();
export function useReviewContext(instance: string, dir: string, status?: string) {
  const [savedContext, setContext] = useState<{ dir: string; value: ReviewContext } | null>(null), [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    setError(null);
    workspace<ReviewContext>("review-context", { instance, dir }).then((value) => { if (current) setContext({ dir, value }); }).catch((problem) => { if (current) setError(errorText(problem)); });
    return () => { current = false; };
  }, [instance, dir, version, status]);
  useEffect(() => { const refresh = () => setVersion((value) => value + 1); window.addEventListener("review-rule-saved", refresh); return () => window.removeEventListener("review-rule-saved", refresh); }, []);
  useEffect(() => { if (savedContext?.dir !== dir || savedContext.value.pending?.status !== "running") return; const timer = window.setInterval(() => setVersion((value) => value + 1), 2000); return () => clearInterval(timer); }, [savedContext?.dir, savedContext?.value.pending?.status, dir]);
  return { context: savedContext?.dir === dir ? savedContext.value : null, error, refresh: () => setVersion((value) => value + 1) };
}
export function RuleSource({ path }: { path: string }) {
  return <details className="review-rule-source"><summary>Rule source</summary><code>{path}</code></details>;
}
export function RuleDiff({ before, after, comparisonText, saved = false }: { before: string; after: ReactNode; comparisonText?: string; saved?: boolean }) {
  const proposedText = typeof after === "string" ? after : comparisonText;
  const oldLines = before.split("\n"), newLines = proposedText?.split("\n") ?? [];
  let first = 0, tail = 0;
  if (proposedText !== undefined) {
    while (first < oldLines.length && first < newLines.length && oldLines[first] === newLines[first]) first++;
    while (tail < oldLines.length - first && tail < newLines.length - first && oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]) tail++;
  }
  const start = Math.max(0, first - 1), oldEnd = oldLines.length - Math.max(0, tail - 1), newEnd = newLines.length - Math.max(0, tail - 1);
  const compact = typeof after === "string" && (start > 0 || tail > 1);
  const lines = (values: string[], end: number, changedClass: string) => values.slice(start, end).map((line, index) => <span key={index} className={index + start >= first && index + start < values.length - tail ? changedClass : undefined}>{line || "\n"}{index + start < end - 1 ? "\n" : ""}</span>);
  return <div className="review-rule-diff"><div><h3>{saved ? "Previous rule" : "Current rule"}</h3><p>{proposedText !== undefined ? lines(oldLines, oldEnd, "review-rule-removed-line") : before}</p></div><div className="review-rule-new"><h3>{saved ? "Saved rule" : "Proposed rule"}</h3>{typeof after === "string" ? <p>{lines(newLines, newEnd, "review-rule-added-line")}</p> : after}</div>{compact && <details className="review-full-rule"><summary>Full rules</summary><h3>Current</h3><pre>{before}</pre><h3>Proposed</h3><pre>{after}</pre></details>}</div>;
}
export function RulesPopover({ context, dir }: { context: ReviewContext; dir: string }) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<"used" | "changes">("used"), [change, setChange] = useState<RuleChange | null>(null);
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), id = useId();
  useEffect(() => {
    if (!open) return;
    const down = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const chain = new Set([dir]);
  for (let pass = 0; pass < context.changes.length; pass++) for (const item of context.changes) if (item.rerun && chain.has(item.rerun)) chain.add(item.sourceCapture);
  const captureChanges = context.changes.filter((item) => chain.has(item.sourceCapture));
  return <div className="review-rule-access" ref={root}>
    <button type="button" ref={trigger} className="review-rules-open" aria-expanded={open} aria-controls={id} onClick={() => { setOpen(!open); setChange(null); }} data-rules-used="">Rules used</button>
    {captureChanges.length > 0 && <button type="button" className="review-plain" onClick={() => { setOpen(true); setTab("changes"); setChange(null); }}>{captureChanges.length} {captureChanges.length === 1 ? "rule changed" : "rules changed"} · View</button>}
    {open && <section id={id} className="review-rules-popover" aria-label="Capture rules">
      <header><h2>Rules</h2><button type="button" className="review-icon" aria-label="Close rules" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={19} /></button></header>
      {change ? <><button type="button" className="review-plain" onClick={() => setChange(null)}><ArrowLeft size={16} /> Back</button><h3>{change.target.title}</h3><RuleDiff saved before={change.before} after={change.after} /><RuleSource path={change.target.path} /></> : <>
        <div className="review-tabs"><button type="button" aria-pressed={tab === "used"} onClick={() => setTab("used")}>Used by this capture</button><button type="button" aria-pressed={tab === "changes"} onClick={() => setTab("changes")}>Recent changes</button></div>
        {tab === "used" ? context.rules.map((rule) => <details className="review-rule-item" key={rule.id}><summary>{rule.title}</summary>{rule.missing ? <p>The saved rule is unavailable.</p> : <pre>{rule.text}</pre>}<RuleSource path={rule.path} /></details>) : context.changes.length ? context.changes.map((item) => <button className="review-history-item" type="button" key={item.id} onClick={() => setChange(item)}><strong>{item.target.title}</strong><span>{new Date(item.date).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</span></button>) : <p>No saved rule changes.</p>}
      </>}
    </section>}
  </div>;
}
// ---------- the Why column ----------

const ASKED_KEY = "gcontext.viewer.asked";
const readAsked = () => { try { return window.localStorage.getItem(ASKED_KEY) === "1"; } catch { return false; } };
// The first Ask why. After it, the head of the proposal pane shows only the icon of the selection hint.
export function markAsked() {
  try { window.localStorage.setItem(ASKED_KEY, "1"); } catch { /* No storage: the hint text comes back at the next page load. */ }
  window.dispatchEvent(new Event("review-asked"));
}
export function useAsked() {
  const [asked, setAsked] = useState(readAsked);
  useEffect(() => { const update = () => setAsked(true); window.addEventListener("review-asked", update); return () => window.removeEventListener("review-asked", update); }, []);
  return asked;
}
// The keys that send a prompt, as its button shows them.
const sendKeys = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ ↵" : "Ctrl ↵";
// The problem of an edited prompt before the call. The server refuses the same texts.
export function promptProblem(text: string, max: number): string | null {
  if (!text.trim()) return "The prompt is empty. Write the instructions, or reset the prompt.";
  if (text.length > max) return `The prompt has more than ${max} characters. Make it shorter.`;
  return null;
}
// The word of a folded prompt: the prompt of the last call, compared with the default text of the file.
export const foldWord = (used: string | null, base: string | undefined) => used !== null && base !== undefined && used !== base ? "Prompt, edited" : "Prompt, default";

const ASKING = "Checking why this was proposed", PROPOSING = "Preparing the rule change", SAVING = "Saving the rule";
// One prompt field. prompt: the default instructions and the fixed part from the server, null while they load. text:
// the field. used: the text of the last call, null before the first call. error: the prompt could not load.
export type PromptField = { prompt: ReviewPrompt | null; text: string; open: boolean; used: string | null; error: string | null };
// Everything that the Why column shows. The proof renders it from fixed values.
export type WhyView = {
  quote?: string; busy: string | null; error: string | null; ruleChange: boolean;
  ask: PromptField; explanation: Explanation | null;
  propose: PromptField & { comment: string; usedComment: string; fixed: string | null };
  proposal: RuleProposal | null; after: string; editing: boolean; answer: string;
};
export type WhyActions = {
  askText: (text: string) => void; askReset: () => void; askToggle: () => void; ask: () => void;
  comment: (text: string) => void; proposeText: (text: string) => void; proposeReset: () => void; proposeToggle: () => void; propose: () => void; proposeFixed: (open: boolean) => void;
  after: (text: string) => void; editing: () => void; save: () => void; answer: (text: string) => void; send: () => void; retry: () => void;
};

// The changed lines of a rule, with one line of context before and after.
export function RuleLines({ before, after }: { before: string; after: string }) {
  const old = before.split("\n"), next = after.split("\n");
  let first = 0, tail = 0;
  while (first < old.length && first < next.length && old[first] === next[first]) first++;
  while (tail < old.length - first && tail < next.length - first && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  const line = (kind: string, mark: string, text: string, key: string) => <span key={key} className={kind}>{`${mark} ${text}\n`}</span>;
  return <pre className="why-diff" data-rule-diff>
    {old.slice(Math.max(0, first - 1), first).filter((text) => text.trim()).map((text, index) => line("why-diff-same", " ", text, `b${index}`))}
    {old.slice(first, old.length - tail).map((text, index) => line("why-diff-removed", "-", text, `r${index}`))}
    {next.slice(first, next.length - tail).map((text, index) => line("why-diff-added", "+", text, `a${index}`))}
    {tail > 0 && old[old.length - tail]!.trim() && line("why-diff-same", " ", old[old.length - tail]!, "t")}
  </pre>;
}

// The Why column: the selection, the prompt of Ask why, the answer, and the rule change. No state: ReviewPanel holds it.
export function WhyColumn({ view, act }: { view: WhyView; act: WhyActions }) {
  const id = useId(), keys = sendKeys();
  const { ask, propose, explanation, proposal, busy } = view;
  const askProblem = ask.prompt ? promptProblem(ask.text, ask.prompt.max) : null;
  const proposeProblem = propose.prompt ? promptProblem(propose.text, propose.prompt.max) : null;
  const submit = (run: () => void) => (event: FormEvent) => { event.preventDefault(); run(); };
  const fold = (field: PromptField, toggle: () => void, controls: string) => <button type="button" className="why-fold" aria-expanded={field.open} aria-controls={controls} disabled={!!busy} onClick={toggle} data-prompt-fold>
    <ChevronRight size={15} aria-hidden="true" />{foldWord(field.used, field.prompt?.instructions)}</button>;
  const promptPart = (name: string, field: PromptField, problem: string | null, onText: (text: string) => void, onReset: () => void, fixed: string | null, onFixed?: (open: boolean) => void) => <>
    <div className="why-prompt-head"><label htmlFor={`${id}-${name}`}>Prompt</label><span className="inspect-spacer" />
      <button type="button" className="inspect-icon" title="Reset to the default prompt" aria-label="Reset to the default prompt" disabled={!!busy || !field.prompt || field.text === field.prompt.instructions} onClick={onReset}><RotateCcw size={15} /></button></div>
    <textarea id={`${id}-${name}`} className="why-prompt" spellCheck={false} rows={8} value={field.text} disabled={!!busy || !field.prompt} placeholder={field.prompt ? undefined : "Loading the default prompt"}
      aria-describedby={problem ? `${id}-${name}-problem` : undefined} onChange={(event) => onText(event.target.value)} data-prompt-field={name} />
    {problem && <p className="why-problem" id={`${id}-${name}-problem`} role="alert">{problem}</p>}
    {field.error && <p className="review-error" role="alert">{field.error} <button type="button" className="review-plain" onClick={act.retry}>Try again</button></p>}
    <details className="why-fixed" data-fixed-part={name} onToggle={onFixed && ((event) => onFixed(event.currentTarget.open))}><summary><ChevronRight size={14} aria-hidden="true" />Fixed part</summary><pre>{fixed ?? "Loading the fixed part"}</pre></details>
  </>;
  const askForm = <form className="why-form" id={`${id}-ask`} onSubmit={submit(act.ask)} data-ask-form>
    {promptPart("ask", ask, askProblem, act.askText, act.askReset, ask.prompt?.fixed ?? null)}
    <button type="submit" className="review-primary why-send" disabled={!!busy || !ask.prompt || !!askProblem} aria-keyshortcuts="Meta+Enter Control+Enter"><MessageCircleQuestion size={17} aria-hidden="true" />{explanation ? "Ask again" : "Ask"}<kbd aria-hidden="true">{keys}</kbd></button>
  </form>;
  const proposeForm = <form className="why-form" id={`${id}-propose`} onSubmit={submit(act.propose)} data-propose-form>
    <label className="why-label" htmlFor={`${id}-comment`}>What should change?</label>
    <textarea id={`${id}-comment`} className="why-comment" rows={3} value={propose.comment} disabled={!!busy} onChange={(event) => act.comment(event.target.value)} />
    {promptPart("propose", propose, proposeProblem, act.proposeText, act.proposeReset, propose.fixed, act.proposeFixed)}
    <button type="submit" className="review-primary why-send" disabled={!!busy || !propose.prompt || !!proposeProblem || !propose.comment.trim()} aria-keyshortcuts="Meta+Enter Control+Enter">Propose rule change<kbd aria-hidden="true">{keys}</kbd></button>
  </form>;
  return <div className="why-column" data-why-column>
    {view.quote && <blockquote className="why-quote" data-why-quote>{view.quote}</blockquote>}
    {explanation ? <>{fold(ask, act.askToggle, `${id}-ask`)}{ask.open && askForm}</> : askForm}
    {busy === ASKING && <p className="why-wait" role="status"><span className="dock-spinner" aria-hidden="true" />{ASKING}</p>}
    {explanation && <section className="why-answer" aria-label="Answer" data-why-answer>
      <p className="why-answer-text">{explanation.answer}</p>
      {explanation.rules.length ? explanation.rules.map((rule) => <div className="why-rule" key={rule.id}><div className="why-rule-head"><ListChecks size={15} aria-hidden="true" />{rule.path}, keep</div><p>{rule.text}</p></div>)
        : <p className="why-note">No keep rule was recorded for this selection.</p>}
    </section>}
    {explanation && view.ruleChange && <section className="why-change" aria-label="Rule change" data-rule-change>
      {proposal ? <>{propose.usedComment && <p className="why-asked" data-asked>{propose.usedComment}</p>}{fold(propose, act.proposeToggle, `${id}-propose`)}{propose.open && proposeForm}</> : proposeForm}
      {busy === PROPOSING && <p className="why-wait" role="status"><span className="dock-spinner" aria-hidden="true" />{PROPOSING}</p>}
      {proposal?.target && <div className="why-result" data-rule-result>
        <div className="why-rule-head"><ListChecks size={15} aria-hidden="true" />{proposal.target.path}</div>
        {view.editing ? <textarea aria-label="Proposed rule" className="why-prompt" rows={12} value={view.after} onChange={(event) => act.after(event.target.value)} /> : <RuleLines before={proposal.before ?? ""} after={view.after} />}
        <button type="button" className="review-plain" disabled={!!busy} onClick={act.editing}>{view.editing ? "Done editing" : "Edit rule"}</button>
        <button type="button" className="review-primary why-send" disabled={!!busy || view.editing || !view.after.trim() || view.after === proposal.before} onClick={act.save}>Save rule and rerun this capture</button>
      </div>}
      {proposal?.question && <form className="why-form" onSubmit={submit(act.send)} data-model-question>
        <div className="why-model-question"><div className="why-rule-head"><MessageCircleQuestion size={15} aria-hidden="true" />The model asks</div><p>{proposal.question}</p></div>
        <label className="why-label" htmlFor={`${id}-answer`}>Your answer</label>
        <textarea id={`${id}-answer`} className="why-comment" rows={2} value={view.answer} disabled={!!busy} onChange={(event) => act.answer(event.target.value)} />
        <button type="submit" className="review-primary why-send" disabled={!!busy || !view.answer.trim()} aria-keyshortcuts="Meta+Enter Control+Enter">Send<kbd aria-hidden="true">{keys}</kbd></button>
      </form>}
    </section>}
    {busy === SAVING && <p className="why-wait" role="status"><span className="dock-spinner" aria-hidden="true" />{SAVING}</p>}
    {view.error && <p className="review-error" role="alert">{view.error}</p>}
  </div>;
}

// The Why column of one selection. Each call needs a click, or Cmd+Enter or Ctrl+Enter in its own field. An edited
// prompt goes with that one call only. ruleChange: false for a locked review, which allows Ask why only. head: the
// head of the Why pane, which holds the close button.
export function ReviewPanel({ instance, dir, selection, onClose, onSaved, selectedText, ruleChange = true, head = null }: {
  instance: string; dir: string; selection: ReviewSelection; onClose: () => void; onSaved: () => void; selectedText?: string; ruleChange?: boolean; head?: HTMLElement | null;
}) {
  const [askPrompt, setAskPrompt] = useState<ReviewPrompt | null>(null), [askText, setAskText] = useState(""), [askOpen, setAskOpen] = useState(false), [askUsed, setAskUsed] = useState<string | null>(null), [askError, setAskError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [proposePrompt, setProposePrompt] = useState<ReviewPrompt | null>(null), [proposeText, setProposeText] = useState(""), [proposeOpen, setProposeOpen] = useState(false), [proposeUsed, setProposeUsed] = useState<string | null>(null), [proposeError, setProposeError] = useState<string | null>(null);
  const [comment, setComment] = useState(""), [usedComment, setUsedComment] = useState(""), [fixedOpen, setFixedOpen] = useState(false), [fixed, setFixed] = useState<{ key: string; text: string } | null>(null);
  const [proposal, setProposal] = useState<RuleProposal | null>(null), [after, setAfter] = useState(""), [editing, setEditing] = useState(false), [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [round, setRound] = useState(0);
  const [job, setJob] = useState<Job | null>(null), [savedFailure, setSavedFailure] = useState<RuleChange | null>(null);
  const saveId = useRef(requestId()), lock = useRef(false), root = useRef<HTMLElement>(null);
  const fixedKey = `${explanation?.id ?? ""}\n${comment}`;
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  // The default prompt and the fixed part of Ask why. A read: no model call.
  useEffect(() => {
    let current = true;
    setAskError(null);
    workspace<ReviewPrompt>("review-prompt", { instance, dir, kind: "explain", selection }).then((value) => {
      if (!current) return;
      setAskPrompt(value); setAskText((text) => text || value.instructions);
      window.setTimeout(() => { if (document.activeElement === root.current) root.current?.querySelector<HTMLTextAreaElement>("[data-prompt-field=ask]")?.focus({ preventScroll: true }); }, 0);
    }).catch((problem) => { if (current) setAskError(`The prompt could not load: ${errorText(problem)}`); });
    return () => { current = false; };
  }, [instance, dir, JSON.stringify(selection), round]);
  // The default prompt of the rule change, after each answer. A read: no model call.
  useEffect(() => {
    if (!explanation || !ruleChange) return;
    let current = true;
    setProposeError(null);
    workspace<ReviewPrompt>("review-prompt", { instance, dir, kind: "propose", explanationId: explanation.id, comment: "" }).then((value) => {
      if (!current) return;
      setProposePrompt(value); setProposeText((text) => text || value.instructions); setFixed({ key: `${explanation.id}\n`, text: value.fixed });
    }).catch((problem) => { if (current) setProposeError(`The prompt could not load: ${errorText(problem)}`); });
    return () => { current = false; };
  }, [explanation?.id, ruleChange, round]);
  // The fixed part of the rule change holds the comment. While it is open, it loads again after the comment changes.
  useEffect(() => {
    if (!explanation || !ruleChange || !fixedOpen || fixed?.key === fixedKey) return;
    let current = true;
    const key = fixedKey;
    const timer = window.setTimeout(() => workspace<ReviewPrompt>("review-prompt", { instance, dir, kind: "propose", explanationId: explanation.id, comment }).then((value) => { if (current) setFixed({ key, text: value.fixed }); })
      .catch((problem) => { if (current) setProposeError(`The fixed part could not load: ${errorText(problem)}`); }), 400);
    return () => { current = false; clearTimeout(timer); };
  }, [fixedKey, fixedOpen, ruleChange]);
  const run = async (label: string, action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(label); setError(null);
    try { await action(); } catch (problem) { setError(errorText(problem)); }
    finally { lock.current = false; setBusy(null); window.dispatchEvent(new Event("review-model-finished")); }
  };
  const ask = () => {
    if (!askPrompt || promptProblem(askText, askPrompt.max)) return;
    const text = askText;
    markAsked();
    void run(ASKING, async () => {
      const value = await workspace<Explanation>("review-explain", { instance, dir, selection, confirmed: true, requestId: requestId(), ...(text !== askPrompt.instructions && { instructions: text }) });
      setExplanation(value); setAskUsed(text); setAskOpen(false);
    });
  };
  const propose = (reply?: { proposalId: string; answer: string }) => {
    const said = reply ? usedComment : comment;
    if (!explanation || !proposePrompt || promptProblem(proposeText, proposePrompt.max) || !said.trim()) return;
    const text = proposeText;
    void run(PROPOSING, async () => {
      const value = await workspace<RuleProposal>("review-propose", { instance, dir, explanationId: explanation.id, comment: said, confirmed: true, requestId: requestId(), ...(text !== proposePrompt.instructions && { instructions: text }), ...(reply && { reply }) });
      setProposal(value); setProposeUsed(text); setUsedComment(said); setProposeOpen(false); setAfter(value.after ?? ""); setEditing(false); setAnswer(""); saveId.current = requestId();
    });
  };
  const save = () => {
    if (!proposal?.target) return;
    void run(SAVING, async () => {
      const value = await workspace<Job>("review-save", { instance, dir, proposalId: proposal.id, after, beforeHash: proposal.beforeHash, proposalHash: proposal.proposalHash, requestId: saveId.current, confirmed: true });
      setJob(value); window.dispatchEvent(new Event("review-rule-saved"));
    });
  };
  const view: WhyView = {
    quote: selectedText, busy, error, ruleChange, explanation, proposal, after, editing, answer,
    ask: { prompt: askPrompt, text: askText, open: askOpen, used: askUsed, error: askError },
    propose: { prompt: proposePrompt, text: proposeText, open: proposeOpen, used: proposeUsed, error: proposeError, comment, usedComment, fixed: fixed?.key === fixedKey ? fixed.text : null },
  };
  const act: WhyActions = {
    askText: setAskText, askReset: () => askPrompt && setAskText(askPrompt.instructions), askToggle: () => setAskOpen((open) => !open), ask,
    comment: setComment, proposeText: setProposeText, proposeReset: () => proposePrompt && setProposeText(proposePrompt.instructions), proposeToggle: () => setProposeOpen((open) => !open), propose: () => propose(), proposeFixed: setFixedOpen,
    after: setAfter, editing: () => setEditing((value) => !value), save, answer: setAnswer, send: () => { if (proposal?.question && answer.trim()) propose({ proposalId: proposal.id, answer: answer.trim() }); },
    retry: () => setRound((value) => value + 1),
  };
  const closing = !!busy || job?.state === "running";
  const close = <button type="button" className="inspect-icon" disabled={closing} title="Close" aria-label="Close review" onClick={onClose}><X size={17} /></button>;
  return <aside className="review-selection-panel" ref={root} tabIndex={-1} aria-label="Ask why about the selected text" onKeyDown={(event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    // Esc in a field leaves the field and keeps its text. Esc again closes the Why column.
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea, select")) { target.blur(); root.current?.focus({ preventScroll: true }); return; }
    if (!closing) onClose();
  }}>
    {head ? createPortal(close, head) : <header className="why-panel-head">{close}</header>}
    {savedFailure || job ? <>
      {selectedText && <blockquote className="why-quote">{selectedText}</blockquote>}
      {savedFailure ? <PendingReview instance={instance} dir={dir} change={savedFailure} onChange={onSaved} /> : <ReviewJob instance={instance} dir={dir} initial={job!} onDone={onSaved} onFailed={async (failed) => {
        setJob(failed);
        try {
          const context = await workspace<ReviewContext>("review-context", { instance, dir });
          if (context.pending) setSavedFailure(context.pending);
          else { saveId.current = requestId(); setError(failed.result?.error ?? "The rule change did not save."); }
          setJob(null); onSaved();
        } catch (problem) { setError(errorText(problem)); }
      }} />}
    </> : <WhyColumn view={view} act={act} />}
  </aside>;
}
export function ReviewJob({ instance, dir, initial, onDone, onFailed }: { instance: string; dir: string; initial: Job; onDone: () => void; onFailed?: (job: Job) => void }) {
  const [job, setJob] = useState(initial), [error, setError] = useState<string | null>(null);
  const done = useRef(onDone); done.current = onDone;
  const failure = useRef(onFailed); failure.current = onFailed;
  const handled = useRef<string | null>(null);
  useEffect(() => { if ((job.state === "failed" || job.state === "stopped") && handled.current !== job.id) { handled.current = job.id; done.current(); failure.current?.(job); } }, [job]);
  useEffect(() => {
    if (job.state !== "running") return;
    let active = true;
    const timer = window.setInterval(() => {
      fetch(`/workspace/jobs/${encodeURIComponent(initial.id)}`).then(async (response) => {
        try {
          return await answerJson<Job>(response, "Cannot read capture progress.");
        } catch (problem) {
          if (response.status !== 404) throw problem;
          return { id: initial.id, state: "failed", result: { error: errorText(problem) } } satisfies Job;
        }
      }).then((value) => {
        if (!active) return;
        active = value.state === "running";
        setJob(value);
        setError(null);
        if (value.state === "done") done.current();
      }).catch((problem) => { if (active) setError(errorText(problem)); });
    }, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [initial.id, job.state]);
  const open = () => { if (job.result?.dir) go({ screen: "capture", instance: dir.split("/").slice(0, -2).join("/"), dir: job.result.dir, piece: null, step: null }); };
  useEffect(() => { if (job.state === "done" && job.result?.dir) open(); }, [job.state, job.result?.dir]);
  return <div className="review-job" role="status"><p>{job.state === "running" ? "Rerunning this capture..." : job.state === "done" ? "Capture complete." : job.result?.error ?? "The capture did not finish."}</p>{job.result?.dir && job.state === "done" && <button type="button" onClick={open}>Open new proposal</button>}{error && <p className="review-error">{error}</p>}</div>;
}
export function PendingReview({ instance, dir, change, onChange }: { instance: string; dir: string; change: RuleChange; onChange: () => void }) {
  const [busy, setBusy] = useState(false), [job, setJob] = useState<Job | null>(null), [error, setError] = useState<string | null>(null);
  return <section className="review-pending">{job ? <ReviewJob instance={instance} dir={dir} initial={job} onDone={onChange} onFailed={(failed) => { setJob(null); setError(failed.result?.error ?? "The capture did not finish."); onChange(); }} /> : <><p>{change.status === "running" ? "The rule is saved. The capture is running." : "The rule is saved. This capture needs a rerun."}</p>{change.error && <p className="review-error">{change.error}</p>}<button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { setJob(await workspace<Job>("review-retry", { instance, dir, changeId: change.id, confirmed: true })); onChange(); } catch (problem) { setError(errorText(problem)); } finally { setBusy(false); } }}>Retry capture</button></>}{error && <p role="alert" className="review-error">{error}</p>}</section>;
}
export function ProposalComparison({ instance, dir }: { instance: string; dir: string }) {
  const [open, setOpen] = useState(false), [files, setFiles] = useState<{ path: string; before: string; after: string }[] | null>(null), [error, setError] = useState<string | null>(null);
  return <section className="review-comparison"><button type="button" aria-expanded={open} onClick={async () => { setOpen(!open); if (!open && !files) { try { setFiles((await workspace<{ files: { path: string; before: string; after: string }[] }>("review-compare", { instance, dir })).files); } catch (problem) { setError(errorText(problem)); } } }}>{open ? "Close comparison" : "Compare with previous"}</button>{open && <div aria-label="Changes from previous proposal"><h2>Changes from previous proposal</h2>{error && <p role="alert">{error}</p>}{!files && !error && <p role="status">Loading comparison...</p>}{files?.map((file) => <details key={file.path}><summary>{file.path}</summary><div className="review-proposal-columns"><div><h3>Previous proposal</h3><pre>{file.before || "No content"}</pre></div><div><h3>New proposal</h3><pre>{file.after || "No content"}</pre></div></div></details>)}</div>}</section>;
}
