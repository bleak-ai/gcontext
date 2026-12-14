// The context map and the history of a project, inside the viewer. The data is what context-health saved for the
// project: its report, the lines of its history, and its saved versions with their benchmark results
// (viewer/server/health-context.ts). Opening a page makes no model call.
//
// Context map: what the agent carries at the start, and how far the rest of the context is. History: is the context
// getting better: the score over time, the saved versions, the sessions by week, and the reports.
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Companion, HealthCheck, HealthFiles } from "../server/contract.js";
import type { ContextMap, HistoryReport, HistoryVersion, HistoryView, HistoryWeek, MapFile, MapGroup } from "../server/health-context.js";
import { usePlaceState } from "./keep-place.ts";
import { Empty, Fold, PageError, PageLoading, ToolMissing, Word, count, lasting, message, plural, reportTime, useAgain, useCopy, usePhone } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";
import copyTexts from "./context-copy.md?raw";
import "./context-pages.css";

// A short number for a chart label: 91,532 is 92k.
const short = (value: number) => value >= 1e6 ? `${(value / 1e6).toFixed(1).replace(/\.0$/, "")}M` : value >= 1e4 ? `${Math.round(value / 1e3)}k` : value >= 1e3 ? `${(value / 1e3).toFixed(1).replace(/\.0$/, "")}k` : String(value);
const day = (time: string) => new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
// The day of a week: the server counts weeks from Monday in UTC (2026-11-23), so the label is that day in UTC too.
// In local time a Monday at 00:00 UTC is a Sunday west of UTC.
const weekDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export { lasting };

// One answer of the server for a project, read when the page opens.
function useAnswer<T>(action: string, project: string) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setState((before) => ({ ...before, error: null }));
    try { const data = await workspace<T>(action, { project }); if (mine === turn.current) setState({ data, error: null }); }
    catch (failure) { if (mine === turn.current) setState({ data: null, error: message(failure) }); }
  }, [action, project]);
  useEffect(() => { void load(); }, [load]);
  return { ...state, load };
}
// Copy for your agent, with the copy of the Dashboard: a copy that the browser refuses says so under the list.
// shown < total: the page has the first part of a long list, and the button says so. shown 0: every row of the list is
// left out (gone or fixed), so there is nothing to copy.
function CopyButton({ copying, name, shown, total }: { copying: ReturnType<typeof useCopy>; name: string; shown: number; total: number }) {
  if (!shown) return null;
  const label = shown < total ? `Copy the first ${count(shown)} for your agent` : "Copy for your agent";
  return <button type="button" className="page-act" onClick={() => void copying.copy()} data-ctx-copy={name}>{copying.copied ? "Copied" : label}</button>;
}
// The page frame: the title, the folder of the project, and the time of the report.
function Frame({ title, name, path, at, children }: { title: string; name: string; path?: string; at?: string | null; children: ReactNode }) {
  return <main className="page-main ctx-main" data-ctx-page={name}>
    <h1>{title}</h1>
    {path && <div className="page-where"><code className="page-path" title={path}><bdi dir="ltr">{path}</bdi></code>{at && <span data-ctx-at="">Report of {reportTime(at)}</span>}</div>}
    {children}
  </main>;
}
// An error in the form of every page (PageError): a sentence, Try again, and All projects. An error that a new try can
// not fix (a project that has no report folder) has no Try again.
export function Waiting({ title, name, error, retry }: { title: string; name: string; error: string | null; retry: () => void }) {
  return <Frame title={title} name={name}>{error ? <PageError data-ctx-error="" actions={!lasting(error) && <button type="button" className="page-act" onClick={retry} data-ctx-retry="">Try again</button>}>
    gcontext could not open the {title === "History" ? "History" : "Context map"} of this project. {error}</PageError> : <PageLoading />}</Frame>;
}
// No report: one calm sentence. No context analysis on the machine: the words of the Dashboard and the sentence that
// installs it.
function Nothing({ state, missing }: { state: "tool-missing" | "none"; missing?: Companion[] }) {
  return state === "tool-missing" ? <ToolMissing missing={missing} data-ctx-empty={state} />
    : <Empty data-ctx-empty={state}>This project has no report yet. Open Project, then Problems to see when your sessions can be checked.</Empty>;
}

// ---------- the context map ----------

const GROUPS: Record<MapGroup["key"], string> = { start: "At the start", one: "1 link away", two: "2 links away", far: "3 or more links", none: "No link reaches" };
const away = (steps: number | null) => steps == null ? "no link reaches it" : steps === 0 ? "at the start" : steps === 1 ? "1 link away" : `${steps} links away`;

// The files as they are now (now of the map): a listed file that is gone, and a broken link whose file is there now,
// have a calm mark and are left out of Copy for your agent. A map of an older server has no now.
const GONE = "No longer in your files", THERE = "The file is there now";
type Now = { gone: Set<string>; found: Set<string> };
const nowOf = (map: ContextMap): Now => ({ gone: new Set(map.now?.gone ?? []), found: new Set(map.now?.found ?? []) });
const Gone = () => <Word data-ctx-gone="">{GONE}</Word>;

// The free check of the files (the action health-check of the Dashboard): the counts of the files now, beside the
// counts of the report. It gives counts only, no list of files, so the lists stay the ones of the report.
export type MapCheck = { result: HealthCheck | null; running: boolean; problem: string | null; check: () => void };
function useMapCheck(project: string): MapCheck {
  const [result, setResult] = useState<HealthCheck | null>(null);
  const [running, setRunning] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const check = () => {
    if (running) return;
    setRunning(true); setProblem(null);
    workspace<HealthCheck>("health-check", { project }).then((answer) => { if (live.current) setResult(answer); },
      (failure) => { if (live.current) setProblem(message(failure)); }).finally(() => { if (live.current) setRunning(false); });
  };
  return { result, running, problem, check };
}
// "now 40, was 55" beside a head, after a check. Nothing before a check, or when the report has no count.
function NowWas({ check, field, name }: { check?: MapCheck | null; field: keyof HealthFiles; name: string }) {
  const result = check?.result;
  if (!result) return null;
  return <span className="ctx-nowwas" data-ctx-now={name}>now {count(result.now[field])}{result.was ? `, was ${count(result.was[field])}` : ""}</span>;
}
// The line at the top when the files changed after the report: the words of the Dashboard, and the same quiet action.
function Changed({ map, check }: { map: ContextMap; check?: MapCheck | null }) {
  const now = map.now;
  if (!now || (!now.gone.length && !now.found.length && !now.changed)) return null;
  const works = map.broken.list.filter((link) => now.found.includes(link.target)).length;
  const parts = [now.gone.length && `${count(now.gone.length)} listed ${now.gone.length === 1 ? "file is" : "files are"} gone`, works && `${count(works)} broken ${works === 1 ? "link works" : "links work"} now`].filter(Boolean);
  return <div className="ctx-changed" data-ctx-changed="">
    <p>Your files changed after this report.{parts.length > 0 && ` ${parts.join(", and ")}: ${now.gone.length + works === 1 ? "it is" : "they are"} marked and left out of Copy for your agent.`}</p>
    {check?.result ? <p data-ctx-checked="">Counted {reportTime(check.result.at)}. The lists stay the ones of the report.</p>
      : check?.problem ? <p className="page-problem" role="alert">gcontext could not count the files. {check.problem}</p> : null}
    {check && !check.result && <button type="button" className="page-quiet" onClick={check.check} disabled={check.running} data-ctx-check-files="">{check.running ? "Checking the files" : "Check the files again"}</button>}
  </div>;
}

// The cost that each session pays: the files that load before the agent reads anything.
function Start({ map, now, check }: { map: ContextMap; now: Now; check?: MapCheck | null }) {
  const { start } = map;
  return <div className="ctx-start" data-ctx-start={start.tokens}>
    <h2>At the start</h2>
    <p className="page-number"><b>{count(start.tokens)}</b></p>
    <p className="ctx-start-says">tokens of your project files load at the start of every session</p>
    <NowWas check={check} field="startTokens" name="start" />
    {start.items.length ? <ul className="page-list ctx-files">{start.items.map((item) => <li key={item.path}>
      <code>{item.path}</code><span className="ctx-tokens">{item.tokens == null ? "" : count(item.tokens)}</span>
      <small>{now.gone.has(item.path) ? <Gone /> : <>{item.why}{item.used === false && <>. <Word tone="warn">Never needed</Word></>}</>}</small></li>)}</ul>
      : <Empty>No file of this project loads at the start.</Empty>}
    {start.later > 0 && <p className="ctx-note">{plural(start.later, "more file loads", "more files load")} later, when the agent works in its folder or uses its skill.</p>}
  </div>;
}

// How far the context files are from the start: one bar of their tokens, then five groups in the number style of the
// Dashboard (Routes to information). A click on a group opens its files below, in the panel.
function Reach({ map, open, choose, check }: { map: ContextMap; open: MapGroup["key"] | null; choose: (key: MapGroup["key"] | null) => void; check?: MapCheck | null }) {
  return <div className="ctx-reach">
    <div className="page-head"><h2>How far the rest is</h2><span>{plural(map.files.count, "context file", "context files")}, {count(map.files.tokens)} tokens<NowWas check={check} field="count" name="files" /></span></div>
    <div className="page-bar ctx-bar-share" role="img" aria-label={`Tokens by distance: ${map.groups.map((group) => `${GROUPS[group.key]} ${count(group.tokens)}`).join(", ")}`}>
      {map.groups.filter((group) => group.tokens > 0).map((group) => <i key={group.key} data-group={group.key} style={{ flexGrow: group.tokens }} />)}</div>
    <ul className="page-grades ctx-groups">{map.groups.map((group) => <li key={group.key} data-group={group.key}>
      <button type="button" aria-pressed={open === group.key} aria-label={`${GROUPS[group.key]}: ${plural(group.files, "file", "files")}, ${count(group.tokens)} tokens`} disabled={!group.files} onClick={() => choose(open === group.key ? null : group.key)} data-ctx-group={group.key}>
        <p><b>{count(group.files)}</b><em>{short(group.tokens)} tokens</em></p>
        <span><i aria-hidden="true" />{GROUPS[group.key]}{group.files > 0 && <ChevronDown size={13} aria-hidden="true" />}</span>
      </button></li>)}</ul>
  </div>;
}
const PAGE = 20;
function GroupFiles({ group, now }: { group: MapGroup; now: Now }) {
  const [limit, setLimit] = usePlaceState(`files ${group.key}`, PAGE);
  const hidden = group.list.length - limit;
  return <div className="ctx-group-files" data-ctx-open={group.key}>
    <div className="page-head"><h3>{GROUPS[group.key]}: {plural(group.files, "file", "files")}</h3><span data-ctx-unit="">tokens</span></div>
    <ul className="page-list ctx-files">{group.list.slice(0, limit).map((file) => <FileRow key={file.path} file={file} gone={now.gone.has(file.path)} />)}</ul>
    {hidden > 0 ? <button type="button" className="page-quiet" onClick={() => setLimit((value) => value + PAGE * 5)}>{count(Math.min(hidden, PAGE * 5))} more</button>
      : group.more > 0 && <p className="ctx-note">and {plural(group.more, "smaller file", "smaller files")}</p>}
  </div>;
}
function FileRow({ file, extra, gone = false }: { file: MapFile; extra?: ReactNode; gone?: boolean }) {
  const note = gone ? <Gone /> : extra ?? (file.route?.length ? <>through {file.route.map((step, index) => <Fragment key={step}>{index > 0 && " › "}<code>{step}</code></Fragment>)}</> : "");
  return <li data-gone={gone ? "" : undefined}><code>{file.path}</code><span className="ctx-tokens">{count(file.tokens)}</span>{note && <small>{note}</small>}</li>;
}

// A short list that an agent can act on, with the text for the agent. total: the rows of the report; the page has the
// first of them (children). limit: the rows in view before More. More opens what the page has, and says how many.
// unit: the unit of the number column, in a small line over it, as the page of a session says "tokens" in its heads.
// The head has the copy button at its right, so the unit has its own line. left: the rows of the page that are marked
// (gone, or a broken link that works now): the copy leaves them out, and a line under the list says so. A phone shows
// the first PHONE_ROWS rows.
const PHONE_ROWS = 3;
function Actionable({ name, title, total, children, text, limit: wide = 6, unit, left = 0, after }: { name: string; title: string; total: number; children: ReactNode[]; text: string; limit?: number; unit?: string; left?: number; after?: ReactNode }) {
  const [all, setAll] = usePlaceState(`all ${name}`, false);
  const limit = usePhone() ? Math.min(wide, PHONE_ROWS) : wide;
  const copying = useCopy(text);
  return <section className="ctx-list" data-ctx-list={name}>
    <div className="page-head"><h2>{title}{after}</h2><CopyButton copying={copying} name={name} shown={children.length - left} total={total - left} /></div>
    {unit && <p className="ctx-unit" data-ctx-unit="">{unit}</p>}
    <ul className="page-list ctx-files">{all ? children : children.slice(0, limit)}</ul>
    {!all && children.length > limit && <button type="button" className="page-quiet" onClick={() => setAll(true)} data-ctx-more={name}>{count(children.length - limit)} more{total > children.length ? ` of ${count(total)}` : ""}</button>}
    {all && total > children.length && <p className="ctx-note" data-ctx-rest={name}>and {count(total - children.length)} more in the report</p>}
    {left > 0 && <p className="ctx-note" data-ctx-left={name}>{left === 1 ? "1 marked row is left out of the copy." : `${count(left)} marked rows are left out of the copy.`}</p>}
    {copying.failed && <p className="page-problem" role="alert">The browser did not allow the copy. Try again, or select the list and copy it by hand.</p>}
  </section>;
}
// The texts for the agent live in context-copy.md. Each one says what to do, then the list. A list that the page has
// only in part says which part it is. A marked row is not in the text.
const TEXTS = new Map(Array.from(copyTexts.matchAll(/^## (\w+)\n([\s\S]*?)(?=\n## |\s*(?![\s\S]))/gm), (match) => [match[1]!, match[2]!.trim()] as const));
function fill(name: string, items: string[], total: number): string {
  const more = items.length < total ? " " + (TEXTS.get("more") ?? "").replace("{{shown}}", count(items.length)).replace("{{total}}", count(total)) : "";
  return (TEXTS.get(name) ?? "").replace("{{more}}", more).replace("{{list}}", items.map((item) => `- ${item}`).join("\n"));
}
type Link = ContextMap["broken"]["list"][number];
const linkLeft = (now: Now, link: Link) => now.gone.has(link.source) || now.found.has(link.target);
export function unreachedText(map: ContextMap): string {
  const now = nowOf(map), list = map.unreached.list.filter((file) => !now.gone.has(file.path));
  return fill("unreached", list.map((file) => `${file.path}${file.from && !now.gone.has(file.from) ? ` (only ${file.from} links it, and no link reaches that file either)` : ""}`), map.unreached.total - (map.unreached.list.length - list.length));
}
export function brokenText(map: ContextMap): string {
  const now = nowOf(map), list = map.broken.list.filter((link) => !linkLeft(now, link));
  return fill("broken", list.map((link) => `${link.source}${link.line != null ? `, line ${link.line}` : ""}: ${link.target}`), map.broken.total - (map.broken.list.length - list.length));
}
export function heavyText(map: ContextMap): string {
  const now = nowOf(map), list = map.heaviest.filter((file) => !now.gone.has(file.path));
  return fill("heavy", list.map((file) => `${file.path} (${count(file.tokens)} tokens)`), list.length);
}

// What the analyzed sessions needed, and what they never needed.
function Needed({ map, now }: { map: ContextMap; now: Now }) {
  const needed = map.needed;
  if (!needed) return <section className="ctx-list" data-ctx-list="needed"><h2>What the work needed</h2><Empty>No session is analyzed yet, so the map cannot say which files the work needed.</Empty></section>;
  const idle = needed.idleStart;
  return <section className="ctx-list" data-ctx-list="needed">
    <div className="page-head"><h2>What the work needed</h2><span>in {plural(needed.sessions, "analyzed session", "analyzed sessions")}</span></div>
    {needed.top.length ? <ul className="page-list ctx-files">{needed.top.map((file) => <li key={file.path} data-gone={now.gone.has(file.path) ? "" : undefined}>
      <code>{file.path}</code><span className="ctx-tokens">{plural(file.count, "time", "times")}</span>
      {now.gone.has(file.path) ? <small><Gone /></small> : <small data-far={file.steps == null || file.steps >= 2 ? "" : undefined}>{away(file.steps)}</small>}</li>)}</ul>
      : <Empty>The analyzed work needed no context file.</Empty>}
    <ul className="page-facts ctx-facts">
      <li data-ctx-never={needed.never.files}><b>{count(needed.never.files)}</b><span>of {plural(map.files.count, "context file", "context files")} were never needed, {count(needed.never.tokens)} tokens</span></li>
      <li data-ctx-idle={idle.length}><b>{count(idle.length)}</b><span>{idle.length === 1 ? "file loads at the start and was" : "files load at the start and were"} never needed{idle.length ? <>: {idle.map((item, index) => <Fragment key={item.path}>{index > 0 && ", "}<code>{item.path}</code></Fragment>)}</> : ""}</span></li>
    </ul>
  </section>;
}

// check: the free check of the files, when the page can make it (the page in the browser). A static render has none.
export function ContextMapView({ map, check = null }: { map: ContextMap; check?: MapCheck | null }) {
  // The open group comes back with the page (keep-place.ts), as the open parts of the Dashboard do.
  const [open, setOpen] = usePlaceState<MapGroup["key"] | null>("group", null);
  if (map.state !== "ready") return <Frame title="Context map" name="map" path={map.path}><Nothing state={map.state} missing={map.missing} /></Frame>;
  const group = map.groups.find((item) => item.key === open), now = nowOf(map);
  const unreachedLeft = map.unreached.list.filter((file) => now.gone.has(file.path)).length;
  const brokenLeft = map.broken.list.filter((link) => linkLeft(now, link)).length;
  const heavyLeft = map.heaviest.filter((file) => now.gone.has(file.path)).length;
  return <Frame title="Context map" name="map" path={map.path} at={map.at}>
    <Changed map={map} check={check} />
    <section className="page-panel ctx-hero" aria-label="Context map">
      <Start map={map} now={now} check={check} />
      <Reach map={map} open={open} choose={setOpen} check={check} />
      {group && <GroupFiles key={group.key} group={group} now={now} />}
    </section>
    <div className="page-two ctx-two">
      <div className="ctx-col">
        {map.unreached.total > 0 && <Actionable name="unreached" title={`No link reaches ${plural(map.unreached.total, "file", "files")}`} after={<NowWas check={check} field="unreachable" name="unreached" />} total={map.unreached.total} text={unreachedText(map)} unit="tokens" left={unreachedLeft}>
          {map.unreached.list.map((file) => <FileRow key={file.path} file={{ path: file.path, tokens: file.tokens, steps: null }} gone={now.gone.has(file.path)} extra={file.from ? <>only <code>{file.from}</code> links it</> : undefined} />)}</Actionable>}
        {map.broken.total > 0 && <Actionable name="broken" title={`${plural(map.broken.total, "link points", "links point")} to a missing file`} after={<NowWas check={check} field="broken" name="broken" />} total={map.broken.total} text={brokenText(map)} left={brokenLeft}>
          {map.broken.list.map((link, index) => <li key={index} data-gone={linkLeft(now, link) ? "" : undefined}><code>{link.target}</code><small>{now.found.has(link.target) ? <Word data-ctx-found="">{THERE}</Word> : now.gone.has(link.source) ? <>in <code>{link.source}</code>. <Gone /></> : <>in <code>{link.source}</code>{link.line != null ? `, line ${link.line}` : ""}</>}</small></li>)}</Actionable>}
        {map.heaviest.length > 0 && <Actionable name="heaviest" title="The largest files" total={map.heaviest.length} text={heavyText(map)} unit="tokens" left={heavyLeft}>
          {map.heaviest.map((file) => <FileRow key={file.path} file={file} gone={now.gone.has(file.path)} extra={away(file.steps)} />)}</Actionable>}
        {map.unreached.total === 0 && map.broken.total === 0 && <Empty data-ctx-clean="">Every context file has a route from the start, and no link points to a missing file.</Empty>}
      </div>
      <Needed map={map} now={now} />
    </div>
  </Frame>;
}
export function ContextMapPage({ project }: { project: string }) {
  const { data, error, load } = useAnswer<ContextMap>("health-map", project);
  const check = useMapCheck(project);
  useAgain(data?.state === "tool-missing", load);
  if (!data) return <Waiting title="Context map" name="map" error={error} retry={() => void load()} />;
  return <ContextMapView map={data} check={check} />;
}

// ---------- the history ----------

// The score of each scored report over time, as a line. A point has its score above it, and its day and analyzed
// sessions under the axis. Good is from 80 and Mixed from 50, so the chart has a faint line at each.
// The chart takes the width of its place, so its words keep their size on a phone.
const H = 210, LEFT = 34, RIGHT = 34, TOP = 24, BOTTOM = 44;
function useWidth(start: number) {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(start);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => { if (box.clientWidth > 0) setWidth(Math.round(box.clientWidth)); });
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}
// Which points of a chart keep their labels, so labels never overlap: the first and the last always, and a point
// between them only when it is at least gap pixels from the last kept one and from the last point. The other points
// show their labels on hover or focus.
export function labelled(xs: number[], gap: number): boolean[] {
  const keep = xs.map(() => false);
  if (!xs.length) return keep;
  const lastX = xs[xs.length - 1]!;
  keep[xs.length - 1] = true;
  let before = xs[0]!;
  // Two points only, too close: the newest keeps its labels.
  keep[0] = xs.length === 1 || lastX - before >= gap;
  if (!keep[0]) before = -Infinity;
  for (let index = 1; index < xs.length - 1; index++) {
    if (xs[index]! - before >= gap && lastX - xs[index]! >= gap) { keep[index] = true; before = xs[index]!; }
  }
  return keep;
}
function ScoreChart({ reports }: { reports: HistoryReport[] }) {
  const { ref, width: W } = useWidth(640);
  const scored = reports.filter((report) => report.score != null);
  if (!scored.length) return <Empty data-ctx-chart="0">No report of this project has a score yet.</Empty>;
  const times = scored.map((report) => Date.parse(report.at)), first = Math.min(...times), last = Math.max(...times);
  const x = (time: number) => last === first ? (LEFT + W - RIGHT) / 2 : LEFT + ((time - first) / (last - first)) * (W - LEFT - RIGHT);
  const y = (score: number) => TOP + (1 - score / 100) * (H - TOP - BOTTOM);
  const points = scored.map((report) => ({ report, x: x(Date.parse(report.at)), y: y(report.score!) }));
  // "12 sessions" is the widest label, about 64 pixels at 11 pixels.
  const keep = labelled(points.map((point) => point.x), 72);
  // The points with hidden labels come last, so a label shown on hover is drawn over the others.
  const order = points.map((point, index) => ({ ...point, index, shown: keep[index]! })).sort((a, b) => Number(b.shown) - Number(a.shown));
  return <div ref={ref} className="ctx-chart-box"><svg className="ctx-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Score over time: ${scored.map((report) => `${report.score} on ${day(report.at)}`).join(", ")}`} data-ctx-chart={scored.length} data-ctx-labels={keep.filter(Boolean).length}>
    {[0, 50, 80, 100].map((level) => <g key={level}><line x1={LEFT} x2={W - RIGHT} y1={y(level)} y2={y(level)} className="ctx-grid" /><text x={LEFT - 8} y={y(level) + 4} textAnchor="end" className="ctx-axis">{level}</text></g>)}
    {points.length > 1 && <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} className="ctx-line" />}
    {order.map((point) => <g key={point.index} className="ctx-pt" data-shown={point.shown ? "" : undefined} tabIndex={point.shown ? undefined : 0} aria-label={point.shown ? undefined : `${point.report.score} on ${reportTime(point.report.at)}, ${plural(point.report.analysed, "session", "sessions")}`}>
      {!point.shown && <circle cx={point.x} cy={point.y} r={11} className="ctx-hit" />}
      <circle cx={point.x} cy={point.y} r={4.5} className="ctx-point" />
      <g className="ctx-pt-labels">
        <text x={point.x} y={point.y - 11} textAnchor="middle" className="ctx-value">{point.report.score}</text>
        <text x={point.x} y={H - BOTTOM + 20} textAnchor="middle" className="ctx-axis">{day(point.report.at)}</text>
        <text x={point.x} y={H - BOTTOM + 35} textAnchor="middle" className="ctx-axis">{plural(point.report.analysed, "session", "sessions")}</text>
      </g>
    </g>)}
  </svg></div>;
}

// Why the score moved: each move of the score from the scored report before, newest first, with its reason. A new way
// of scoring is said first, so nobody takes it for the effect of their own work.
export function movesOf(reports: HistoryReport[]): Array<{ at: string; from: number; to: number; why: string }> {
  const scored = reports.filter((report) => report.score != null), out: Array<{ at: string; from: number; to: number; why: string }> = [];
  for (let index = 1; index < scored.length; index++) {
    const report = scored[index]!, before = scored[index - 1]!;
    if (report.score === before.score) continue;
    const why = report.method && before.method && report.method !== before.method ? "New way of scoring, so this move does not come from a change in your files."
      : report.ignore !== before.ignore ? (report.ignore ? "The score now leaves out your own files and skills." : "The score now counts your own files and skills.")
      : report.analysed !== before.analysed ? `${plural(report.analysed, "session", "sessions")} analyzed, was ${count(before.analysed)}.`
      : "Your context or your sessions changed.";
    out.push({ at: report.at, from: before.score!, to: report.score!, why });
  }
  return out.reverse();
}
function Moves({ reports }: { reports: HistoryReport[] }) {
  const moves = movesOf(reports).slice(0, 3);
  if (!moves.length) return null;
  return <ul className="ctx-moves" data-ctx-moves={moves.length}>{moves.map((move) => <li key={move.at}>
    <b>{move.from} to {move.to}</b><span><time dateTime={move.at}>{reportTime(move.at)}</time>. {move.why}</span></li>)}</ul>;
}

// What changed from the report before: the score, the way of scoring, what the score leaves out, and the tokens.
export function changesOf(report: HistoryReport, before: HistoryReport | undefined): string[] {
  if (!before) return ["First report"];
  const out: string[] = [];
  if (report.score != null && before.score != null && report.score !== before.score) out.push(`Score from ${before.score} to ${report.score}`);
  if (report.method && before.method && report.method !== before.method) out.push("New way of scoring");
  if (report.ignore !== before.ignore) out.push(report.ignore ? "Leaves out your own files and skills" : "Counts your own files and skills");
  if (report.analysed !== before.analysed) out.push(`${plural(report.analysed, "session", "sessions")} analyzed, was ${count(before.analysed)}`);
  if (report.startTokens != null && before.startTokens != null && report.startTokens !== before.startTokens) out.push(`Start from ${count(before.startTokens)} to ${count(report.startTokens)} tokens`);
  if (report.contextTokens != null && before.contextTokens != null && report.contextTokens !== before.contextTokens) out.push(`Context files from ${count(before.contextTokens)} to ${count(report.contextTokens)} tokens`);
  return out.length ? out : ["Same result"];
}
function Reports({ reports }: { reports: HistoryReport[] }) {
  const [all, setAll] = usePlaceState("reports", false);
  const rows = reports.map((report, index) => ({ report, changes: changesOf(report, reports[index - 1]) })).reverse();
  return <section className="ctx-section" data-ctx-reports={reports.length}>
    <h2>Reports</h2>
    <ul className="page-list ctx-rows">{(all ? rows : rows.slice(0, 6)).map(({ report, changes }) => <li key={report.at}>
      <time dateTime={report.at}>{reportTime(report.at)}</time>
      <b className="ctx-score" data-none={report.score == null ? "" : undefined}>{report.score ?? "No score"}</b>
      <span>{changes.join(". ")}.</span>
    </li>)}</ul>
    {!all && rows.length > 6 && <button type="button" className="page-quiet" onClick={() => setAll(true)}>{count(rows.length - 6)} older</button>}
  </section>;
}

// One small bar chart of a number by week, drawn in real pixels as the score chart is: its height and its words keep
// their size for 1 week and for 12. It shows the last 12 weeks. A label that would touch the next one is left out,
// but the last week keeps its labels, and each bar names its number and week on hover.
const WEEKS = 12, WEEK_H = 118, WEEK_BASE = 92, SLOT = 64;
function WeekChart({ title, weeks, value, name }: { title: string; weeks: HistoryWeek[]; value: (week: HistoryWeek) => number | null; name: string }) {
  const { ref, width } = useWidth(260);
  const values = weeks.map(value), most = Math.max(1, ...values.map((item) => item ?? 0));
  const slot = Math.min(SLOT, width / Math.max(1, weeks.length)), bar = Math.max(4, Math.min(26, slot - 12));
  // Every step-th label, counted from the last week: a day label is about 40 pixels wide, a number about 28.
  const every = (wide: number) => Math.max(1, Math.ceil(wide / slot));
  const days = every(42), numbers = every(30), from = weeks.length - 1;
  return <figure className="ctx-weeks" data-ctx-weeks={name} data-ctx-bars={weeks.length}>
    <figcaption>{title}</figcaption>
    <div ref={ref} className="ctx-chart-box"><svg width={width} height={WEEK_H} viewBox={`0 0 ${width} ${WEEK_H}`} role="img" aria-label={`${title}: ${weeks.map((week, index) => `${values[index] ?? "no data"} in the week of ${weekDay(week.start)}`).join(", ")}`}>
      <line x1={0} x2={Math.min(width, slot * weeks.length)} y1={WEEK_BASE} y2={WEEK_BASE} className="ctx-grid" />
      {weeks.map((week, index) => {
        const amount = values[index], tall = amount == null ? 0 : Math.max(2, (amount / most) * (WEEK_BASE - 20)), middle = index * slot + slot / 2;
        return <g key={week.start}>
          <title>{`${amount == null ? "No data" : count(amount)}, week of ${weekDay(week.start)}`}</title>
          {amount != null && <rect x={middle - bar / 2} y={WEEK_BASE - tall} width={bar} height={tall} rx={3} className="ctx-bar" />}
          {(from - index) % numbers === 0 && <text x={middle} y={WEEK_BASE - tall - 6} textAnchor="middle" className="ctx-value-small">{amount == null ? "" : short(amount)}</text>}
          {(from - index) % days === 0 && <text x={middle} y={WEEK_BASE + 18} textAnchor="middle" className="ctx-axis">{weekDay(week.start)}</text>}
        </g>;
      })}
    </svg></div>
  </figure>;
}
function Weeks({ view }: { view: HistoryView }) {
  if (!view.weeks.length) return null;
  const total = view.weeks.reduce((sum, week) => sum + week.sessions, 0), weeks = view.weeks.slice(-WEEKS);
  const shown = weeks.reduce((sum, week) => sum + week.sessions, 0);
  return <section className="ctx-section" data-ctx-sessions={total}>
    <Fold title="Sessions by week" place="weeks" right={<span>{view.weeks.length > WEEKS ? `${plural(shown, "session", "sessions")} in the last ${WEEKS} weeks, ${count(total)} in all` : plural(total, "session", "sessions")}<span className="ctx-week-note">. The last three charts show the middle session of each week.</span></span>}>
    <div className="ctx-week-charts">
      <WeekChart name="sessions" title="Sessions" weeks={weeks} value={(week) => week.sessions} />
      <WeekChart name="read" title="Tokens of files read in a session" weeks={weeks} value={(week) => week.readTokens} />
      <WeekChart name="searches" title="Searches in a session" weeks={weeks} value={(week) => week.searches} />
      <WeekChart name="first" title="Tokens loaded at the start" weeks={weeks} value={(week) => week.firstTokens} />
    </div>
    </Fold>
  </section>;
}

// The saved versions of the context files, newest first. A row opens its changed files. A version with no score has an
// empty place in the score column: the line over the list says one time how many have none, so the rows stay calm.
function Version({ version }: { version: HistoryVersion }) {
  const [open, setOpen] = usePlaceState(`version ${version.id}`, false);
  const { added, edited, removed } = version.changed;
  const changes = [added && `${count(added)} added`, edited && `${count(edited)} edited`, removed && `${count(removed)} removed`].filter(Boolean).join(", ");
  const more = version.changed.paths.length > 0 || version.applied.length > 0;
  return <li data-ctx-version={version.id} data-open={open ? "" : undefined}>
    <button type="button" aria-expanded={more ? open : undefined} disabled={!more} onClick={() => setOpen(!open)}>
      <span className="ctx-version-name"><b>{version.name}</b><small>{reportTime(version.at)}{version.parent ? `, made from ${version.parent}` : ""}{changes ? `. Files: ${changes}` : ""}</small></span>
      <span className="ctx-version-score" title={version.score == null ? version.note ?? undefined : undefined}>{version.score != null && <b>{version.score}</b>}</span>
      <span className="ctx-version-bench">{version.bench ? <><b>{count(version.bench.passed)} of {count(version.bench.run)}</b><small>answered{version.bench.lookups != null ? `, ${version.bench.lookups} searches or reads for each` : ""}{version.bench.waiting ? `. ${count(version.bench.waiting)} wait for a verdict` : ""}</small></> : <small>Not tested yet</small>}</span>
      {more ? <ChevronDown size={15} aria-hidden="true" /> : <i />}
    </button>
    {open && <div className="ctx-version-more">
      {version.applied.length > 0 && <ul className="ctx-applied">{version.applied.map((title) => <li key={title}>{title}</li>)}</ul>}
      {version.changed.paths.length > 0 && <ul className="page-list ctx-files">{version.changed.paths.map((file) => <li key={file.path}><code>{file.path}</code><small data-kind={file.kind}>{file.kind}</small></li>)}</ul>}
    </div>}
  </li>;
}
// A phone shows the newest PHONE_VERSIONS at first, and a button for the older ones.
const PHONE_VERSIONS = 4;
function Versions({ view }: { view: HistoryView }) {
  const versions = view.versions;
  const [limit, setLimit] = usePlaceState("versions", usePhone() ? PHONE_VERSIONS : Infinity);
  // How a version is tested is a closed part, as How this is scored is on the Dashboard: the list comes first.
  const [how, setHow] = usePlaceState("how tested", false);
  if (!versions?.list.length) return null;
  const none = versions.list.filter((version) => version.score == null).length;
  const noScore = none === 0 ? "" : none < versions.list.length ? `${plural(none, "version has", "versions have")} no score yet.` : none === 1 ? "This version has no score yet." : "No version has a score yet.";
  return <section className="ctx-section" data-ctx-versions={versions.list.length}>
    <div className="page-head"><h2>Tested versions of your context</h2><span>{versions.questions ? `${plural(versions.questions, "test question", "test questions")} now` : "No test question yet"}</span></div>
    <details className="page-more ctx-how-tested" open={how} onToggle={(event) => setHow(event.currentTarget.open)} data-ctx-how="">
      <summary>How a version is tested</summary>
      <p className="ctx-lead">A version is a copy of your context files that the analysis saved and tested. Its score comes only from the sessions that ran on that copy, so it can differ from the report scores in Context health over time. Each version was asked only the test questions that it was tested with, and a row counts only the answers that have a verdict, so the counts differ from row to row.</p>
    </details>
    {noScore && <p className="ctx-lead"><span data-ctx-noscore={none}> {noScore}</span></p>}
    <div className="ctx-version-labels" aria-hidden="true"><span>Version</span><span>Score</span><span>Test questions</span><i /></div>
    <ul className="page-list ctx-versions">{[...versions.list].reverse().slice(0, limit).map((version) => <Version key={version.id} version={version} />)}</ul>
    {versions.list.length > limit && <button type="button" className="page-quiet" onClick={() => setLimit(Infinity)} data-ctx-older="">{count(versions.list.length - limit)} older</button>}
  </section>;
}

// Numbers of now that the report holds.
function Now({ view }: { view: HistoryView }) {
  const items: Array<{ value: string; text: string }> = [];
  if (view.now.direct) items.push({ value: `${count(view.now.direct.direct)} of ${count(view.now.direct.counted)}`, text: "needs found directly in the last report" });
  if (view.now.averageSteps != null) items.push({ value: String(view.now.averageSteps), text: "links to a needed file, on average" });
  if (view.now.sessions) items.push({ value: count(view.now.sessions), text: `sessions in the report, ${count(view.now.analysed)} analyzed` });
  if (!items.length) return null;
  return <ul className="page-facts ctx-now">{items.map((item) => <li key={item.text}><b>{item.value}</b><span>{item.text}</span></li>)}</ul>;
}

export function HistoryPageView({ view }: { view: HistoryView }) {
  if (view.state !== "ready") return <Frame title="History" name="history" path={view.path}><Nothing state={view.state} missing={view.missing} /></Frame>;
  return <Frame title="History" name="history" path={view.path} at={view.at}>
    <section className="page-panel ctx-hero ctx-score-panel" aria-label="Context health over time">
      <div className="ctx-over-time"><h2>Context health over time</h2><ScoreChart reports={view.reports} /><Moves reports={view.reports} /></div>
      <Now view={view} />
    </section>
    <Versions view={view} />
    <Weeks view={view} />
    {view.reports.length > 0 && <Reports reports={view.reports} />}
  </Frame>;
}
export function HistoryPage({ project }: { project: string }) {
  const { data, error, load } = useAnswer<HistoryView>("health-history", project);
  useAgain(data?.state === "tool-missing", load);
  if (!data) return <Waiting title="History" name="history" error={error} retry={() => void load()} />;
  return <HistoryPageView view={data} />;
}
