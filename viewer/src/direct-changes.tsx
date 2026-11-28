import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type { AgentSwitches, Change, ChangeRow, ChangeTexts, ChangedFile, DirectChanges, HandbookChange, HandbookChanges, IndexCost } from "../server/contract.js";
import { SWITCH_TEXT, SwitchRow, list } from "./agent-card.tsx";
import { plural, routeHash } from "./common.tsx";
import { Button } from "./components/ui/button.tsx";
import type { FactIndex } from "./fact-index.tsx";
import { workspace } from "./workspace.tsx";

// Direct changes on the Handbook tab (the mock "Direct Changes"): an agent
// with the switch Change files on changes the files at once, and each change has an Undo here. The words are the words
// of the mock, and nothing more.

const message = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

// The direct changes of a handbook: read at the start, and again after each change of round or refresh.
export function useDirectChanges(instance: string, round: number) {
  const [state, setState] = useState<DirectChanges | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    workspace<DirectChanges>("direct-changes", { instance }).then((value) => { if (live) setState(value); }, () => { if (live) setState(null); });
    return () => { live = false; };
  }, [instance, round, tick]);
  return { state, refresh: () => setTick((value) => value + 1) };
}

// A button that copies a text. Its label says Copied for two seconds after the copy.
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };
  return <Button onClick={() => void copy()} data-edit-prompt-copy>{copied ? "Copied" : label}</Button>;
}

function Frame({ wide, children, onClose, data }: { wide?: boolean; children: ReactNode; onClose: () => void; data: string }) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="inspect-overlay" />
        <Dialog.Content className={`inspect-dialog${wide ? " change-dialog" : ""}`} aria-describedby={undefined} {...{ [data]: "" }}>{children}</Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Edit with an agent, inside the Change dialog (item 8): the agents
// that reach the door, each with its switch Change files directly (the switch row of the cards, agent-card.tsx). With one
// switch on, the edit prompt and Copy show under the list, and one line names the agents to paste it into. changed: a
// switch saved, so the list reads again.
export function EditPromptForm({ instance, prompt, agents, changed }: { instance: string; prompt: string; agents: AgentSwitches[]; changed?: () => void }) {
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(agents.map((agent) => [agent.id, agent.changeFiles === true])));
  const key = agents.map((agent) => `${agent.id}:${agent.changeFiles === true}`).join(",");
  useEffect(() => { setOn(Object.fromEntries(agents.map((agent) => [agent.id, agent.changeFiles === true]))); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const writers = agents.filter((agent) => on[agent.id]).map((agent) => agent.label);
  if (!agents.length) return <div className="edit-agents" data-edit-prompt=""><p className="edit-agents-line" data-edit-no-writer="">No agent reaches the gcontext tools of this handbook. Add an agent that reads it on the Agents tab.</p></div>;
  return <div className="edit-agents" data-edit-prompt="">
    <p className="edit-agents-line">These agents can change the files. Turn one on, then paste the prompt into it.</p>
    {agents.map((agent) => <SwitchRow key={agent.id} name={agent.label} tag={agent.client} onText={SWITCH_TEXT.changeFiles.name} offText={SWITCH_TEXT.changeFiles.name}
      on={agent.changeFiles === true} label={`${SWITCH_TEXT.changeFiles.name} for ${agent.label}`} data="change-files"
      save={async (value) => { await workspace("agent-change-files", { instance, agent: agent.id, on: value }); setOn((now) => ({ ...now, [agent.id]: value })); }} changed={changed} />)}
    {writers.length > 0 && <div className="edit-agents-prompt" data-edit-prompt-ready="">
      <p className="edit-agents-paste" data-edit-paste="">{`Paste it into a conversation of ${list(writers, "or")}.`}</p>
      <pre className="edit-prompt" data-edit-prompt-text>{prompt}</pre>
      <div><CopyButton text={prompt} label="Copy" /></div>
    </div>}
  </div>;
}

const KIND = { moved: "Moved", new: "New", changed: "Changed", removed: "Removed", rules: "Rules" } as const;
const two = (value: number) => String(value).padStart(2, "0");
const clock = (time: string) => { const date = new Date(time); return `${two(date.getHours())}:${two(date.getMinutes())}`; };
const dayKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
// The day of a change: Today, Yesterday, or the date.
export function dayLabel(time: string, now = new Date()): string {
  const date = new Date(time);
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}
const withCount = (path: string, files?: string[]) => files ? `${path} (${plural(files.length, "file", "files")})` : path;

// One row of the history: the time, the kind, the path with the agent under it, and Undo. A click on the path shows the
// file before and after. An undone change is faded, with the time of its Undo. A change that a newer change touched
// says so, and its Undo is off.
export function ChangeLine({ change, busy, onOpen, onUndo }: { change: ChangeRow; busy: boolean; onOpen: () => void; onUndo: () => void }) {
  return (
    <div className={`change ${change.kind}${change.undone ? " undone" : ""}`} data-change={change.kind} data-change-id={change.id}>
      <span className="time">{clock(change.time)}</span>
      <span className="kind">{KIND[change.kind]}</span>
      <button type="button" className="file" onClick={onOpen} data-change-open>
        {change.kind === "moved" ? <>{withCount(change.from!, change.files)} <span className="arrow">&rarr;</span> {change.to}</> : withCount(change.path!, change.files)}
        {change.blocked ? <span className="why">Changed again later. Undo the newer change first.</span>
          : <span className="who">{change.undone ? `${change.label}, undone at ${clock(change.undone)}` : change.label}</span>}
      </button>
      {change.undone ? <span /> : <Button variant="outline" size="xs" className="change-undo" disabled={busy || !!change.blocked} onClick={onUndo} data-change-undo>Undo</Button>}
    </div>
  );
}

// The rows grouped by day, newest first. No change: one line.
export function ChangeList({ changes, busy, now, onOpen, onUndo }: { changes: ChangeRow[]; busy: boolean; now?: Date; onOpen: (change: ChangeRow) => void; onUndo: (change: ChangeRow) => void }) {
  if (!changes.length) return <p className="text-[13px] text-muted-foreground" data-change-empty>No direct change yet.</p>;
  const days: Array<{ day: string; rows: ChangeRow[] }> = [];
  for (const change of changes) {
    const day = dayLabel(change.time, now);
    if (days.at(-1)?.day === day) days.at(-1)!.rows.push(change); else days.push({ day, rows: [change] });
  }
  return <div className="changes" data-changes>
    {days.map(({ day, rows }) => <div key={day}>
      <div className="day">{day}</div>
      {rows.map((change) => <ChangeLine key={change.id} change={change} busy={busy} onOpen={() => onOpen(change)} onUndo={() => onUndo(change)} />)}
    </div>)}
  </div>;
}

// The file of a change before and after. A folder change shows its files.
function ChangeView({ instance, change, onBack }: { instance: string; change: ChangeRow; onBack: () => void }) {
  const [texts, setTexts] = useState<ChangeTexts | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    workspace<ChangeTexts>("direct-change-texts", { instance, id: change.id }).then((value) => { if (live) setTexts(value); }, (failure: unknown) => { if (live) setProblem(message(failure)); });
    return () => { live = false; };
  }, [instance, change]);
  return (
    <div data-change-texts>
      {problem && <p role="alert" className="mt-2 text-[13px] text-bad">{problem}</p>}
      {texts?.before !== null && texts?.before !== undefined && <><h3 className="edit-side">Before</h3><pre className="edit-text">{texts.before}</pre></>}
      {texts?.after !== null && texts?.after !== undefined && <><h3 className="edit-side">After</h3><pre className="edit-text">{texts.after}</pre></>}
      <div className="mt-3 flex"><Button variant="link" className="edit-link" onClick={onBack}>Back</Button></div>
    </div>
  );
}

// ---------- Changes: one list of what changed (item 2) ----------

// Who made a change, in the words of the mock. A save of the rules by an agent (PUT /rules/<name>) says so.
export const whoWords = (row: Pick<HandbookChange, "who" | "agent" | "change">) => row.who === "you" ? "you accepted" : row.who === "automatic" ? "gcontext, automatic"
  : row.who === "asked" ? "you asked" : row.change?.kind === "rules" ? `rules changed, by ${row.agent ?? "an agent"}` : `${row.agent ?? "an agent"}, direct`;
export type ChangesFilter = "all" | "you" | "automatic" | "direct" | "asked";
const FILTERS: Array<{ value: ChangesFilter; label: string }> = [
  { value: "all", label: "All" }, { value: "you", label: "You" }, { value: "automatic", label: "Automatic" }, { value: "direct", label: "Direct" }, { value: "asked", label: "Requests" },
];

// One file with its counts: +N in the ok color, -N in the bad color. A move shows from and to.
function FileCounts({ file }: { file: ChangedFile }) {
  return <code className="changed-file">{file.to ? <>{file.path} <span className="arrow">&rarr;</span> {file.to}</> : file.path}
    {file.added > 0 && <span className="plus"> +{file.added}</span>}{file.removed > 0 && <span className="minus"> -{file.removed}</span>}</code>;
}

// One row: the time, who, the files, the link to the session when one exists, and for a direct change its Undo. An
// accepted capture never has an Undo (the maintainer, 2026-11-15: "Never").
export function HandbookChangeLine({ row, traces, busy, onOpen, onUndo }: { row: HandbookChange; traces: string; busy: boolean; onOpen: (row: HandbookChange) => void; onUndo: (row: HandbookChange) => void }) {
  const change = row.change;
  return <div className={`handbook-change-row${change?.undone ? " undone" : ""}`} data-change-row={row.who} data-change-key={row.key}>
    <span className="time">{clock(row.time)}</span>
    <span className="who"><i data-who={row.who} aria-hidden="true" />{whoWords(row)}</span>
    <span className="files">
      {change ? <button type="button" className="file" onClick={() => onOpen(row)} data-change-open>{row.files.map((file) => <FileCounts key={file.path} file={file} />)}</button>
        : row.files.map((file) => <FileCounts key={file.path} file={file} />)}
      {row.session && <a className="session" href={routeHash({ screen: "capture", instance: traces, dir: row.session.dir, piece: null, step: null })} data-change-session>{row.session.title}</a>}
      {change?.blocked && !change.undone && <span className="why">{CHANGED_LATER_TEXT}</span>}
      {change?.undone && <span className="why">{`undone at ${clock(change.undone)}`}</span>}
    </span>
    {change && !change.undone ? <Button variant="outline" size="xs" className="change-undo" disabled={busy || !!change.blocked} onClick={() => onUndo(row)} data-change-undo>Undo</Button> : <span />}
  </div>;
}
const CHANGED_LATER_TEXT = "Changed again later. Undo the newer change first.";

// The rows grouped by day, newest first, after the filter. No row: one line.
export function HandbookChangeList({ rows, traces, busy, now, filter = "all", onOpen, onUndo }: { rows: HandbookChange[]; traces: string; busy: boolean; now?: Date; filter?: ChangesFilter; onOpen: (row: HandbookChange) => void; onUndo: (row: HandbookChange) => void }) {
  const shown = rows.filter((row) => filter === "all" || row.who === filter);
  if (!shown.length) return <p className="text-[13px] text-muted-foreground" data-change-empty>{rows.length ? "No change of this kind." : "No change yet. An accepted proposal or a direct change of an agent shows here."}</p>;
  const days: Array<{ day: string; rows: HandbookChange[] }> = [];
  for (const row of shown) {
    const day = dayLabel(row.time, now);
    if (days.at(-1)?.day === day) days.at(-1)!.rows.push(row); else days.push({ day, rows: [row] });
  }
  return <div className="changes handbook-changes" data-changes>
    {days.map(({ day, rows: items }) => <div key={day}>
      <div className="day">{day}</div>
      {items.map((row) => <HandbookChangeLine key={row.key} row={row} traces={traces} busy={busy} onOpen={onOpen} onUndo={onUndo} />)}
    </div>)}
  </div>;
}

// The dialog Changes: the filter, the list, the file before and after of a direct change, and Close.
export function ChangesDialog({ instance, traces, onClose, onUndone }: { instance: string; traces: string; onClose: () => void; onUndone: (change: Change) => void }) {
  const [rows, setRows] = useState<HandbookChange[] | null>(null);
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<ChangesFilter>("all");
  const [open, setOpen] = useState<HandbookChange | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    workspace<HandbookChanges>("handbook-changes", { instance }).then((value) => { if (live) setRows(value.rows); }, (failure: unknown) => { if (live) setProblem(message(failure)); });
    return () => { live = false; };
  }, [instance, tick]);
  const undo = async (row: HandbookChange) => {
    if (!row.change) return;
    setBusy(true); setProblem(null);
    try { const done = await workspace<Change>("direct-change-undo", { instance, id: row.change.id }); setOpen(null); onUndone(done); setTick((value) => value + 1); }
    catch (failure) { setProblem(message(failure)); }
    finally { setBusy(false); }
  };
  return <Frame wide onClose={() => { if (!busy) onClose(); }} data="data-changes-dialog">
    <div className="mb-3 flex items-center justify-between gap-3">
      <Dialog.Title className="text-[15px] font-semibold">Changes</Dialog.Title>
      <Button variant="ghost" disabled={busy} onClick={onClose} data-changes-close>Close</Button>
    </div>
    {open?.change ? <>
      <HandbookChangeList rows={[open]} traces={traces} busy={busy} onOpen={() => setOpen(null)} onUndo={(row) => void undo(row)} />
      <ChangeView instance={instance} change={open.change} onBack={() => setOpen(null)} />
    </> : <>
      <div className="changes-filter" role="group" aria-label="Filter the changes">{FILTERS.map((item) => <button type="button" key={item.value} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)} data-changes-filter={item.value}>{item.label}</button>)}</div>
      {rows === null && !problem ? <p className="text-[13px] text-muted-foreground" aria-busy="true">Reading the changes</p>
        : rows && <HandbookChangeList rows={rows} traces={traces} busy={busy} filter={filter} onOpen={setOpen} onUndo={(row) => void undo(row)} />}
    </>}
    {problem && <p role="alert" className="mt-2 text-[13px] text-bad">{problem}</p>}
  </Frame>;
}

// The fact index does not know some files of direct changes. The click on the button is the yes for the model calls of
// the build. The line shows only when the dry run plans one call or more.
export function BehindLine({ instance, files, index, onDone }: { instance: string; files: number; index: FactIndex; onDone: () => void }) {
  const [cost, setCost] = useState<IndexCost | null>(null);
  const building = index.phase === "building";
  const was = useRef(building);
  useEffect(() => {
    let live = true;
    workspace<IndexCost>("index-cost", { instance }).then((value) => { if (live) setCost(value); }, () => { if (live) setCost(null); });
    return () => { live = false; };
  }, [instance, files]);
  // The build ended: the direct changes read again, and the line goes when the fact index caught up.
  useEffect(() => { if (was.current && !building) onDone(); was.current = building; }, [building, onDone]);
  if (!cost || cost.calls < 1) return null;
  return <BehindText files={files} calls={cost.calls} building={building} onUpdate={() => void index.start()} />;
}
export function BehindText({ files, calls, building, onUpdate }: { files: number; calls: number; building: boolean; onUpdate: () => void }) {
  return (
    <div className="edit-line" data-changes-behind>
      <span>{files === 1 ? "1 file changed directly." : `${files} files changed directly.`}</span>
      <span className="text-muted-foreground">Moves and removals are already in the fact index.</span>
      <span className="flex-1" />
      <Button variant="outline" disabled={building} onClick={onUpdate} data-changes-update>{calls ? `Update the fact index: ${plural(calls, "call", "calls")}` : "Update the fact index"}</Button>
    </div>
  );
}
