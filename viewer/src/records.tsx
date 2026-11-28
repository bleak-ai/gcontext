import { sessionRowKey } from "../server/contract.js";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Ellipsis, Minus } from "lucide-react";
import { opensWhen, type AdditionLink, type CaptureStop, type CloseReply, type DeleteReply, type Job, type RecordItem, type RecordMap, type RowItem, type SavedInput, type Workspace, type WorkspaceInstance } from "../server/contract.js";
import { Button } from "./components/ui/button.tsx";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./components/ui/dropdown-menu.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover.tsx";
import { GuidedQueuePanel, useGuidedQueue } from "./guided-queue.tsx";
import { browserReader } from "./browser-reader.ts";
import { go, plural, routeHash } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { Filter } from "./list.tsx";
import { clock } from "./loader.ts";
import { instanceOf, pollInstance, runningStep, runningTime, type InstanceState } from "./capture-progress.ts";
import { answerJson, workspace } from "./workspace.tsx";
import { listingGate, useTimedListing } from "./timed-listing.ts";
import { SourcePreview } from "./source-preview.tsx";

// Section one of the instance page: the sessions to capture (plans/instance-page.md, sections 2 and 3).
// The filter and the actions, the records, the selection bar, the queue.
// The filter is To capture or Discarded. The selection bar sits on the filter row, which stays on top while the list
// scrolls. Select all, and Discard and Restore of every selected session in one request (plans/instance-page-2.md, D16 to D19).
// The layout is templates/sessions/Sessions.dc.html, rows "Two lines, actions on hover": the rows by day.
// One list for every saved input of the instance, with no switch: a row carries its input, and every request names
// the input of each row (plans/sessions-any-rows.md, D2, D5, D6, D8). The sessions come from the reader of
// settings.json. Delete marks a record as deleted (D27).
// A click on a record opens its source preview (Details) in place of the list, also when rows are selected. The strip
// on the left edge of a row selects it, with a drag and Shift-click (plans/sessions-any-rows.md, D29 to D34). Each row
// that can be captured has its own Capture. Every capture of a new or failed record goes through the queue job, even
// one record, so the page has one progress path. A session that is still open lists at once, with the faint word open:
// Preanalyse and Discard take it, Capture does not, and the server refuses a queue that names it. Close session of the
// row menu ends an open claude-code/2 session now, so the row is done and has Capture. The capture that runs is one
// quiet row with Open and Stop (plans/sessions-any-rows.md, D35 to D39).
// Preanalyse gives each selected record one model call (Preanalyse). The call reads the
// session only, not the handbook. Under its title, a preanalysed row then shows what happened in full, and the lines
// Research, Changes, Topic, and Status (the maintainer's layout, "Preanalyse row, 2026-10-31"). A click on Research or
// Changes opens the texts of its items. The rows keep their day groups and their order: there is no ranking and no
// group of its own. Preanalyse never captures, discards, or archives a session.
// On the handbook path (src/gateway/) a capture ends in a proposal. The row of a captured session says its
// result in plain words: proposal to review, accepted, rejected, no change. The Captured filter holds these sessions.

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
// The replay provider gives recorded answers. The page says it once, at the button. The live provider needs no line.
export const replayLine = (provider: string) => provider === "Recorded answers" ? "Recorded answers." : "";
// Only a record with no completed capture and no read error can go into a preanalysis or the queue.
export const selectable = (record: RecordItem) => !record.error && (record.status === "new" || record.status === "failed");
// A session that is still open (state open) can go into a preanalysis, not into the queue. Its capture opens when the
// session is done (opensWhen of the contract).
export const capturable = (record: RecordItem) => selectable(record) && record.state !== "open";
// An open claude-code/2 session can be closed by hand (the action close): it is then done, and Capture takes it at once.
export const closable = (record: RecordItem, adapter?: string) => (adapter === "claude-code/2" || adapter === "claude-code/3") && selectable(record) && record.state === "open";
// A row with a checkbox: a record to capture, or a discarded record, which the bar can restore (plans/instance-page-2.md, D19).
// A row with a read error has a checkbox too: it can only be discarded, and restored (backlog item 43, C3).
export const canSelect = (record: RecordItem) => record.status === "new" || record.status === "failed" || record.status === "discarded";
// A session whose newest capture the user stopped (D39). It is in To capture, with the word stopped and no red dot.
export const stoppedByUser = (record: RecordItem) => record.previous?.status === "stopped" && record.previous.stoppedAfter === "user";
// The selected rows that Preanalyse sends: only the rows that read. Capture sends only the rows that can be captured:
// no open session. Discard sends every selected row.
// Path-only compatibility for archived proof readers. Selection uses readableKeys and capturableKeys.
export const readablePaths = (rows: RecordItem[]) => rows.filter(selectable).map((record) => record.path);
export const readableKeys = (rows: RecordItem[]) => rows.filter(selectable).map(rowKey);
export const capturableKeys = (rows: RecordItem[]) => rows.filter(capturable).map(rowKey);
// The title of the word open of a row: the session is still active, and when its capture opens.
export const openTitle = (adapter?: string) => `Still active. ${opensWhen(adapter)}`;
// The rows of a request: each selected path with the input of its row (plans/sessions-any-rows.md, D12).
export const rowKey = (row: RowItem) => sessionRowKey(row.input, row.path);
export const rowItems = (records: RecordItem[], keys: string[]): RowItem[] =>
  keys.flatMap((key) => { const record = records.find((item) => rowKey(item) === key); return record ? [{ input: record.input, path: record.path }] : []; });
export const answerKey = (input: string, path: string) => rowKey({ input, path });

// The filter of Sessions: To capture, Captured (a capture with a proposal, accepted or not), or Discarded (D16).
// Any other value falls back to To capture (G9).
export type FilterValue = "new" | "captured" | "discarded";
export const filterOf = (value: unknown): FilterValue => value === "discarded" ? "discarded" : value === "captured" ? "captured" : "new";
export const filterGroups = (records: RecordItem[]): Record<FilterValue, RecordItem[]> => ({
  new: records.filter((record) => record.status === "new" || record.status === "failed"),
  captured: records.filter((record) => record.status === "captured"),
  discarded: records.filter((record) => record.status === "discarded"),
});
// The result of the last capture of a row in plain words, and its tone. A row with no capture has no word.
// The words of gcontext inbox: a failed or stopped capture does not take the session, so the row says new, and its
// second line says that the last capture failed or stopped, with a link to it. A row that does not read is a problem.
export function rowResult(record: RecordItem): { word: string; tone: Tone | null } {
  if (record.status === "failed") return record.error ? { word: "problem", tone: "bad" } : { word: "new", tone: null };
  const addition: AdditionLink | undefined = record.addition;
  if (addition) {
    if (addition.status === "no-change") return { word: addition.stopReason || "no change", tone: "ok" };
    if (addition.status === "proposed") return { word: addition.changed ? "proposal to review" : "proposal to review, no change", tone: "new" };
    if (addition.status === "accepted") return { word: addition.changed ? `accepted, ${plural(addition.changed, "file", "files")}` : "accepted, no change", tone: "ok" };
    if (addition.status === "rejected") return { word: "rejected", tone: "faint" };
    if (addition.status === "failed") return { word: "failed", tone: "bad" };
    if (addition.status === "running" || addition.status === "waiting") return { word: "did not end", tone: "bad" };
  }
  if (stoppedByUser(record)) return { word: "stopped", tone: "faint" };
  // A capture that stopped after the extraction with no addition folder: from before the addition, or a server that ended.
  if (record.previous?.status === "stopped" && record.previous.stoppedAfter === "extract") return { word: "no proposal", tone: "faint" };
  if (record.status === "captured") return { word: "captured", tone: "ok" };
  if (record.status === "discarded") return { word: "discarded", tone: null };
  return { word: "", tone: null };
}
// The selected rows of the shown filter, oldest first. A path of the other filter, a queued record, or a record that
// went from the list is not selected, so a listing keeps the selection of the rows that are still there (G7).
export const chosenOf = (rows: RecordItem[], checked: string[], queued: Set<string> = new Set()) => rows
  .filter((record) => canSelect(record) && checked.includes(rowKey(record)) && !queued.has(rowKey(record)))
  .sort((a, b) => a.time.localeCompare(b.time) || a.input.localeCompare(b.input) || a.path.localeCompare(b.path));
// The rows that Select all selects: the rows of the shown filter that can be selected and are not in a preanalysis
// job (D18, G3).
export const selectAllPaths = (shown: RecordItem[], inJob: Set<string>) => shown.filter((record) => canSelect(record) && !inJob.has(rowKey(record))).map(rowKey);
// A click on Select all: with every row selected, it clears the selection. Else it selects every row it can.
export const selectAllNext = (checked: string[], targets: string[]) =>
  targets.length && targets.every((path) => checked.includes(path)) ? [] : [...new Set([...checked, ...targets])];
// The select strip of a row (plans/sessions-any-rows.md, D31 to D33). order: the paths that can be selected, in the order
// of the shown rows. The rows between two paths, both included. A path that is not in order gives no range.
export function rangeOf(order: string[], from: string, to: string): string[] {
  const [start, end] = [order.indexOf(from), order.indexOf(to)];
  if (start < 0 || end < 0) return [];
  return order.slice(Math.min(start, end), Math.max(start, end) + 1);
}
// The selection with every path of a range selected (on) or cleared.
export const withRange = (checked: string[], range: string[], on: boolean) =>
  on ? [...new Set([...checked, ...range])] : checked.filter((path) => !range.includes(path));
// A press on a strip. A plain press selects or clears its row, and a drag from it gives each passed row that state (D32).
// A press with Shift selects every row from the last strip pressed to this one (D33). With no last strip in order,
// Shift acts as a plain press. on: the state that a drag from this press gives.
export function stripPress(checked: string[], order: string[], path: string, last: string | null, shift: boolean): { checked: string[]; on: boolean } {
  if (!order.includes(path)) return { checked, on: false };
  const range = shift && last ? rangeOf(order, last, path) : [];
  if (range.length) return { checked: withRange(checked, range, true), on: true };
  const on = !checked.includes(path);
  return { checked: withRange(checked, [path], on), on };
}
// A drag that reaches a strip: base is the selection after the press, from is the pressed path. Every row from the
// pressed strip to the strip under the pointer gets the state of the press. A drag back gives the rows behind it their
// state of the base again.
export const dragTo = (base: string[], order: string[], from: string, to: string, on: boolean) => withRange(base, rangeOf(order, from, to), on);
// The one question of Delete (plans/sessions-any-rows.md, D27).
export const deleteQuestion = (count: number) => `Delete ${plural(count, "session", "sessions")}? This cannot be undone.`;
// After Discard, Restore, or Delete, the moved sessions leave the selection (G5).
export const withoutMoved = (checked: string[], moved: string[]) => checked.filter((path) => !moved.includes(path));
const openCapture = (traces: string, dir: string) => go({ screen: "capture", instance: traces, dir, step: null, piece: null });

// A capture that runs on the server: a queue of records, or the single capture of an edited source.
export type Run = { id: string; kind: "queue" | "single"; name: string };
const runKey = (traces: string) => `gcontext.capture-run:${traces}`;
const mapKey = (traces: string) => `gcontext.map-job:${traces}`;
function readStored<T>(key: string): T | null {
  try { return JSON.parse(window.localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
const store = (key: string, value: unknown) => value === null ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, JSON.stringify(value));

async function readJob(id: string): Promise<Job> {
  const response = await fetch(`/workspace/jobs/${encodeURIComponent(id)}`);
  return answerJson<Job>(response, "The job is no longer on this server.");
}

// The times of a record: "08:12 to 09:40", one time, or "no time". The time of the row shows them on hover.
function times(record: RecordItem): string {
  const [start, end] = [clock(record.started ?? null), clock(record.ended ?? null)];
  if (start && end) return start === end ? start : `${start} to ${end}`;
  return start || end || "no time";
}

// The day and the time of a row come from its start, else its time. They read the text of the time as the rest of the
// viewer does (loader.ts, clock), with no change of time zone.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const startOf = (record: RecordItem) => record.started || record.time;
const dayKey = (iso: string) => /^\d{4}-\d{2}-\d{2}/.exec(iso)?.[0] ?? "";
// "20 Oct", with the year when it is not this year.
function shortDay(key: string): string {
  const [year, month, date] = key.split("-");
  const text = `${Number(date)} ${MONTHS[Number(month) - 1] ?? month}`;
  return year === new Date().toISOString().slice(0, 4) ? text : `${text} ${year}`;
}
// The label of a day group: Today, Yesterday, else the day.
export function dayLabel(key: string, now = Date.now()): string {
  if (!key) return "No time";
  if (key === new Date(now).toISOString().slice(0, 10)) return "Today";
  if (key === new Date(now - 86_400_000).toISOString().slice(0, 10)) return "Yesterday";
  return shortDay(key);
}
// The time of a row: "21 Oct, 08:12", or "no time".
export const rowWhen = (record: RecordItem) => {
  const key = dayKey(startOf(record));
  return key ? `${shortDay(key)}, ${clock(startOf(record))}` : "no time";
};
// The rows by day, in the order of the list: a day comes where its first row is.
export function dayGroups(rows: RecordItem[]): { key: string; rows: RecordItem[] }[] {
  const groups = new Map<string, RecordItem[]>();
  for (const record of rows) {
    const key = dayKey(startOf(record));
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups].map(([key, items]) => ({ key, rows: items }));
}
// The shown rows of a filter in the order of the list: the newest first. Every filter shows them in their day groups
// (listGroups). A preanalysis changes neither the order nor the groups.
export const listOrder = (rows: RecordItem[]) => [...rows]
  .sort((a, b) => b.time.localeCompare(a.time) || a.input.localeCompare(b.input) || a.path.localeCompare(b.path));
export const listGroups = (rows: RecordItem[]) => dayGroups(rows).map((group) => ({ key: group.key, label: dayLabel(group.key), rows: group.rows }));

// The preview of one record names its saved input.
type View = { kind: "list" } | { kind: "preview"; input: SavedInput; path: string; name: string };

// A path with the home folder of the server as ~.
export const homePath = (path: string, home?: string) => home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;
// The data word of a saved input: its working folder for a Claude Code project, else its location.
export const inputWord = (input: SavedInput, home?: string) => homePath(input.project ?? input.location, home);
// The saved inputs of the readers.
export const externalInputs = (instance: WorkspaceInstance) => instance.inputs;
// The muted words of the second line of a row (D10): its folder or location, only when the instance has two or more
// inputs, so two folders differ.
export function rowLabels(instance: WorkspaceInstance, record: RecordItem, home?: string): { where?: string } {
  const external = externalInputs(instance);
  const input = external.length > 1 ? external.find((item) => item.id === record.input) : undefined;
  return input ? { where: inputWord(input, home) } : {};
}

// The title of Sessions, with the count of the sessions to capture after it once the list has read.
// The section of Sessions is labelled by it.
export const SessionsTitle = ({ count }: { count?: number | null }) => (
  <h1 id="sessions-to-capture" className="text-[22px] leading-[1.3] font-semibold tracking-[-0.015em]">
    Sessions{typeof count === "number" && <> <span className="font-normal text-faint tabular-nums" data-to-capture>{count}</span></>}
  </h1>
);

// The head of Sessions: the title and its count. The sessions come from the reader of settings.json (Rules shows it).
export function SourceHead({ count }: { count?: number | null }) {
  return <div data-source-head><SessionsTitle count={count} /></div>;
}

// The section: the head, then the list or the preview of one record. Details is one session, so the head of Sessions
// does not show with it (D26).
// visible: Sessions shows, so the timed listing runs. refresh: a new value lists the records again (Refresh of the page head).
export function RecordsSection({ instance, traces, catalog, editCapture, visible, refresh, inputsChanged, refreshed }: {
  instance: WorkspaceInstance; traces: string; catalog: Workspace; editCapture?: string; visible: boolean; refresh: number;
  // inputsChanged: the saved inputs changed, so the catalog reads again. refreshed: a capture ended, so the captured sessions read again.
  inputsChanged: () => void; refreshed: () => void;
}) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [problem, setProblem] = useState<string | null>(null);
  // The count of the title comes from the list.
  const [count, setCount] = useState<number | null>(null);
  const known = useRef(instance);
  known.current = instance;
  // The preview of a record of a saved input.
  const openPreview = useCallback((input: string, path: string) => {
    const found = known.current.inputs.find((item) => item.id === input);
    if (found) setView({ kind: "preview", input: found, path, name: path.split("/").pop() ?? path });
  }, []);
  // A link from a capture page opens the preview of the record of that capture.
  useEffect(() => {
    if (!editCapture) return;
    let active = true;
    void workspace<{ input: string; path: string }>("resolve-editor", { instance: instance.name, capture: editCapture })
      .then((value) => { if (active) openPreview(value.input, value.path); })
      .catch((error) => { if (active) setProblem(errorText(error)); });
    return () => { active = false; };
  }, [editCapture, instance.name, openPreview]);
  // Reads the session sources again. A change of the reader of settings.json shows here with no reload. Reads files only.
  const changed = useRef(inputsChanged);
  changed.current = inputsChanged;
  const checkInputs = useCallback(async () => {
    const found = (await workspace<Workspace>("catalog")).instances.find((item) => item.name === instance.name);
    const shape = (value?: WorkspaceInstance) => JSON.stringify(value?.inputs ?? []);
    if (shape(found) !== shape(known.current)) changed.current();
  }, [instance.name]);
  const alert = problem && <p role="alert" className="mt-2 break-words text-[13px] text-bad">{problem}</p>;
  if (instance.problem) return <section aria-labelledby="sessions-to-capture"><SessionsTitle /><p role="alert" className="mt-2 text-bad">{instance.problem}</p></section>;
  const details = view.kind === "preview";
  return (
    <section aria-labelledby={details ? "session-heading" : "sessions-to-capture"} data-records>
      {!details && <SourceHead count={count} />}
      {alert}
      <Records key={instance.name} instance={instance} traces={traces} catalog={catalog} view={view} setView={setView} openPreview={openPreview}
        visible={visible} refresh={refresh} checkInputs={checkInputs}
        refreshed={refreshed} onCount={setCount} />
    </section>
  );
}

// An empty list. A Claude Code folder with no session yet is a normal state (plans/instance-page-2.md, F5).
export const EmptyRecords = () => <p className="mt-8 text-faint" data-empty>No session yet.</p>;

function Records({ instance, traces, catalog, view, setView, openPreview, visible, refresh, checkInputs, refreshed, onCount }: {
  instance: WorkspaceInstance; traces: string; catalog: Workspace; view: View; setView: (view: View) => void; openPreview: (input: string, path: string) => void;
  visible: boolean; refresh: number; checkInputs: () => Promise<void>;
  refreshed: () => void; onCount: (toCapture: number | null) => void;
}) {
  const name = instance.name;
  const [round, setRound] = useState(0);
  const reload = () => setRound((value) => value + 1);
  const [maps, setMaps] = useState<RecordMap[]>([]);
  const [records, setRecords] = useState<RecordItem[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // One listing at a time for the timed listing, and only the newest listing sets the list (timed-listing.ts).
  // Records and saved preanalyses share one generation. A failed read clears the preanalyses, so no row shows one of
  // old data. The listing reads files only: it makes no model call and writes nothing.
  // With no input, the records action lists every saved input of the instance in one list (D5).
  const [gate] = useState(listingGate);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const list = useCallback(async (timed: boolean) => {
    if (!timed) setLoading(true);
    try {
      await gate.run(async () => {
        try {
          const [records, maps] = await Promise.all([workspace<RecordItem[]>("records", { instance: name }), workspace<RecordMap[]>("maps", { instance: name })]);
          return { records, maps, error: null };
        } catch (error) { return { records: null, maps: [], error: errorText(error) }; }
      }, (value) => { if (alive.current) {
        setMaps(value.maps); setListError(value.error);
        if (value.records) {
          setRecords(value.records);
          const valid = new Set(value.records.filter(canSelect).map(rowKey));
          setChecked((before) => before.filter((key) => valid.has(key)));
        }
      } }, timed);
    } catch (error) { if (alive.current) { setMaps([]); setListError(errorText(error)); } }
    finally { if (!timed && alive.current) setLoading(false); }
  }, [gate, name]);
  // The last list stays on screen while a refresh reads the records again.
  useEffect(() => { void list(false); }, [list, round, refresh]);
  // New sessions show by themselves: on focus and every 30 s while the list shows. Not while a preview or the form shows.
  useTimedListing(visible && view.kind === "list", async () => { await Promise.all([checkInputs(), list(true)]); });
  const [picked, setFilter] = useState<string>("new");
  // A stale value, such as the old "captured", shows To capture (plans/instance-page-2.md, G9).
  const filter = filterOf(picked);
  const [checked, setChecked] = useState<string[]>([]);
  // The select strips (D32, D33): the last strip pressed, for Shift, and the drag that runs, with the selection after its
  // press. pressing holds from a press to the click after the release, so that click does not open Details.
  const lastStrip = useRef<string | null>(null);
  const drag = useRef<{ from: string; on: boolean; base: string[] } | null>(null);
  const pressing = useRef(false);
  useEffect(() => {
    const end = () => { drag.current = null; if (pressing.current) setTimeout(() => { pressing.current = false; }, 0); };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => { window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); };
  }, []);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refreshedRef = useRef(refreshed);
  refreshedRef.current = refreshed;
  // Selection keys keep the input and path together in every request.
  const itemsOf = (paths: string[]) => rowItems(records ?? [], paths);

  // The capture that runs: its job on the server, and the running row from the lock and the trace (D35).
  const [run, setRun] = useState<Run | null>(() => { const saved = readStored<Run>(runKey(traces)); return saved?.kind === "single" ? saved : null; });
  const [job, setJob] = useState<Job | null>(null);
  const [poll, setPoll] = useState<{ state: InstanceState; at: number } | null>(null);
  const queueChanged = useCallback(() => { void list(false); refreshedRef.current(); }, [list]);
  const guided = useGuidedQueue({ instance: name, traces, onChange: queueChanged });
  const running = (!!run && (!job || job.state === "running")) || guided.active || guided.busy;
  useEffect(() => {
    if (!run) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await readJob(run.id);
        if (!active) return;
        setJob(result);
        if (result.state !== "running") { store(runKey(traces), null); refreshedRef.current(); reload(); return; }
        const state = await pollInstance(browserReader, instanceOf(traces));
        if (!active) return;
        setPoll({ state, at: Date.now() });
        timer = setTimeout(() => void poll(), 1500);
      } catch (error) {
        if (active) { setProblem(errorText(error)); store(runKey(traces), null); setRun(null); setJob(null); refreshedRef.current(); reload(); }
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [run?.id, traces]);
  const begin = (next: Run, result: Job) => { store(runKey(traces), next); setJob(result); setPoll(null); setRun(next); setChecked([]); setView({ kind: "list" }); setFilter("new"); };
  // The queue captures the records one after another. The oldest session goes first, so later sessions build on earlier ones.
  // Each item names its input, so one queue can mix the rows of several inputs. to: "extract" stops each capture after
  // the extraction (D22, D23).
  const startQueue = async (items: RowItem[], to?: CaptureStop) => {
    if (!items.length || busy || running) return;
    setBusy(true); setProblem(null);
    try {
      await guided.start(items, to);
      setChecked((before) => withoutMoved(before, items.map(rowKey))); setView({ kind: "list" }); setFilter("new");
    } catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  };
  // The capture of an edited source of a captured session: bound to the revision the preview showed.
  const startEdited = async (input: string, path: string, revision: string, label: string, to?: CaptureStop) => {
    setBusy(true); setProblem(null);
    try {
      const result = await workspace<Job>("capture", { instance: name, input, path, revision, confirmed: true, ...(to && { to }) });
      begin({ id: result.id, kind: "single", name: label }, result);
    } catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  };
  const closeRun = () => { setRun(null); setJob(null); setPoll(null); };
  // Stop makes no model call. The server ends the capture at the next model call, and the queue does not go on (D37).
  const stopRun = async () => {
    setProblem(null);
    try { setJob(await workspace<Job>("stop", { instance: name })); } catch (error) { setProblem(errorText(error)); }
  };

  // Preanalyse: a job on the server that preanalyses the selected records, up to four at a time, one model call each.
  // The click is the yes for each selected record. A preanalysis does not wait for a capture. The saved preanalyses read
  // again with the records, so a reload shows them.
  const [mapId, setMapId] = useState<string | null>(() => readStored<string>(mapKey(traces)));
  const [mapJob, setMapJob] = useState<Job | null>(null);
  const mapping = !!mapId && (!mapJob || mapJob.state === "running");
  const endedMaps = useRef(0);
  useEffect(() => {
    if (!mapId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await readJob(mapId);
        if (!active) return;
        setMapJob(result);
        if (result.state !== "running") {
          store(mapKey(traces), null);
          setChecked((paths) => paths.filter((path) => !result.maps?.some((item) => rowKey(item) === path))); reload(); return;
        }
        // The preanalyses read again when one of the job ends, so each shows as it ends. The read makes no call.
        const ended = (result.maps ?? []).filter((item) => item.state === "done" || item.state === "failed").length;
        if (ended !== endedMaps.current) { endedMaps.current = ended; reload(); }
        timer = setTimeout(() => void poll(), 1000);
      } catch (error) {
        if (active) { setProblem(errorText(error)); store(mapKey(traces), null); setMapId(null); setMapJob(null); }
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [mapId, traces]);
  const startMap = async (paths: string[]) => {
    if (!paths.length) return;
    setProblem(null);
    try {
      const result = await workspace<Job>("map", { instance: name, items: itemsOf(paths), confirmed: true });
      store(mapKey(traces), result.id); setMapJob(result); setMapId(result.id);
    } catch (error) { setProblem(errorText(error)); }
  };

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!mapping) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mapping]);

  // Discard and restore change only the marks in the input settings. They make no model call. One request carries every
  // selected session, of any input, so two writes at once cannot lose a mark. The moved sessions leave the selection
  // (D19, G4, G5; plans/sessions-any-rows.md, D7).
  const markMany = async (paths: string[], discard: boolean) => {
    if (!paths.length) return;
    setBusy(true); setProblem(null);
    try {
      await workspace<SavedInput[]>("discard", { instance: name, items: itemsOf(paths), discarded: discard });
      setChecked((current) => withoutMoved(current, paths)); reload();
    } catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  };
  const mark = (record: RecordItem, discard: boolean) => markMany([rowKey(record)], discard);
  // Close: an open claude-code/2 session ends now and is done, so the list reads again and the row has Capture. Free,
  // no model call, no undo.
  const closeRow = async (record: RecordItem) => {
    setBusy(true); setProblem(null);
    try { await workspace<CloseReply>("close", { instance: name, items: [{ input: record.input, path: record.path }] }); reload(); }
    catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  };
  // Delete asks once, then sends every selected session in one request. It makes no model call. The record stays where
  // it is and is marked deleted. A deleted session shows in no filter and cannot be restored here (D27).
  const deleteMany = async (paths: string[]) => {
    if (!paths.length || !window.confirm(deleteQuestion(paths.length))) return;
    setBusy(true); setProblem(null);
    try {
      await workspace<DeleteReply>("delete", { instance: name, items: itemsOf(paths) });
      setChecked((current) => withoutMoved(current, paths)); reload();
    } catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  };

  // A captured session is not in Sessions and does not count in To capture: History lists it (D16, G1).
  const groups = filterGroups(records ?? []);
  const toCapture = groups.new;
  useEffect(() => { onCount(records ? toCapture.length : null); }, [records, toCapture.length, onCount]);
  const queued = guided.reserved;
  const shown = listOrder(groups[filter].filter((record) => !queued.has(rowKey(record))));
  const chosen = chosenOf(groups[filter], checked, queued);
  // The preanalysis of a row: its state in the preanalysis job, else its saved preanalysis. Only a record to capture
  // shows it. A preanalysis counts for a row only when it names the input and the path of that row.
  const savedMaps = new Map(maps.map((item) => [answerKey(item.input, item.path), item]));
  const rowMap = (record: RecordItem): RowMap | undefined => {
    if (!selectable(record)) return undefined;
    const item = mapJob?.maps?.find((entry) => entry.input === record.input && entry.path === record.path);
    if (item?.state === "waiting") return { state: "waiting" };
    if (item?.state === "running") return { state: "running", seconds: Math.max(0, Math.round((now - Date.parse(item.started ?? "")) / 1000)) || 0 };
    const map = savedMaps.get(rowKey(record));
    if (item?.state === "failed" && map?.current !== "failed") return { state: "failed", error: item.error ?? "The preanalysis failed." };
    return mapView(map);
  };

  if (view.kind === "preview") {
    const { input } = view;
    return (
      <SourcePreview key={`${input.id}:${view.path}`} instance={name} traces={traces} input={input} path={view.path} provider={catalog.provider} running={running || busy}
        back={() => { setView({ kind: "list" }); reload(); }}
        captureNew={(path, to) => void startQueue([{ input: input.id, path }], to)}
        captureEdited={(path, revision, label, to) => void startEdited(input.id, path, revision, label, to)} />
    );
  }

  const empty = !!records && !records.length;
  // The rows in a preanalysis job: Select all leaves them out, and the bar does not discard them (G3).
  const inJob = new Set(shown.filter((record) => { const state = rowMap(record)?.state; return state === "waiting" || state === "running"; }).map(rowKey));
  const targets = selectAllPaths(shown, inJob);
  const paths = (rows: RecordItem[]) => rows.map(rowKey);
  // The groups of the shown rows: the days, in every filter. The selection is by row key.
  const shownGroups = listGroups(shown);
  // The strips in the order of the shown rows: the rows that Select all selects.
  const order = shownGroups.flatMap((group) => paths(group.rows)).filter((path) => targets.includes(path));
  const select = (path: string, shift: boolean) => { setChecked(stripPress(checked, order, path, lastStrip.current, shift).checked); lastStrip.current = path; };
  const press = (path: string, shift: boolean) => {
    const next = stripPress(checked, order, path, lastStrip.current, shift);
    setChecked(next.checked); lastStrip.current = path; pressing.current = true;
    drag.current = { from: path, on: next.on, base: next.checked };
  };
  const pass = (path: string) => { const now = drag.current; if (now) setChecked(dragTo(now.base, order, now.from, path, now.on)); };
  // One preanalysis job at a time. A capture does not wait for a preanalysis.
  const bar = chosen.length > 0 && !running ? (
    <SelectionBar filter={filter} count={chosen.length} unreadable={chosen.filter((record) => record.error).length} active={chosen.filter((record) => !record.error && record.state === "open").length}
      replay={replayLine(catalog.provider)} busy={busy} mapping={mapping}
      discard={() => void markMany(paths(chosen.filter((record) => !inJob.has(rowKey(record)))), true)}
      restore={() => void markMany(paths(chosen), false)}
      remove={() => void deleteMany(paths(chosen.filter((record) => !inJob.has(rowKey(record)))))}
      map={() => void startMap(readableKeys(chosen))} capture={(to) => void startQueue(itemsOf(capturableKeys(chosen)), to)} />
  ) : undefined;
  return (
    <>
      {problem && <p role="alert" className="mt-2 break-words text-[13px] text-bad">{problem}</p>}
      <GuidedQueuePanel queue={guided} />
      {listError && records && <p role="alert" className="mt-2 text-[13px] text-bad">{listError}</p>}
      {run && <RunLine run={run} job={job} poll={poll} records={records ?? []} traces={traces} close={closeRun} stop={() => void stopRun()} />}
      {!!records && !empty && (
        <ListHead filter={filter} counts={{ new: groups.new.length, captured: groups.captured.length, discarded: groups.discarded.length }}
          setFilter={(value) => { setFilter(value); setChecked([]); }} bar={bar}
          lead={shown.length > 0 && <SelectAll total={targets.length} selected={targets.filter((path) => checked.includes(path)).length} quiet={!!bar} disabled={running || busy}
          toggle={() => setChecked((current) => selectAllNext(current, targets))} />} />
      )}
      <div aria-busy={loading} data-records-list>
        {!records ? <p className="mt-8 text-faint" role="status">{listError ? <span className="text-bad">{listError}</span> : "Reading the records"}</p>
          : empty ? <EmptyRecords />
          : (
            <RowList>
              {!shown.length && <p className="mt-8 text-faint" data-empty>{filter === "new" ? "Nothing to capture. New sessions arrive on their own every 30 s." : filter === "captured" ? "No captured session yet." : "Nothing discarded."}</p>}
              {shownGroups.map((group) => (
                <DayGroup key={group.key} label={group.label} count={group.rows.length}>
                  {group.rows.map((record) => { const adapter = instance.inputs.find((item) => item.id === record.input)?.adapter; return (
                    <RecordRow key={rowKey(record)} record={record} disabled={running || busy} map={rowMap(record)}
                      adapter={adapter} {...rowLabels(instance, record, catalog.home)}
                      lastCapture={record.previous ? routeHash({ screen: "capture", instance: traces, dir: record.previous.dir, step: null, piece: null }) : undefined}
                      checked={checked.includes(rowKey(record))} select={(shift) => select(rowKey(record), shift)} press={(shift) => press(rowKey(record), shift)} pass={() => pass(rowKey(record))}
                      open={record.error ? undefined : () => { if (!pressing.current) openPreview(record.input, record.path); }}
                      capture={(to) => void startQueue([{ input: record.input, path: record.path }], to)}
                      menu={<RecordMenu record={record} disabled={busy || inJob.has(rowKey(record))} mark={(discard) => void mark(record, discard)} remove={() => void deleteMany([rowKey(record)])} openCapture={() => openCapture(traces, record.previous!.dir)}
                        close={closable(record, adapter) ? () => void closeRow(record) : undefined} />} />
                  ); })}
                </DayGroup>
              ))}
            </RowList>
          )}
      </div>
    </>
  );
}


// The bar of Sessions under the top bar: Select all and the selection bar on the left, the filter on the right. It stays
// on top while the list scrolls (plans/instance-page-2.md, D17, G8). The filter is To capture, Captured, or Discarded (D16).
export function ListHead({ lead, filter, counts, setFilter, bar }: {
  lead?: ReactNode; filter: string; counts?: Record<FilterValue, number>; setFilter: (value: FilterValue) => void; bar?: ReactNode;
}) {
  return (
    <div className="sticky top-14 z-30 mt-7 flex min-h-[52px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-background py-2.5" data-records-actions>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2">
        {lead}
        {bar}
      </div>
      <span className="flex-1" />
      {counts && <Filter value={filterOf(filter)} onChange={(value) => setFilter(filterOf(value))} options={[
        { value: "new", label: "To capture", count: counts.new },
        { value: "captured", label: "Captured", count: counts.captured },
        { value: "discarded", label: "Discarded", count: counts.discarded },
      ]} />}
    </div>
  );
}

// The selection bar: "N selected", then Discard, Preanalyse, and Capture, with Capture primary. In the Discarded filter
// it has Restore only (D17, D19). Discard and Restore are free: they change only the discard marks.
// unreadable: the selected rows with a read error. The bar says "N selected, M can only be discarded." Discard acts on
// every selected row. Preanalyse acts on the rows that read, and is off when no selected row reads (backlog item 43, C3).
// active: the selected rows that read and are still open. Capture acts on the rows that read and are not open, and is
// off when no selected row is one of them.
// The click of Preanalyse is the yes for its calls, with no confirm dialog.
// Capture is the full capture. Its chevron runs the full capture or the capture that stops after the extraction (D23).
// Delete sits next to Discard, and next to Restore in the Discarded filter. It asks once before it acts (D27).
export function SelectionBar({ filter, count, unreadable = 0, active = 0, replay, busy, mapping, discard, restore, remove, map, capture }: {
  filter: string; count: number; unreadable?: number; active?: number; replay: string; busy: boolean; mapping: boolean;
  discard: () => void; restore: () => void; remove: () => void; map: () => void; capture: (to?: CaptureStop) => void;
}) {
  const deleteButton = <Button variant="outline" size="sm" className="px-3" disabled={busy} onClick={remove} data-delete-selected>Delete</Button>;
  const discarded = filterOf(filter) === "discarded";
  const none = unreadable >= count;
  const noCapture = unreadable + active >= count;
  return (
    <div className="flex flex-wrap items-center gap-2" data-capture-bar={filterOf(filter)}>
      <span className="mr-1.5 text-[13px] text-muted-foreground tabular-nums" data-selected-count>{!discarded && unreadable > 0 ? `${count} selected, ${unreadable} can only be discarded.` : `${count} selected`}</span>
      {discarded ? <><Button variant="outline" size="sm" className="px-3" disabled={busy} onClick={restore} data-restore-selected>Restore</Button>{deleteButton}</> : (
        <>
          {replay && <span className="mr-1 text-[13px] text-faint" data-replay>{replay}</span>}
          <Button variant="outline" size="sm" className="px-3" disabled={busy} onClick={discard} data-discard-selected>Discard</Button>
          {deleteButton}
          <Button variant="outline" size="sm" className="px-3" disabled={busy || mapping || none} aria-busy={mapping} onClick={map} data-preanalyse-selected>Preanalyse</Button>
          <span className="flex">
            <Button size="sm" className="rounded-r-none px-3" disabled={busy || noCapture} onClick={() => capture()} data-capture-selected>{busy ? "Starting" : "Capture"}</Button>
            <CaptureChoice size="sm" disabled={busy || noCapture} pick={capture} />
          </span>
        </>
      )}
    </div>
  );
}

// The two captures of the chevron next to a Capture button (plans/sessions-any-rows.md, D23). The full capture is the
// default; the other stops after the extraction, as capture --to extract does.
export const CAPTURE_CHOICES: Array<{ to?: CaptureStop; label: string }> = [{ label: "Full capture" }, { to: "extract", label: "Stop after extraction" }];
// The chevron of a Capture button. pick gets the stop of the entry: none for the full capture. Size xs is the outline
// chevron of the Capture of a row (plans/sessions-any-rows.md, D30).
export function CaptureChoice({ disabled, pick, size }: { disabled: boolean; pick: (to?: CaptureStop) => void; size?: "sm" | "xs" }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button size={size} variant={size === "xs" ? "outline" : undefined} aria-label="Capture options" data-capture-choice
          className={size === "xs" ? "-ml-px rounded-[7px] rounded-l-none px-1 hover:bg-muted" : cn("rounded-l-none border-l border-background/25", size === "sm" ? "px-1.5" : "px-2")}>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[200px]">
        {CAPTURE_CHOICES.map((choice) => (
          <DropdownMenuItem key={choice.label} onSelect={() => pick(choice.to)} data-capture-pick={choice.to ?? "full"}>{choice.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// The checkbox of the list: 18 px, a check mark when on, a line in the mixed state. It is a native input, so the
// keyboard, the label, and the disabled state work as for any checkbox.
function Box({ className, ...props }: ComponentProps<"input">) {
  return (
    <span className={cn("relative inline-flex size-[18px] shrink-0", className)}>
      <input type="checkbox" className="peer size-[18px] cursor-pointer appearance-none rounded-[5px] border border-input bg-transparent transition-colors checked:border-foreground checked:bg-foreground indeterminate:border-foreground indeterminate:bg-foreground disabled:cursor-default disabled:opacity-50" {...props} />
      <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute inset-0 m-auto hidden size-3 text-popover peer-checked:block" />
      <Minus aria-hidden strokeWidth={3} className="pointer-events-none absolute inset-0 m-auto hidden size-3 text-popover peer-indeterminate:block" />
    </span>
  );
}

// "Select all N" on the left of the bar: every row of the shown filter that can be selected (D18). It shows the mixed
// state when some rows are selected. With every row selected, a click clears the selection.
// quiet: the selection bar follows with "N selected", so the words of Select all are for screen readers only.
export function SelectAll({ total, selected, disabled, toggle, quiet }: { total: number; selected: number; disabled: boolean; toggle: () => void; quiet?: boolean }) {
  const all = total > 0 && selected >= total;
  const mixed = selected > 0 && !all;
  return (
    <label className={cn("flex items-center gap-3.5 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums", !disabled && total > 0 && "cursor-pointer hover:text-foreground")} data-select-all-row>
      <Box disabled={disabled || !total} ref={(element) => { if (element) element.indeterminate = mixed; }} checked={all} aria-checked={mixed ? "mixed" : undefined}
        onChange={toggle} data-select-all={all ? "all" : mixed ? "mixed" : "none"} />
      {quiet ? <span className="sr-only">Select all {total}</span> : <>Select all {total}</>}
    </label>
  );
}

// The rows of the list, in their groups. The arrow keys move between the rows.
function RowList({ children }: { children: ReactNode }) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-record-row]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };
  return <div onKeyDown={move}>{children}</div>;
}

// A group of rows: its day, or the queue, with the count of its rows after it.
function DayGroup({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return (
    <section className="mt-8" data-row-group={label}>
      <h2 className="mb-1.5 text-[13px] font-medium text-faint">{label} <span className="tabular-nums">{count}</span></h2>
      {children}
    </section>
  );
}

type Tone = "ok" | "bad" | "warn" | "new" | "faint";
const TONE: Record<Tone, string> = { ok: "bg-ok", bad: "bg-bad", warn: "bg-warn", new: "bg-new", faint: "bg-faint" };
const TONE_TEXT: Record<Tone, string> = { ok: "text-ok", bad: "text-bad", warn: "text-warn", new: "text-new", faint: "text-muted-foreground" };
export const StateDot = ({ tone, label }: { tone: Tone; label?: string }) => (
  <span aria-label={label} aria-hidden={label ? undefined : true} className={cn("inline-block size-[7px] shrink-0 justify-self-center rounded-full", TONE[tone])} />
);

// The preanalysis of a row: waiting or running in the preanalysis job, failed (a refusal, a model runner error, or an
// answer that is not JSON), pending (it started and did not end), ready (done; the saved one says older when an input
// changed after it), or none.
export type RowMap = { state: "waiting" } | { state: "running"; seconds: number } | { state: "failed"; error: string }
  | { state: "pending" } | { state: "ready"; map: RecordMap } | { state: "none" };
// The row state of a saved preanalysis, with no job. An older one shows as it is, with no word for it (the maintainer, 2026-11-08).
export function mapView(map: RecordMap | undefined): RowMap {
  if (!map) return { state: "none" };
  if ((map.current === "ready" || map.current === "older") && map.answer) return { state: "ready", map };
  if (map.current === "failed") return { state: "failed", error: map.error ?? "The preanalysis failed." };
  return { state: "pending" };
}

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

// The texts of the items of one list of a preanalysis, one per line: all that the popover of Research or Changes
// holds. No kind, no status, no entry, no header (the maintainer, 2026-10-31: "it has to be JUST what changed ... no small
// detail helpers, minimalistic").
export function PreanalysisItems({ items }: { items: Array<{ text: string }> }) {
  return (
    <ul className="space-y-2 text-[13.5px] leading-[1.5] text-foreground" data-preanalysis-items>
      {items.map((item, index) => <li key={index} className="break-words">{item.text}</li>)}
    </ul>
  );
}

const LABEL = "text-[13px] text-muted-foreground";
// The line of one list of a preanalysis: its label, the text of its first item on one line, and "and N more" when the
// list has more items. The whole line is the button of a popover under it, with the texts of every item. Esc and a
// click outside close it. The popover covers what is under the line, so nothing in the row grows. Its clicks stay in
// it and do not open Details.
function ListLine({ label, items, kind }: { label: string; items: Array<{ text: string }>; kind: "research" | "changes" }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="group/line col-span-2 grid cursor-pointer grid-cols-subgrid items-baseline rounded-[4px] text-left" onClick={stop} data-preanalysis-line={kind}>
          <span className={LABEL}>{label}</span>
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="min-w-0 truncate text-foreground decoration-wire underline-offset-[3px] group-hover/line:underline group-data-[state=open]/line:underline">{items[0]!.text}</span>
            {items.length > 1 && <span className="shrink-0 text-faint">{`and ${items.length - 1} more`}</span>}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="bottom" className="w-[min(560px,var(--radix-popover-trigger-width))] px-4 py-3" onClick={stop} data-preanalysis-popover={kind}>
        <PreanalysisItems items={items} />
      </PopoverContent>
    </Popover>
  );
}

// A ready preanalysis under the title of a row (the maintainer's layout, "Preanalyse row, 2026-10-31"): what happened,
// in full and always, then the lines Research, Changes, and Topic, with the labels in one column. A list with no item
// has no line. There is no Status line and no end state. The word older
// ends the Topic line when an input changed after the preanalysis, with what changed on hover. The kinds, the
// statuses, the cited entries, the notes, and the work signals stay in the saved files: the row does not show them.
// open: the title of the word open, for a session that is still open. The row then has no entries count line, so the
// word ends the Topic line. With no topic, the line has no label and holds only these words.
export function Preanalysis({ map, open }: { map: RecordMap; open?: string }) {
  const answer = map.answer!;
  const listed = (items: Array<{ text: string }>) => items.filter((item) => item.text.trim());
  const research = listed(answer.research);
  const changes = listed(answer.changes);
  return (
    <>
      {answer.whatHappened && <p className="mt-1 text-[14px] leading-[1.45] break-words text-foreground" data-preanalysis-what>{answer.whatHappened}</p>}
      <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-1 text-[13.5px] leading-[1.4]" data-preanalysis-lines>
        {research.length > 0 && <ListLine label="Research:" items={research} kind="research" />}
        {changes.length > 0 && <ListLine label="Changes:" items={changes} kind="changes" />}
        {(answer.topic || open) && <>
          <span className={LABEL}>{answer.topic && "Topic:"}</span>
          <span className="flex min-w-0 items-baseline">
            {answer.topic && <span className="min-w-0 truncate text-foreground" data-preanalysis-topic>{answer.topic}</span>}
            {open && <OpenWord title={open} />}
          </span>
        </>}
      </div>
    </>
  );
}

// The parts of a conversation, after its entries count: one
// conversation is one row, and each capture that took messages is one part. The line names the last part, "part 2:
// automatic, the conversation ended", and the title lists every part with its time and result. A failed automatic
// capture shows its message in place of it, until the next ready mark tries again. A mark that waits says so.
export function partsLine(record: RecordItem): { text: string; title?: string; bad?: boolean } | null {
  if (record.automatic) return { text: `automatic capture failed: ${record.automatic.error}`, title: `${record.automatic.words}, ${new Date(record.automatic.at).toLocaleString()}: ${record.automatic.error}`, bad: true };
  const parts = record.captures ?? [];
  const last = parts.at(-1);
  const waiting = record.waiting ? "automatic capture waits" : "";
  if (!last || (parts.length === 1 && !last.automatic)) return waiting ? { text: waiting } : null;
  const title = parts.map((part, index) => `Part ${index + 1}, ${new Date(part.time).toLocaleString()}: ${part.automatic ?? "by hand"}, ${part.result}`).join("\n");
  return { text: [`part ${parts.length}: ${last.automatic ?? "by hand"}`, waiting].filter(Boolean).join(", "), title };
}
function PartsLine({ record }: { record: RecordItem }) {
  const line = partsLine(record);
  if (!line) return null;
  return <span className={line.bad ? "text-bad" : undefined} title={line.title} data-row-parts={line.bad ? "failed" : "parts"}> · {line.text}</span>;
}

// The small faint word open of a session that is still open, with when its capture opens on hover.
const OpenWord = ({ title }: { title: string }) => <span className="ml-2 text-[12px] text-faint" title={title} data-row-open>open</span>;

// One record (templates/sessions/Sessions.dc.html, "Two lines, actions on hover"): the select strip, the dot, the title,
// then on the right the job state of a preanalysis, Capture and the menu, the status word, and the day and time. The
// dot is new for a proposal to review, and bad for a session that does not read or a proposal that did not end.
// Under the title: a ready preanalysis (Preanalysis), else the entries count line. The preanalysis takes the width of
// the title and of the right side together, so its lines are long. A failed preanalysis adds one short red line.
// A click on the row, or Enter on the focused row, opens Details (plans/sessions-any-rows.md, D29). The click of the
// strip, of Capture, of the menu, and of the lines Research and Changes and their popovers stays in its control (D34).
// The strip is the left edge of the row, its full height and 48 px wide, with the role and the label of a checkbox
// (D31). It shows on hover and on focus of the row, and filled when the row is selected. A press on it selects or clears
// the row (select, with Shift for the range of D33), and starts a drag over the other strips (press, then pass, D32).
// Space on the focused strip calls select.
// Capture is the queue capture of this row, with the chevron of the bar (D30). It and the menu show when the row is
// hovered, focused, or a menu of the row is open. A row that cannot be captured (a read error, a discarded row, a row in
// a preanalysis job, a session that is still open) has no Capture. A preanalysis that runs turns off the strip and
// Details of its row, and the call site turns off its menu. Discard is in the menu.
// A session that is still open has the small faint word open after its entries count, or at the end of the Topic line
// of its preanalysis, with when its capture opens on hover. adapter: the reader of the row, for those words.
// where: the folder or location of the record, as a muted data word, when the instance has two or more inputs.
// lastCapture: the link to the last capture, for the note of a failed or stopped capture.
export function RecordRow({ record, checked, select, press, pass, disabled, open, menu, map, capture, adapter, where, lastCapture }: {
  record: RecordItem; checked: boolean; select: (shift: boolean) => void; press?: (shift: boolean) => void; pass?: () => void;
  disabled: boolean; open?: () => void; menu: ReactNode; map?: RowMap; capture: (to?: CaptureStop) => void; adapter?: string; where?: string; lastCapture?: string;
}) {
  const inJob = map?.state === "waiting" || map?.state === "running";
  const stopped = stoppedByUser(record);
  const result = rowResult(record);
  const tone: Tone | null = result.tone === "bad" ? "bad" : record.addition?.status === "proposed" ? "new" : null;
  const live = canSelect(record) && !disabled && !inJob;
  const show = open && !inJob ? open : undefined;
  const canCapture = capturable(record) && !inJob;
  const active = record.state === "open" ? openTitle(adapter) : undefined;
  const ready = map?.state === "ready" ? map.map : undefined;
  const failed = map?.state === "failed" ? map.error : map?.state === "pending" ? "it did not end." : undefined;
  return (
    <div tabIndex={0} onClick={show} data-record-row={record.status} data-row-key={rowKey(record)} data-preanalysis={map?.state ?? "none"}
      onKeyDown={show ? (event) => { if (event.target === event.currentTarget && event.key === "Enter") { event.preventDefault(); show(); } } : undefined}
      className={cn("group relative -mx-3 grid grid-cols-[7px_minmax(0,1fr)_auto] items-start gap-x-3.5 rounded-[10px] border-t border-line py-3.5 pr-3 pl-12 transition-colors duration-150 hover:bg-card",
        show && "cursor-pointer", checked && "bg-muted hover:bg-muted")}>
      {canSelect(record) && (
        <span role="checkbox" aria-checked={checked} aria-label={`Select ${record.name}`} aria-disabled={live ? undefined : true} tabIndex={live ? 0 : -1}
          className={cn("absolute inset-y-0 left-0 flex w-12 touch-none items-center justify-center rounded-l-[10px] outline-none transition-colors duration-150 select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            checked ? "bg-foreground" : "group-hover:bg-line-strong group-focus-within:bg-line-strong", live ? cn("cursor-pointer", checked ? "hover:bg-foreground/85" : "hover:bg-input") : "cursor-default")}
          onClick={stop}
          onPointerDown={live ? (event) => {
            if (event.button !== 0) return;
            // No text selection while a drag runs, and no hold of the pointer by this strip, so the other strips get it.
            event.preventDefault();
            if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            (press ?? select)(event.shiftKey);
          } : undefined}
          onPointerEnter={live ? pass : undefined}
          onKeyDown={(event) => { event.stopPropagation(); if (live && event.key === " ") { event.preventDefault(); select(event.shiftKey); } }}
          data-select-strip={checked ? "on" : "off"}>
          {checked && <Check aria-hidden strokeWidth={3} className="size-3.5 text-popover" />}
        </span>
      )}
      <span className="flex pt-[7px]">{tone && <StateDot tone={tone} />}</span>
      <div className="min-w-0">
        {/* The title of the adapter, else the first line of entry 0, else the record name (plans/session-title.md, D2 and D13).
            The session ID, the folders, and the branches are in Details. */}
        <div className="truncate text-foreground" title={record.title ?? record.first ?? record.path} data-row-title>{record.title ?? record.first ?? record.name}</div>
        {!ready && (
          <div className="mt-[3px] truncate text-[13px] text-muted-foreground" data-row-summary>
            {record.error ? <span className="text-bad" title={record.error}>{record.error}</span>
              : <>{plural(record.parts ?? 0, "entry", "entries")}{active && <OpenWord title={active} />}
                {record.status === "failed" && record.previous && <span className={stopped ? undefined : "text-bad"} title={record.addition?.error ?? record.previous.error} data-last-capture={stopped ? "stopped" : "failed"}>
                  . Last capture {stopped ? "stopped" : "failed"}{lastCapture && <> (<a href={lastCapture} onClick={stop} className="underline underline-offset-2 hover:text-foreground">open it</a>)</>}</span>}
                <PartsLine record={record} /></>}
            {where && <span className="ml-2 font-mono text-[12px]" data-row-folder>{where}</span>}
          </div>
        )}
        {failed && <p className="mt-1 truncate text-[12px] text-bad/80" title={failed} data-preanalysis-failed>Preanalysis failed: {failed}</p>}
      </div>
      <div className="flex h-[22px] items-center gap-2">
        <span className="mr-3 flex items-center whitespace-nowrap empty:hidden" onClick={stop} onKeyDown={stop} data-preanalysis-job={map?.state}>
          {map?.state === "waiting" && <span className="text-[12px] text-faint">Waiting to preanalyse</span>}
          {map?.state === "running" && <span className="text-[12px] text-faint" aria-busy="true">{`Preanalysing, ${map.seconds} s`}</span>}
        </span>
        <span className="flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100"
          onClick={stop} onKeyDown={stop}>
          {canCapture && (
            <span className="flex" data-row-capture-group>
              <Button variant="outline" size="xs" className="rounded-[7px] rounded-r-none hover:bg-muted" disabled={disabled} onClick={() => capture()} data-row-capture>Capture</Button>
              <CaptureChoice size="xs" disabled={disabled} pick={capture} />
            </span>
          )}
          {menu}
        </span>
        <span className={cn("min-w-16 text-right text-[13px] whitespace-nowrap", result.tone ? TONE_TEXT[result.tone] : "text-muted-foreground")} data-row-status>{result.word}</span>
        <span className="min-w-[100px] text-right text-[13px] text-faint tabular-nums" title={times(record)}>{rowWhen(record)}</span>
      </div>
      {ready && <div className="col-span-2 col-start-2 min-w-0" data-preanalysis-block><Preanalysis map={ready} open={active} /></div>}
    </div>
  );
}

// The menu of a row: Close session for an open claude-code/2 session (closable), Discard or Restore, Delete (D27), and
// the failed capture.
export function RecordMenu({ record, disabled, mark, remove, openCapture: open, close }: { record: RecordItem; disabled: boolean; mark: (discard: boolean) => void; remove: () => void; openCapture: () => void; close?: () => void }) {
  const items: ReactNode[] = [];
  if (close) items.push(<DropdownMenuItem key="close" disabled={disabled} onSelect={close} data-close-session>Close session</DropdownMenuItem>);
  if (record.status === "discarded") items.push(<DropdownMenuItem key="restore" disabled={disabled} onSelect={() => mark(false)} data-restore>Restore</DropdownMenuItem>);
  else items.push(<DropdownMenuItem key="discard" disabled={disabled} onSelect={() => mark(true)} data-discard>Discard</DropdownMenuItem>);
  items.push(<DropdownMenuItem key="delete" disabled={disabled} onSelect={remove} data-delete>Delete</DropdownMenuItem>);
  // The last capture of the row: the proposal, the failed capture, or the stopped one.
  if (record.previous) items.push(<DropdownMenuItem key="open" onSelect={open} data-open-capture>{record.status === "captured" ? "Open the capture" : stoppedByUser(record) ? "Open the stopped capture" : "Open the failed capture"}</DropdownMenuItem>);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-6 rounded-[7px] hover:bg-muted" aria-label={`More for ${record.name}`} data-row-menu><Ellipsis aria-hidden /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[180px]">{items}</DropdownMenuContent>
    </DropdownMenu>
  );
}

// The capture that runs, as one quiet row (D35), then its end, until Close. The name is the title of the session, else
// its ID: no capture folder name, and no session ID when a title exists.
export function RunLine({ run, job, poll, records, traces, close, stop }: {
  run: Run; job: Job | null; poll: { state: InstanceState; at: number } | null; records: RecordItem[]; traces: string; close: () => void; stop: () => void;
}) {
  const ended = !!job && job.state !== "running";
  const items = job?.queue ?? [];
  if (!ended) {
    const current = items.find((item) => item.state === "running");
    const record = current && records.find((item) => item.input === current.input && item.path === current.path);
    const dir = poll?.state.state === "running" ? poll.state.dir : null;
    return (
      <RunningRow name={run.kind === "single" ? run.name : record?.title ?? current?.name ?? ""} step={poll ? runningStep(poll.state) : "Starting"}
        time={poll ? runningTime(poll.state, poll.at) : ""} more={items.filter((item) => item.state === "waiting").length}
        open={dir ? () => openCapture(traces, dir) : undefined} stop={stop} storing={!!job?.storing} stopping={!!job?.stopping} />
    );
  }
  if (run.kind === "single") {
    const dir = job.result?.dir;
    const words = job.state === "done" ? `Captured ${run.name}.` : job.state === "stopped" ? `Stopped ${run.name}.` : job.result?.error ?? "The capture failed.";
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground" role="status" aria-live="polite" data-run={job.state}>
        <p className={cn("flex min-w-0 items-center gap-2 break-words", job.state === "failed" && "text-bad")}><span className="min-w-0">{words}</span></p>
        {dir && <Button variant="ghost" size="xs" onClick={() => openCapture(traces, dir)}>{job.state === "done" ? "Open capture" : job.state === "stopped" ? "Open the stopped capture" : "Open the failed capture"}</Button>}
        <Button variant="ghost" size="xs" onClick={close}>Close</Button>
      </div>
    );
  }
  return null;
}

// The running row of Sessions (D35): the state dot, the name, the step and the time, then Open and Stop. Under it,
// "Queue: N more" when more records wait. Open goes to the capture page of the running capture folder (D36): it is off
// until the folder opens. Stop is off while the proposal is made, and it then says so (D38).
export function RunningRow({ name, step, time, more, open, stop, storing, stopping }: {
  name: string; step: string; time: string; more: number; open?: () => void; stop: () => void; storing: boolean; stopping: boolean;
}) {
  return (
    <div className="mt-2 text-[13px]" role="status" aria-live="polite" data-run="running">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1">
        <StateDot tone="warn" />
        <span className="min-w-0 flex-1 truncate text-foreground" data-running-name>{name}</span>
        <span className="text-muted-foreground tabular-nums" data-running-step>{time ? `${step} · ${time}` : step}</span>
        <span className="flex items-center gap-1">
          <Button variant="ghost" size="xs" disabled={!open} onClick={open} data-running-open>Open</Button>
          <StopButton storing={storing} stopping={stopping} stop={stop} />
        </span>
      </div>
      {more > 0 && <p className="mt-0.5 pl-[21px] text-muted-foreground" data-running-queue>Queue: {more} more</p>}
    </div>
  );
}

// Stop of the capture that runs, on the running row and on the capture page (D37, D38).
export function StopButton({ storing, stopping, stop, size = "xs" }: { storing: boolean; stopping: boolean; stop: () => void; size?: "xs" | "default" }) {
  return (
    <Button variant="ghost" size={size} disabled={storing || stopping} onClick={stop} data-stop={storing ? "writing" : stopping ? "stopping" : "ready"}>
      {storing ? "Making the proposal" : stopping ? "Stopping" : "Stop"}
    </Button>
  );
}
