import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { IndexCost, IndexReport, IndexState, Job } from "../server/contract.js";
import { plural, routeHash } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { SidePanel } from "./shell.tsx";
import { answerJson, workspace } from "./workspace.tsx";

// The fact index of a handbook in the viewer (option B of
// its mockup): the Fact index button of the Handbook tab with its state dot, the panel
// that it opens, the report, and the block of the Capture screen before the first build. index-state reads files only;
// index-cost is the dry run with no model call; only Start of the confirm calls index-build, with the model calls.

type Phase = "none" | "building" | "built" | "failed";
const POLL_MS = 2000;

// The phase of the fact index. A build that runs (its status.json, or the job of this page) is building. The newest
// build failed or stopped (its process is gone, open item 15): failed, unless a capture updated the fact index after
// it. Not ready and no failure: not built.
export function indexPhase(state: IndexState, job: Job | null): Phase {
  const status = state.build?.status;
  if (job?.state === "running" || status?.state === "running") return "building";
  const failed = (status?.state === "failed" || status?.state === "stopped") && !(state.updated?.by === "capture" && !!status.ended && state.updated.time > status.ended);
  if (failed) return "failed";
  return state.ready ? "built" : "none";
}

// The state of the fact index for one handbook. It reads index-state once, and again every POLL_MS while a build runs:
// while status.json of the newest build says running, or while the build job of this page runs. The polling stops when
// both ended. cost: index-cost (the dry run), read only when wantCost and the phase needs it (not built, or failed).
export function useFactIndex(instance: string, wantCost: boolean) {
  const [state, setState] = useState<IndexState | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A read of the progress that fails once (for example a 502 of the network path) shows until the next read passes.
  const [readError, setReadError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [cost, setCost] = useState<{ key: string; value: IndexCost | null; error: string | null } | null>(null);
  const refresh = useCallback(() => setRound((value) => value + 1), []);
  useEffect(() => {
    let live = true;
    workspace<IndexState>("index-state", { instance }).then((value) => { if (live) { setState(value); setReadError(null); } }, (failure: unknown) => { if (live) setReadError(text(failure)); });
    return () => { live = false; };
  }, [instance, round]);
  const phase = state ? indexPhase(state, job) : null;
  useEffect(() => {
    if (phase !== "building") return;
    let live = true;
    const timer = window.setInterval(() => {
      if (job?.state === "running") {
        fetch(`/workspace/jobs/${encodeURIComponent(job.id)}`).then((response) => answerJson<Job>(response, "Cannot read progress.")).then((value) => {
          if (!live) return;
          setJob(value);
          if (value.state !== "running" && value.result?.error) setError(value.result.error);
        }, (failure: unknown) => { if (live) setReadError(text(failure)); });
      }
      refresh();
    }, POLL_MS);
    return () => { live = false; window.clearInterval(timer); };
  }, [phase, job?.id, job?.state, refresh]);
  // The cost of the next build changes after each build: its key is the newest build folder and its state.
  const costKey = state && (phase === "none" || phase === "failed") ? `${instance}\n${state.build?.dir ?? ""}\n${state.build?.status.state ?? ""}\n${state.files}` : null;
  useEffect(() => {
    if (!wantCost || !costKey || cost?.key === costKey) return;
    let live = true;
    workspace<IndexCost>("index-cost", { instance }).then((value) => { if (live) setCost({ key: costKey, value, error: null }); }, (failure: unknown) => { if (live) setCost({ key: costKey, value: null, error: text(failure) }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantCost, costKey, instance]);
  const start = async () => {
    setError(null);
    try { setJob(await workspace<Job>("index-build", { instance, confirmed: true })); refresh(); }
    catch (failure) { setError(text(failure)); }
  };
  const known = cost && cost.key === costKey ? cost : null;
  // lastCost: the last cost read, for the progress before status.json of a new build is written.
  return { state, phase, job, error: error ?? readError, cost: known?.value ?? null, costError: known?.error ?? null, lastCost: cost?.value ?? null, start, refresh };
}
export type FactIndex = ReturnType<typeof useFactIndex>;

const text = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);
const minutes = (seconds: number) => `about ${Math.max(1, Math.ceil(seconds / 60))} min`;
const duration = (seconds: number) => seconds < 60 ? `${Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
const thousands = (n: number) => n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
const label = (files: string[]) => `${files[0] ?? ""}${files.length > 1 ? ` + ${files.length - 1}` : ""}`;
const costLine = (cost: IndexCost) => `${plural(cost.files, "file", "files")} · ${plural(cost.calls, "call", "calls")} · ${minutes(cost.estimateSeconds)}`;
function when(iso: string) {
  const date = new Date(iso), now = new Date();
  const clock = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = (value: Date) => value.toDateString();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (day(date) === day(now)) return `today ${clock}`;
  if (day(date) === day(yesterday)) return `yesterday ${clock}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${clock}`;
}

// The Fact index button of the Handbook tab. The dot: yellow not built, blue building, red failed, none when built.
export function FactIndexButton({ index, open, onClick }: { index: FactIndex; open: boolean; onClick: () => void }) {
  const dot = index.phase === "none" ? "var(--warn)" : index.phase === "building" ? "var(--new)" : index.phase === "failed" ? "var(--bad)" : null;
  return (
    <button type="button" className="display-button index-button" aria-expanded={open} onClick={onClick} data-fact-index-button data-phase={index.phase ?? ""}>
      {dot && <span className="index-dot" style={{ background: dot }} aria-hidden="true" />}<span>Fact index</span>
    </button>
  );
}

// The panel of the Handbook tab: the title with ×, and the body of the phase. Report opens the report.
export function FactIndexPanel({ index, onClose }: { index: FactIndex; onClose: () => void }) {
  return (
    <aside className="index-panel" aria-label="Fact index" data-fact-index-panel>
      <h3>Fact index<button type="button" className="index-x" aria-label="Close" onClick={onClose}>×</button></h3>
      <FactIndexBody index={index} />
    </aside>
  );
}

// The body of the panel for each phase. The Capture screen uses it too, after its own Build.
export function FactIndexBody({ index }: { index: FactIndex }) {
  const [report, setReport] = useState<{ title: string; report: IndexReport } | null>(null);
  const { state, phase } = index;
  if (!state || !phase) return index.error ? <p role="alert" className="text-bad">{index.error}</p> : <p className="text-muted-foreground" aria-busy="true">Reading the fact index</p>;
  const built = state.build?.report;
  return (
    <>
      {phase === "none" && <>
        <div className="text-muted-foreground">Not built</div>
        <CostLine index={index} />
        <BuildConfirm index={index} label="Build" />
      </>}
      {phase === "building" && <Progress index={index} />}
      {phase === "built" && <Built state={state} onReport={built ? () => setReport({ title: "Last build report", report: built }) : null} />}
      {phase === "failed" && <Failed index={index} onReport={built ? () => setReport({ title: "Report", report: built }) : null} />}
      {index.error && phase !== "failed" && <p role="alert" className="text-[13px] text-bad" data-fact-index-error>{index.error}</p>}
      <SidePanel open={!!report} title={report?.title ?? ""} onClose={() => setReport(null)} width={640} bare>
        {report && <div className="index-report" data-fact-index-report-view>
          <h3>{report.title}<button type="button" className="index-x" aria-label="Close" onClick={() => setReport(null)}>×</button></h3>
          <Report report={report.report} />
        </div>}
      </SidePanel>
    </>
  );
}

function CostLine({ index }: { index: FactIndex }) {
  if (index.costError) return <div role="alert" className="text-[13px] text-bad">{index.costError}</div>;
  return index.cost ? <div className="text-muted-foreground tabular-nums" data-fact-index-cost>{costLine(index.cost)}</div> : null;
}

// A build button that asks in place: "Build the fact index?", the calls and the time, then Cancel and Start. Start is
// the yes of the person for the model calls of the build.
export function BuildConfirm({ index, label: text, extra }: { index: FactIndex; label: string; extra?: ReactNode }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return <div className="index-actions">{extra}<button type="button" className="index-btn main" onClick={() => setAsking(true)} data-fact-index-build>{text}</button></div>;
  return (
    <div className="index-confirm" data-fact-index-confirm>
      <div className="font-medium">Build the fact index?</div>
      {index.cost && <div className="text-muted-foreground tabular-nums">{plural(index.cost.calls, "call", "calls")} · {minutes(index.cost.estimateSeconds)}</div>}
      <div className="index-actions">
        <button type="button" className="index-btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
        <button type="button" className="index-btn main" disabled={busy} onClick={() => { setBusy(true); void index.start().finally(() => { setBusy(false); setAsking(false); }); }} data-fact-index-start>Start</button>
      </div>
    </div>
  );
}

// Building: the calls that ended of all, the time left, a thin bar, and the groups that run, failed, or wait.
function Progress({ index }: { index: FactIndex }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const status = index.state?.build?.status.state === "running" ? index.state.build.status : null;
  const total = status?.total ?? index.lastCost?.calls ?? 0;
  const ended = status ? status.done + status.failed : 0;
  const elapsed = status ? Math.max(0, (now - Date.parse(status.started)) / 1000) : 0;
  const left = ended ? elapsed / ended * (total - ended) : index.lastCost ? Math.max(0, index.lastCost.estimateSeconds - elapsed) : null;
  const open = status?.groups.filter((group) => group.state !== "done") ?? [];
  const order = { running: 0, failed: 1, waiting: 2, done: 3 } as const;
  return (
    <>
      <div data-fact-index-progress>
        <div className="tabular-nums">{ended} of {plural(total, "call", "calls")}{left !== null && total ? ` · ${minutes(left)} left` : ""}</div>
        <div className="index-bar"><i style={{ width: `${total ? Math.round(ended / total * 100) : 0}%` }} /></div>
      </div>
      {status && (open.length > 0 || status.done > 0) && (
        <div className="index-list">
          {[...open].sort((a, b) => order[a.state] - order[b.state]).map((group, position) => (
            <div key={position} className="index-row" data-group-state={group.state}>
              <span className="index-path">{label(group.files)}</span>
              <span className={cn("index-st", group.state === "running" ? "text-new" : group.state === "failed" ? "text-bad" : "text-faint")}>{group.state}</span>
              {group.reason && <span className="index-why">{group.reason}</span>}
            </div>
          ))}
          {status.done > 0 && <div className="index-row"><span className="index-path text-faint">{status.done} done</span><span /></div>}
        </div>
      )}
    </>
  );
}

// Built: the count of facts, the files, the last update, the files with their counts, and the last build report.
function Built({ state, onReport }: { state: IndexState; onReport: (() => void) | null }) {
  const update = state.updated;
  return (
    <>
      <div className="index-facts"><span className="index-big tabular-nums" data-fact-index-facts>{state.facts}</span><span className="text-muted-foreground">{state.facts === 1 ? "fact" : "facts"} in {plural(state.files, "file", "files")}</span></div>
      {update && <div className="text-faint tabular-nums" data-fact-index-updated>Last update: {when(update.time)}, {update.by === "capture" && state.updatedBy
        ? <>by the capture of <a className="underline decoration-line-strong underline-offset-[3px] hover:text-foreground" href={routeHash({ screen: "capture", instance: state.updatedBy.dir.split("/").slice(0, -2).join("/"), dir: state.updatedBy.dir, piece: null, step: null })} data-fact-index-capture>{state.updatedBy.title}</a></>
        : `by a ${update.by}`} · {plural(update.calls, "call", "calls")}</div>}
      {state.byFile.length > 0 && <Rows first={3} rows={state.byFile.map((item) => ({ key: item.file, path: item.file,
        status: item.facts ? <span className="index-st text-ok tabular-nums">{item.facts}</span> : <span className="index-st text-faint">no facts</span> }))} />}
      {state.byFile.some((item) => !item.facts) && <p className="text-faint" data-fact-index-nofacts>{noFacts(state.byFile.filter((item) => !item.facts).length)}</p>}
      {onReport && <div><button type="button" className="index-btn" onClick={onReport} data-fact-index-report>Last build report</button></div>}
    </>
  );
}

// Failed: the count of failed files, each with its reason, Report, and Build again with the calls of the retry.
function Failed({ index, onReport }: { index: FactIndex; onReport: (() => void) | null }) {
  const report = index.state?.build?.report;
  const failed = report?.failed ?? index.state?.build?.status.groups.filter((group) => group.state === "failed").flatMap((group) => group.files.map((file) => ({ file, reason: group.reason ?? "" }))) ?? [];
  const status = index.state?.build?.status;
  return (
    <>
      {status?.state === "stopped" ? <div className="text-bad" data-fact-index-stopped>Stopped. {status.error}</div>
        : <div className="text-bad" data-fact-index-failed>{failed.length === 1 ? "1 file failed" : `${failed.length} files failed`}</div>}
      {failed.length > 0 && <div className="index-list">
        {failed.map((item) => <div key={item.file} className="index-row"><span className="index-path">{item.file}</span><span className="index-st text-bad">failed</span>{item.reason && <span className="index-why">{item.reason}</span>}</div>)}
      </div>}
      <BuildConfirm index={index} label={index.cost ? `Build again · ${plural(index.cost.calls, "call", "calls")}` : "Build again"}
        extra={onReport && <button type="button" className="index-btn" onClick={onReport} data-fact-index-report>Report</button>} />
    </>
  );
}

// Why a file has no fact: it has no line to index (headings and blank lines only), or the model of a Claude build found none.
const noFacts = (count: number) => `${count === 1 ? "1 file has" : `${count} files have`} no fact: it has no line to index, for example an empty template with headings only.`;

// The report of one build: the totals, then one row per file read. Failed rows first, then no facts, then the files
// with facts, each by path.
function Report({ report }: { report: IndexReport }) {
  const results = Object.entries(report.results);
  const rank = (result: string) => result === "failed" ? 0 : result === "no facts" ? 1 : 2;
  const rows = results.sort(([a, x], [b, y]) => rank(x.result) - rank(y.result) || a.localeCompare(b)).map(([path, item]) => ({
    key: path, path,
    status: item.result === "failed" ? <span className="index-st text-bad">failed</span> : item.result === "no facts" ? <span className="index-st text-faint">no facts</span> : <span className="index-st text-ok tabular-nums">{plural(item.facts, "fact", "facts")}</span>,
    why: item.result === "failed" ? item.reason : undefined,
  }));
  const facts = results.reduce((all, [, item]) => all + (item.result === "facts" ? item.facts : 0), 0);
  return (
    <>
      <div className="index-totals tabular-nums">
        <span><b>{facts}</b> facts</span><span><b>{results.length}</b> files</span><span><b>{report.calls}</b> calls</span><span><b>{duration(report.seconds)}</b></span>
        <span><b>{thousands(report.input_tokens)}</b> input tokens · <b>{thousands(report.output_tokens)}</b> output tokens</span>
      </div>
      {rows.length > 0 && <Rows first={5} rows={rows} />}
      {results.some(([, item]) => item.result === "no facts") && <p className="text-faint" data-fact-index-nofacts>{noFacts(results.filter(([, item]) => item.result === "no facts").length)}</p>}
    </>
  );
}

// A list of rows: the first ones, then "n more" that opens the full list.
function Rows({ rows, first }: { rows: { key: string; path: string; status: ReactNode; why?: string }[]; first: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, first);
  return (
    <div className={cn("index-list", all && "index-list-all")}>
      {shown.map((row) => <div key={row.key} className="index-row"><span className="index-path">{row.path}</span>{row.status}{row.why && <span className="index-why">{row.why}</span>}</div>)}
      {!all && rows.length > first && <button type="button" className="index-row index-more" onClick={() => setAll(true)} data-fact-index-more><span className="index-path text-faint">{rows.length - first} more</span><span /></button>}
    </div>
  );
}

// The Capture screen before the first build: only "Build the fact index first", the cost, and Build with the same
// confirm. Once the build started, the same body as the panel. onReady: the first build is done.
export function FirstIndexGate({ instance, onReady }: { instance: string; onReady: () => void }) {
  const index = useFactIndex(instance, true);
  useEffect(() => { if (index.phase === "built") onReady(); }, [index.phase]);
  return (
    <div className="index-gate" data-first-index-gate>
      {index.phase === "none" || index.phase === null ? <>
        <div className="index-gate-title">Build the fact index first</div>
        <CostLine index={index} />
        <BuildConfirm index={index} label="Build" />
        {index.error && <p role="alert" className="text-[13px] text-bad">{index.error}</p>}
      </> : <div className="index-gate-body"><FactIndexBody index={index} /></div>}
    </div>
  );
}
