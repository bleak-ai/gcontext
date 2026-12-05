// The Tests view of the project screen: questions that a fresh agent answers from the handbook, on the version the
// person looks at. A row shows the question, what the answer cost (time, files, tokens) and the result; it opens in
// place with what we expected, what we got, and the files the agent opened. Add a test, keep a suggested one (free:
// the files that agents searched for), remove one with Undo, run the tests that have no result, or run one opened test
// (paid, asks first).
// The parts that versions.tsx and the page of one test also use (the pass line, the cost line, the better rule, the run
// buttons, the viewer of agent-trace) live in test-run.tsx.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, CardList, Cost, FileLink, Panel, ResultWord, Row, TextBtn, UndoBar, day, fmtTime, fmtTok, placeName, plural, shortPath, useOpenRow } from "./kit.tsx";
import { AgentTrace, CostLine, RunOne, RunTests, SLOW, done, errorText, notRunOn, passLine, resultOn } from "./test-run.tsx";
import type { Suggestion, Test, TestResult } from "./types.ts";
import "./tests.css";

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
