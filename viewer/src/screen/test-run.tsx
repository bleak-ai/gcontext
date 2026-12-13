// The parts of a test run that more than one view uses: the Tests list (tests.tsx), the page of one test
// (test-page.tsx) and the Versions tab (versions.tsx). The pass line, the cost line, the better rule, the buttons that
// run the tests or one test, and the viewer of agent-trace for a recorded run.
import { createElement, useEffect, useState, type ReactNode } from "react";
import { useScreen } from "./index.tsx";
import { Act, Btn, Confirm, Cost, TextBtn, Working, fmtTime, fmtTok, placeName, plural } from "./kit.tsx";
import type { ScreenData, Test, TestResult } from "./types.ts";
import "./tests.css";

// A slow or costly answer stands out past these limits.
export const SLOW = { seconds: 30, files: 7, tokens: 8000 };

// The result of a test on a version. A waiting result has no verdict yet, so it counts as not run.
export const resultOn = (test: Test, versionId: string | null): TestResult | null => {
  const result = versionId ? test.results[versionId] : undefined;
  return result ?? null;
};
export const done = (result: TestResult | null): result is TestResult => !!result && (!!result.grade || result.status === "needs-decision" || result.verdict !== "waiting");

export type Totals = { run: number; found: number; seconds: number | null; tokens: number | null };
// The sums over the tests that ran. Time and tokens only when every result that ran has them.
export function totals(tests: Test[], versionId: string | null): Totals {
  const results = tests.map((test) => resultOn(test, versionId)).filter(done);
  const sum = (pick: (result: TestResult) => number | null) => results.length && results.every((result) => pick(result) != null)
    ? results.reduce((total, result) => total + pick(result)!, 0) : null;
  return { run: results.length, found: results.filter((result) => result.verdict === "found").length, seconds: sum((result) => result.seconds), tokens: sum((result) => result.tokens) };
}

// Always out of all the tests, so two versions can be compared: "3 of 8 pass, 2 not run".
export function passLine(data: ScreenData, versionId: string | null): string {
  const all = data.tests.list.length;
  const { run, found } = totals(data.tests.list, versionId);
  if (!run) return "Not tested";
  return `${found} of ${all} pass${run < all ? `, ${all - run} not run` : ""}`;
}

// "1 min 55 s · 32k tokens", or the part that is known, or nothing.
export const sumLine = ({ seconds, tokens }: Pick<Totals, "seconds" | "tokens">) =>
  [seconds != null ? fmtTime(seconds) : null, tokens != null ? `${fmtTok(tokens)} tokens` : null].filter(Boolean).join(" · ");

// "21 s · 6 files · 1.9k tokens", each part only when the result has it, a heavy part in the warn color.
export function CostLine({ result }: { result: TestResult }) {
  const parts: ReactNode[] = [];
  const heavy = (over: boolean, text: string) => <span key={text} className={over ? "ps-heavy" : undefined}>{text}</span>;
  if (result.seconds != null) parts.push(heavy(result.seconds >= SLOW.seconds, fmtTime(result.seconds)));
  if (result.files.length) parts.push(heavy(result.files.length >= SLOW.files, plural(result.files.length, "file")));
  if (result.tokens != null) parts.push(heavy(result.tokens >= SLOW.tokens, `${fmtTok(result.tokens)} tokens`));
  if (!parts.length) return null;
  return <>{parts.flatMap((part, index) => index ? [" · ", part] : [part])}</>;
}

// Which of two results is better: -1 the first, 1 the second, 0 no real difference.
// A pass beats a miss. Else 15 percent fewer tokens. Else 15 percent and 5 seconds less time.
export function better(a: TestResult | null, b: TestResult | null): number {
  if (!done(a) || !done(b) || a.verdict === "waiting" || b.verdict === "waiting" || a.method !== b.method || a.rev !== b.rev) return 0;
  if (a.grade && a.revision && a.revision === b.revision && a.grade !== b.grade) return 0;
  if (a.verdict !== b.verdict) return a.verdict === "found" ? -1 : 1;
  if (a.verdict === "missed") return 0;
  return betterCost(a, b);
}
export function betterCost(a: Pick<TestResult, "tokens" | "seconds">, b: Pick<TestResult, "tokens" | "seconds">): number {
  const apart = (x: number, y: number) => Math.max(x, y) > 0 && Math.abs(x - y) / Math.max(x, y) >= 0.15;
  if (a.tokens != null && b.tokens != null && apart(a.tokens, b.tokens)) return a.tokens < b.tokens ? -1 : 1;
  if (a.seconds != null && b.seconds != null && apart(a.seconds, b.seconds) && Math.abs(a.seconds - b.seconds) >= 5) return a.seconds < b.seconds ? -1 : 1;
  return 0;
}

// The tests with no result on a version: one model call each when they run, and one more for the point check of each
// answer that cites real text.
function dueTests(data: ScreenData, versionId: string | null) {
  return data.tests.list.filter(test => {
    const row = resultOn(test,versionId);
    return test.callRange?.max !== 0 && (!row || row.fileCheck || row.reasonCode === "check-failed");
  });
}
export const notRunOn = (data: ScreenData, versionId: string | null) => dueTests(data,versionId).length;

function callsOf(tests: Test[]) {
  const min = tests.reduce((n,t) => n + (t.callRange?.min ?? 1),0);
  const max = tests.reduce((n,t) => n + (t.callRange?.max ?? 2),0);
  const range = min === max ? min : min === 1 && max === 2 ? "1 or 2" : `${min} to ${max}`;
  return `${range} model calls (Sonnet).`;
}

export const errorText = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

// The button that runs the tests with no result on one version. It says the model calls, then asks once before it
// sends. While the run goes on, a waiting line. versionId null: the files in the handbook now, which no version holds:
// the run saves them first as a new version, and runs every test on it.
export function RunTests({ versionId, label, primary = true, note, versionName }: { versionId: string | null; label: string; primary?: boolean; note?: string; versionName?: string }) {
  const { data, act } = useScreen();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const due = dueTests(data, versionId);
  const n = due.length;
  const job = data.job?.kind === "questions" ? data.job : null;
  if (job?.state === "running") {
    return job.id === versionId || !job.id ? <><Working>The tests run. Each answer comes in when it is ready. The page updates by itself.</Working>
      {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}</> : null;
  }
  if (!n) return null;
  if (data.check.folderAvailable === false) return <p>Restore the project folder at <code>{data.root}</code> to run the tests.</p>;
  const retrying = due.some(t => resultOn(t,versionId)?.reasonCode === "check-failed");
  const hasFileCheck = due.some(test => resultOn(test, versionId)?.fileCheck);
  let action = label;
  if (retrying) action = n === 1 ? "Retry the failed check" : `Run ${plural(n, "test")}, including failed checks`;
  else if (hasFileCheck) action = n === 1 ? "Check the answer" : `Check ${n} answers`;
  if ((retrying || hasFileCheck) && versionName) action += ` on ${versionName}`;
  const confirmAction = retrying || hasFileCheck || versionName ? action : `Run ${plural(n, "test")}`;
  const single = n === 1 ? due[0] : null;
  const ref = single ? resultOn(single, versionId)?.effectiveReference ?? single.reference : null;
  const answer = ref?.answer ?? single?.expected;
  const source = ref?.source ?? (ref?.mine ? null : single?.expectedFile);
  const calls = callsOf(due);
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await act("screen-questions-run", { ...(versionId ? { versionId } : {}), expect: n, confirmed: true });
      setAsking(false);
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  return <div data-run-tests={versionId ?? "handbook"}>
    {asking
      ? <Confirm actions={<><Btn onClick={() => void send()} disabled={sending} data={{ "data-run-go": "" }}>{sending ? "Starting" : confirmAction}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
          {single && <>
            <p><strong>{single.question}</strong></p>
            {answer && <p>Expected answer: {answer}</p>}
            {source ? <p>Expected source: <code>{source}{ref?.source && ref.line != null ? `:${ref.line}` : ""}</code></p>
              : ref?.mine && <p>Your words{ref.quote && <>: <q>{ref.quote}</q></>}</p>}
          </>}
          <p>A fresh agent answers {n === 1 ? "the question" : `each of the ${n} questions`} from {versionId ? "the saved files" : "the files now, saved first as a new version"}: {calls} The {placeName(data)} does not change.</p>
        </Confirm>
      : <Act><Btn ghost={!primary} onClick={() => setAsking(true)}>{action}</Btn><Cost>{calls}{note ? ` ${note}` : ""}</Cost></Act>}
    {job?.state === "failed" && job.error && (job.id === versionId || !job.id) && <p className="ps-error" role="alert">The last run failed: {job.error}</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}

// The button of one opened test: it runs only that test on the version you look at, one model call. With a result
// there, it says Run again and the new result replaces the old one. It asks once before it sends, as RunTests does.
// label: the words of the button when the test has no result there, for example "Run this test on the draft".
export function RunOne({ test, versionId, saves, primary = false, label = "Run this test" }: { test: Test; versionId: string | null; saves: boolean; primary?:boolean; label?: string }) {
  const { data, act } = useScreen();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const job = data.job?.kind === "questions" ? data.job : null;
  if (job?.state === "running") return job.id === versionId || !job.id ? <><Working>A run of the tests goes on. The result comes in when it is ready.</Working>
    {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}</> : null;
  if (data.check.folderAvailable === false) return <p>Restore the project folder at <code>{data.root}</code> to run this test.</p>;
  const again = !!resultOn(test, versionId);
  const calls = callsOf([test]);
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await act("screen-questions-run", { ...(versionId ? { versionId } : {}), questionId: test.id, expect: 1, confirmed: true });
      setAsking(false);
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  return <div data-run-one={test.id}>
    {asking
      ? <Confirm actions={<><Btn onClick={() => void send()} disabled={sending} data={{ "data-run-one-go": "" }}>{sending ? "Starting" : again ? "Run it again" : "Run it"}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
          <p>A fresh agent answers this question from {saves ? "the files now, saved first as a new version" : "the saved files"}: {calls}{again ? " Both runs stay in History." : ""} The {placeName(data)} does not change.</p>
        </Confirm>
      : <Act><Btn ghost={!primary} onClick={() => setAsking(true)} data={{ "data-run-one-open": "" }}>{again && label === "Run this test" ? "Run again" : label}</Btn><Cost>{calls}{saves ? " Saves the files now as a new version." : ""}</Cost></Act>}
    {job?.state === "failed" && job.error && (job.id === versionId || !job.id) && <p className="ps-error" role="alert" data-run-failed="">The last run failed: {job.error}</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}

// What the agent did: one link to the page of agent-trace for the recorded run of the result, opened on its call, in a
// new tab. The viewer server serves the recorded runs of the project at /workspace/trace/<project key>
// (viewer/server/trace.ts). A result saved before the bench kept its call has no trace, and then nothing shows.
export function AgentTrace({ project, trace }: { project: string; trace: { runId: string; callId: string } }) {
  const base = traceBase(project);
  return <div className="ps-trace" data-trace={trace.callId}>
    <div className="ps-act">
      <a className="ps-text-btn tight" href={`${base}/view/${encodeURIComponent(trace.runId)}?call=${encodeURIComponent(trace.callId)}`} target="_blank" rel="noopener" data-trace-tab="">See the trace ↗</a>
    </div>
  </div>;
}

// The run of the tests while it goes on: the same viewer, on the recorded run that the bench writes now. The element and
// the page of agent-trace keep a live connection while the run has not ended, so new calls and answers come in as they
// happen. It shows only when the server knows the run id (job.traceRunId). When the job ends, the waiting line and this
// part leave the page, and the finished result has its own links.
export function LiveTrace({ project, runId }: { project: string; runId: string }) {
  const [shown, setShown] = useState(false);
  const base = traceBase(project);
  useTraceViewer(shown, base);
  return <div className="ps-trace" data-live-trace={runId}>
    <div className="ps-act">
      <TextBtn tight onClick={() => setShown((now) => !now)} data={{ "data-live-show": runId }}>{shown ? "Hide the live run" : "Watch it live"}</TextBtn>
      <a className="ps-text-btn tight" href={`${base}/view/${encodeURIComponent(runId)}`} target="_blank" rel="noopener" data-live-tab="">Open in a new tab</a>
    </div>
    {shown && createElement("agent-trace", { src: base, run: runId, theme: "dark" })}
  </div>;
}

const traceBase = (project: string) => `/workspace/trace/${encodeURIComponent(project)}`;

// The viewer script defines <agent-trace> once for the page, the first time a viewer opens.
let failedViewerLoads = 0;

function useTraceViewer(shown: boolean, base: string) {
  useEffect(() => {
    if (!shown || customElements.get("agent-trace") || document.querySelector("script[data-agent-trace]")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = `${base}/viewer.js${failedViewerLoads ? `?retry=${failedViewerLoads}` : ""}`;
    script.dataset.agentTrace = "";
    script.onerror = () => {
      failedViewerLoads++;
      script.remove();
    };
    document.head.append(script);
  }, [shown, base]);
}
