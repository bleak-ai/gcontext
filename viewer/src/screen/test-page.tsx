// The page of one test (#/project/<key>/test/<id>): the report of the prototype tests-v1, with the expected answer
// next to what the agent did. One format: cards made of bands and cells. No paragraph stands outside a cell.
//
// Parts (the short form of the Tests list uses them too)
//   ReportCard   the card with depth that holds bands and cells.
//   Band         a small label in mono, and a note at its right ("0 of 2 in the answer"). ask: a question as head.
//   Cells        two cells side by side: expected and actual. On a phone one under the other, each with its side
//                label. kind "head": the head row of a card. kind "point": a point and its mark, side by side also on a
//                phone. wide: one cell over the whole width.
//   CellKey      the small label at the top of a cell ("from your words").
import { Fragment, useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Btn, Cost, Icon, TextBtn, day, fmtTime, placeName, plural, type IconName } from "./kit.tsx";
import { AgentTrace, RunOne, done, errorText, resultOn } from "./test-run.tsx";
import { ExpectedColumn } from "./test-expected.tsx";
import { ActionCard } from "./test-fix.tsx";
import type { ScreenData, Test, TestResult, TestStatus, Version } from "./types.ts";
import "./test-page.css";

// The color of a cell that differs: miss (red, missing), other (orange, another file or an opposite line), hit (green,
// the same file), old (muted, what was before).
export type CellTone = "miss" | "other" | "hit" | "old";
export type BandTone = "ok" | "bad" | "warn";

export const ReportCard = ({ children, className, data = {} }: { children: ReactNode; className?: string; data?: Record<`data-${string}`, string> }) =>
  <section className={`ps-rc${className ? ` ${className}` : ""}`} {...data}>{children}</section>;

export function Band({ label, note, tone, ask, data = {} }: { label: ReactNode; note?: ReactNode; tone?: BandTone; ask?: boolean; data?: Record<`data-${string}`, string> }) {
  return <div className={`ps-band${ask ? " ask" : ""}`} {...data}>
    <span className="ps-band-label">{label}</span>
    {note ? <span className={`ps-band-note${tone ? ` ${tone}` : ""}`}>{note}</span> : null}
  </div>;
}

export function Cells({ left, right, tones = [], sides = ["expected", "actual"], kind, wide, data = {} }: {
  left: ReactNode; right?: ReactNode; tones?: [CellTone?, CellTone?]; sides?: [string, string] | null;
  kind?: "head" | "point"; wide?: boolean; data?: Record<`data-${string}`, string>;
}) {
  const cell = (content: ReactNode, tone: CellTone | undefined, side: string | undefined, which: "l" | "r") => {
    const empty = content === null || content === undefined || content === false || content === "";
    return <div className={`ps-cell${tone && !empty ? ` ${tone}` : ""}${empty ? " empty" : ""}`} data-cell={which}>
      {!empty && side && kind !== "point" && kind !== "head" ? <span className="ps-cell-side">{side}</span> : null}
      {empty ? null : content}
    </div>;
  };
  if (wide) return <div className={`ps-cells wide${kind ? ` ${kind}` : ""}`} {...data}>{cell(left, tones[0], undefined, "l")}</div>;
  return <div className={`ps-cells${kind ? ` ${kind}` : ""}`} {...data}>
    {cell(left, tones[0], sides?.[0], "l")}
    {cell(right, tones[1], sides?.[1], "r")}
  </div>;
}

export const CellKey = ({ children }: { children: ReactNode }) => <span className="ps-cell-key">{children}</span>;

// ---------- the page ----------

// Two slots for the next steps: ExpectedColumn (test-expected.tsx) draws its bands in the main card, under the head row:
// the changed expected answer, the editor and the proposal. ActionCard (test-fix.tsx) draws under the main card.
export function TestPage({ id }: { id: string }): ReactNode {
  const { data, viewed, href } = useScreen();
  const [removed, setRemoved] = useState<{ test: Test; error: string | null } | null>(null);
  const found = data.tests.list.find((test) => test.id === id) ?? null;
  const back = <div className="ps-tp-top"><a className="ps-tp-back" href={href({ tab: "tests", ...(found || removed ? { open: id } : {}) })}><Icon name="chev" />All tests</a>
    {found && <span className="ps-tp-id" data-test-id-line="">{idLine(found, data)}</span>}</div>;
  if (removed) return <>{back}<Removed test={removed.test} onBack={() => setRemoved(null)} /></>;
  if (!found) return <>{back}<ReportCard data={{ "data-test-missing": id }}><Band label="test" /><Cells wide left="This test is not in the list. It may have been removed." /></ReportCard></>;
  const test = found;
  const versionId = testedOf(data, viewed).id;
  const raw = resultOn(test, versionId);
  const result = done(raw) ? raw : null;
  const version = versionId ? data.versions.list.find((item) => item.id === versionId) ?? null : null;
  return <div className="ps-tp" data-test-page={test.id}>
    {back}
    <div className="ps-tp-status" data-test-status={result ? statusOf(result) ?? "waiting" : raw ? "waiting" : "none"}>
      <StatusWord result={raw} /><span className="ps-tp-why">{headReason(test, raw, version)}</span>
    </div>
    <h2 className="ps-tp-q">{test.question}</h2>
    {result && <RunLine result={result} version={version} />}
    <HeadActions test={test} result={result} versionId={versionId} onRemoved={(test) => setRemoved({ test, error: null })} />
    <ReportCard className="ps-tp-main" data={{ "data-test-main": "" }}>
      <Cells kind="head" left={<>Expected<small>what a good answer says</small></>} right={<>Actual<small>{result ? "what the agent answered" : "no run yet"}</small></>} />
      <ExpectedColumn test={test} />
      <MainBands test={test} result={result} version={version} versionId={versionId} />
    </ReportCard>
    {result && <ActionCard test={test} />}
    <History test={test} />
  </div>;
}

// "test 26 of 29 · rule". The number never moves, so "of" is the highest number when tests were removed.
function idLine(test: Test, data: ScreenData) {
  const all = Math.max(data.tests.list.length, ...data.tests.list.map((item) => item.n));
  return `test ${test.n} of ${all}${test.kind ? ` · ${test.kind}` : ""}`;
}

// ---------- the status ----------

type Word = { cls: "ok" | "bad" | "plain" | "none"; icon: IconName | "copy" | null; word: string };
const WORDS: Record<TestStatus, Word> = {
  "found": { cls: "ok", icon: "check", word: "Found" },
  "found-elsewhere": { cls: "plain", icon: "copy", word: "Found in another file" },
  "found-now": { cls: "ok", icon: "check", word: "Found now" },
  "missed": { cls: "bad", icon: "x", word: "Missed" },
  "not-in-context": { cls: "bad", icon: "ban", word: "Not in the context" },
  "opposite": { cls: "bad", icon: "ban", word: "The opposite" },
  "needs-decision": { cls: "plain", icon: "clock", word: "Needs your decision" },
};
// The status of a result. An old result has only a verdict.
const statusOf = (result: TestResult): TestStatus | null =>
  result.status ?? (result.verdict === "found" ? "found" : result.verdict === "missed" ? "missed" : null);
const wordOf = (result: TestResult | null): Word => {
  if (!result) return { cls: "none", icon: null, word: "Not run" };
  const status = statusOf(result);
  return status ? WORDS[status] : { cls: "none", icon: "clock", word: "Waiting" };
};
// The copy icon of the prototype: the kit has no such icon.
const CopyIcon = () => <svg className="ps-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>;
const WordIcon = ({ icon }: { icon: Word["icon"] }) => icon === "copy" ? <CopyIcon /> : icon ? <Icon name={icon} /> : null;

export function StatusWord({ result }: { result: TestResult | null }) {
  const word = wordOf(result);
  return <span className={`ps-status ${word.cls}`}><WordIcon icon={word.icon} />{word.word}</span>;
}
// The same word with no box, for a row of History.
function ResultLabel({ result }: { result: TestResult }) {
  const word = wordOf(result);
  return <span className={`ps-tp-word ${word.cls}`}><WordIcon icon={word.icon} />{word.word}</span>;
}

function headReason(test: Test, raw: TestResult | null, version: Version | null): string {
  if (raw && raw.verdict === "waiting") return "The run goes on. The result comes in when it is ready.";
  if (!raw) {
    const change = test.changes[test.changes.length - 1];
    if (change) return `The expected answer changed on ${day(change.at)}. No result on it yet.`;
    return version ? `No result on ${version.name}.` : "No result yet.";
  }
  const reason = raw.reason || "";
  return raw.fine && !/fine\.?$/.test(reason) ? `${reason} This one is fine.`.trim() : reason;
}

// ---------- the line of numbers ----------

// 133602 gives "133.6k", as the prototype: one decimal, so two runs of the same size can be told apart.
const tok = (n: number) => n < 1000 ? String(n) : `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
// "claude-sonnet-5-5" gives "Sonnet".
const modelName = (model: string | null) => {
  const family = model?.match(/opus|sonnet|haiku|fable/i)?.[0];
  return family ? family[0]!.toUpperCase() + family.slice(1).toLowerCase() : model;
};

function RunLine({ result, version }: { result: TestResult; version: Version | null }) {
  const effort = [
    result.steps != null ? plural(result.steps, "step") : null,
    result.tokens != null ? `${tok(result.tokens)} tokens` : null,
    result.seconds != null ? fmtTime(result.seconds) : null,
  ].filter(Boolean).join(" · ");
  const rest = [modelName(result.model), version?.name, result.at ? `run on ${day(result.at)}` : null].filter(Boolean).join(" · ");
  return <p className="ps-tp-run" data-run-line="">
    {effort && <span className={result.heavy ? "ps-heavy" : undefined}>{effort}</span>}{effort && rest ? " · " : ""}{rest}
    {result.heavy ? <span className="ps-tp-run-note" data-heavy="">{result.heavy} times the tokens of the other tests</span> : null}
  </p>;
}

// ---------- the actions at the top ----------

function HeadActions({ test, result, versionId, onRemoved }: { test: Test; result: TestResult | null; versionId: string | null; onRemoved: (test: Test) => void }) {
  const { data } = useScreen();
  const [bad, setBad] = useState(false);
  return <>
    <div className={`ps-tp-acts${result ? "" : " none"}`}>
      {result?.trace && <AgentTrace project={data.key} trace={result.trace} />}
      <span className="ps-tp-end">
        {result && <RunOne test={test} versionId={versionId} saves={versionId === null} />}
        <button type="button" className="ps-text-btn tight" onClick={() => setBad((now) => !now)} aria-expanded={bad} data-not-good={test.id}>Not a good test?</button>
      </span>
    </div>
    {bad && <NotGood test={test} onClose={() => setBad(false)} onRemoved={onRemoved} />}
  </>;
}

const REASONS = [["vague", "The question is vague"], ["old", "It is out of date"], ["wrong", "The expected answer is wrong"]] as const;

// Why it is not a good test, then Remove the test. The removal has Undo.
function NotGood({ test, onClose, onRemoved }: { test: Test; onClose: () => void; onRemoved: (test: Test) => void }) {
  const { act } = useScreen();
  const [reason, setReason] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setSending(true);
    setError(null);
    try {
      const why = REASONS.find(([key]) => key === reason)?.[1] ?? "";
      await act("screen-test-retire", { id: test.id, why });
      onRemoved(test);
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  return <ReportCard className="ps-tp-bad" data={{ "data-not-good-card": test.id }}>
    <Band ask label="Why is it not a good test?" />
    <Cells wide left={<div className="ps-tp-reasons" role="radiogroup" aria-label="Why it is not a good test">
      {REASONS.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={reason === key} className="ps-tp-reason" onClick={() => setReason(key)}>{text}</button>)}
    </div>} />
    <Cells wide left={<>
      <div className="ps-act">
        <Btn ghost onClick={() => void remove()} disabled={sending} data={{ "data-retire": test.id }}>{sending ? "Removing" : "Remove the test"}</Btn>
        <Cost>It leaves the list and the runs. Its results stay. You can undo it.</Cost>
        <span className="ps-act-end"><TextBtn tight onClick={onClose}>Close</TextBtn></span>
      </div>
      {error && <p className="ps-error" role="alert">{error}</p>}
    </>} />
  </ReportCard>;
}

// The page after Remove the test: the test is no longer in the list, Undo puts it back.
function Removed({ test, onBack }: { test: Test; onBack: () => void }) {
  const { act } = useScreen();
  const [error, setError] = useState<string | null>(null);
  const undo = async () => {
    setError(null);
    try { await act("screen-test-restore", { id: test.id }); onBack(); } catch (failure) { setError(errorText(failure)); }
  };
  return <ReportCard data={{ "data-test-removed": test.id }}>
    <Band label="test removed" />
    <Cells wide left={<>
      <q className="ps-tp-quote">{test.question}</q>
      <div className="ps-act"><Btn ghost onClick={() => void undo()} data={{ "data-restore": test.id }}>Undo</Btn><Cost>The test comes back with its results.</Cost></div>
      {error && <p className="ps-error" role="alert">{error}</p>}
    </>} />
  </ReportCard>;
}

// ---------- the main card ----------

// A text with `code` in it, as the expected answers and the answers of the agent have.
function Md({ text }: { text: string }) {
  return <>{text.split(/`([^`]+)`/).map((part, index) => index % 2 ? <code key={index}>{part}</code> : part)}</>;
}
const at = (file: string, line: number | null) => <code>{file}{line ? `:${line}` : ""}</code>;

function MainBands({ test, result, version, versionId }: { test: Test; result: TestResult | null; version: Version | null; versionId: string | null }) {
  const { sessionHref } = useScreen();
  const ref = test.reference;
  const cited = result?.citedFile ?? null;
  const status = result ? statusOf(result) : null;
  const expectedAnswer = ref.answer ?? (!ref.source && !ref.mine ? test.expected : null);

  // answer
  let actualAnswer: ReactNode = null;
  let answerTone: CellTone | undefined;
  let answerNote: [string, BandTone] | null = null;
  if (!result) {
    const changed = test.changes.length > 0 && test.older.length > 0;
    actualAnswer = <div className="ps-tp-notrun">
      <span className="ps-faint">{changed ? "Not run on this expected answer yet." : version ? `Not run yet on ${version.name}.` : "Not run yet."}</span>
      <RunOne test={test} versionId={versionId} saves={versionId === null} />
    </div>;
  } else if (!cited) {
    const reads = result.reads ?? result.files.length;
    actualAnswer = <><b className="ps-bad">Nothing found.</b> The agent read {plural(reads, "file")}{result.searches ? `, searched ${result.searches} ${result.searches === 1 ? "time" : "times"},` : ""} and answered: not in the context.</>;
    answerTone = "miss";
    answerNote = ["nothing found", "bad"];
  } else {
    actualAnswer = result.answer ? <Md text={result.answer} /> : <>The agent cited {at(cited, result.citedLine)}.</>;
    if (status === "opposite") { answerTone = "other"; answerNote = ["the opposite", "warn"]; }
  }

  // points: one mark for each expected point. With no citation, the agent found none of them.
  const marks = !result ? null : result.points ?? (cited ? null : ref.points.map(() => false));
  const met = marks ? marks.filter((mark) => mark === true).length : 0;
  const pointsNote: [string, BandTone] | null = marks ? [`${met} of ${ref.points.length} in the answer`, met === ref.points.length ? "ok" : !cited ? "bad" : "warn"] : null;

  // source
  const expectedSource: ReactNode = ref.source
    ? <>{at(ref.source, ref.line)}{ref.quote ? <p className="ps-tp-quote"><Md text={ref.quote} /></p> : null}
      {ref.accepted.length ? <p className="ps-tp-also">also accepted: {ref.accepted.join(", ")}</p> : null}</>
    : ref.mine ? <>Your words{test.corrections[0]?.at ? `, ${day(test.corrections[0].at)}` : ""}. No file says it yet.{ref.quote ? <p className="ps-tp-quote"><q>{ref.quote}</q></p> : null}</>
    : null;
  let actualSource: ReactNode = null;
  let sourceTone: CellTone | undefined;
  let sourceNote: [string, BandTone] | null = null;
  if (result && !cited) {
    const conflict = test.conflict;
    if (conflict) {
      sourceTone = "other"; sourceNote = ["the opposite is written", "warn"];
      actualSource = <span data-opposite="">No file. {conflict.readAtStep
        ? <>The agent read {at(conflict.file, conflict.line)} in step {conflict.readAtStep}{result.steps ? ` of ${result.steps}` : ""}. It says the opposite:</>
        : <>{at(conflict.file, conflict.line)} says the opposite:</>}
        <p className="ps-tp-quote"><mark>{conflict.text.replace(/^-\s+/, "")}</mark></p></span>;
    } else { sourceTone = "miss"; sourceNote = ["no file", "bad"]; actualSource = "No file."; }
  } else if (result && cited) {
    const where = at(cited, result.citedLine);
    const same = cited === (ref.source ?? test.expectedFile) || ref.accepted.includes(cited);
    if (status === "found-elsewhere") {
      sourceTone = "other"; sourceNote = ["another file", "warn"];
      actualSource = <>{where}<p className="ps-tp-quote">{result.fine ? "The expected line links to this file." : "Not the expected file. The same fact, in other words."}</p></>;
    } else if (status === "found-now") {
      sourceTone = "hit"; sourceNote = ["a file says it now", "ok"];
      actualSource = <>{where}<p className="ps-tp-quote">The context says it now.</p></>;
    } else if (status === "opposite") {
      sourceTone = "other"; sourceNote = ["the opposite is written", "warn"];
      actualSource = <span data-opposite="">{where}<p className="ps-tp-quote">It says the opposite.</p></span>;
    } else if (status === "needs-decision") {
      sourceTone = "other"; sourceNote = ["you decide", "warn"];
      actualSource = <>{where}<p className="ps-tp-quote">Code cannot say if this is the answer.</p></>;
    } else if (same) {
      sourceTone = "hit"; sourceNote = ["the same file", "ok"]; actualSource = where;
    } else {
      sourceTone = "other"; sourceNote = ["another file", "warn"];
      actualSource = <>{where}<p className="ps-tp-quote">Not the expected file.</p></>;
    }
  }

  // why we ask it
  const times = test.workTimes;
  const why = test.work || test.need || test.corrections.length;
  const whyLeft = test.work || test.corrections.length ? <>
    <CellKey>{test.corrections.length ? ref.mine ? "from your words" : "from your correction" : "from"}</CellKey>
    {test.work && <span className="ps-tp-work">{test.work}</span>}
    {times ? <span className="ps-tp-sub">{times === 1 ? "once" : `${times} times`} in your sessions</span> : null}
    {test.corrections.map((said, index) => <span key={index} className="ps-tp-said" data-said="">
      {said.at && <span className="ps-date">{day(said.at)}</span>}<q>{said.said}</q>
      {said.sessionId ? <> <a className="ps-text-btn tight" href={sessionHref(said.sessionId, said.message ?? undefined)}>Open the session</a></> : null}
    </span>)}
  </> : null;

  const showAnswer = !!expectedAnswer || !result || !cited || !!result.answer;
  return <>
    {showAnswer && <><Band label="answer" note={answerNote?.[0]} tone={answerNote?.[1]} data={{ "data-band": "answer" }} />
      <Cells left={expectedAnswer ? <Md text={expectedAnswer} /> : null} right={actualAnswer} tones={[undefined, answerTone]} data={{ "data-row": "answer" }} /></>}
    {ref.points.length > 0 && <><Band label="points" note={pointsNote?.[0]} tone={pointsNote?.[1]} data={{ "data-band": "points" }} />
      {ref.points.map((point, index) => {
        const mark = marks ? marks[index] ?? null : undefined;
        const right = mark === undefined ? (result ? <span className="ps-faint">not checked</span> : null)
          : mark === true ? <span className="ps-tp-pt ok" data-mark="yes"><Icon name="check" />in the answer</span>
          : mark === false ? <span className="ps-tp-pt bad" data-mark="no"><Icon name="x" />{cited ? "not in the answer" : "not found"}</span>
          : <span className="ps-faint" data-mark="unknown">not checked</span>;
        return <Cells key={index} kind="point" left={<Md text={point} />} right={right} tones={[undefined, mark === false ? "miss" : undefined]} data={{ "data-row": "point" }} />;
      })}</>}
    {(expectedSource || actualSource) && <><Band label="source" note={sourceNote?.[0]} tone={sourceNote?.[1]} data={{ "data-band": "source" }} />
      <Cells left={expectedSource} right={actualSource} tones={[undefined, sourceTone]} data={{ "data-row": "source" }} /></>}
    {why ? <><Band label="why we ask it" data={{ "data-band": "why" }} />
      <Cells sides={null} left={whyLeft} right={test.need ? <><CellKey>if the agent does not know it</CellKey>{test.need}</> : null} data={{ "data-row": "why" }} /></> : null}
  </>;
}

// ---------- History ----------

const WAYS: Record<string, string> = {
  "by-hand": "edited by hand", "agent-answer": "took the agent's answer", "ai": "rewritten with AI",
  "context-line": "took the line of a file", "accept-file": "accepted another file", "undo": "the last change was undone",
};

// One row for each version with a result, the results on an older expected answer with their mark, and each change of
// the expected answer. The newest first.
function History({ test }: { test: Test }) {
  const { data } = useScreen();
  type Entry = { at: string; key: string; node: ReactNode };
  const entries: Entry[] = [];
  const now = Object.entries(test.results).filter(([, result]) => done(result));
  test.changes.forEach((change, index) => {
    // The results in `results` are graded on the expected answer now, so the last change has a run when there is one.
    const later = index < test.changes.length - 1 || now.length > 0;
    entries.push({ at: change.at, key: `c${change.id}`, node: <Cells wide left={<span className="ps-tp-change" data-history-change={change.id}>
      <b>{day(change.at)}</b> · the expected answer changed: {WAYS[change.way] ?? change.way}.{later ? "" : " No run on it yet."}</span>} /> });
  });
  const row = (versionId: string, result: TestResult, old: boolean, key: string) => {
    const version = data.versions.list.find((item) => item.id === versionId);
    const where = !version ? null : version.draft ? "draft" : version.id === data.versions.inHandbook && !data.versions.changed ? `in the ${placeName(data)}` : null;
    const sub = [where, `run on ${day(result.at)}${result.model ? ` with ${modelName(result.model)}` : ""}`].filter(Boolean).join(" · ");
    const cost = [result.steps != null ? plural(result.steps, "step") : null, result.tokens != null ? `${tok(result.tokens)} tokens` : null, result.seconds != null ? fmtTime(result.seconds) : null].filter(Boolean).join(" · ");
    entries.push({ at: result.at, key, node: <div className="ps-h-row" data-history-row={versionId} {...(old ? { "data-history-old": "" } : {})}>
      <div className="ps-cell">{version?.name ?? versionId}<small>{sub}</small></div>
      <div className="ps-cell"><ResultLabel result={result} />{old && <small className="ps-tp-old">against the old expected answer</small>}<small className="ps-only-m">{cost}</small></div>
      <div className="ps-cell r">{result.steps ?? ""}</div>
      <div className="ps-cell r">{result.tokens != null ? tok(result.tokens) : ""}</div>
      <div className="ps-cell r">{result.seconds != null ? fmtTime(result.seconds) : ""}</div>
    </div> });
  };
  for (const [versionId, result] of now) row(versionId, result, false, `r${versionId}`);
  test.older.forEach((result, index) => row(result.versionId, result, true, `o${index}`));
  if (!entries.length) return null;
  entries.sort((a, b) => b.at.localeCompare(a.at));
  return <ReportCard className="ps-tp-history" data={{ "data-history": "" }}>
    <Band label="history" />
    <div className="ps-h-row head"><div className="ps-cell">version</div><div className="ps-cell">result</div><div className="ps-cell r">steps</div><div className="ps-cell r">tokens</div><div className="ps-cell r">time</div></div>
    {entries.map((entry) => <Fragment key={entry.key}>{entry.node}</Fragment>)}
  </ReportCard>;
}
