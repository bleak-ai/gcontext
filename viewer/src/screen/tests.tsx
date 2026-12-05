// The Tests view of the project screen: questions that a fresh agent answers from the handbook, on the version the
// person looks at. A row shows the question, what the answer cost (time, files, tokens) and the result; it opens in
// place with what we expected, what we got, and the files the agent opened. Add a test, keep a suggested one (free:
// the files that agents searched for), remove one with Undo, run the tests that have no result, or run one opened test
// (paid, asks first).
// The parts that versions.tsx also uses (the pass line, the cost line, the better rule, the run button) live here.
import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, CardList, Confirm, Cost, FileLink, Panel, ResultWord, Row, TextBtn, UndoBar, Working, day, fmtTime, fmtTok, placeName, plural, shortPath, useOpenRow } from "./kit.tsx";
import type { ScreenData, Suggestion, Test, TestResult } from "./types.ts";
import "./tests.css";

// ---------- shared with versions.tsx ----------

// A slow or costly answer stands out past these limits.
export const SLOW = { seconds: 30, files: 7, tokens: 8000 };

// The result of a test on a version. A waiting result has no verdict yet, so it counts as not run.
export const resultOn = (test: Test, versionId: string | null): TestResult | null => {
  const result = versionId ? test.results[versionId] : undefined;
  return result ?? null;
};
const done = (result: TestResult | null): result is TestResult => !!result && result.verdict !== "waiting";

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
  if (!done(a) || !done(b)) return 0;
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

// The tests with no result on a version: one model call each when they run.
export const notRunOn = (data: ScreenData, versionId: string | null) =>
  data.tests.list.filter((test) => !resultOn(test, versionId)).length;

const errorText = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

// The button that runs the tests with no result on one version. It says the model calls, then asks once before it
// sends. While the run goes on, a waiting line. versionId null: the files in the handbook now, which no version holds:
// the run saves them first as a new version, and runs every test on it.
export function RunTests({ versionId, label, primary = true, note }: { versionId: string | null; label: string; primary?: boolean; note?: string }) {
  const { data, act } = useScreen();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = notRunOn(data, versionId);
  const job = data.job?.kind === "questions" ? data.job : null;
  if (job?.state === "running") {
    return job.id === versionId || !job.id ? <><Working>The tests run. Each answer comes in when it is ready. The page updates by itself.</Working>
      {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}</> : null;
  }
  if (!n) return null;
  const calls = `${plural(n, "model call")} (Sonnet).`;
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
      ? <Confirm actions={<><Btn onClick={() => void send()} disabled={sending} data={{ "data-run-go": "" }}>{sending ? "Starting" : `Run ${plural(n, "test")}`}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
          <p>A fresh agent answers {n === 1 ? "the question" : `each of the ${n} questions`} from {versionId ? "the saved files" : "the files now, saved first as a new version"}: {calls} The {placeName(data)} does not change.</p>
        </Confirm>
      : <Act><Btn ghost={!primary} onClick={() => setAsking(true)}>{label}</Btn><Cost>{calls}{note ? ` ${note}` : ""}</Cost></Act>}
    {job?.state === "failed" && job.error && (job.id === versionId || !job.id) && <p className="ps-error" role="alert">The last run failed: {job.error}</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}

// The button of one opened test: it runs only that test on the version you look at, one model call. With a result
// there, it says Run again and the new result replaces the old one. It asks once before it sends, as RunTests does.
function RunOne({ test, versionId, saves }: { test: Test; versionId: string | null; saves: boolean }) {
  const { data, act } = useScreen();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const job = data.job?.kind === "questions" ? data.job : null;
  if (job?.state === "running") return job.id === versionId || !job.id ? <><Working>A run of the tests goes on. The result comes in when it is ready.</Working>
    {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}</> : null;
  const again = !!resultOn(test, versionId);
  const calls = `${plural(1, "model call")} (Sonnet).`;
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
          <p>A fresh agent answers this question from {saves ? "the files now, saved first as a new version" : "the saved files"}: {calls}{again ? " The new result replaces the old one." : ""} The {placeName(data)} does not change.</p>
        </Confirm>
      : <Act><Btn ghost onClick={() => setAsking(true)} data={{ "data-run-one-open": "" }}>{again ? "Run again" : "Run this test"}</Btn><Cost>{calls}{saves ? " Saves the files now as a new version." : ""}</Cost></Act>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}

// ---------- the view ----------

type Removal = { test: Test; timer: number };

export function TestsView() {
  const { data, viewed, href, act } = useScreen();
  const [open, toggle] = useOpenRow();
  const [adding, setAdding] = useState(false);
  const [suggesting, setSuggesting] = useState<Suggestion[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A removed test leaves the list at once. The page sends the remove after 6 seconds, or when the person leaves the
  // tab. Undo cancels it.
  const pending = useRef<Removal | null>(null);
  const sendRemove = (test: Test) => act("screen-question-remove", { id: test.id }).catch((failure) => setError(`The test could not be removed: ${errorText(failure)}`));
  useEffect(() => () => {
    const left = pending.current;
    if (left) { window.clearTimeout(left.timer); void sendRemove(left.test); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = (test: Test) => {
    if (pending.current) { window.clearTimeout(pending.current.timer); void sendRemove(pending.current.test); }
    const timer = window.setTimeout(() => {
      pending.current = null;
      void sendRemove(test).finally(() => setRemoval(null));
    }, 6000);
    pending.current = { test, timer };
    setRemoval(pending.current);
    setNotice(null);
    if (open === test.id) toggle(test.id);
  };
  const undo = () => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = null;
    setRemoval(null);
  };

  const tests = data.tests.list.filter((test) => test.id !== removal?.test.id);
  const all = data.tests.list.length;
  // The files now that no version holds have no results: the rows show the results of the closest tested version.
  const tested = testedOf(data, viewed);
  const shownOn = tested.id;
  const shownName = data.versions.list.find((version) => version.id === shownOn)?.name;
  const current = data.versions.list.find((version) => version.id === viewed);
  // Compare with the parent of the version you look at, else with the version in the handbook.
  const other = current?.parentId ?? (data.versions.inHandbook && data.versions.inHandbook !== viewed ? data.versions.inHandbook : null);
  const otherName = data.versions.list.find((version) => version.id === other)?.name;
  const notRun = notRunOn(data, viewed);
  const suggestions = data.tests.suggestions;

  return <>
    <p className="ps-view-intro">
      {!all ? `No tests yet. Add a question that a fresh agent should answer from the ${placeName(data)}.`
        : tested.other && shownName ? <><strong>{passLine(data, shownOn)} on {shownName}.</strong> The {placeName(data)} changed since then, so these are the results of that version.</>
        : <strong>{passLine(data, viewed)}.</strong>}
      {all > 0 && viewed && other && otherName && <> <a href={href({ tab: "versions", sub: "compare", a: other, b: viewed })}>Compare with {otherName}</a></>}
    </p>
    {data.tests.problem && <p className="ps-now">{data.tests.problem}</p>}
    <div className="ps-toolbar">
      <Btn ghost onClick={() => { setAdding(true); setNotice(null); }} disabled={adding} data={{ "data-add-open": "" }}>Add a test</Btn>
      {!suggesting && suggestions.length > 0 && <Btn ghost onClick={() => { setSuggesting(suggestions); setNotice(null); }} data={{ "data-suggest": "" }}>Suggest tests</Btn>}
    </div>
    {adding && <AddForm onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setNotice("Added. It is not run yet."); }} />}
    {suggesting && <SuggestPanel items={suggesting} onClose={() => setSuggesting(null)} />}
    {removal && <UndoBar onUndo={undo}>Removed <q>{removal.test.question}</q></UndoBar>}
    {error && <p className="ps-error" role="alert">{error}</p>}
    {tests.length > 0 && <CardList>{tests.map((test) => {
      const result = resultOn(test, shownOn);
      return <Row key={test.id} id={test.id} open={open === test.id} onToggle={() => toggle(test.id)}
        title={test.question} meta={done(result) ? <CostLine result={result} /> : undefined}
        side={<ResultWord verdict={result?.verdict ?? null} />}>
        <TestDetail test={test} result={result} onRemove={() => remove(test)} of={tested.other ? shownName : undefined}
          run={<RunOne test={test} versionId={viewed} saves={!viewed && !!data.versions.changed} />} />
      </Row>;
    })}</CardList>}
    {tests.length > 0 && <div className="ps-run-row">
      <RunTests versionId={viewed} primary={notRun > 0}
        label={!viewed && data.versions.changed ? (all === 1 ? "Run the test on the files now" : `Run all ${all} tests on the files now`)
          : notRun < all ? `Run the ${plural(notRun, "test")} not run yet` : all === 1 ? "Run the test" : `Run all ${all} tests`}
        note={!viewed && data.versions.changed ? "Saves the files now as a new version." : undefined} />
    </div>}
    {notice && <p className="ps-done" role="status">{notice}</p>}
  </>;
}

// ---------- one test, opened ----------

// of: the name of the version the result comes from, when it is not the one you look at.
// run: the button that runs only this test.
function TestDetail({ test, result, onRemove, of, run }: { test: Test; result: TestResult | null; onRemove: () => void; of?: string; run: ReactNode }) {
  const { data, href, sessionHref } = useScreen();
  const intent = test.intentId ? data.intents.list.find((item) => item.id === test.intentId) : undefined;
  return <>
    {intent && <p className="ps-tests-intent">Tests the intent <a href={href({ open: intent.id })}>{intent.name}</a></p>}
    <h3 className="ps-sub">We expected</h3>
    {test.expectedFile ? <div><FileLink path={test.expectedFile} /></div> : <blockquote>{test.expected}</blockquote>}
    <h3 className="ps-sub">We got{of && result ? ` on ${of}` : ""}</h3>
    {!result ? <div className="ps-faint">Not run yet on this version.</div>
      : result.verdict === "waiting" ? <div className="ps-faint">The answer is not graded yet.</div>
      : <>
        {result.citedFile ? <div><FileLink path={result.citedFile} /></div> : <div className="ps-faint">The answer names no file.</div>}
        {result.answer && <blockquote>{result.answer}</blockquote>}
      </>}
    {done(result) && <>
      <h3 className="ps-sub">Result</h3>
      <div className={`ps-result-big ${result.verdict === "found" ? "ok" : "bad"}`}>{resultSentence(test, result)}</div>
      {result.files.length > 0 && <>
        <p className="ps-now ps-opened-head">The files it opened, in order:</p>
        <ol className="ps-opened">{result.files.map((file, index) => <li key={`${file.path}-${index}`}><FileLink path={file.path} /><span>{fmtTok(file.tokens)} tokens</span></li>)}</ol>
      </>}
    </>}
    {result?.trace && <AgentTrace project={data.key} trace={result.trace} />}
    {run}
    <div className="ps-act ps-remove-row">
      {test.from && <TextBtn tight href={sessionHref(test.from.sessionId)}>From the session of {day(test.from.startedAt)}</TextBtn>}
      <ActEnd><Cost>Not a good test?</Cost><TextBtn tight onClick={onRemove} data={{ "data-remove": test.id }}>Remove it</TextBtn></ActEnd>
    </div>
  </>;
}

// What the agent did: the recorded model call of the result, with the viewer of agent-trace. The viewer server serves
// the recorded runs of the project at /workspace/trace/<project key> (viewer/server/trace.ts). Inline under the result,
// opened on that call, or in a new tab on the page of agent-trace for that one run. A result saved before the bench kept
// its call has no trace, and then nothing shows.
function AgentTrace({ project, trace }: { project: string; trace: { runId: string; callId: string } }) {
  const [shown, setShown] = useState(false);
  const base = traceBase(project);
  useTraceViewer(shown, base);
  return <div className="ps-trace" data-trace={trace.callId}>
    <div className="ps-act">
      <TextBtn tight onClick={() => setShown((now) => !now)} data={{ "data-trace-show": trace.callId }}>{shown ? "Hide what the agent did" : "See what the agent did"}</TextBtn>
      <a className="ps-text-btn tight" href={`${base}/view/${encodeURIComponent(trace.runId)}?call=${encodeURIComponent(trace.callId)}`} target="_blank" rel="noopener" data-trace-tab="">Open in a new tab</a>
    </div>
    {shown && createElement("agent-trace", { src: base, run: trace.runId, call: trace.callId, theme: "dark" })}
  </div>;
}

// The run of the tests while it goes on: the same viewer, on the recorded run that the bench writes now. The element and
// the page of agent-trace keep a live connection while the run has not ended, so new calls and answers come in as they
// happen. It shows only when the server knows the run id (job.traceRunId). When the job ends, the waiting line and this
// part leave the page, and the finished result has its own links.
function LiveTrace({ project, runId }: { project: string; runId: string }) {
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
function useTraceViewer(shown: boolean, base: string) {
  useEffect(() => {
    if (!shown || customElements.get("agent-trace") || document.querySelector("script[data-agent-trace]")) return;
    const script = document.createElement("script");
    script.type = "module"; script.src = `${base}/viewer.js`; script.dataset.agentTrace = "";
    document.head.append(script);
  }, [shown, base]);
}

// The sentence of the result: passed, passed but slow (with what made it slow), or missed with the two files.
function resultSentence(test: Test, result: TestResult): string {
  if (result.verdict === "found") {
    if (result.files.length >= SLOW.files) return `Passed, but slow: the agent opened ${plural(result.files.length, "file")} to find it.`;
    if (result.tokens != null && result.tokens >= SLOW.tokens) return `Passed, but slow: the agent read ${fmtTok(result.tokens)} tokens to find it.`;
    if (result.seconds != null && result.seconds >= SLOW.seconds) return `Passed, but slow: the agent took ${fmtTime(result.seconds)} to find it.`;
    return test.expectedFile ? "Passed: the agent found the right file." : "Passed: the agent gave the expected answer.";
  }
  const cited = result.citedFile ? shortPath(result.citedFile) : null;
  if (!test.expectedFile) return cited ? `Missed: the agent answered from ${cited}, without the expected answer.` : "Missed: the agent did not give the expected answer.";
  const expected = shortPath(test.expectedFile);
  if (!cited) return `Missed: the agent did not find ${expected}.`;
  if (result.citedFile === test.expectedFile) return `Missed: the agent answered from ${cited}, but the answer did not match.`;
  return `Missed: the agent answered from ${cited} instead of ${expected}.`;
}

// ---------- add a test ----------

const INTENT_ID = /^r\d{1,6}$/;

function AddForm({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const { data, act } = useScreen();
  const files = (data.map?.files ?? []).map((file) => file.path).sort();
  const [question, setQuestion] = useState("");
  const [intent, setIntent] = useState("");
  const [file, setFile] = useState(files.slice().sort((a, b) => a.split("/").length - b.split("/").length).find((path) => path.endsWith("/index.md")) ?? files[0] ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const intents = data.intents.list.filter((item) => INTENT_ID.test(item.id));
  const save = async () => {
    if (!question.trim() || !file.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await act("screen-question-add", { question: question.trim(), expectedFile: file.trim(), ...(intent ? { intent } : {}) });
      onAdded();
    } catch (failure) { setError(errorText(failure)); setSaving(false); }
  };
  return <Panel title="Add a test">
    <div data-add-panel="">
      <label className="ps-field"><span>Question</span>
        <input ref={input} type="text" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="What should a fresh agent be able to answer?" autoComplete="off" data-add-q="" />
      </label>
      <div className="ps-field-row">
        <label className="ps-field"><span>Tests the intent</span>
          <select value={intent} onChange={(event) => setIntent(event.target.value)}>
            <option value="">No intent</option>
            {intents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="ps-field"><span>Expected file</span>
          {files.length
            ? <select value={file} onChange={(event) => setFile(event.target.value)}>{files.map((path) => <option key={path} value={path}>{path}</option>)}</select>
            : <input type="text" value={file} onChange={(event) => setFile(event.target.value)} placeholder="handbook/index.md" autoComplete="off" />}
        </label>
      </div>
      <Act>
        <Btn onClick={() => void save()} disabled={!question.trim() || !file.trim() || saving} data={{ "data-add-save": "" }}>{saving ? "Adding" : "Add the test"}</Btn>
        <Btn ghost onClick={onClose}>Cancel</Btn>
      </Act>
      {error && <p className="ps-error" role="alert">{error}</p>}
    </div>
  </Panel>;
}

// ---------- suggested tests ----------

// The free suggestions: files that agents needed and had to search for. Keep adds the test, Drop hides it for this visit.
function SuggestPanel({ items, onClose }: { items: Suggestion[]; onClose: () => void }) {
  const { data, href, sessionHref, act } = useScreen();
  const [state, setState] = useState<Record<string, "kept" | "dropped" | "saving">>({});
  const [error, setError] = useState<string | null>(null);
  const keep = async (item: Suggestion) => {
    setState((now) => ({ ...now, [item.key]: "saving" }));
    setError(null);
    try {
      await act("screen-question-add", {
        question: item.question, expectedFile: item.expectedFile,
        ...(/^[0-9a-f-]{8,64}:[A-Za-z0-9_-]{1,40}$/.test(item.intentRef) ? { session: item.intentRef } : {}),
        ...(item.intentId && INTENT_ID.test(item.intentId) ? { intent: item.intentId } : {}),
      });
      setState((now) => ({ ...now, [item.key]: "kept" }));
    } catch (failure) {
      setState((now) => { const next = { ...now }; delete next[item.key]; return next; });
      setError(errorText(failure));
    }
  };
  return <Panel title="Proposed tests">
    <div className="ps-card-list" data-suggest-panel="">
      {items.map((item) => {
        const intent = item.intentId ? data.intents.list.find((entry) => entry.id === item.intentId) : undefined;
        const decided = state[item.key];
        return <div key={item.key} className={`ps-proposal${decided === "kept" || decided === "dropped" ? " decided" : ""}`}>
          <div className="ps-row-title">{item.question}</div>
          <div className="ps-row-meta">
            {intent && <>Tests <a href={href({ open: intent.id })}>{intent.name}</a> · </>}expects <span className="ps-file">{shortPath(item.expectedFile)}</span>
          </div>
          <div className="ps-why-line">Why: {item.why}{item.startedAt && <> <a href={sessionHref(item.sessionId)}>See the session of {day(item.startedAt)}</a></>}</div>
          <Act>{decided === "kept" ? <span className="ps-done ps-inline">Kept. It is in the list.</span>
            : decided === "dropped" ? <span className="ps-faint">Dropped.</span>
            : <><Btn ghost onClick={() => void keep(item)} disabled={decided === "saving"} data={{ "data-keep": item.key }}>Keep</Btn>
              <Btn ghost onClick={() => setState((now) => ({ ...now, [item.key]: "dropped" }))} disabled={decided === "saving"}>Drop</Btn></>}
          </Act>
        </div>;
      })}
    </div>
    {error && <p className="ps-error" role="alert">{error}</p>}
    <Act><Btn ghost onClick={onClose}>Close</Btn></Act>
  </Panel>;
}
