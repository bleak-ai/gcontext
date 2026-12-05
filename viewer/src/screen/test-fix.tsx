// The action card under the main card of the page of one test (the prototype tests-v1, d-05 to d-08, d-27, d-28). The
// same format as the page: bands and cells. Top down:
//   the decision    two cells to pick from, by case. A conflict: "Which one is true now?". A duplicate: "Is it fine that
//                   this is in two files?". A fine case (the expected line only links to the cited file): "Which file
//                   should this test expect?". A missed test or a gap test with no conflict: no question.
//   fix the context only after a pick that needs a change: Copy a prompt (screen-test-prompt, no model call) and
//                   Propose changes (screen-test-fix, 1 agent run, Opus, a job with its live link).
//   proposed changes the diff of each file of the open fix row (test.fix), the tests whose quote changed, and the draft.
//   before and after the same test on the parent version and on the draft, Run all tests on the draft, Compare, and
//                   Use this version (UseVersion of versions.tsx).
// The pick "What the handbook says" offers the handbook line as the expected answer (before and after, then
// screen-test-expected-set with way context-line) and Remove this test.
import { useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, Confirm, Cost, Diff, Icon, StatusWord, TextBtn, Working, day, fmtTime, placeName, plural, shortPath } from "./kit.tsx";
import { Band, Cells, CellKey, ReportCard } from "./test-page.tsx";
import { LiveTrace, RunOne, RunTests, better, done, errorText, resultOn } from "./test-run.tsx";
import { UseVersion } from "./versions.tsx";
import type { Expected, FixWork, Test, TestPick, TestResult, Version } from "./types.ts";
import "./test-fix.css";

type Case = "conflict" | "duplicate" | "fine" | "fix";

// Which question the card asks for this result. null: the card has nothing to offer (a found test).
function caseOf(test: Test, result: TestResult): Case | null {
  const status = result.status ?? (result.verdict === "missed" ? "missed" : null);
  if (test.conflict && result.verdict !== "found") return "conflict";
  if (status === "found-elsewhere") return result.fine ? "fine" : "duplicate";
  if (status === "missed" || status === "not-in-context" || status === "opposite") return "fix";
  return null;
}

// 133602 gives "133.6k", as the line of numbers of the page.
const tok = (n: number) => n < 1000 ? String(n) : `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
const at = (file: string, line: number | null) => <code>{file}{line ? `:${line}` : ""}</code>;

export function ActionCard({ test }: { test: Test }): ReactNode {
  const { data, viewed, act } = useScreen();
  const versionId = testedOf(data, viewed).id;
  const raw = resultOn(test, versionId);
  const [pick, setPick] = useState<TestPick | null>(test.decision?.pick ?? null);
  const [error, setError] = useState<string | null>(null);
  if (!done(raw) || !versionId) return null;
  const result = raw;
  const kind = caseOf(test, result);
  if (!kind) return null;
  const place = placeName(data);

  const choose = async (next: TestPick) => {
    setPick(next);
    setError(null);
    try { await act("screen-test-decide", { id: test.id, pick: next }); } catch (failure) { setError(errorText(failure)); }
  };
  const choice = (value: TestPick, top: string, then: string, where?: ReactNode, text?: ReactNode) =>
    <button type="button" role="radio" aria-checked={pick === value} className="ps-cell ps-fx-choice" onClick={() => void choose(value)} data-pick={value}>
      <span className="ps-fx-choice-top"><span className="ps-fx-radio" />{top}</span>
      {where ? <span className="ps-fx-choice-where">{where}</span> : null}
      {text ? <span className="ps-fx-choice-text">{text}</span> : null}
      <span className="ps-fx-choice-then">{then}</span>
    </button>;
  const other = test.conflict?.otherTest ? data.tests.list.find((item) => item.id === test.conflict!.otherTest) ?? null : null;
  const cited = result.citedFile ? shortPath(result.citedFile) : "the other file";
  const wantFix = kind === "fix" || (kind === "conflict" && pick === "owner") || (kind === "duplicate" && pick === "clean")
    // An open draft stays in view, unless the pick says that no file must change.
    || (!!test.fix && pick !== "context" && pick !== "both" && pick !== "other");

  return <ReportCard className="ps-fx" data={{ "data-action-card": test.id, "data-case": kind }}>
    {kind === "conflict" && test.conflict && <>
      <Band ask label="Which one is true now?" data={{ "data-ask": "conflict" }} />
      <div className="ps-cells" role="radiogroup" aria-label="Which one is true now?">
        {choice("owner", "What you said", `Then the ${place} must change.`, test.corrections[0]?.at ? `In a session, ${day(test.corrections[0].at)}` : "In a session",
          <q>{test.corrections[0]?.said ?? test.reference.quote ?? ""}</q>)}
        {choice("context", `What the ${place} says`, `Then this test must expect the ${place} line.`, at(test.conflict.file, test.conflict.line), test.conflict.text.replace(/^-\s+/, ""))}
      </div>
      {other && <Line data={{ "data-other-test": other.id }}>Test {other.n} expects the {place} line. <TestLink test={other}>Open test {other.n}</TestLink></Line>}
    </>}
    {(kind === "duplicate" || kind === "fine") && <>
      <Band ask label={kind === "duplicate" ? "Is it fine that this is in two files?" : "Which file should this test expect?"} data={{ "data-ask": kind }} />
      <div className="ps-cells" role="radiogroup" aria-label={kind === "duplicate" ? "Is it fine that this is in two files?" : "Which file should this test expect?"}>
        {kind === "duplicate"
          ? <>{choice("both", "Yes, both files are fine", "The test then accepts both files.")}{choice("clean", "No, it is a duplicate", "Then one file keeps it, and the other one links to it.")}</>
          : <>{choice("both", "Both files", `The expected line links to ${cited}, so both count.`)}{choice("other", `Only ${cited}`, "The file that holds the full answer.")}</>}
      </div>
    </>}
    {kind === "fix" && <Band ask label="Fix the context" data={{ "data-ask": "fix" }} />}
    {error && <Cells wide left={<p className="ps-error" role="alert" data-fx-error="decide">{error}</p>} />}

    {kind === "conflict" && pick === "context" && test.conflict && <ContextLine test={test} other={other} />}
    {(kind === "duplicate" || kind === "fine") && pick === "both" && result.citedFile && <AcceptBoth test={test} file={result.citedFile} />}
    {kind === "fine" && pick === "other" && <Line data={{ "data-expect-other": "" }}>Then use the agent's answer as the expected answer, with Edit in the head of Expected. This test then expects {at(result.citedFile ?? "", result.citedLine)}.</Line>}

    {wantFix && <FixPaths test={test} versionId={versionId} asked={kind !== "fix"} />}
  </ReportCard>;
}

// One line of the card, in one wide cell. ok: with a green check.
function Line({ children, ok, data = {} }: { children: ReactNode; ok?: boolean; data?: Record<`data-${string}`, string> }) {
  return <Cells wide data={data} left={<span className={`ps-fx-line${ok ? " ok" : ""}`}>{ok && <Icon name="check" />}<span>{children}</span></span>} />;
}

function TestLink({ test, children }: { test: Test; children: ReactNode }) {
  const { href } = useScreen();
  return <a className="ps-text-btn tight" href={href({ tab: "tests", open: test.id, full: true })}>{children}</a>;
}

// ---------- after a pick ----------

// Yes, both files are fine: the cited file becomes a right place too, and the kept results are graded again by code.
function AcceptBoth({ test, file }: { test: Test; file: string }) {
  const { act } = useScreen();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accepted = test.reference.accepted.includes(file);
  const send = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-accept-file", { id: test.id, file }); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  if (accepted) return <Line ok data={{ "data-accepted": file }}>Saved. This test now accepts {at(file, null)} too.</Line>;
  return <Cells wide data={{ "data-accept-both": "" }} left={<>
    <Act><Btn onClick={() => void send()} disabled={sending} data={{ "data-accept-file": file }}>{sending ? "Saving" : "Accept both files"}</Btn><Cost>No model call. The result becomes Found.</Cost></Act>
    {error && <p className="ps-error" role="alert" data-fx-error="accept">{error}</p>}
  </>} />;
}

// The answer, the points and the source of an expected answer, in one cell.
function Brief({ value }: { value: Pick<Expected, "answer" | "points" | "source" | "line" | "mine"> }) {
  return <>
    {value.answer && <span className="ps-fx-answer">{value.answer}</span>}
    {value.points.length > 0 && <ul className="ps-fx-points">{value.points.map((point, index) => <li key={index}>{point}</li>)}</ul>}
    {value.source ? <span className="ps-fx-src">{at(value.source, value.line)}</span>
      : value.mine ? <span className="ps-fx-src ps-faint">your words, no file says it (a gap test)</span> : null}
  </>;
}

// What the handbook says is true: the handbook line becomes the expected answer, or the test leaves. The answer and the
// points come from the test that already expects this line; else the line itself is the answer, with no points.
function ContextLine({ test, other }: { test: Test; other: Test | null }) {
  const { data, act } = useScreen();
  const place = placeName(data);
  const conflict = test.conflict!;
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const same = other && other.reference.source === conflict.file && other.reference.quote ? other : null;
  const line = conflict.text.replace(/^-\s+/, "");
  const after = {
    answer: same?.reference.answer ?? line,
    points: same?.reference.points ?? [],
    quote: same?.reference.quote ?? conflict.text,
    source: conflict.file,
    line: conflict.line,
    mine: false,
  };
  const save = async () => {
    setSending(true);
    setError(null);
    try {
      await act("screen-test-expected-set", { id: test.id, way: "context-line", rev: test.reference.rev,
        reference: { answer: after.answer, points: after.points, quote: after.quote, source: after.source, mine: false } });
      setSaved(true); setOpen(false);
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  const remove = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-retire", { id: test.id, why: `What the ${place} says is true now` }); setRemoving(false); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  const errorCell = error && <Cells wide left={<p className="ps-error" role="alert" data-fx-error="context">{error}</p>} />;
  if (saved) return <Line ok data={{ "data-context-saved": "" }}>Saved as the expected answer. The old result stays in History.</Line>;
  if (open) return <>
    <Band label={`take the ${place} line as the expected answer`} note={same ? `answer and points of test ${same.n}` : "no points yet"} data={{ "data-band": "context-line" }} />
    <Cells sides={["before", "after"]} tones={["old", undefined]} data={{ "data-row": "context-line" }}
      left={<><CellKey>before</CellKey><Brief value={test.reference} /></>}
      right={<><CellKey>after</CellKey><Brief value={after} /></>} />
    <Cells wide left={<Act>
      <Btn onClick={() => void save()} disabled={sending} data={{ "data-context-save": "" }}>{sending ? "Saving" : "Save as the expected answer"}</Btn>
      <Cost>No model call. The old result stays in History.</Cost>
      <ActEnd><TextBtn onClick={() => setOpen(false)}>Cancel</TextBtn></ActEnd>
    </Act>} />
    {errorCell}
  </>;
  return <>
    <Cells wide data={{ "data-context-line": "" }} left={removing
      ? <Confirm actions={<><Btn onClick={() => void remove()} disabled={sending} data={{ "data-context-remove-go": "" }}>{sending ? "Removing" : "Remove the test"}</Btn><Btn ghost onClick={() => setRemoving(false)}>Cancel</Btn></>}>
          <p>The test leaves the list and the runs. Its results stay. {other ? `Test ${other.n} keeps the ${place} line.` : ""}</p>
        </Confirm>
      : <Act>
        <Btn onClick={() => setOpen(true)} data={{ "data-context-use": "" }}>Use the {place} line as the expected answer</Btn>
        <Cost>No model call.{other ? ` Test ${other.n} already expects this line.` : ""}</Cost>
        <ActEnd><TextBtn onClick={() => setRemoving(true)} data={{ "data-context-remove": "" }}>Remove this test</TextBtn></ActEnd>
      </Act>} />
    {errorCell}
  </>;
}

// ---------- fix the context ----------

function FixPaths({ test, versionId, asked }: { test: Test; versionId: string; asked: boolean }) {
  const { data, act } = useScreen();
  const place = placeName(data);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [showing, setShowing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<{ where: "prompt" | "propose"; text: string } | null>(null);
  const job = data.job?.kind === "test-fix" && data.job.id === test.id ? data.job : null;
  const busy = data.job?.state === "running";
  const fix = test.fix;
  const version = data.versions.list.find((item) => item.id === versionId) ?? null;

  const showPrompt = async () => {
    setShowing(true);
    setError(null);
    try {
      const answer = await act<{ prompt: string }>("screen-test-prompt", { id: test.id, versionId });
      setPrompt(answer.prompt);
    } catch (failure) { setError({ where: "prompt", text: errorText(failure) }); setShowing(false); }
  };
  const propose = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-fix", { id: test.id, versionId, confirmed: true }); setAsking(false); } catch (failure) { setError({ where: "propose", text: errorText(failure) }); }
    setSending(false);
  };
  const copy = async () => {
    if (!prompt) return;
    try { await navigator.clipboard.writeText(prompt); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  };
  const taken = !!fix && (fix.status === "ready" || fix.status === "used");

  return <>
    {asked && <Band label="fix the context" data={{ "data-band": "fix" }} />}
    <div className="ps-cells" data-fix-paths="">
      <div className={`ps-cell ps-fx-path${showing ? " on" : ""}`} data-path="prompt">
        <span className="ps-fx-path-name">Copy a prompt</span>
        <p>You paste it in a Claude Code session in {data.name}, and you fix it there with your agent.</p>
        <Btn ghost={showing || taken} onClick={() => void showPrompt()} data={{ "data-show-prompt": "" }}>Show the prompt</Btn>
        <Cost>No model call here.</Cost>
        {error?.where === "prompt" && <p className="ps-error" role="alert" data-fx-error="prompt">{error.text}</p>}
      </div>
      <div className={`ps-cell ps-fx-path${asking || job || fix ? " on" : ""}`} data-path="propose">
        <span className="ps-fx-path-name">Propose changes</span>
        <p>An agent writes the changes and saves them as a draft version. Your {place} does not change.</p>
        <Btn ghost={showing || taken || asking} onClick={() => setAsking(true)} disabled={taken || busy || asking} data={{ "data-propose": "" }}>Propose changes</Btn>
        <Cost>1 agent run (Opus).</Cost>
      </div>
    </div>

    {asking && !job && <Cells wide data={{ "data-propose-confirm": "" }} left={<>
      <Confirm actions={<><Btn onClick={() => void propose()} disabled={sending || busy} data={{ "data-propose-go": "" }}>{sending ? "Starting" : "Propose changes"}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
        <p>An agent reads this test and changes a copy of the saved files{version ? ` of ${version.name}` : ""}: 1 agent run (Opus). It saves the changes as a draft version. Your {place} does not change.</p>
      </Confirm>
      {error?.where === "propose" && <p className="ps-error" role="alert" data-fx-error="propose">{error.text}</p>}
    </>} />}
    {job?.state === "running" && <Cells wide data={{ "data-propose-running": "" }} left={<>
      <Working>An agent reads the test and writes the changes in a copy of the {place}. The page updates by itself.</Working>
      {job.traceRunId && <LiveTrace project={data.key} runId={job.traceRunId} />}
    </>} />}
    {job?.state === "failed" && job.error && <Cells wide left={<p className="ps-error" role="alert" data-fx-error="job">The last proposal failed: {job.error}</p>} />}

    {showing && <>
      <Band label={`prompt for a Claude Code session in ${data.name}`} data={{ "data-band": "prompt" }}
        note={prompt ? <button type="button" className="ps-btn ghost ps-fx-band-btn" onClick={() => void copy()} data-copy-prompt=""><Icon name="copy" />{copied ? "Copied" : "Copy"}</button> : undefined} />
      {prompt === null ? <Cells wide left={<Working>Writing the prompt.</Working>} /> : <pre className="ps-fx-pre" data-prompt="">{prompt}</pre>}
    </>}

    {fix && !(job?.state === "running") && <Proposal test={test} fix={fix} />}
  </>;
}

// The first line that a patch changes: "@@ -16,1 +16,1 @@" gives 16.
const firstLine = (patch: string) => Number(patch.match(/^@@ -(\d+)/m)?.[1] ?? 0) || null;

function Proposal({ test, fix }: { test: Test; fix: FixWork }) {
  const { data } = useScreen();
  const place = placeName(data);
  if (fix.status === "empty") return <Line data={{ "data-fix-status": "empty" }}>The agent proposed no change.{fix.reason ? ` ${fix.reason}` : ""}</Line>;
  if (fix.status === "failed") return <Cells wide data={{ "data-fix-status": "failed" }} left={<p className="ps-error" role="alert">The agent could not propose changes.{fix.reason ? ` ${fix.reason}` : ""}</p>} />;
  if (fix.status === "discarded") return null;
  const draft = fix.draftId ? data.versions.list.find((item) => item.id === fix.draftId) ?? null : null;
  const parent = data.versions.list.find((item) => item.id === fix.parentId) ?? null;
  const name = fix.draftName ?? draft?.name ?? "the draft";
  return <>
    <Band label="proposed changes" note={plural(fix.files.length, "file")} data={{ "data-band": "proposal" }} />
    {fix.files.map((file) => <div key={file.path} className="ps-fx-diff" data-fix-file={file.path}>
      <Diff file={`${file.path}${firstLine(file.patch) ? `:${firstLine(file.patch)}` : ""}${file.status === "edited" ? "" : ` (${file.status})`}`} diff={file.patch} />
    </div>)}
    {fix.quotesGone.map((gone) => {
      const other = data.tests.list.find((item) => item.id === gone.testId);
      return <Line key={gone.testId} data={{ "data-quote-gone": gone.testId }}>Test {gone.n} quotes a line of {at(gone.file, null)} that changed. Its expected words are in no file of the draft. {other && <TestLink test={other}>Open test {gone.n}</TestLink>}</Line>;
    })}
    {fix.status === "used"
      ? <Line ok data={{ "data-fix-status": "used" }}>Used. <b>{name}</b> is in the {place} now.</Line>
      : <Line ok data={{ "data-draft-saved": fix.draftId ?? "" }}>Saved as the draft <b>{name}</b>. Your {place} did not change.</Line>}
    {draft && fix.status === "ready" && <OnDraft test={test} fix={fix} draft={draft} parent={parent} />}
  </>;
}

// The same test on the parent version and on the draft, then the steps that use the draft.
function OnDraft({ test, fix, draft, parent }: { test: Test; fix: FixWork; draft: Version; parent: Version | null }) {
  const { data, act, href } = useScreen();
  const place = placeName(data);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const before = done(resultOn(test, fix.parentId)) ? resultOn(test, fix.parentId) : null;
  const after = done(resultOn(test, draft.id)) ? resultOn(test, draft.id) : null;
  const all = data.tests.list.length;
  const tested = data.tests.list.filter((item) => done(resultOn(item, draft.id))).length;
  const discard = async () => {
    setClosing(true);
    setError(null);
    try { await act("screen-test-work-close", { workId: fix.id }); } catch (failure) { setError(errorText(failure)); }
    setClosing(false);
  };
  const inPlace = parent && parent.id === data.versions.inHandbook && !data.versions.changed;
  const note = drafted(before, after);
  const cell = (result: TestResult | null, pick: (result: TestResult) => ReactNode) => result ? pick(result) : null;
  const win = after && before ? better(before, after) === 1 : false;
  const rows: Array<[string, ReactNode, ReactNode]> = [
    ["Result", cell(before, (r) => <><StatusWord result={r} />{r.citedFile && <span className="ps-fx-file">{r.citedFile}</span>}</>),
      after ? <><StatusWord result={after} />{after.citedFile && <span className="ps-fx-file">{after.citedFile}</span>}</> : <span className="ps-faint">Not run on the draft yet.</span>],
    ["Steps", cell(before, (r) => r.steps ?? ""), cell(after, (r) => r.steps ?? "")],
    ["Tokens", cell(before, (r) => r.tokens != null ? tok(r.tokens) : ""), cell(after, (r) => r.tokens != null ? tok(r.tokens) : "")],
    ["Time", cell(before, (r) => r.seconds != null ? fmtTime(r.seconds) : ""), cell(after, (r) => r.seconds != null ? fmtTime(r.seconds) : "")],
  ];
  return <>
    <Band label="the same test, before and after" note={note?.[0]} tone={note?.[1]} data={{ "data-band": "before-after" }} />
    <div className="ps-fx-cmp" data-before-after="">
      <div className="ps-fx-cmp-row head"><div className="ps-fx-cmp-k" /><div className="ps-cell"><b>{parent?.name ?? fix.parentId}</b>{inPlace ? `in the ${place}` : "saved"}</div><div className="ps-cell"><b>{draft.name}</b>draft</div></div>
      {rows.map(([key, left, right]) => <div key={key} className="ps-fx-cmp-row" data-cmp={key.toLowerCase()}>
        <div className="ps-fx-cmp-k">{key}</div>
        <div className="ps-cell" data-cell="before">{left}</div>
        <div className={`ps-cell${win ? " hit" : ""}`} data-cell="after">{right}</div>
      </div>)}
    </div>
    <Cells wide data={{ "data-draft-run": "" }} left={<>
      <div className="ps-fx-run">
        {after ? <RunTests versionId={draft.id} label={`Run all ${plural(all, "test")} on the draft`} primary={false} />
          : <RunOne test={test} versionId={draft.id} saves={false} />}
        <ActEnd><TextBtn onClick={() => void discard()} data={{ "data-discard": fix.id }}>{closing ? "Discarding" : "Discard the draft"}</TextBtn></ActEnd>
      </div>
      {error && <p className="ps-error" role="alert" data-fx-error="discard">{error}</p>}
    </>} />
    <Cells wide data={{ "data-draft-use": "" }} left={used
      ? <span className="ps-fx-line ok"><Icon name="check" /><span>{used}</span></span>
      : <UseVersion version={draft} tested={tested} onUsed={setUsed}
        cmp={<TextBtn tight href={href({ tab: "versions", sub: "compare", a: fix.parentId, b: draft.id })} data={{ "data-compare": "" }}>Compare</TextBtn>} />} />
  </>;
}

// The note of the band before and after: what changed for this test, in the tone of the change.
function drafted(before: TestResult | null, after: TestResult | null): [string, "ok" | "bad" | "warn"] | null {
  if (!before || !after) return null;
  if (before.verdict !== after.verdict) return after.verdict === "found" ? ["found on the draft", "ok"] : ["missed on the draft", "bad"];
  const turn = better(before, after);
  if (before.steps != null && after.steps != null && before.steps !== after.steps) return [`${plural(after.steps, "step")} instead of ${before.steps}`, turn === -1 ? "bad" : "ok"];
  return turn === 1 ? ["fewer tokens on the draft", "ok"] : turn === -1 ? ["more tokens on the draft", "warn"] : ["the same result", "ok"];
}
