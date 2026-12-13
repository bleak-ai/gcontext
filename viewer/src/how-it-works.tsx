import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, ChevronRight, ChevronUp, Database, Eye, FilePen, FileText, Funnel, History, Lock, LogIn, Pen, Pencil, Sprout, SquareTerminal, UserCheck } from "lucide-react";
import type { HandbookText, RulesView, TextEntry, TextsView, WorkspaceInstance } from "../server/contract.ts";
import { readRules } from "../../src/gateway/state/rules-text.ts";
import { routeHash } from "./common.tsx";
import { REVIEW_DOCS, alsoSlots, stepsFor, type Slot, type Slots, type Step, type StepId, type Text, type Value } from "./how-it-works-steps.ts";
import { useInspectionData } from "./inspection-data.ts";
import { ReadState } from "./inspection-workspace.tsx";
import { Markdown, MarkdownInline, RawText, ReadRaw, type BlankView, type HandbookLinks, type Where } from "./markdown.tsx";
import { homePath } from "./records.tsx";
import { workspace } from "./workspace.tsx";

// The tab How it works of the Rules page, the approved design:
// the loop of the steps, and the open step with what it does, what it reads, its result, its calls, and its prompt as a
// page. The steps, their words, and their blanks are in how-it-works-steps.ts. The prompt texts come from gcontext-texts,
// your rules from rules-view, and the root guide from handbook-file. Read only: no write and no model call.

// The state of the tab: the open step, Raw, the prompt of Review, the parts of gcontext that a click opened, your rules
// that a click closed, and the open Also rows. A key names one blank: <step>:<name>, <step>:input:<name>,
// <step>:also:<n>:<name>, review:<prompt>:<name>, and <key>/<name> for a blank in the text of a blank.
export type LoopUi = { step: StepId; raw: boolean; review: "explain" | "propose"; open: ReadonlySet<string>; closed: ReadonlySet<string>; also: ReadonlySet<string> };
export const LOOP_UI: LoopUi = { step: "extraction", raw: false, review: "explain", open: new Set(), closed: new Set(), also: new Set() };
export type LoopActs = {
  retryGuide?: () => void; step: (id: StepId) => void; raw: (raw: boolean) => void; review: (id: "explain" | "propose") => void;
  slot: (key: string, yours: boolean, open: boolean) => void; also: (key: string) => void; jump: (key: string) => void;
};
// handbook: the handbook folder as the page shows it. texts: the entries of gcontext-texts by ID. guide: the root guide,
// null when it does not read, undefined while it reads. last: the address of the newest capture, or null.
export type LoopData = {
  name: string; handbook: string; traces: string; reader: string; texts: Record<string, TextEntry>;
  rules: RulesView | null; rulesError: string | null; guide?: string | null; guideError?: string | null; last: string | null;
};

const ICONS: Record<StepId, typeof Sprout> = { setup: Sprout, load: LogIn, session: SquareTerminal, preanalyse: Eye, extraction: Funnel, proposal: FilePen, review: UserCheck, index: Database };
const GCONTEXT_LINE = "A line of gcontext, the same for every handbook.";
const toggled = (set: ReadonlySet<string>, key: string, on: boolean) => { const next = new Set(set); if (on) next.add(key); else next.delete(key); return next; };

// The tab with its data and its state. reader: the reader of settings.json, null while it reads.
export function HowItWorks({ instance, version, reader, readerError, retryReader, home }: { instance: WorkspaceInstance; version: number; reader: string | null; readerError?: string | null; retryReader?: () => void; home?: string }) {
  const [textAttempt, setTextAttempt] = useState(0);
  const texts = useInspectionData("gcontext-texts", `${version}:${textAttempt}`, () => workspace<TextsView>("gcontext-texts"));
  const rules = useInspectionData(`loop-rules:${instance.name}`, version, () => workspace<RulesView>("rules-view", { instance: instance.name }));
  const [guideAttempt, setGuideAttempt] = useState(0);
  const guide = useInspectionData(`root-guide:${instance.name}`, `${version}:${guideAttempt}`, () => workspace<HandbookText>("handbook-file", { instance: instance.name, path: "index.md" }).then((file) => file.text));
  const [ui, setUi] = useState<LoopUi>(LOOP_UI);
  // A Reads line of your rules: after the render, the page scrolls to its blank.
  const jumpTo = useRef<string | null>(null);
  useEffect(() => {
    const key = jumpTo.current;
    if (!key) return;
    jumpTo.current = null;
    const quoted = key.replace(/["\\]/g, "\\$&");
    document.querySelector<HTMLButtonElement>(`button[data-slot="${quoted}"]`)?.focus({ preventScroll: true });
    document.querySelector(`[data-fill="${quoted}"], [data-slot="${quoted}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  const act: LoopActs = {
    retryGuide: () => setGuideAttempt(value => value + 1),
    step: (id) => setUi((prior) => ({ ...prior, step: id })),
    raw: (raw) => setUi((prior) => ({ ...prior, raw })),
    review: (id) => setUi((prior) => ({ ...prior, review: id })),
    slot: (key, yours, open) => setUi((prior) => yours ? { ...prior, closed: toggled(prior.closed, key, !open) } : { ...prior, open: toggled(prior.open, key, open) }),
    also: (key) => setUi((prior) => ({ ...prior, also: toggled(prior.also, key, !prior.also.has(key)) })),
    jump: (key) => { jumpTo.current = key; setUi((prior) => ({ ...prior, raw: false, closed: toggled(prior.closed, key, false), ...(key.startsWith("review:propose:") && { review: "propose" as const }) })); },
  };
  const byId = useMemo(() => Object.fromEntries((texts.data?.entries ?? []).map((entry) => [entry.id, entry])), [texts.data]);
  if (!texts.data || !reader) return <ReadState loading={!texts.error && !readerError} error={texts.error ?? readerError} retry={!reader && readerError ? retryReader : () => setTextAttempt(value => value + 1)} />;
  const targets: Partial<Record<StepId, RulesView["lastExtraction"]>> = {
    extraction: rules.data?.lastExtraction, proposal: rules.data?.lastProposal,
    preanalyse: rules.data?.lastPreanalyse, index: rules.data?.lastIndex,
  };
  const target = targets[ui.step];
  const last = target ? routeHash({ screen: "capture", instance: instance.traces, dir: target.dir, call: target.call, step: null, piece: null }) : null;
  const data: LoopData = {
    name: instance.name, handbook: homePath(instance.handbook, home), traces: instance.traces, reader, texts: byId,
    rules: rules.data, rulesError: rules.error, guide: guide.loading && guide.data === null ? undefined : guide.data, guideError: guide.error, last,
  };
  return <HowItWorksView data={data} ui={ui} act={act} />;
}

// ---------- the view, as the proof renders it ----------

// What the blanks of a step read: the data, the state, the acts, and your rules as the extraction reads them.
type Context = { data: LoopData; ui: LoopUi; act: LoopActs; rules: ReturnType<typeof readRules> | null; guideLinks: HandbookLinks };

export function HowItWorksView({ data, ui, act }: { data: LoopData; ui: LoopUi; act: LoopActs }) {
  const steps = useMemo(() => stepsFor(data.reader), [data.reader]);
  const step = steps.find((item) => item.id === ui.step) ?? steps.find((item) => item.id === "extraction")!;
  const rules = useMemo(() => data.rules ? readRules(data.rules.text, new Set(data.rules.gcontext.map((line) => line.id))) : null, [data.rules]);
  const guideLinks: HandbookLinks = { from: "index.md", href: (file) => routeHash({ screen: "instance", instance: data.traces, mode: "handbook", file }) };
  const context: Context = { data, ui, act, rules, guideLinks };
  return <section className="loop-page" aria-label="How it works" data-how-it-works="">
    <LoopStrip steps={steps} ui={ui} act={act} />
    <StepDetail step={step} context={context} />
  </section>;
}

// The loop: Setup apart, then the steps of each session, with Extraction and Proposal under Capture, and the line back.
function LoopStrip({ steps, ui, act }: { steps: Step[]; ui: LoopUi; act: LoopActs }) {
  const node = (id: StepId) => {
    const step = steps.find((item) => item.id === id)!, Icon = ICONS[id];
    const title = `${step.name}${step.yours ? ": reads your rules" : ""}${step.optional ? ": optional" : ""}`;
    return <button type="button" className="loop-node" data-node={id} aria-pressed={ui.step === id} data-yours={step.yours ? "" : undefined} data-optional={step.optional ? "" : undefined} title={title} onClick={() => act.step(id)}>
      <span className="loop-disc" aria-hidden="true"><Icon size={18} /></span><span className="loop-label">{step.name}</span>
    </button>;
  };
  const seam = <span className="loop-seam" aria-hidden="true" />;
  return <div className="loop-wrap" data-loop="">
    <div className="loop">
      <div className="loop-once">{node("setup")}</div>
      <div className="loop-steps">
        {node("load")}{seam}{node("session")}{seam}{node("preanalyse")}{seam}
        <div className="loop-capture"><span className="loop-capture-label">Capture</span>{node("extraction")}<span className="loop-seam loop-seam-short" aria-hidden="true" />{node("proposal")}</div>
        {seam}{node("review")}{seam}{node("index")}
        <ChevronUp className="loop-arrow" size={13} strokeWidth={3} aria-hidden="true" />
        <span className="loop-back"><History size={12} aria-hidden="true" />the next session</span>
      </div>
    </div>
    <div className="loop-legend"><span><span className="loop-dot" aria-hidden="true" />reads your rules</span><span><span className="loop-dash" aria-hidden="true" />optional</span></div>
  </div>;
}

// The open step: what it does, Reads (your rules in the accent, each a button to its blank), Result, the calls, and the
// prompt as a page.
function StepDetail({ step, context }: { step: Step; context: Context }) {
  const { act } = context;
  return <div className="loop-step" data-step-detail={step.id}>
    <aside className="loop-side">
      <h2>{step.name}</h2>
      <p className="loop-does">{step.does}</p>
      <h3>Reads</h3>
      <ul className="loop-flow" data-reads="">{step.reads.map(([label, target]) => target
        ? <li key={label} data-yours=""><Pen size={13} aria-hidden="true" /><button type="button" data-jump={target} onClick={() => act.jump(target)}>{label}</button></li>
        : <li key={label}><ArrowDown size={13} aria-hidden="true" /><span>{label}</span></li>)}</ul>
      <h3>Result</h3>
      <ul className="loop-flow" data-result="">{step.result.map((label) => <li key={label}><ArrowUp size={13} aria-hidden="true" /><span>{label}</span></li>)}</ul>
      <div className="loop-calls">{step.calls.map((line) => <p key={line}>{line}</p>)}</div>
    </aside>
    {step.id === "review" ? <ReviewCard context={context} /> : <DocCard step={step} context={context} />}
  </div>;
}

const LastCall = ({ href }: { href: string }) => <a className="loop-link" href={href} title="The real prompt of the last capture, in its AI calls" data-last-call="">Last call<ArrowUpRight size={13} aria-hidden="true" /></a>;

// The prompt of a step as a page in a card: its file, Last call, Read and Raw, then the input of the Extraction and Also.
function DocCard({ step, context }: { step: Step; context: Context }) {
  const { data, ui, act } = context;
  const doc = step.doc!;
  return <article className="loop-doc" data-doc={doc.text.file}>
    <div className="loop-doc-head"><FileText size={15} aria-hidden="true" /><span className="loop-file">{doc.text.file}</span><span className="inspect-spacer" />
      {step.call && data.last && <LastCall href={data.last} />}<ReadRaw raw={ui.raw} onRaw={act.raw} /></div>
    <div className="loop-doc-body">
      <Prompt text={doc.text} prefix={`${step.id}:`} slots={doc.slots ?? {}} context={context} />
      {step.input && !ui.raw && <div className="loop-doc-part" data-input=""><h4>With the prompt, the model gets</h4>
        <div className="md loop-input">{step.input.map(([name, slot]) => <SlotView key={name} name={name} slot={slot} id={`${step.id}:input:${name}`} where="block" context={context} />)}</div></div>}
      {!!step.also?.length && <div className="loop-doc-part" data-also-list=""><h4>Also</h4><ul className="loop-also">{step.also.map((item, index) => {
        const key = `${step.id}:also:${index}`, open = ui.also.has(key);
        return <li key={key} data-file={item.text.file}>
          <button type="button" className="loop-also-row" data-also={key} aria-expanded={open} onClick={() => act.also(key)}>
            {open ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}<span>{item.when}</span><span className="loop-file">{item.text.file}</span></button>
          {open && <div className="loop-also-body"><Prompt text={item.text} prefix={`${key}:`} slots={alsoSlots(step, item)} context={context} /></div>}
        </li>;
      })}</ul></div>}
    </div>
  </article>;
}

// The two prompts of Review: the part that you edit before each call, and the fixed part under a lock.
function ReviewCard({ context }: { context: Context }) {
  const { ui, act } = context;
  const doc = REVIEW_DOCS.find((item) => item.id === ui.review) ?? REVIEW_DOCS[0]!;
  return <article className="loop-doc" data-doc={doc.main.file}>
    <div className="loop-doc-head">
      <div className="rules-tabs md-switch" role="group" aria-label="Prompt">{REVIEW_DOCS.map((item) => <button key={item.id} type="button" aria-pressed={item.id === doc.id} onClick={() => act.review(item.id)} data-review={item.id}>{item.title}</button>)}</div>
      <span className="loop-file">{doc.main.file}</span><span className="inspect-spacer" /><ReadRaw raw={ui.raw} onRaw={act.raw} />
    </div>
    <div className="loop-doc-body">
      <p className="loop-doc-note"><Pencil size={13} aria-hidden="true" />You edit this part before each call.</p>
      <Prompt text={doc.main} prefix={`review:${doc.id}:`} slots={doc.slots} context={context} />
      <div className="loop-doc-part" data-fixed="" data-file={doc.fixed.file}><h4><Lock size={13} aria-hidden="true" />Fixed part</h4>
        <Prompt text={doc.fixed} prefix={`review:${doc.id}:fixed/`} slots={doc.slots} context={context} /></div>
    </div>
  </article>;
}

// One text of gcontext: as a page with its blanks as marks, or as the exact text in Raw.
function Prompt({ text, prefix, slots, context }: { text: Text; prefix: string; slots: Slots; context: Context }) {
  const entry = context.data.texts[text.id];
  if (!entry) return <p className="inspect-error">{`gcontext-texts has no text ${text.id}.`}</p>;
  if (entry.missing) return <p className="inspect-error" role="alert">{`The file ${text.file} is missing.`}</p>;
  return context.ui.raw ? <RawText text={entry.text} blanks /> : <Markdown text={entry.text} blank={blankView(prefix, slots, context)} />;
}

// The view of the blanks of one text. A blank that the steps do not name is a mark with its raw name (failure 18).
function blankView(prefix: string, slots: Slots, context: Context): BlankView {
  return (name, where) => <SlotView name={name} slot={Object.hasOwn(slots, name) ? slots[name] : undefined} id={`${prefix}${name}`} where={where} context={context} />;
}

const valueOf = (value: Value | undefined, data: LoopData) => value === "name" ? data.name : value === "handbook" ? data.handbook : value === "guide-path" ? `${data.handbook}/index.md` : "";

// One blank. Yours shows open by default and a part of gcontext closed; a click changes it. Code fills a dashed mark. A
// known value shows as the value. Open, the blank shows its text in place: in the line for an inline blank, else as a
// block with its source on the right.
function SlotView({ name, slot, id, where, context }: { name: string; slot: Slot | undefined; id: string; where: Where; context: Context }) {
  const { ui, act } = context;
  if (!slot) return <span className="slot" data-kind="data" data-unknown="" title="A blank that this page does not know">{name}</span>;
  if (slot.kind === "value") { const value = valueOf(slot.value, context.data); return value ? <span className="slot" data-kind="value" title={slot.label}>{value}</span> : null; }
  if (slot.kind === "data") return <span className="slot" data-kind="data" data-blank={name} title={name}>{slot.label}</span>;
  const opens = !!(slot.fill || slot.text || slot.note);
  if (!opens || where === "code") return <span className="slot" data-kind={slot.kind} data-slot={id}>{slot.label}</span>;
  const yours = slot.kind === "yours";
  const open = yours ? !ui.closed.has(id) : ui.open.has(id);
  const mark = <button type="button" className="slot" data-kind={slot.kind} data-slot={id} aria-expanded={open} onClick={() => act.slot(id, yours, !open)}>
    {yours && <Pen size={11} aria-hidden="true" />}{slot.label}{open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}</button>;
  if (!open) return mark;
  if (slot.inline && where === "inline") return <>{mark} <span className="slot-fill slot-fill-inline" data-kind={slot.kind} data-fill={id} data-file={slot.text?.file}>
    <InlineBody slot={slot} id={id} context={context} />{slot.note && <span className="slot-note">{` ${slot.note}`}</span>}</span></>;
  const Tag = where === "block" || slot.fill === "guide" ? "div" : "span";
  return <Tag className="slot-fill" data-kind={slot.kind} data-fill={id} data-file={slot.text?.file}>
    <span className="slot-fill-head">{mark}{(slot.src ?? slot.text?.file) && <span className="slot-src">{slot.src ?? slot.text?.file}</span>}</span>
    <BlockBody slot={slot} id={id} context={context} />{slot.note && <span className="slot-note">{slot.note}</span>}
  </Tag>;
}

// Your rules while they read: the reading, or the error.
const rulesState = (context: Context) => <span className="slot-note">{context.data.rulesError ? `The rules could not load: ${context.data.rulesError}` : "Reading the rules"}</span>;
// The sentences of gcontext-rules.md: its lines that are not a line "- <id>: <text>", in one paragraph, as the extraction
// gets them in the blank {{gcontext-rules}}.
const sentencesOf = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^-\s+[a-z0-9]+(?:-[a-z0-9]+)*:/.test(line)).join(" ");

function InlineBody({ slot, id, context }: { slot: Slot; id: string; context: Context }) {
  if (slot.fill === "writing") return context.rules ? <MarkdownInline text={context.rules.writingLines.join(" ")} /> : rulesState(context);
  const entry = slot.text && context.data.texts[slot.text.id];
  return entry ? <MarkdownInline text={entry.text} blank={blankView(`${id}/`, slot.slots ?? {}, context)} /> : null;
}

function BlockBody({ slot, id, context }: { slot: Slot; id: string; context: Context }): ReactNode {
  const { rules, data } = context;
  const lines = (list: { id: string; text: string }[], gcontext = false) => list.map((line) => <li key={line.id} data-gcontext={gcontext ? "" : undefined} title={gcontext ? GCONTEXT_LINE : undefined}>
    {gcontext && <Lock size={12} aria-hidden="true" />}<b>{line.id}</b>: <MarkdownInline text={line.text} /></li>);
  switch (slot.fill) {
    case "brief": return rules ? <Markdown text={rules.brief} /> : rulesState(context);
    case "keep": return rules ? <ul className="slot-lines">{lines(rules.keep)}</ul> : rulesState(context);
    case "ban": return rules && data.rules ? <ul className="slot-lines">{lines(data.rules.gcontext, true)}{lines(rules.ban)}</ul> : rulesState(context);
    case "writing": return rules ? <ul className="slot-lines">{rules.writingLines.map((line, index) => <li key={index}><MarkdownInline text={line} /></li>)}</ul> : rulesState(context);
    case "guide": return data.guideError ? <ReadState error={data.guideError} retry={context.act.retryGuide} />
      : data.guide === undefined ? <span className="slot-note">Reading the root guide</span>
      : data.guide === null ? <span className="slot-note">The handbook has no root guide yet.</span> : <Markdown text={data.guide} links={context.guideLinks} />;
    case "gcontext-rules": { const entry = slot.text && data.texts[slot.text.id]; return entry ? <Markdown text={sentencesOf(entry.text)} /> : null; }
  }
  const entry = slot.text && data.texts[slot.text.id];
  if (!entry) return null;
  return <Markdown text={entry.text} blank={blankView(`${id}/`, slot.slots ?? {}, context)} />;
}
