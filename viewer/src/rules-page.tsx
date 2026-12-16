import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, FileText, History, Lock, Pencil, Plus, TriangleAlert, Users } from "lucide-react";
import type { Line } from "../../src/gateway/contracts/unit.ts";
import {
  CAPTURE_RUNNING, CHANGED_ELSEWHERE, NO_TEXT, addLine, addWriting, lineName, lineText, nameProblem, notALine, noteProblem, readRules,
  removeLine, removeWriting, rulesParts, saveProblem, setLine, setPurpose, setWriting, type RulesNote, type RulesParts,
} from "../../src/gateway/state/rules-text.ts";
import type { AgentSwitches, RulesExamples, RulesView, WorkspaceInstance } from "../server/contract.ts";
import { list } from "./agent-card.tsx";
import { mayLeave, plural, routeHash, setLeaveQuestion } from "./common.tsx";
import { HowItWorks } from "./how-it-works.tsx";
import { useInspectionData } from "./inspection-data.ts";
import { ReadState } from "./inspection-workspace.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./components/ui/tooltip.tsx";
import { MarkdownInline } from "./markdown.tsx";
import { shortName } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

// The Rules page. This handbook: a plain page of settings (handbook/viewer/design/choices/approved/rules-agents.md). The
// purpose as a sentence, then What it keeps and What it drops side by side, then How it writes, each a list in the look of
// a table with Add at its end. Under them, "From a session to the handbook": the four steps of a capture (A session ends,
// Keep or drop, How it writes, The handbook) as a plain numbered list. Each line shows its name and its text, and a click
// changes it in place. The rule texts show their inline
// Markdown (Phase 3). How it works (Phase 3, how-it-works.tsx): the loop of the steps and their prompts. The line edits are
// the pure functions of state/rules-text.ts; the server (viewer/server/rules.ts) checks and writes the whole text.
export { lineName };
export type RulesTab = "handbook" | "loop";
const DROP_CHANGES = "Drop the changes?";
// The tooltip of the lock of a line of gcontext.
export const GCONTEXT_LINE = "From gcontext, the same for every handbook. It does not change on this page.";
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const day = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
// The Agents line after For. An article at its start reads in lower case: "For the coding agents".
const forAgents = (agents: string) => agents.replace(/^(The|A|An)\b/, (word) => word.toLowerCase());
// A key of a line: keep:<id>, ban:<id>, or writing:<number>.
const keyParts = (key: string): [string, string] => { const at = key.indexOf(":"); return [key.slice(0, at), key.slice(at + 1)]; };
const saveKeys = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘S" : "Ctrl+S";

// The state of the page around the rules: the open line and its field (initial: its text when it opened), Add with its
// name and text, Edit the file with its text, the versions, Examples, a save that runs, and the words of a refusal.
// base: the text of rules.md that the open edit changes. A save sends it, and the server refuses it when rules.md
// changed since.
export type RulesUi = {
  open: string | null; draft: string; initial: string; adding: "keep" | "ban" | "writing" | null; name: string; text: string;
  editing: boolean; file: string; base: string; versions: boolean; examples: boolean; saving: boolean; problem: string | null;
};
export const RULES_UI: RulesUi = { open: null, draft: "", initial: "", adding: null, name: "", text: "", editing: false, file: "", base: "", versions: false, examples: false, saving: false, problem: null };
// An edit whose text changed. A switch of tab or page, a reload, Esc, and a new edit ask before they drop it (failure 20).
export const unsavedRules = (ui: RulesUi) => (ui.editing && ui.file !== ui.base) || (ui.open !== null && ui.draft !== ui.initial) || (ui.adding !== null && !!(ui.name.trim() || ui.text.trim()));

export type RulesActs = {
  open: (key: string) => void; close: () => void; draft: (text: string) => void; save: () => void; remove: (key: string) => void;
  add: (kind: "keep" | "ban" | "writing") => void; name: (value: string) => void; text: (value: string) => void; saveNew: () => void;
  examples: () => void; versions: () => void; edit: () => void; file: (text: string) => void; cancelFile: () => void; saveFile: () => void; reload: () => void;
};

export function RulesTabs({ tab, onTab, saving = false }: { tab: RulesTab; saving?: boolean; onTab: (tab: RulesTab) => void }) {
  return <div className="rules-tabs" role="group" aria-label="Rules scope">
    <button type="button" aria-pressed={tab === "handbook"} onClick={() => onTab("handbook")}>This handbook</button>
    <button type="button" disabled={saving} aria-pressed={tab === "loop"} onClick={() => onTab("loop")}>How it works</button>
  </div>;
}
const RulesHead = ({ tabs, children }: { tabs: ReactNode; children?: ReactNode }) => <header className="rules-head"><h1>Rules</h1>{tabs}<span className="inspect-spacer" />{children}</header>;

// The page. The tab switch asks first when an edit is not saved. mode gcontext of an old link opens How it works.
// reader: the reader of settings.json, null while it reads. home: the home folder, for a path with ~.
// start: the page of a handbook that Create just made: one line on top, with a link to the Agents tab (agents).
// handbook: the address of the handbook of the page around it. Absent: the Handbook tab.
export function RulesPage({ instance, version, capturing, shared, reader, readerError, retryReader, home, start = false, agents, handbook }: {
  instance: WorkspaceInstance; version: number; capturing: boolean; shared: boolean; reader: string | null; readerError?: string | null; retryReader?: () => void; home?: string; start?: boolean; agents?: string; handbook?: string;
}) {
  const [tab, setTab] = useState<RulesTab>(shared ? "loop" : "handbook");
  const onTab = (next: RulesTab) => { if (next !== tab && mayLeave()) setTab(next); };
  return tab === "handbook" ? <HandbookRules instance={instance} version={version} capturing={capturing} onTab={onTab} start={start ? agents ?? "" : null} handbook={handbook} />
    : <section className="rules-page rules-loop"><RulesHead tabs={<RulesTabs tab={tab} onTab={onTab} />} /><HowItWorks instance={instance} version={version} reader={reader} readerError={readerError} retryReader={retryReader} home={home} /></section>;
}

// This handbook, with its state: the view of rules-view (and of the last save), the examples when the switch is on, and
// the edits. version: the Refresh of the top bar. capturing: the lock of the handbook names a capture.
function HandbookRules({ instance, version, capturing, onTab, start, handbook }: { instance: WorkspaceInstance; version: number; capturing: boolean; onTab: (tab: RulesTab) => void; start: string | null; handbook?: string }) {
  const [round, setRound] = useState(0);
  const read = useInspectionData(`rules-view:${instance.name}`, `${version}:${round}`, () => workspace<RulesView>("rules-view", { instance: instance.name }));
  const [saved, setSaved] = useState<RulesView | null>(null);
  useEffect(() => { if (read.data) setSaved(null); }, [read.data]);
  const view = saved ?? read.data;
  const [ui, setUi] = useState<RulesUi>(RULES_UI);
  const [examples, setExamples] = useState<{ data: RulesExamples | null; error: string | null }>({ data: null, error: null });
  const tabs = <RulesTabs tab="handbook" onTab={onTab} saving={ui.saving} />;
  const builtIn = useMemo(() => new Set(view?.gcontext.map((line) => line.id) ?? []), [view]);

  // Examples: read when the switch goes on, and again at each Refresh while it is on.
  useEffect(() => {
    if (!ui.examples) return;
    let active = true;
    workspace<RulesExamples>("rules-examples", { instance: instance.name })
      .then((data) => { if (active) setExamples({ data, error: null }); }, (error) => { if (active) setExamples({ data: null, error: message(error) }); });
    return () => { active = false; };
  }, [ui.examples, version, instance.name]);
  // An edit that is not saved: a change of the address and a switch of tab ask first (common.tsx), and so does a reload
  // or a close of the browser tab.
  const unsaved = unsavedRules(ui);
  useEffect(() => {
    setLeaveQuestion(unsaved ? DROP_CHANGES : null);
    if (!unsaved) return;
    const stay = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [unsaved]);
  useEffect(() => () => setLeaveQuestion(null), []);
  useEffect(() => {
    if (!ui.versions) return;
    const down = (event: PointerEvent) => { if (!(event.target instanceof Element && event.target.closest(".rules-versions-wrap"))) setUi((prior) => ({ ...prior, versions: false })); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [ui.versions]);

  const reset = (extra: Partial<RulesUi> = {}) => setUi((prior) => ({ ...RULES_UI, examples: prior.examples, ...extra }));
  const fresh = () => !ui.saving && (!unsavedRules(ui) || window.confirm(DROP_CHANGES));
  const off = capturing || ui.saving;
  const save = async (text: string, base: string): Promise<RulesView | null> => {
    setUi((prior) => ({ ...prior, saving: true, problem: null }));
    try { const next = await workspace<RulesView>("rules-save", { instance: instance.name, text, base }); setSaved(next); reset(); return next; }
    catch (error) { setUi((prior) => ({ ...prior, saving: false, problem: message(error) })); return null; }
  };
  // The removed line (Remove has no confirm): "Removed. Undo" shows for a few seconds. Undo saves the text before the
  // remove, while rules.md is still the text after it.
  const [removed, setRemoved] = useState<{ name: string; before: string; after: string } | null>(null);
  useEffect(() => { if (!removed || ui.saving) return; const timer = window.setTimeout(() => setRemoved(null), REMOVED_MS); return () => window.clearTimeout(timer); }, [removed, ui.saving]);
  const undoRemove = () => { if (!removed || !fresh()) return; const { before, after } = removed; setRemoved(null); void save(before, after); };
  // An edit of one line: the pure edit on the text that the edit started from. An edit that cannot act shows its words.
  const edit = (run: () => string, base: string) => {
    let text: string;
    try { text = run(); } catch (error) { setUi((prior) => ({ ...prior, problem: message(error) })); return; }
    void save(text, base);
  };
  const textOf = (parts: RulesParts, key: string) => {
    const [kind, rest] = keyParts(key);
    return kind === "writing" ? parts.writing[Number(rest)] : kind === "keep" || kind === "ban" ? parts[kind].find((line) => line.id === rest)?.text : kind === "purpose" ? parts.purpose : undefined;
  };
  const act: RulesActs = {
    open: (key) => { if (!view?.parts || (ui.open !== key && !fresh())) return; const text = textOf(view.parts, key) ?? ""; reset({ open: key, draft: text, initial: text, base: view.text }); },
    close: () => { if (fresh()) reset(); },
    draft: (text) => setUi((prior) => ({ ...prior, draft: text, problem: null })),
    save: () => {
      if (!ui.open || ui.draft === ui.initial || off) return;
      const [kind, id] = keyParts(ui.open);
      edit(() => kind === "writing" ? setWriting(ui.base, Number(id), ui.draft) : kind === "purpose" ? setPurpose(ui.base, ui.draft) : setLine(ui.base, id, ui.draft), ui.base);
    },
    remove: (key) => {
      if (!view || off) return;
      const [kind, id] = keyParts(key), base = ui.open === key ? ui.base : view.text;
      if (kind === "purpose") return;
      let text: string;
      try { text = kind === "writing" ? removeWriting(base, Number(id)) : removeLine(base, id); } catch (error) { setUi((prior) => ({ ...prior, problem: message(error) })); return; }
      const name = kind === "writing" ? "the rule" : `"${lineName(id)}"`;
      void save(text, base).then((next) => { if (next) setRemoved({ name, before: base, after: next.text }); });
    },
    add: (kind) => { if (view && fresh()) reset({ adding: kind, base: view.text }); },
    name: (value) => setUi((prior) => ({ ...prior, name: value, problem: null })),
    text: (value) => setUi((prior) => ({ ...prior, text: value, problem: null })),
    saveNew: () => {
      if (!ui.adding || off) return;
      const kind = ui.adding, name = ui.name.trim();
      if (kind === "writing") { edit(() => addWriting(ui.base, ui.text), ui.base); return; }
      const problem = nameProblem(ui.base, name, builtIn) ?? (lineText(ui.text) ? null : NO_TEXT);
      if (problem) { setUi((prior) => ({ ...prior, problem })); return; }
      edit(() => addLine(ui.base, kind, name, ui.text, builtIn), ui.base);
    },
    examples: () => setUi((prior) => ({ ...prior, examples: !prior.examples })),
    versions: () => setUi((prior) => ({ ...prior, versions: !prior.versions })),
    edit: () => { if (view && fresh()) reset({ editing: true, file: view.text, base: view.text }); },
    file: (text) => setUi((prior) => ({ ...prior, file: text, problem: null })),
    cancelFile: () => { if (fresh()) reset(); },
    saveFile: () => { if (ui.file !== ui.base && !saveProblem(ui.file, builtIn, ui.base) && !off) void save(ui.file, ui.base); },
    reload: () => { if (!fresh()) return; reset(); setRound((value) => value + 1); },
  };
  // Esc closes the versions, the open line, Add, or Edit the file, and asks first when its text changed. Cmd+S or
  // Ctrl+S saves the open line, the new line, or the file.
  const keys = useRef({ ui, act }); keys.current = { ui, act };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { ui: state, act: acts } = keys.current;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && (state.editing || state.open || state.adding)) { event.preventDefault(); if (!event.repeat) { if (state.editing) acts.saveFile(); else if (state.adding) acts.saveNew(); else acts.save(); } return; }
      if (event.key !== "Escape" || event.repeat) return;
      if (state.versions) acts.versions();
      else if (state.editing) acts.cancelFile();
      else if (state.open || state.adding) acts.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const readState = <ReadState loading={!view && read.loading} error={read.error} retry={() => setRound((value) => value + 1)} />;
  if (!view) return <section className="rules-page"><RulesHead tabs={tabs} />{readState}</section>;
  return <><RulesHandbook name={instance.name} handbookHref={handbook ?? routeHash({ screen: "instance", instance: instance.traces, mode: "handbook" })} view={view} readState={readState}
    examples={examples.data} examplesError={ui.examples ? examples.error : null} ui={ui} act={act} capturing={capturing} tabs={tabs} start={start} />
    {removed && <RemovedToast name={removed.name} disabled={ui.saving} onUndo={undoRemove} />}</>;
}

// How long "Removed. Undo" stays.
const REMOVED_MS = 6000;
export function RemovedToast({ name, onUndo, disabled }: { name: string; onUndo: () => void; disabled?: boolean }) {
  return <div className="rules-toast" role="status" data-removed=""><span>{`Removed ${name}.`}</span><button type="button" onClick={onUndo} disabled={disabled} data-removed-undo="">Undo</button></div>;
}

// ---------- This handbook, as the proof renders it ----------

export type RulesHandbookProps = {
  name: string; handbookHref: string; view: RulesView; examples: RulesExamples | null; examplesError?: string | null;
  ui: RulesUi; act: RulesActs; capturing: boolean; tabs: ReactNode; readState?: ReactNode;
  // start: the href of the Agents tab on the Rules page of a new handbook, for its first line. null: no line.
  start?: string | null;
};
type Shared = { ui: RulesUi; act: RulesActs; capturing: boolean; examples: RulesExamples | null };

export const START_LINE = "These are the starting rules. Change them, then connect an agent.";
export function RulesHandbook({ name, handbookHref, view, examples, examplesError, ui, act, capturing, tabs, readState, start = null }: RulesHandbookProps) {
  const parts = view.parts;
  const captured = view.versions.some((version) => version.captures > 0);
  const shared: Shared = { ui, act, capturing, examples: ui.examples ? examples : null };
  const folders = view.folders === null ? "" : `${plural(view.folders, "folder", "folders")}. `;
  return <section className="rules-page" aria-label="Rules of this handbook">
    <RulesHead tabs={tabs}>{!ui.editing && <>
      {parts && captured && <button type="button" className="rules-switch" aria-pressed={ui.examples} onClick={act.examples} data-examples=""
        title={examples ? `What each line took in the last ${plural(examples.captures, "capture", "captures")}` : "What each line took in the captures"}>Examples<span className="rules-switch-track" aria-hidden="true" /></button>}
      <Versions versions={view.versions} open={ui.versions} toggle={act.versions} />
      {parts && <button type="button" className="rules-ghost" title="Edit the whole file" disabled={ui.saving} onClick={act.edit} data-edit-file=""><FileText size={15} aria-hidden="true" />Edit the file</button>}
    </>}</RulesHead>
    {readState}
    {start && parts && !captured && <p className="rules-start" data-rules-start="">{START_LINE} <a href={start}>Go to Agents</a></p>}
    {ui.problem && !ui.open && !ui.adding && !ui.editing && <BoxNotes {...shared} />}
    {examplesError && <p className="inspect-error rules-examples-error" role="alert">{`The examples could not load: ${examplesError}`}</p>}
    {view.recovery ? <div className="rules-none" role="status" data-no-rules=""><b>Rules file missing</b>
        {view.recovery.copy && <p>The latest capture that saved the rules used this copy: <code>{view.recovery.copy}</code>.</p>}
        <p>Restore the rules file at <code>{view.path}</code>. Open Rules again to check it.</p></div>
      : view.none ? <div className="rules-none" role="status" data-no-rules=""><b>No rules yet</b>
        <p>The agent saves the rules in the start of the handbook: see the Agents tab. No capture runs before.</p></div>
      : ui.editing ? <FileEditor view={view} ui={ui} act={act} capturing={capturing} />
      : !parts ? <div className="rules-alert" role="alert"><TriangleAlert size={18} aria-hidden="true" /><div className="rules-alert-text"><b>gcontext cannot read rules.md</b><p>{`${view.parseError} The next capture stops until you fix it.`}</p></div>
        <button type="button" className="rules-button rules-primary" disabled={ui.saving} onClick={act.edit}><Pencil size={14} aria-hidden="true" />Edit</button></div>
      : <>
        <Purpose name={name} parts={parts} {...shared} />
        <div className="rules-split"><RulesSection kind="keep" parts={parts} gcontext={view.gcontext} {...shared} /><RulesSection kind="ban" parts={parts} gcontext={view.gcontext} {...shared} /></div>
        <WritingList parts={parts} {...shared} />
        <section className="rules-steps" aria-labelledby="rules-steps-title">
          <h2 id="rules-steps-title">From a session to the handbook</h2>
          <ol className="rules-flow" data-rules-flow="">
            <Stop kind="session" title="A session ends" text={sessionLine(view.agents)} />
            <Stop kind="filter" title="Keep or drop" text="Each piece is kept or dropped by the lines of What it keeps and What it drops." />
            <Stop kind="writing" title="How it writes" text="The kept pieces are written into the files by the lines of How it writes." />
            <Stop kind="handbook" title={<a href={handbookHref}>The handbook</a>} text={`${folders}${handbookLine(view.agents)}`} />
          </ol>
        </section>
      </>}
  </section>;
}

// The texts of the flow from the switches of the agents (item 3), the
// same data as the cards of the Agents tab. A session ends: who sends, and who is captured with no review. The
// handbook: "Changes wait for your Accept" only when no agent changes it by itself.
export function sessionLine(agents: AgentSwitches[]): string {
  const senders = agents.filter((agent) => agent.sends);
  const auto = senders.filter((agent) => agent.automatic).map((agent) => agent.label), manual = senders.filter((agent) => !agent.automatic).map((agent) => agent.label);
  const who = [auto.length ? `From ${list(auto)}, automatic: no review.` : "", manual.length ? `From ${list(manual)}, you review.` : ""].filter(Boolean).join(" ");
  return `${who ? `${who} ` : ""}gcontext reads each session and takes out pieces of information.`;
}
export function handbookLine(agents: AgentSwitches[]): string {
  const auto = agents.filter((agent) => agent.sends && agent.automatic).map((agent) => agent.label), files = agents.filter((agent) => agent.changeFiles).map((agent) => agent.label);
  if (!auto.length && !files.length) return "Changes wait for your Accept.";
  return [auto.length ? `Sessions of ${list(auto)} change it with no review.` : "", files.length ? `${list(files)} also ${files.length === 1 ? "writes" : "write"} files directly.` : "",
    "Other changes wait for your Accept."].filter(Boolean).join(" ");
}

// The purpose (item 7). A Purpose line that starts with a verb reads
// after the name: "<name> exists to <purpose>". Any other Purpose line reads "<name>. Purpose: <purpose>", so "a later
// session finds" never follows "exists to". A click edits it in place, like a line. Then the Agents line after For.
const VERBS = /^(keep|keeps|hold|holds|give|gives|help|helps|let|lets|collect|collects|store|stores|record|records|find|finds|track|tracks|remember|remembers|gather|gathers|save|saves|show|shows|teach|teaches|guide|guides|document|documents|describe|describes|explain|explains|capture|captures|list|lists|make|makes|share|shares|answer|answers|support|supports|tell|tells)\b/i;
// The words of the purpose sentence: the part with the name, and the purpose. A verb start reads in small letters.
export function purposeWords(purpose: string): { joint: string; text: string } {
  if (VERBS.test(purpose)) return { joint: " exists to ", text: purpose.replace(/^\p{Lu}/u, (letter) => letter.toLowerCase()) };
  return { joint: ". Purpose: ", text: purpose };
}
function Purpose({ name, parts, ...shared }: Shared & { name: string; parts: RulesParts }) {
  const { ui, act } = shared;
  const words = purposeWords(parts.purpose);
  return <section className="rules-purpose" aria-label="Purpose" data-rules-purpose="">
    {ui.open === "purpose:" ? <div className="rules-purpose-edit"><LineBox label="the purpose" items={[]} removable={false} {...shared} /></div>
      : <button type="button" className="rules-purpose-text rules-purpose-button" title="Click to change the purpose" disabled={ui.saving} onClick={() => act.open("purpose:")} data-purpose-open="">
        <span className="rules-name" title={name}>{shortName(name)}</span>{parts.purpose ? <>{words.joint}<MarkdownInline text={words.text.replace(/\.$/, "")} links={false} />.</> : ". rules.md has no Purpose line. Click to add one."}
        <Pencil className="rules-line-hint" size={14} aria-hidden="true" /></button>}
    {parts.agents && <p className="rules-purpose-for"><Users size={15} aria-hidden="true" /><span>{"For "}<MarkdownInline text={forAgents(parts.agents)} /></span></p>}
  </section>;
}

function Stop({ kind, title, text }: { kind: string; title: ReactNode; text: string }) {
  return <li className="rules-stop" data-stop={kind}><div className="rules-stop-body"><h3>{title}</h3><p>{text}</p></div></li>;
}

// The versions of rules.md: the button says the date of the current version, the popover lists every version.
function Versions({ versions, open, toggle }: { versions: RulesView["versions"]; open: boolean; toggle: () => void }) {
  const id = useId();
  const current = versions[0];
  if (!current) return null;
  return <div className="rules-versions-wrap">
    <button type="button" className="rules-ghost" aria-expanded={open} aria-controls={id} title="The versions of the rules" onClick={toggle} data-versions=""><History size={15} aria-hidden="true" />{`Since ${day(current.date)}`}</button>
    <div className="rules-versions" id={id} hidden={!open} data-versions-list=""><ol>{versions.map((version, index) => <li key={index} data-version="" data-current={version.current ? "" : undefined}>
      <div className="rules-version-head"><span className="rules-version-dot" aria-hidden="true" />{version.current && <b>Current</b>}<span>{day(version.date)}</span>
        <span className="rules-version-count">{version.captures ? plural(version.captures, "capture", "captures") : "no capture yet"}</span></div>
      <ul className="rules-version-changes">{version.changes.map((change, at) => <li key={at}>{change}</li>)}</ul>
    </li>)}</ol></div>
  </div>;
}

// The count of a line when Examples is on. A line with no entry had no capture yet: new. A count of 0 is faint.
function Count({ examples, id }: { examples: RulesExamples | null; id: string }) {
  if (!examples) return null;
  const found = examples.lines[id];
  return found ? <span className="rules-count" data-count={found.count} data-zero={found.count ? undefined : ""} title={`${plural(found.count, "piece", "pieces")} in the last ${plural(examples.captures, "capture", "captures")}`}>{found.count}</span>
    : <span className="rules-count" data-count="new" data-new="" title="No capture had this line yet.">new</span>;
}

const NUMBER_WORDS: Record<number, string> = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
const SECTIONS = { keep:{ title: "What it keeps", sub: "What a session can add to the handbook." }, ban: { title: "What it drops", sub: "What never goes into the handbook." } } as const;
// What it keeps or What it drops: each line, the open line as a field, and Add. What it drops starts with the lines of
// gcontext, each with a lock.
function RulesSection({ kind, parts, gcontext, ...shared }: Shared & { kind: "keep" | "ban"; parts: RulesParts; gcontext: Line[] }) {
  const { ui, act, examples } = shared;
  return <section className="rules-section" data-section={kind}>
    <header className="rules-section-head"><h2>{SECTIONS[kind].title}</h2><p>{SECTIONS[kind].sub}</p></header>
    {kind === "ban" && gcontext.length > 0 && <p className="rules-gcontext-note" data-gcontext-note=""><Lock size={12} aria-hidden="true" />{`Every handbook has these ${NUMBER_WORDS[gcontext.length] ?? gcontext.length} lines. They are not in rules.md.`}</p>}
    <ul className="rules-lines">
      {kind === "ban" && gcontext.map((line) => <GcontextRow key={line.id} line={line} examples={examples} />)}
      {parts[kind].map((line) => {
        const key = `${kind}:${line.id}`;
        return ui.open === key
          ? <li className="rules-line" data-line={key} data-open="" key={key}><div className="rules-line-open"><span className="rules-line-name" title={line.id}>{lineName(line.id)}</span>
            <LineBox label={lineName(line.id)} items={examples?.lines[line.id]?.last ?? []} {...shared} /></div></li>
          : <li className="rules-line" data-line={key} key={key}><button type="button" className="rules-line-button" title={line.id} disabled={ui.saving} onClick={() => act.open(key)}>
            <span className="rules-line-name">{lineName(line.id)}</span><MarkdownInline className="rules-line-text" text={line.text} links={false} /><Count examples={examples} id={line.id} /><Pencil className="rules-line-hint" size={13} aria-hidden="true" />
          </button></li>;
      })}
      {ui.adding === kind && <li className="rules-line-new"><NewLineBox kind={kind} {...shared} /></li>}
    </ul>
    {ui.adding !== kind && <button type="button" className="rules-add" disabled={ui.saving} onClick={() => act.add(kind)} data-add={kind}><Plus size={15} aria-hidden="true" />Add</button>}
  </section>;
}

function GcontextRow({ line, examples }: { line: Line; examples: RulesExamples | null }) {
  return <li className="rules-line" data-line={`gcontext:${line.id}`} data-gcontext="">
    <div className="rules-line-static"><span className="rules-line-name"><Tooltip><TooltipTrigger asChild>
      <span className="rules-lock" role="img" tabIndex={0} aria-label={GCONTEXT_LINE} data-lock=""><Lock size={12} aria-hidden="true" /></span>
    </TooltipTrigger><TooltipContent side="top">{GCONTEXT_LINE}</TooltipContent></Tooltip>{lineName(line.id)}</span>
      <MarkdownInline className="rules-line-text" text={line.text} /><Count examples={examples} id={line.id} /></div>
  </li>;
}

// How it writes: one button for each rule, with no name.
function WritingList({ parts, ...shared }: Shared & { parts: RulesParts }) {
  const { ui, act } = shared;
  return <section className="rules-section rules-writing" data-section="writing">
    <header className="rules-section-head"><h2>How it writes</h2><p>How the kept pieces are written into the files.</p></header>
    <ul className="rules-writing-lines">{parts.writing.map((rule, index) => {
      const key = `writing:${index}`;
      return ui.open === key ? <li key={key} data-line={key} data-open=""><LineBox label="this rule" items={[]} {...shared} /></li>
        : <li key={key} data-line={key}><button type="button" className="rules-writing-item" disabled={ui.saving} onClick={() => act.open(key)}><MarkdownInline text={rule} links={false} /></button></li>;
    })}{ui.adding === "writing" && <li className="rules-line-new"><NewLineBox kind="writing" {...shared} /></li>}</ul>
    {!parts.writing.length && ui.adding !== "writing" && <p className="inspect-note">No Writing rule yet.</p>}
    {ui.adding !== "writing" && <button type="button" className="rules-add" disabled={ui.saving} onClick={() => act.add("writing")} data-add="writing"><Plus size={15} aria-hidden="true" />Add</button>}
  </section>;
}

// The words under a field: a refusal, with Reload when the rules changed in another place, and a capture that runs.
function BoxNotes({ ui, act, capturing }: Shared) {
  return <>
    {ui.problem && <p className="rules-box-message" role="alert">{ui.problem}{ui.problem === CHANGED_ELSEWHERE && <> <button type="button" className="inspect-text-button" onClick={act.reload}>Reload</button></>}</p>}
    {capturing && <p className="rules-box-note" data-capture-running="">{CAPTURE_RUNNING}</p>}
  </>;
}

// One line open in place: its text as the field, its last items when Examples is on, Remove, Close, and Save. Save is
// off until the text changes, and while a capture runs.
// A line opens with the caret after its last word, so typing adds to the line instead of pushing it to the right.
const caretAtEnd = (field: HTMLTextAreaElement | null) => {
  if (!field || field.dataset.caretPlaced) return;
  field.dataset.caretPlaced = "1";
  field.setSelectionRange(field.value.length, field.value.length);
};
function LineBox({ label, items, removable = true, ...shared }: Shared & { label: string; items: string[]; removable?: boolean }) {
  const { ui, act, capturing } = shared;
  const off = capturing || ui.saving;
  return <div className="rules-box" data-line-box="">
    <textarea className="rules-box-text" rows={2} aria-label={`The text of ${label}`} readOnly={ui.saving} value={ui.draft} onChange={(event) => act.draft(event.target.value)} autoFocus ref={caretAtEnd} data-line-text="" />
    {items.length > 0 && <ul className="rules-box-items" aria-label="The last items of this line">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    <BoxNotes {...shared} />
    <div className="rules-box-actions">{removable && <button type="button" className="rules-button rules-remove" disabled={off} onClick={() => ui.open && act.remove(ui.open)} data-remove="">Remove</button>}<span className="inspect-spacer" />
      <button type="button" className="rules-button" disabled={ui.saving} onClick={act.close} data-close="">Close</button>
      <button type="button" className="rules-button rules-primary" disabled={off || ui.draft === ui.initial || !lineText(ui.draft)} onClick={act.save} data-save="">Save</button></div>
  </div>;
}

// Add: a name field (not for Writing) and a text field. Save checks the name first.
function NewLineBox({ kind, ...shared }: Shared & { kind: "keep" | "ban" | "writing" }) {
  const { ui, act, capturing } = shared;
  return <div className="rules-box rules-box-new" data-line-box="">
    {kind !== "writing" && <input className="rules-box-name" aria-label="The name of the line" placeholder={`name, for example ${kind === "keep" ? "user-flow" : "task-steps"}`} spellCheck={false}
      readOnly={ui.saving} value={ui.name} onChange={(event) => act.name(event.target.value)} autoFocus data-line-name="" />}
    <textarea className="rules-box-text" rows={2} aria-label="The text of the line" placeholder={kind === "keep" ? "What goes in" : kind === "ban" ? "What stays out" : "How to write"}
      readOnly={ui.saving} value={ui.text} onChange={(event) => act.text(event.target.value)} autoFocus={kind === "writing"} data-line-text="" />
    <BoxNotes {...shared} />
    <div className="rules-box-actions"><span className="inspect-spacer" /><button type="button" className="rules-button" disabled={ui.saving} onClick={act.close} data-close="">Cancel</button>
      <button type="button" className="rules-button rules-primary" disabled={capturing || ui.saving} onClick={act.saveNew} data-save="">Save</button></div>
  </div>;
}

// ---------- Edit the file ----------

// The words of one note of the parser, as What gcontext reads shows it: a line that the parser skips, an ID there twice,
// or the problem and its fix of a note that stops a capture.
const noteText = (note: RulesNote) => note.kind === "twice" ? `Line ${note.line}: ${note.id} is there twice. Save waits until each ID is new.`
  : note.kind !== "skipped" ? `Line ${note.line}: ${noteProblem(note)}`
  : note.list ? notALine(note) : `Line ${note.line} is not read as a line: "${note.text}". gcontext skips it.`;
// A note that stops the save. A skipped line stops it only when it starts with a list mark, as a line does.
const blocks = (note: RulesNote) => note.kind !== "skipped" || !!note.list;

// What gcontext reads of the text, as you type: the purpose, the lines, Writing, and the notes. A note that stops the
// save is red.
function Reads({ text, builtIn }: { text: string; builtIn: ReadonlySet<string> }) {
  const read = readRules(text, builtIn), parts = rulesParts(read);
  const names = (lines: Line[]) => <ul>{lines.map((line, index) => <li key={index} title={line.id}>{lineName(line.id)}</li>)}</ul>;
  return <>
    <h4>Purpose</h4><p className="rules-reads-purpose">{parts.purpose ? <MarkdownInline text={parts.purpose} /> : "No Purpose line."}</p>
    <h4>{`What it keeps, ${parts.keep.length}`}</h4>{names(parts.keep)}
    <h4>{`What it drops, ${parts.ban.length}`}</h4>{names(parts.ban)}
    <h4>{`How it writes, ${parts.writing.length}`}</h4>
    {read.notes.map((note, index) => <p key={index} className="rules-read-note" data-read-note={note.kind} data-blocks={blocks(note) ? "" : undefined}>{noteText(note)}</p>)}
  </>;
}

// The whole file in a field, what gcontext reads of it on the right, and the dock: Cancel (Esc) and Save (Cmd or
// Ctrl+S). Save is off until the text changes, while a note stops it, and while a capture runs.
function FileEditor({ view, ui, act, capturing }: { view: RulesView; ui: RulesUi; act: RulesActs; capturing: boolean }) {
  const builtIn = useMemo(() => new Set(view.gcontext.map((line) => line.id)), [view]);
  const problem = saveProblem(ui.file, builtIn, ui.base), changed = ui.file !== ui.base;
  const note = ui.problem ?? (capturing ? CAPTURE_RUNNING : problem ? "Save waits until gcontext can read every line." : "The next capture reads it.");
  return <>
    <div className="rules-editor" data-rules-editor="">
      <div className="rules-file"><p className="rules-path">{view.path}</p><textarea aria-label="rules.md" spellCheck={false} readOnly={ui.saving} value={ui.file} onChange={(event) => act.file(event.target.value)} autoFocus data-rules-file="" /></div>
      <aside className="rules-reads" aria-label="What gcontext reads" aria-live="polite" data-rules-reads=""><Reads text={ui.file} builtIn={builtIn} /></aside>
    </div>
    <footer className="rules-dock" data-rules-dock="">
      <span className="rules-dock-note" data-problem={ui.problem || problem ? "" : undefined} role={ui.problem ? "alert" : undefined}>{note}</span>
      {ui.problem === CHANGED_ELSEWHERE && <button type="button" className="inspect-text-button" onClick={act.reload}>Reload</button>}
      <span className="inspect-spacer" />
      <button type="button" className="dock-button dock-ghost" aria-keyshortcuts="Escape" disabled={ui.saving} onClick={act.cancelFile}>Cancel <kbd aria-hidden="true">Esc</kbd></button>
      <button type="button" className="dock-button dock-primary" aria-keyshortcuts="Meta+S Control+S" disabled={!changed || !!problem || capturing || ui.saving} onClick={act.saveFile}>
        <Check size={15} aria-hidden="true" />Save <kbd aria-hidden="true">{saveKeys()}</kbd></button>
    </footer>
  </>;
}
