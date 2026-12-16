// The kit of the project screen: the small parts that every view of viewer/src/screen/ uses, so the views look and act
// the same. The look is screen.css (classes with a ps- start). The data and the place come from useScreen() of index.tsx.
//
// Parts
//   Icon             one line icon of the prototype set: <Icon name="problems" />. Names: ICON_NAMES.
//   CardList         the box with depth that holds rows: <CardList>{rows}</CardList>.
//   Row              one row that opens in place: title, meta line, side text, and the detail as children.
//                    It is OpenRow + Detail in a row block. Use it for intents, problems, tests, versions.
//   OpenRow, Detail  the two halves of Row, for a row with another shape. Detail animates its height (240 ms grid).
//   useOpenRow       the row that is open in a list: starts from the address (place.open) and toggles on click.
//   Btn              the main button (blue), or ghost. With href it is a link.
//   TextBtn          a quiet button or link with an underline ("Dismiss", "Try it in a new version").
//   Act, ActEnd      the line of a button, its cost, and the quiet buttons at its end.
//   Cost             the cost line beside a button: what runs, the model calls, what happens after.
//   Diff             a unified diff (fix.diff) or a list of lines, with the file as head.
//   Panel            a raised box that opens over a list (Add a test, Suggest tests).
//   Confirm          the blue box that asks before a write ("This writes N files ...").
//   UndoBar, Notice  the bar with Undo after a remove, and the green line after a write.
//   Working          a waiting line that pulses while a job runs.
//   FileLink         a path in mono: a link to the lane map when the map has the file.
//   Quotes           dated lines; a line with a session opens that session at its message.
//   Links, Sub       the line of small links, and the small head inside an opened row.
//   ResultWord       Passed or Missed with its icon, or "Not run yet".
//   StatusWord       the status of a test result with its icon: "Not in the context", "Found in another file", "Found".
//                    statusLook(result) gives its tone, icon and word, for a part with another shape.
//   PlusMinus        "+12 -3" in green and red.
//   WithCode         a sentence with each path in it set in mono.
//   Compact          one row of a fold: title, where, text, and a quiet action ("Put back").
// Formats
//   fmtTok(3200) "3.2k", fmtTokFine(133602) "133.6k", fmtTime(75) "1 min 15 s", plural(3, "file") "3 files", day(iso) "4 Dec", hm(iso) "12:37",
//   shortPath("a/b/c.md") "c.md", groupTitle(group, name).
// Actions
//   CheckStatus      the automatic check status, its switch, and the confirmed manual actions.
//   TraceLink        "See the trace": opens the page of one recorded run (agent-trace) in a new tab.
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useScreen } from "./index.tsx";
import type { Moment, ScreenData, TestResult, TestStatus } from "./types.ts";

// ---------- formats ----------

export const fmtTok = (n: number) => n < 1000 ? String(n) : (n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, "") + "k";
// 133602 gives "133.6k": one decimal, so two runs of the same size can be told apart (the tests, the page of a test).
export const fmtTokFine = (n: number) => n < 1000 ? String(n) : `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
export const fmtTime = (s: number) => s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The day and the time in the local time of the browser. An empty text for no date.
export const day = (iso: string | null | undefined) => { const d = iso ? new Date(iso) : null; return d && !isNaN(+d) ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : ""; };
export const hm = (iso: string | null | undefined) => { const d = iso ? new Date(iso) : null; return d && !isNaN(+d) ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : ""; };
export const shortPath = (path: string) => path.split("/").pop() ?? path;
// The word for the files that the agent reads: "handbook" when the project has a handbook of gcontext, else "project".
// Every sentence of the screen says "the handbook" or "the project" with it (handbook/viewer/pages/dashboard.md).
export const placeName = (data: Pick<ScreenData, "handbook">) => data.handbook ? "handbook" : "project";
// The title of a group of intents.
export const groupTitle = (group: "knowledge" | "know-how", name: string) => group === "knowledge" ? `What ${name} is` : "How to work on it";
// "claude-sonnet-5-5" gives "Sonnet".
export const modelName = (model: string | null) => {
  const family = model?.match(/opus|sonnet|haiku|fable/i)?.[0];
  return family ? family[0]!.toUpperCase() + family.slice(1).toLowerCase() : model;
};

// ---------- icons ----------

const ICONS = {
  intents: <path d="M9 18h6M10 22h4M8.2 14.5A7 7 0 1 1 15.8 14.5C14.7 15.3 14.2 16.3 14 18h-4c-.2-1.7-.7-2.7-1.8-3.5Z" />,
  problems: <path d="M10.3 2.8 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 2.8a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01" />,
  tests: <path d="M9 11 11 13 15 9M9 17h6M7 3h10v3H7zM5 5h14v16H5z" />,
  versions: <><circle cx="6" cy="5" r="2.2" /><circle cx="6" cy="19" r="2.2" /><circle cx="18" cy="8" r="2.2" /><path d="M6 7.2v9.6M18 10.2c0 4-4 5-11 7" /></>,
  map: <path d="M6 3v12M18 9v12M6 8h6a6 6 0 0 1 6 6M3 3h6v5H3zM15 16h6v5h-6z" />,
  sessions: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
  chev: <path d="m9 18 6-6-6-6" />,
  // The way back to the page above, as page-kit draws it: a left arrow.
  back: <path d="M19 12H5M11 18l-6-6 6-6" />,
  check: <path d="m5 12 4 4L19 6" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  ban: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  split: <path d="M6 3v5c0 3 2 4 5 4h7M18 8l4 4-4 4M6 21v-5c0-2 1-3 3-4" />,
  "file-plus": <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M12 12v6M9 15h6" />,
  layers: <path d="m12 2 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 17l9 5 9-5" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  file: <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6" />,
  // The Problems view (problems-v1 prototype): You explained, and a fix sent as a proposal.
  say: <path d="M5 6.5h14v9H10l-4 3.5v-3.5H5z" />,
  sent: <path d="M20.5 3.5 10 14M20.5 3.5l-6.5 17-4-6.5-6.5-4z" />,
} as const;
export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];
export const Icon = ({ name, className }: { name: IconName; className?: string }) =>
  <svg className={`ps-icon${className ? ` ${className}` : ""}`} viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;

// ---------- rows that open in place ----------

export const CardList = ({ children, className }: { children: ReactNode; className?: string }) =>
  <div className={`ps-card-list${className ? ` ${className}` : ""}`}>{children}</div>;

// The row that is open in a list. It starts from the address (place.open, also after a click on a link to it) and a
// click toggles it. The open row is scrolled into view by the shell.
export function useOpenRow(): [string | null, (id: string) => void] {
  const { place, replace } = useScreen();
  const [open, setOpen] = useState<string | null>(place.open ?? null);
  useEffect(() => { if (place.open) setOpen(place.open); }, [place.open]);
  const toggle = (id: string) => {
    setOpen((now) => now === id ? null : id);
    // The address no longer names the row, so Back does not open it again and a reload shows the list.
    if (place.open) replace({ ...place, open: undefined });
  };
  return [open, toggle];
}

// id: the id of the item, set as data-open-id so the shell can bring an opened row into view.
export function OpenRow({ id, open, onToggle, title, meta, side, className, controls }: {
  id: string; open: boolean; onToggle: () => void; title: ReactNode; meta?: ReactNode; side?: ReactNode; className?: string; controls?: string;
}) {
  return <button type="button" className={`ps-open-row${className ? ` ${className}` : ""}`} aria-expanded={open} aria-controls={controls} onClick={onToggle} data-open-id={id}>
    <span className="ps-row-main"><span className="ps-row-title">{title}</span>{meta ? <span className="ps-row-meta">{meta}</span> : null}</span>
    {side ? <span className="ps-row-side">{side}</span> : null}
    <Icon name="chev" className="ps-chev" />
  </button>;
}

// The opened part under a row. It grows from 0 to its height (240 ms) and shrinks back before it leaves the page.
export function Detail({ open, children, id, className = "ps-detail" }: { open: boolean; children: ReactNode; id?: string; className?: string }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 260);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return <div className={`ps-detail-shell${shown ? " open" : ""}`} id={id}>
    <div className="ps-detail-clip"><div className={className}>{children}</div></div>
  </div>;
}

// A row and its opened part.
export function Row({ id, open, onToggle, title, meta, side, className, children }: {
  id: string; open: boolean; onToggle: () => void; title: ReactNode; meta?: ReactNode; side?: ReactNode; className?: string; children: ReactNode;
}) {
  const detail = `ps-d-${id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
  return <div className="ps-row-block">
    <OpenRow id={id} open={open} onToggle={onToggle} title={title} meta={meta} side={side} className={className} controls={detail} />
    <Detail open={open} id={detail}>{children}</Detail>
  </div>;
}

// ---------- actions ----------

type BtnProps = { children: ReactNode; onClick?: (event: MouseEvent<HTMLElement>) => void; href?: string; ghost?: boolean; disabled?: boolean; data?: Record<`data-${string}`, string> };
export function Btn({ children, onClick, href, ghost, disabled, data = {} }: BtnProps) {
  const className = `ps-btn${ghost ? " ghost" : ""}`;
  return href && !disabled
    ? <a className={className} href={href} onClick={onClick} {...data}>{children}</a>
    : <button type="button" className={className} onClick={onClick} disabled={disabled} {...data}>{children}</button>;
}
export function TextBtn({ children, onClick, href, tight, disabled, data = {} }: Omit<BtnProps, "ghost"> & { tight?: boolean }) {
  const className = `ps-text-btn${tight ? " tight" : ""}`;
  return href && !disabled ? <a className={className} href={href} onClick={onClick} {...data}>{children}</a>
    : <button type="button" className={className} onClick={onClick} disabled={disabled} {...data}>{children}</button>;
}
export const Act = ({ children }: { children: ReactNode }) => <div className="ps-act">{children}</div>;
export const ActEnd = ({ children }: { children: ReactNode }) => <span className="ps-act-end">{children}</span>;
export const Cost = ({ children }: { children: ReactNode }) => <span className="ps-cost">{children}</span>;
export const Working = ({ children }: { children: ReactNode }) => <p className="ps-now ps-working" role="status">{children}</p>;

// A unified diff: "-" lines are removed, "+" lines are added, the head lines of the diff are left out. Or lines.
export function Diff({ file, diff, lines }: { file?: string; diff?: string; lines?: Array<{ kind: "add" | "rm" | "ctx"; text: string }> }) {
  const rows = lines ?? (diff ?? "").split("\n").filter((line) => !/^(---|\+\+\+|@@|diff |index )/.test(line) && line !== "")
    .map((line) => ({ kind: line[0] === "+" ? "add" as const : line[0] === "-" ? "rm" as const : "ctx" as const, text: line }));
  return <div className="ps-diff">
    {file && <div className="ps-diff-head">{file}</div>}
    {rows.map((row, index) => <div key={index} className={`ps-diff-${row.kind}`}>{row.text}</div>)}
  </div>;
}

export const Panel = ({ title, children }: { title?: ReactNode; children: ReactNode }) =>
  <section className="ps-panel">{title && <h3 className="ps-panel-title">{title}</h3>}{children}</section>;
export const Confirm = ({ children, actions }: { children: ReactNode; actions: ReactNode }) =>
  <div className="ps-confirm" role="alertdialog"><div>{children}</div><div className="ps-act">{actions}</div></div>;
export const UndoBar = ({ children, onUndo }: { children: ReactNode; onUndo: () => void }) =>
  <div className="ps-undo-bar" role="status"><span>{children}</span><TextBtn tight onClick={onUndo}>Undo</TextBtn></div>;
export const Notice = ({ children }: { children: ReactNode }) => <p className="ps-undo-bar ps-notice" role="status">{children}</p>;

// Finished sessions that no check has read yet: the queue, the newest 10 sessions with no saved check
// (problems.unchecked), and the sessions newer than the last check. The counts can name the same session, so the largest
// one counts. Home and the check status say the same number.
export const uncheckedCount = (data: ScreenData) => Math.max(data.check.pending ?? 0, data.problems.unchecked ?? 0, data.score.recheck.sessions ?? 0);

export function CheckStatus() {
  const { data, act } = useScreen();
  const [asking, setAsking] = useState<"check" | "retry" | "older" | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = data.check;
  const [changingAuto, setChangingAuto] = useState(false);
  const toggleAuto = async () => {
    setChangingAuto(true);
    setError(null);
    try { await act("screen-auto", { on: !check.on }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setChangingAuto(false); }
  };
  const failedCount = check.failed?.count ?? 1;
  const send = async (kind: "check" | "retry" | "older") => {
    setSending(true);
    setError(null);
    try {
      if (kind === "older") await act("screen-read-older", { confirmed: true, expect: check.older.count });
      else await act("screen-check", { confirmed: true, ...(kind === "retry" && { retry: true, expect: failedCount }) });
      setAsking(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    setSending(false);
  };
  const model = modelName(check.last?.model ?? check.older.model ?? data.score.recheck.model ?? "sonnet");
  const retryModel = modelName(check.older.model ?? data.score.recheck.model ?? "sonnet");
  const retryCost = `About ${plural(failedCount * 3, "model call")} (${retryModel}).`;
  const running = check.running;
  const manualSessions = Math.max(data.score.recheck.sessions ?? 0, data.problems.unchecked ?? 0);
  const manualCost = manualSessions ? `About ${plural(manualSessions * 3, "model call")} (${model}).` : "It may make no model call.";
  const notChecked = uncheckedCount(data);
  // A session with one message has nothing to check: say so, so the Sessions count and the checked count agree.
  const short = data.sessions.list.filter((row) => row.messages < 2).length;
  // The way to check now: the filled button when sessions wait (or Retry after a failure), else a quiet link at the end
  // of the switch line, next to the thing it is about.
  const loudAct = !asking && !running && (!!check.failed || (check.canCheck !== false && notChecked > 0));
  const quietCheck = !asking && !running && !check.failed && check.canCheck !== false && notChecked <= 0;
  const lastCheck = check.last && <>Last check: {day(check.last.at)}, {hm(check.last.at)}, {check.last.sessions.length === 1 ? <>the session "{check.last.title}"</> : plural(check.last.sessions.length, "session")}. {plural(check.last.calls.total, "model call")} ({model}){check.last.calls.capture ? `: ${check.last.calls.capture} for the handbook, ${check.last.calls.check} for the check.` : "."}</>;
  const status = running ? <>
      <Working>{running.sessions?.length ? <>Checking the session "{running.sessions[0]}" now, {running.done} of {running.total}. The page updates by itself.</> : "Starting the check."}</Working>
      {running.traceRunId && <div className="ps-act"><TraceLink project={data.key} runId={running.traceRunId} label="Watch it live" data={{ "data-check-trace": running.traceRunId }} /></div>}
    </> : check.failed ? <p className="ps-check-error" role="alert">The check of the session "{check.failed.title}" failed{check.failed.at ? ` on ${day(check.failed.at)}, ${hm(check.failed.at)}` : ""}, after {plural(check.failed.tries, "try", "tries")}: {check.failed.sentence}</p>
    : check.waiting ? <p>{plural(check.waiting, "session")} {check.waiting === 1 ? "is" : "are"} still open.{check.on && <> {check.waiting === 1 ? "It is" : "They are"} checked when {check.waiting === 1 ? "it ends" : "they end"}, or after 30 minutes with no new message.</>}</p>
    : notChecked > 0 ? <p className="ps-check-headline" data-check-missing={notChecked}><b className="ps-check-missing">{plural(notChecked, "finished session")} {notChecked === 1 ? "is" : "are"} not checked yet.</b>{lastCheck && <> {lastCheck}</>}</p>
    : check.last ? <p className="ps-check-headline" data-check-missing="0"><b className="ps-check-ok">All sessions are checked.</b> {lastCheck}</p>
    : (data.problems.score?.sessions ?? 0) > 0 ? null : <p>No session was checked yet.{check.folderAvailable !== false && check.on && check.canCheck === false && !check.pending && !check.older.count && " Work with your agent in this project. Send at least two messages in the same session, then finish the session so gcontext can check it."}</p>;
  const confirmText = asking === "older"
    ? `Read ${plural(check.older.count, "older session")} now. About ${plural(check.older.calls, "model call")} (${model}).`
    : asking === "retry" ? `Retry ${plural(failedCount, "failed session")}. ${retryCost}`
    : `Check now reads the newest sessions and updates Problems. ${manualCost}`;
  return <section className="ps-check-status" data-check-status="">
    {check.folderAvailable === false && <p role="alert">The project folder is unavailable at <code>{data.root}</code>. Restore the folder at this path, then reload this page.</p>}
    {status}
    {!!check.pending && (running || check.failed || check.waiting > 0) && <p>{plural(check.pending, "finished session")} {check.pending === 1 ? "is" : "are"} waiting for a check.</p>}
    {short > 0 && !running && <p data-check-short={short}>{plural(short, "session")} {short === 1 ? "has" : "have"} only one message, so {short === 1 ? "it is" : "they are"} not checked.</p>}
    <p className="ps-check-switch">Check each session when it ends: <b>{check.on ? "on" : "off"}</b>. <TextBtn tight disabled={changingAuto} onClick={() => void toggleAuto()} data={{ "data-check-auto": check.on ? "off" : "on" }}>{check.on ? "Turn off" : "Turn on"}</TextBtn>
      {quietCheck && <span className="ps-check-now"><span className="ps-check-sep"> · </span><TextBtn tight onClick={() => setAsking("check")} data={{ "data-check": "" }}>Check now</TextBtn></span>}</p>
    {!check.on && <p>The check after each session is off for this project.</p>}
    {check.older.count > 0 && <div className="ps-check-older"><p>{plural(check.older.count, "older session")} were never read. About {plural(check.older.calls, "model call")} ({model}).</p>
      {!asking && <Btn onClick={() => setAsking("older")} data={{ "data-check-older": "" }}>Read them</Btn>}</div>}
    {loudAct && <Act>
      {check.failed ? <><Btn onClick={() => setAsking("retry")} data={{ "data-check-retry": "" }}>Retry</Btn><Cost>{retryCost}</Cost></>
        : <Btn onClick={() => setAsking("check")} data={{ "data-check": "" }}>Check now</Btn>}
    </Act>}
    {asking && <Confirm actions={<><Btn onClick={() => void send(asking)} disabled={sending} data={{ "data-check-go": asking }}>{sending ? "Starting" : asking === "older" ? "Read them" : asking === "retry" ? "Retry" : "Check now"}</Btn><Btn ghost disabled={sending} onClick={() => setAsking(null)}>Cancel</Btn></>}><p>{confirmText}</p></Confirm>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </section>;
}

// ---------- small parts ----------

// See the trace: a link that opens the page of agent-trace for one recorded run in a new tab, on one call when callId is
// given. The page shows no viewer inside itself. The viewer server serves the runs at /workspace/trace/<project key>.
export function TraceLink({ project, runId, callId, className = "ps-text-btn tight", label = "See the trace ↗", data }: { project: string; runId: string; callId?: string; className?: string; label?: string; data?: Record<string, string> }) {
  const href = `/workspace/trace/${encodeURIComponent(project)}/view/${encodeURIComponent(runId)}${callId ? `?call=${encodeURIComponent(callId)}` : ""}`;
  return <a className={className} href={href} target="_blank" rel="noopener" {...data}>{label}</a>;
}

// A path. A file of the map links to the lane map with the file marked.
export function FileLink({ path, label }: { path: string; label?: ReactNode }) {
  const { data, href } = useScreen();
  return data.map?.files.some((file) => file.path === path)
    ? <a className="ps-file" href={href({ tab: "lanes", mark: path })}>{label ?? path}</a>
    : <span className="ps-file">{label ?? path}</span>;
}

// One row of a fold: the title, then where and what is known. A part that is empty is left out.
export function Compact({ id, title, where, text, action }: { id: string; title: string; where: string; text: string; action?: ReactNode }) {
  const parts = [where, text].filter(Boolean);
  return <div className="ps-compact-row" data-open-id={id}>
    <span>{title}</span>
    {parts.length > 0 && <span className="ps-meta">{parts.map((part, index) => <span key={index}>{index ? " · " : ""}<WithCode text={part} /></span>)}</span>}
    {action}
  </div>;
}

// A sentence with each path in it in mono, such as the verdict of an intent.
export function WithCode({ text }: { text: string }) {
  const parts = text.split(/((?:~\/|\.?[\w-]+\/)*[\w.-]+\.(?:md|mdc|txt|json|ya?ml|toml|ts|tsx|js|mjs|py|sh))(?=$|[\s:,;)])/);
  return <>{parts.map((part, index) => index % 2 ? <code key={index}>{part}</code> : part)}</>;
}

export type QuoteLine = { at: string | null; quote?: string; text?: ReactNode; sessionId?: string | null; message?: number; href?: string };
// A moment of an intent as a line of Quotes.
export const momentLine = (moment: Moment, readText: (path: string, sessions: number) => ReactNode): QuoteLine =>
  moment.kind === "read"
    ? { at: moment.at, text: readText(moment.path ?? "", moment.sessions ?? 0) }
    : { at: moment.at, quote: moment.quote ?? "", sessionId: moment.sessionId, message: moment.message };

// Dated lines. A quote of a session opens the session at its message. A line with text and no session is plain.
export function Quotes({ items, onFollow }: { items: QuoteLine[]; onFollow?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const { sessionHref } = useScreen();
  return <ul className="ps-quotes">{items.map((item, index) => {
    const link = item.href ?? (item.sessionId ? sessionHref(item.sessionId, item.message) : undefined);
    const body = item.quote !== undefined ? <q>{item.quote}</q> : item.text;
    return <li key={index}>
      {link ? <a className="ps-date" href={link} onClick={onFollow} tabIndex={-1}>{day(item.at)}</a> : <span className="ps-date">{day(item.at)}</span>}
      {link ? <a href={link} onClick={onFollow} className={item.quote === undefined ? "ps-now" : undefined}>{body}</a> : <span className={item.quote === undefined ? "ps-now" : undefined}>{body}</span>}
    </li>;
  })}</ul>;
}

export const Links = ({ children }: { children: ReactNode }) => <span className="ps-links">{children}</span>;
// The head of a part inside an opened row: an h2 under the h1 of the tab (which only a screen reader sees), so no level is skipped.
export const Sub = ({ children }: { children: ReactNode }) => <h2 className="ps-sub">{children}</h2>;
export const ResultWord = ({ verdict }: { verdict: "found" | "missed" | "waiting" | null }) =>
  verdict === "found" ? <span className="ps-result ok"><Icon name="check" />Passed</span>
    : verdict === "missed" ? <span className="ps-result bad"><Icon name="x" />Missed</span>
    : <span className="ps-faint">{verdict === "waiting" ? "Waiting" : "Not run yet"}</span>;
// The status of a test result on the owner's screen. A result of an older server has no status: its verdict decides.
export type StatusLook = { tone: "ok" | "bad" | "warn" | "plain" | "none"; icon: IconName | null; word: string };
const STATUS_LOOK: Record<TestStatus, StatusLook> = {
  "found": { tone: "ok", icon: "check", word: "Found" },
  "found-elsewhere": { tone: "plain", icon: "copy", word: "Found in another file" },
  "found-now": { tone: "ok", icon: "check", word: "Found now" },
  "missed": { tone: "bad", icon: "x", word: "Missed" },
  "not-in-context": { tone: "bad", icon: "ban", word: "Not in the context" },
  "opposite": { tone: "bad", icon: "ban", word: "Says the opposite" },
  "needs-decision": { tone: "warn", icon: "problems", word: "Not sure" },
};
export function statusLook(result: TestResult | null): StatusLook {
  if (!result) return { tone: "none", icon: null, word: "Not run" };
  if (result.grade === "pass") return { tone:"ok", icon:"check", word:"Passed" };
  if (result.grade === "miss") return STATUS_LOOK.missed;
  if (result.grade === "decision") return { tone:"warn", icon:"problems", word:"Needs your decision" };
  if (result.grade === "unchecked") return { tone:"warn", icon:"clock", word:"Could not check" };
  if (result.fileCheck) return { tone:"plain", icon:null, word:"Checked by file" };
  if (result.status) return STATUS_LOOK[result.status];
  return result.verdict === "found" ? STATUS_LOOK.found : result.verdict === "missed" ? STATUS_LOOK.missed : { tone: "none", icon: null, word: "Waiting" };
}
export function StatusWord({ result, className }: { result: TestResult | null; className?: string }) {
  const look = statusLook(result);
  return <span className={`ps-status-word ${look.tone}${className ? ` ${className}` : ""}`} data-status={result?.grade ?? result?.status ?? result?.verdict ?? "none"}>
    {look.icon && <Icon name={look.icon} />}{look.word}
  </span>;
}
export const PlusMinus = ({ add, rm }: { add: number; rm: number }) =>
  <span className="ps-pm">{add || !rm ? <span className="ps-plus">+{add}</span> : null}{add && rm ? " " : ""}{rm ? <span className="ps-minus">&minus;{rm}</span> : null}</span>;

