import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { BenchEstimate, BenchQuestion, BenchResult, BenchRun, BenchState, BenchVersion, BenchWorking } from "../server/dashboard-data.js";
import type { HealthTarget } from "./project-health.tsx";
import { GenerateQuestions } from "./dashboard-generation.tsx";
import { RequestInspector } from "./dashboard-requests.tsx";
import { usePlaceState } from "./keep-place.ts";
import { count, message, plural, reportDay, useAgain, usePhone } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

export type BenchControls = {
  state: BenchState | null;
  run: BenchRun;
  problem?: string | null;
  statusProblem?: string | null;
  available?: boolean;
  estimate?: (versionId: string) => Promise<BenchEstimate>;
  start?: (versionId: string) => Promise<void>;
  stop?: () => Promise<void>;
  save?: (name: string) => Promise<void>;
  add?: (question: string, expected: string) => Promise<void>;
  generate?: { target: HealthTarget; refresh: () => Promise<void> };
};

export function useBenchmarks(target: HealthTarget, enabled: boolean): BenchControls {
  const [state, setState] = useState<BenchState | null>(null);
  const [run, setRun] = useState<BenchRun>({ state: "none" });
  const [problem, setProblem] = useState<string | null>(null);
  const [statusProblem, setStatusProblem] = useState<string | null>(null);
  const { instance, project } = { instance: undefined, project: undefined, ...target };
  const request = useRef(0), loading = useRef(false), runRequest = useRef(0);
  const read = useCallback(async () => {
    const turn = ++request.current;
    loading.current = true;
    try {
      const value = await workspace<BenchState>("health-bench-state", { instance, project });
      if (turn === request.current) { setState(value); setProblem(null); }
    } catch (failure) {
      if (turn === request.current) setProblem(message(failure));
    } finally {
      if (turn === request.current) loading.current = false;
    }
  }, [instance, project]);

  useEffect(() => {
    if (!enabled) return;
    void read();
    return () => { request.current += 1; };
  }, [read, enabled]);
  useAgain(enabled, () => { if (!loading.current) void read(); });

  const running = run.state === "running";
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: number | undefined;
    const poll = async () => {
      const turn = ++runRequest.current;
      try {
        const value = await workspace<BenchRun>("health-bench-status", { instance, project });
        if (live && turn === runRequest.current) {
          setStatusProblem(null);
          setRun(value);
          if (running && value.state !== "running") void read();
        }
      } catch {
        if (live && running && turn === runRequest.current) setStatusProblem("The viewer could not read the run status. The run may still be going.");
      }
      // Keep checking while a run may be active, even if a status request fails.
      if (live && running) timer = window.setTimeout(poll, 1200);
    };
    void poll();
    return () => { live = false; window.clearTimeout(timer); };
  }, [enabled, running, instance, project, read]);

  return {
    state, run, problem, statusProblem, available: enabled,
    estimate: (versionId) => workspace<BenchEstimate>("health-bench-estimate", { ...target, versionId }),
    start: async (versionId) => {
      const next = await workspace<BenchRun>("health-bench-start", { ...target, versionId, confirmed: true });
      runRequest.current += 1;
      setRun(next);
      if (next.state !== "running") await read();
    },
    stop: async () => {
      const next = await workspace<BenchRun>("health-bench-stop", target);
      runRequest.current += 1;
      setRun(next);
      setStatusProblem(null);
      if (next.state !== "running") await read();
    },
    save: async (name) => { await workspace("health-bench-save", { ...target, name }); await read(); },
    add: async (question, expected) => { await workspace("health-bench-add", { ...target, question, expected }); await read(); },
    generate: enabled ? { target, refresh: read } : undefined,
  };
}

function workingOf(state: BenchState | null): BenchWorking | null { return state?.working ?? state?.current ?? null; }

export type BenchFailure = { question: string; expected: string; answer: string | null; citedFile: string | null };
export function benchmarkFailures(state: BenchState | null): BenchFailure[] {
  const version = workingOf(state);
  if (!version) return [];
  return (state?.questions ?? []).flatMap((row) => {
    const result = row.results[version.versionId];
    return result?.verdict === "missed"
      ? [{ question: row.question, expected: row.expected, answer: result.answer, citedFile: result.citedFile }]
      : [];
  });
}

export function BenchmarkAnswer({ expected, answer, citedFile }: Omit<BenchFailure, "question">) {
  return <dl className="dash-answer">
    <div><dt>Expected answer</dt><dd>{expected}</dd></div>
    <div><dt>Agent's answer</dt><dd>{answer ?? "No answer recorded"}</dd></div>
    {citedFile && <div><dt>Cited file</dt><dd><code>{citedFile}</code></dd></div>}
  </dl>;
}

const VERDICTS: Record<BenchResult["verdict"], string> = { found: "Found", missed: "Missed", waiting: "Waits for a verdict", "not-run": "Not run" };
function Verdict({ result, title, column }: { result?: BenchResult; title: string; column?: string }) {
  const verdict = result?.verdict ?? "not-run";
  return <span className="dash-bench-verdict" data-verdict={verdict} aria-label={`${title}: ${VERDICTS[verdict]}`}>{column && <span className="dash-verdict-version" aria-hidden="true">{column}</span>}{VERDICTS[verdict]}</span>;
}

function BenchQuestionRow({ row, version, comparison }: { row: BenchQuestion; version: BenchWorking | null; comparison: BenchVersion | null }) {
  const result = version ? row.results[version.versionId] : undefined;
  const [open, setOpen] = usePlaceState(`benchmark ${version?.versionId} ${row.id}`, false);
  const failed = result?.verdict === "missed";
  const cells = <>
    <span className="dash-bench-question">{row.question}</span>
    <Verdict result={result} title={version?.name ?? "Current version"} column={comparison ? "This version" : undefined} />
    {comparison && <Verdict result={row.results[comparison.id]} title={comparison.name} column="Previous version" />}
  </>;
  return <li data-dash-bench-question={row.id} data-comparison={comparison ? "" : undefined}>
    {failed ? <button className="dash-bench-row" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{cells}<ChevronDown size={14} aria-hidden="true" /></button> : <div className="dash-bench-row">{cells}</div>}
    {failed && open && <BenchmarkAnswer expected={row.expected} answer={result.answer} citedFile={result.citedFile} />}
  </li>;
}

export function BenchmarkConfirmation({ name, questions }: { name: string; questions: number }) {
  return <p><strong>Run {plural(questions, "question", "questions")}?</strong> The agent uses the saved context files for {name} to answer questions without a result. The benchmark checks what it finds against the expected answers and saves each result for this version.</p>;
}

export function Benchmarks({ bench, target }: { bench: BenchControls; target?: HealthTarget }) {
  const phone = usePhone();
  const [limit, setLimit] = usePlaceState("benchmark rows", phone ? 4 : 7);
  const [adding, setAdding] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [name, setName] = useState(""), [question, setQuestion] = useState(""), [expected, setExpected] = useState("");
  const [busy, setBusy] = useState<"save" | "add" | "estimate" | "start" | "stop" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ versionId: string; estimate: BenchEstimate } | null>(null);
  const { state, run } = bench;
  const version = workingOf(state), previous = state?.comparison ?? null, questions = state?.questions ?? [];
  const saved = state?.versions.find(({ id }) => id === version?.versionId);
  const drafts = state?.generation?.batches ?? [];
  const recent = drafts.find(({ versionId }) => versionId === version?.versionId) ?? drafts[0];
  const emptyNote = !version ? questions.length ? "Save a version to test your agent on these questions."
    : "Save a version and add a question to test what your agent can find."
    : questions.length ? null : "Add a question to test what your agent can find in this version.";
  const pending = version ? questions.filter((row) => (row.results[version.versionId]?.verdict ?? "not-run") === "not-run").length : 0;
  const running = run.state === "running";
  const handle = async (action: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(action); setProblem(null);
    try { await work(); } catch (failure) { setProblem(message(failure)); } finally { setBusy(null); }
  };
  return <section className="dash-block" aria-labelledby="dash-benchmarks" data-dash-benchmarks="">
    <div className="page-head"><h2 id="dash-benchmarks">Benchmarks</h2></div>
    {(bench.problem || problem || bench.statusProblem || run.state === "error") &&
      <p className="page-problem" role="alert">{problem ?? bench.statusProblem ?? bench.problem ?? run.error ?? "The benchmark run did not finish."}</p>}
    {!state && !bench.problem && <p className="page-empty" role="status">{bench.available ? "Loading benchmarks" : "Benchmarks are unavailable."}</p>}
    {state && <>
      {version && <div className="dash-version" data-dash-bench-version="">
        <p>Version: <strong>{version.name}</strong>{saved && ` (${reportDay(saved.createdAt)})`}</p>
        {saved && questions.length > 0 && <p className="dash-bench-count">{count(saved.results.found)} of {count(saved.results.total)} answered</p>}
        {previous && questions.length > 0 && <p>{previous.name}: {count(previous.results.found)} of {count(previous.results.total)}</p>}
      </div>}
      {emptyNote && <p className="dash-bench-note">{emptyNote}</p>}
      {(!version || version.filesChanged) && <form className="dash-bench-form" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !running && name.trim() && bench.save) void handle("save", async () => { await bench.save!(name.trim()); setName(""); });
      }} data-dash-bench-save="">
        {version && <p>Your files changed since this version. Save them as a new version to test them.</p>}
        <div className="dash-form-line"><input aria-label="Version name" placeholder="Version name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} required />
          <button className="page-act" disabled={!bench.save || !!busy || running || !name.trim()}>{busy === "save" ? "Saving version" : "Save version"}</button></div>
      </form>}
      <div className="dash-bench-actions">
        {running ? <>
          <p className="dash-run" role="status" data-dash-bench-progress=""><i aria-hidden="true" />{typeof run.questions === "number" ? `Running benchmarks: ${count(run.completed ?? 0)} of ${count(run.questions)} done` : "Running benchmarks"}</p>
          <button type="button" className="page-act" disabled={!bench.stop || !!busy} data-dash-bench-stop="" onClick={() => void handle("stop", bench.stop!)}>{busy === "stop" ? "Stopping" : "Stop"}</button>
        </> : <>
          {run.state === "stopped" && <p role="status">Benchmark run stopped.</p>}
          {version && pending > 0 && !confirm && <button type="button" className="page-act" disabled={!bench.estimate || !!busy || generating} data-dash-bench-run="" onClick={() => void handle("estimate", async () => {
            const estimate = await bench.estimate!(version.versionId);
            setConfirm({ versionId: version.versionId, estimate });
          })}>{busy === "estimate" ? "Counting questions" : `Run ${plural(pending, "question", "questions")}`}</button>}
          {!adding && <button type="button" className="page-act" disabled={!bench.add || !!busy} onClick={() => setAdding(true)} data-dash-bench-add="">Add a question</button>}
        </>}
      </div>
      {!running && confirm && <div className="dash-confirm" data-dash-bench-ask="">
        {confirm.versionId === version?.versionId && confirm.estimate.questions > 0 ? <>
          <BenchmarkConfirmation name={version.name} questions={confirm.estimate.questions} />
          <button type="button" className="page-main-act" disabled={!bench.start || !!busy} data-dash-bench-start="" onClick={() => void handle("start", async () => { await bench.start!(confirm.versionId); setConfirm(null); })}>{busy === "start" ? "Starting" : "Start"}</button>
        </> : <p>{confirm.versionId !== version?.versionId ? "The version changed. Ask to run the new version." : "Every question has a result on this version."}</p>}
        <button type="button" className="page-quiet" onClick={() => setConfirm(null)} disabled={busy === "start"}>Cancel</button>
      </div>}
      {generating && bench.generate ? <GenerateQuestions {...bench.generate} version={version} revision={saved?.revision}
        reportKey={state.generation?.reportKey} recentBatchId={recent?.id} reportProblem={state.generation?.reason}
        benchmarkRunning={running} close={() => setGenerating(false)} /> : adding && <form className="dash-bench-form dash-add-question" data-dash-bench-form="" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !running && question.trim() && expected.trim() && bench.add) void handle("add", async () => {
          await bench.add!(question.trim(), expected.trim()); setQuestion(""); setExpected(""); setAdding(false);
        });
      }}>
        <label>Question<textarea maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} required /></label>
        <label>Expected answer<textarea maxLength={240} value={expected} onChange={(event) => setExpected(event.target.value)} required /></label>
        <div className="dash-form-line">
          <button className="page-act" disabled={!!busy || running || !question.trim() || !expected.trim()}>{busy === "add" ? "Saving" : "Save question"}</button>
          {bench.generate && <button type="button" className="page-act" disabled={!!busy || !!confirm} data-dash-generate-open="" onClick={() => setGenerating(true)}>
            {recent ? "Review generated questions" : "Generate from project"}
          </button>}
          <button type="button" className="page-quiet" onClick={() => setAdding(false)} disabled={busy === "add"}>Cancel</button>
        </div>
      </form>}
      {target && <RequestInspector target={target} operation={generating ? "generate" : "benchmark"} versions={state.versions}
        versionId={version?.versionId} versionRevision={saved?.revision} />}
      {questions.length > 0 && <>
        <div className="dash-bench-row dash-bench-head" data-comparison={previous ? "" : undefined}><span>Question</span><span>{previous ? "This version" : "Result"}</span>{previous && <span>Previous version</span>}</div>
        <ul className="page-list dash-bench-list">{questions.slice(0, limit).map((row) => <BenchQuestionRow key={`${version?.versionId}:${row.id}`} row={row} version={version} comparison={previous} />)}</ul>
        {questions.length > limit && <button type="button" className="page-quiet" onClick={() => setLimit((value) => value + 12)} data-dash-bench-more="">Show {count(Math.min(questions.length - limit, 12))} more</button>}
      </>}
    </>}
    {!state && target && <RequestInspector target={target} operation="benchmark" versions={[]} />}
  </section>;
}
