// The Tests view of the project screen: the list of the prototype tests-v1 (d-01, d-02, d-11, m-01). A test is a
// question that a fresh agent answers from the handbook (or the project), on the version the person looks at.
//
// The line "29 tests. 4 have a result.", the run of the tests with no result, and Suggest tests (the generator: it asks
// once, 1 or 2 model calls, Opus; with a draft to review it opens the review and makes no call). The chips filter by
// kind, or to the tests that come from your corrections. The rows stand in groups by status, in this order: Needs your
// decision, Missed, Found in another file, Found, Not run yet. A group with no test does not show.
//
// A row opens in place on the short form: expected next to actual, the reason, "Open the full test" (the page of
// test-page.tsx), "Run again", and "Not a good test?" (a reason, then edit the expected answer on the page, or remove
// the test with Undo). The short form is drawn here: the card parts of test-page.tsx did not exist when it was built.
// The card of Not a good test? is the one of test-page.tsx.
// The parts that versions.tsx and the page of one test also use live in test-run.tsx.
import { createContext, useContext, useState } from "react";
import { currentFilesUnavailable, testedOf, useScreen } from "./index.tsx";
import { Btn, CardList, Confirm, Cost, Icon, Panel, Row, StatusWord, TextBtn, UndoBar, Working, day, fmtTime, fmtTokFine, placeName, plural, shortPath, useOpenRow, type IconName } from "./kit.tsx";
import { AgentTrace, LiveTrace, RunOne, RunTests, done, errorText, notRunOn, resultOn } from "./test-run.tsx";
import type { Test, TestKind, TestResult } from "./types.ts";
import { plainClick, startEditor } from "./test-expected.tsx";
import { NotGood } from "./test-page.tsx";
import "./tests.css";

// ---------- the words of the list ----------

const KINDS: Array<[TestKind, string, string]> = [
  ["overview", "Overview", "The big picture of one part of the project."],
  ["system", "System", "How a part is built, and what it is made of."],
  ["how", "How", "How to do one task."],
  ["process", "Process", "The steps of a piece of work, in order."],
  ["why", "Why", "The reason behind a decision."],
  ["rule", "Rule", "What the agent must do, or must not do."],
  ["state", "State", "What is true right now. These tests go out of date first."],
];
const kindName = (kind: TestKind) => KINDS.find(([key]) => key === kind)?.[1] ?? kind;
type Filter = TestKind | "all" | "yours";
// Static renders can start with the selection held before a list refresh.
export const InitialTestsFilter = createContext<Filter>("all");

type GroupKey = "unchecked" | "pass" | "decide" | "missed" | "two" | "found" | "none";
// The group of a result. An old result with no status goes by its verdict.
function groupOf(result: TestResult | null): GroupKey {
  if (!done(result)) return "none";
  if (result.grade) return {pass:"pass",miss:"missed",decision:"decide",unchecked:"unchecked"}[result.grade] as GroupKey;
  switch (result.status) {
    case "not-in-context": case "opposite": case "needs-decision": case "found-now": return "decide";
    case "found-elsewhere": return "two";
    case "missed": return "missed";
    case "found": return "found";
    default: return result.verdict === "found" ? "found" : "missed";
  }
}
const GROUPS: Array<{ key: GroupKey; icon: IconName; tone: string; name: string }> = [
  { key: "decide", icon: "problems", tone: "bad", name: "Needs your decision" },
  { key: "missed", icon: "x", tone: "bad", name: "Missed" },
  { key: "unchecked", icon:"clock", tone:"muted", name:"Could not check" },
  { key: "pass", icon:"check", tone:"ok", name:"Passed" },
  { key: "two", icon: "copy", tone: "muted", name: "Found in another file" },
  { key: "found", icon: "check", tone: "ok", name: "Found" },
  { key: "none", icon: "clock", tone: "faint", name: "Not run yet" },
];
function groupHelp(key: GroupKey, tests: Test[], shownOn: string | null, shownName: string | undefined): string {
  if (tests.some(t => resultOn(t,shownOn)?.grade)) return "";
  if (key === "decide") {
    const said = tests.every((test) => ["not-in-context", "opposite"].includes(resultOn(test, shownOn)?.status ?? ""));
    return said ? "The context does not say what you said." : "Look at the answer of the agent, and decide if it is right.";
  }
  if (key === "missed") return "A file holds the answer, but the agent did not find it.";
  if (key === "two") return "The agent found the answer, but not in the file we expected. The fact is in two places.";
  if (key === "found") return "The agent answered from the expected file.";
  return shownName ? `No result on ${shownName}.` : "No result yet.";
}

// "16 steps · 133.6k tokens · 26 s", each part only when the result has it. An old result counts the files it opened.
function runCost(result: TestResult): string {
  const parts = [
    result.steps != null ? plural(result.steps, "step") : result.files.length ? plural(result.files.length, "file") : null,
    result.tokens != null ? `${fmtTokFine(result.tokens)} tokens` : null,
    result.seconds != null ? fmtTime(result.seconds) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

// "from your correction on 3 Dec" (the test asks what no file says yet), or "you corrected this on 3 Dec".
function yours(test: Test): string | null {
  const corrections = test.corrections;
  const last = corrections[corrections.length - 1];
  if (!last) return null;
  const on = last.at ? ` on ${day(last.at)}` : "";
  return `${test.reference.mine ? "from your correction" : "you corrected this"}${on}`;
}

// ---------- the view ----------

export function TestsView() {
  const { data, viewed, href, act } = useScreen();
  const [open, toggle] = useOpenRow();
  const [selectedFilter, setFilter] = useState<Filter>(useContext(InitialTestsFilter));
  const [removed, setRemoved] = useState<Test | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const list = data.tests.list;
  const all = list.length;
  const unavailable = currentFilesUnavailable(data, viewed);
  // The files now that no version holds have no results: the rows show the results of the closest tested version.
  const tested = testedOf(data, viewed);
  const shownOn = tested.id;
  const shownName = data.versions.list.find((version) => version.id === shownOn)?.name;
  const current = data.versions.list.find((version) => version.id === viewed);
  // Compare with the parent of the version you look at, else with the version in the handbook.
  const other = current?.parentId ?? (data.versions.inHandbook && data.versions.inHandbook !== viewed ? data.versions.inHandbook : null);
  const otherName = data.versions.list.find((version) => version.id === other)?.name;
  const withResult = list.filter((test) => done(resultOn(test, shownOn))).length;
  const notRun = notRunOn(data, viewed);
  const draft = data.tests.suggest.draft;

  const count = (key: Filter) => key === "all" ? all : key === "yours" ? list.filter((test) => test.corrections.length).length : list.filter((test) => test.kind === key).length;
  const filter = count(selectedFilter) ? selectedFilter : "all";
  const shown = list.filter((test) => filter === "all" || (filter === "yours" ? test.corrections.length > 0 : test.kind === filter));
  const kinds = KINDS.filter(([key]) => count(key) > 0);
  const help = filter === "all" ? null : filter === "yours" ? "Tests that come from a moment when you corrected the agent. These are the most important ones." : KINDS.find(([key]) => key === filter)?.[2];

  // A failure shows in the card of Not a good test?.
  const remove = async (test: Test, why: string) => {
    setError(null);
    setNotice(null);
    await act("screen-test-retire", { id: test.id, why });
    setRemoved(test);
    if (open === test.id) toggle(test.id);
  };
  const undo = async (test: Test) => {
    setError(null);
    try { await act("screen-test-restore", { id: test.id }); setRemoved(null); } catch (failure) { setError(`The test could not come back: ${errorText(failure)}`); }
  };

  return <div data-tests-list="">
    <p className="ps-view-intro ps-tests-summary">
      {unavailable ? `${plural(all, "saved test")}. Current files unavailable.` : !all ? `No tests yet. Suggest tests: an agent writes questions from the ${placeName(data)} and your sessions.`
        : <><strong>{plural(all, "test")}. {withResult} {withResult === 1 ? "has" : "have"} a result{tested.other && shownName ? ` on ${shownName}` : ""}.</strong>
          {tested.other && shownName && <> The {placeName(data)} changed since then, so these are the results of that version.</>}
          {draft && draft.kept > 0 && <> An agent wrote {draft.kept >= all ? "them" : `${draft.kept} of them`} on {day(draft.at)} from the {placeName(data)} and your sessions.</>}
          {viewed && other && otherName && <> <a href={href({ tab: "versions", sub: "compare", a: other, b: viewed })}>Compare with <span className="ps-keep">{otherName}</span></a></>}</>}
    </p>
    {data.tests.problem && <p className="ps-now">{data.tests.problem}</p>}
    <div className="ps-tests-tools">
      {!unavailable && all > 0 && notRun > 0 && <RunTests versionId={viewed}
        label={!viewed && data.versions.changed ? (notRun === 1 ? "Run the test on the files now" : `Run ${notRun === all ? "all " : ""}${notRun} tests on the files now`)
          : notRun === 1 ? "Run the test with no result" : `Run the ${notRun} tests with no result`}
        note={!viewed && data.versions.changed ? "Saves the files now as a new version." : undefined} />}
      <SuggestTests onKept={setNotice} />
    </div>
    {notice && <p className="ps-done" role="status">{notice}</p>}
    {removed && <UndoBar onUndo={() => void undo(removed)}>Removed test {removed.n}.</UndoBar>}
    {error && <p className="ps-error" role="alert">{error}</p>}
    {all > 0 && (kinds.length > 0 || count("yours") > 0) && <>
      <div className="ps-kinds" role="group" aria-label="Show tests of one kind">
        <KindChip on={filter === "all"} name="All" n={all} onClick={() => setFilter("all")} id="all" />
        {kinds.map(([key, name]) => <KindChip key={key} on={filter === key} name={name} n={count(key)} onClick={() => setFilter(key)} id={key} />)}
        {count("yours") > 0 && <><span className="ps-kind-sep" /><KindChip on={filter === "yours"} name="Your corrections" n={count("yours")} onClick={() => setFilter("yours")} id="yours" /></>}
      </div>
      {help && <p className="ps-kind-help">{help}</p>}
    </>}
    {GROUPS.map((group) => {
      const tests = shown.filter((test) => groupOf(resultOn(test, shownOn)) === group.key);
      if (!tests.length) return null;
      return <section key={group.key} className="ps-test-group" data-group={group.key}>
        <div className="ps-group-head">
          <Icon name={group.icon} className={`ps-tone-${group.tone}`} />
          <div>
            <div className="ps-group-name">{unavailable ? "Saved tests" : group.name}<span className="ps-group-count">{tests.length}</span></div>
            <div className="ps-group-help">{unavailable ? "Open a test to review its expected answer." : groupHelp(group.key, tests, shownOn, shownName)}</div>
          </div>
        </div>
        <CardList>{tests.map((test) => {
          const result = resultOn(test, shownOn);
          const ran = done(result);
          return <Row key={test.id} id={test.id} open={open === test.id} onToggle={() => toggle(test.id)} className="ps-test-row"
            title={test.question} meta={<RowMeta test={test} />}
            side={<span className="ps-test-side" data-test-side={test.id}>
              {!unavailable && <StatusWord result={ran ? result : null} />}
              {ran && runCost(result) && <span className={`ps-row-cost${result.heavy ? " ps-heavy" : ""}`} data-heavy={result.heavy ?? undefined}>{runCost(result)}</span>}
            </span>}>
            <ShortForm test={test} result={ran ? result : null} onRemove={(why) => remove(test, why)} />
          </Row>;
        })}</CardList>
      </section>;
    })}
  </div>;
}

function KindChip({ on, name, n, onClick, id }: { on: boolean; name: string; n: number; onClick: () => void; id: string }) {
  return <button type="button" className="ps-kind" aria-pressed={on} onClick={onClick} data-kind={id}>{name} <i>{n}</i></button>;
}

// Rule · Orchestrate big multi-agent build tasks · from your correction on 3 Dec. An older test with no kind says the
// file it expects.
function RowMeta({ test }: { test: Test }) {
  const said = yours(test);
  const parts = [test.kind ? kindName(test.kind) : null, test.work].filter(Boolean) as string[];
  if (!parts.length && test.expectedFile) parts.push(`Expects ${shortPath(test.expectedFile)}`);
  if (!parts.length && !said) return null;
  return <>{parts.join(" · ")}{said && <>{parts.length ? " · " : ""}<span className="ps-yours">{said}</span></>}</>;
}

// ---------- the short form: one test, opened in the list ----------

function ShortForm({ test, result, onRemove }: { test: Test; result: TestResult | null; onRemove: (why: string) => Promise<void> }) {
  const { data, viewed, href } = useScreen();
  const [bad, setBad] = useState(false);
  const unavailable = currentFilesUnavailable(data, viewed);
  const ref = result?.effectiveReference ?? test.reference;
  const firstSaid = test.corrections[0];
  const conflictAt = test.conflict ? `${test.conflict.file}${test.conflict.line != null ? `:${test.conflict.line}` : ""}` : null;
  const nothing = !!result && !result.grade && !result.citedFile;
  const actualTone = !result ? "" : nothing ? "miss" : result.status === "found-elsewhere" ? "other" : result.verdict === "missed" ? "miss" : "";
  const reason = !result ? null : test.conflict && nothing ? "You decide which one is true." : result.reason || null;
  const next = result?.reasonCode && {
    "complete":"", "source-updated":"", "update-source":"Update the test", duplicate:"Clean the duplicate",
    "missing-content":"Propose changes", "hard-to-find":"Propose changes", "answer-missed":result.checkedWrong ? "Run again" : "Edit the expected answer",
    conflict:result.pick ? result.chosenExpectation ? "Edit the expected answer" : "Propose changes" : "Choose what is true",
    "incomplete-test":"Edit the expected answer", "check-failed":"Run again"
  }[result.reasonCode];
  return <div className="ps-short" data-short={test.id}>
    <div className="ps-mini">
      <div className="ps-mini-col" data-side="expected">
        <span className="ps-mini-k">expected</span>
        {ref.answer ? <p>{ref.answer}</p> : test.expected ? <p>{test.expected}</p> : null}
        {ref.mine && ref.quote ? <p className="ps-mini-src">Your words{firstSaid?.at ? `, ${day(firstSaid.at)}` : ""}: <q>{ref.quote}</q></p>
          : ref.source ? <p className="ps-mini-src"><span className="ps-file">{ref.source}{ref.line != null ? `:${ref.line}` : ""}</span></p>
          : test.expectedFile ? <p className="ps-mini-src"><span className="ps-file">{test.expectedFile}</span></p> : null}
      </div>
      <div className={`ps-mini-col${actualTone ? ` ${actualTone}` : ""}`} data-side="actual">
        <span className="ps-mini-k">actual</span>
        {!result ? <p className="ps-faint">{unavailable ? "Current files unavailable." : "Not run yet."}</p>
          : nothing ? <p><b className="ps-tone-bad">Nothing found.</b> {result.reads != null && result.searches != null
            ? `The agent read ${plural(result.reads, "file")}, searched ${result.searches} ${result.searches === 1 ? "time" : "times"}, and answered: not in the context.`
            : "The answer names no file."}</p>
          : result.answer ? <p>{result.answer}</p> : null}
        {result && nothing && test.conflict && <p className="ps-mini-src"><span className="ps-file">{conflictAt}</span> says the opposite: <q>{test.conflict.text.replace(/^- /, "")}</q></p>}
        {result && result.citedFile && <p className="ps-mini-src"><span className="ps-file">{result.citedFile}{result.citedLine != null ? `:${result.citedLine}` : ""}</span></p>}
      </div>
    </div>
    {reason && <p className="ps-mini-why">{reason}{next && <> Next step: {next}.</>}</p>}
    <div className="ps-short-act">
      <Btn href={href({ tab: "tests", open: test.id, full: true })} data={{ "data-open-full": test.id }}>Open the full test</Btn>
      {!unavailable && !result?.grade && <RunOne test={test} versionId={viewed} saves={!viewed && !!data.versions.changed} />}
      <span className="ps-act-end"><TextBtn tight onClick={() => setBad((now) => !now)} data={{ "data-bad": test.id }}>Not a good test?</TextBtn></span>
    </div>
    {result?.trace && <AgentTrace project={data.key} trace={result.trace} />}
    {bad && <NotGood test={test} onRemove={onRemove} onClose={() => setBad(false)}
      edit={<Btn ghost href={href({ tab: "tests", open: test.id, full: true })} onClick={(event) => { if (plainClick(event)) startEditor(test.id, "hand"); }} data={{ "data-bad-edit": test.id }}>Edit the expected answer</Btn>} />}
  </div>;
}

// ---------- Suggest tests ----------

// The answer of screen-tests-draft (tests-draft of health/src/test-suggest.mjs). Only the fields the review uses.
type Candidate = { id: string; question: string; kind?: TestKind | null; work?: string | null; state?: string;
  corrections?: Array<{ at?: string | null }>; inContext?: boolean };
type Draft = { batchId: string; at?: string; candidates: Candidate[] };

// With a draft that has tests to review, it opens the review and makes no call. Else it asks once, then runs the
// generator (1 or 2 model calls, Opus) as a job, with the waiting line and the live run.
function SuggestTests({ onKept }: { onKept: (message: string) => void }) {
  const { data, act, read, href } = useScreen();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [review, setReview] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { ready, reason, next, draft } = data.tests.suggest;
  const job = data.job?.kind === "suggest" ? data.job : null;
  const nextLink = next === "check" ? <a href={href({ tab: "problems", v: undefined })}>View check status</a>
    : next === "map" ? <a href={href({ tab: "lanes", v: undefined })}>Open Map</a> : null;
  const toReview = draft && draft.open > 0 && !draft.stale ? draft.open : 0;
  const busy = data.job?.state === "running";

  if (job?.state === "running") return <div className="ps-tool" data-suggest-running="">
    <Working>An agent writes tests from the {placeName(data)} and your sessions. The page updates by itself.</Working>
    {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}
  </div>;

  const openReview = async () => {
    setSending(true);
    setError(null);
    try { setReview(await read<Draft>("screen-tests-draft")); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  const start = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-tests-suggest", { confirmed: true }); setAsking(false); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };

  return <div className="ps-tool" data-suggest="">
    {review ? <Review draft={review} onClose={() => setReview(null)} onKept={(message) => { setReview(null); onKept(message); }} />
      : asking ? <Confirm actions={<><Btn onClick={() => void start()} disabled={sending} data={{ "data-suggest-go": "" }}>{sending ? "Starting" : "Suggest tests"}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
          <p>An agent reads the {placeName(data)} and your sessions, and writes questions for you to review: 1 or 2 model calls (Opus). The {placeName(data)} does not change.</p>
        </Confirm>
      : <div className="ps-act ps-tool-line">
        <Btn ghost disabled={!ready || busy || sending} onClick={() => toReview ? void openReview() : setAsking(true)} data={{ "data-suggest-open": "" }}>{toReview ? `Review ${plural(toReview, "suggested test")}` : "Suggest tests"}</Btn>
        <Cost>{!ready && reason ? <>{reason}{nextLink && <> {nextLink}</>}</> : toReview ? "No model call." : "1 or 2 model calls (Opus)."}</Cost>
      </div>}
    {job?.state === "failed" && job.error && <p className="ps-error" role="alert">Suggest tests failed: {job.error}</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </div>;
}

// The review: the suggested tests by kind, each with its question, its work and "from your correction". Tick the ones
// to keep, then Keep N tests.
function Review({ draft, onClose, onKept }: { draft: Draft; onClose: () => void; onKept: (message: string) => void }) {
  const { act } = useScreen();
  const open = draft.candidates.filter((item) => !item.state || item.state === "available");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flip = (id: string) => setPicked((now) => { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const keep = async () => {
    setSaving(true);
    setError(null);
    try {
      const { added, skipped } = await act<{ added: number; skipped: number }>("screen-tests-keep", {
        batchId: draft.batchId, candidates: [...picked],
      });
      const kept = added ? `Kept ${plural(added, "test")}. ${added === 1 ? "It is" : "They are"} not run yet.` : "";
      const existing = skipped ? `${plural(skipped, "test")} ${skipped === 1 ? "was" : "were"} already saved.` : "";
      onKept([kept, existing].filter(Boolean).join(" "));
    } catch (failure) { setError(errorText(failure)); setSaving(false); }
  };
  const groups: Array<[string, Candidate[]]> = [
    ...KINDS.map(([key, name]) => [name, open.filter((item) => item.kind === key)] as [string, Candidate[]]),
    ["Other", open.filter((item) => !item.kind || !KINDS.some(([key]) => key === item.kind))],
  ];
  return <Panel title={`Suggested tests${draft.at ? ` of ${day(draft.at)}` : ""}`}>
    <div data-review="">
      {open.length > 0 && <p className="ps-now">Choose the questions to save in Tests. You can run them there after you keep them.</p>}
      {!open.length && <p className="ps-now">No suggested test is left to review.</p>}
      {groups.filter(([, items]) => items.length).map(([name, items]) => <div key={name} className="ps-review-group">
        <h3 className="ps-sub">{name} <span className="ps-faint">{items.length}</span></h3>
        <CardList>{items.map((item) => {
          const said = item.corrections?.find((entry) => entry.at)?.at;
          return <label key={item.id} className="ps-review-row" data-candidate={item.id}>
            <input type="checkbox" checked={picked.has(item.id)} onChange={() => flip(item.id)} />
            <span><span className="ps-row-title">{item.question}</span>
              <span className="ps-row-meta">{item.work}{item.corrections?.length ? <>{item.work ? " · " : ""}<span className="ps-yours">{item.inContext === false ? "from your correction" : "you corrected this"}{said ? ` on ${day(said)}` : ""}</span></> : null}</span></span>
          </label>;
        })}</CardList>
      </div>)}
      <div className="ps-act">
        <Btn onClick={() => void keep()} disabled={!picked.size || saving} data={{ "data-keep-go": "" }}>{saving ? "Keeping" : picked.size === 1 ? "Keep 1 test" : `Keep ${picked.size} tests`}</Btn>
        <Btn ghost onClick={onClose}>Close</Btn>
        <Cost>No model call.</Cost>
      </div>
      {error && <p className="ps-error" role="alert">{error}</p>}
    </div>
  </Panel>;
}

