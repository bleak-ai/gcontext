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
// The pick "What the handbook says" offers the handbook line as the expected answer (the editor of the Expected column,
// opened with the line filled in, then screen-test-expected-set with way context-line) and Remove this test.
import { useState, type ReactNode } from "react";
import { testedOf, useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, Confirm, Cost, Diff, Icon, StatusWord, TextBtn, Working, day, fmtTime, fmtTokFine, placeName, plural, shortPath } from "./kit.tsx";
import { Band, Cells, ReportCard, fileAt as at } from "./test-page.tsx";
import { useExpectedEditor } from "./test-expected.tsx";
import { LiveTrace, RunOne, RunTests, better, done, errorText, notRunOn, resultOn } from "./test-run.tsx";
import { UseVersion } from "./versions.tsx";
import type { FixWork, Test, TestPick, TestResult, Version } from "./types.ts";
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


export function ActionCard({ test }: { test: Test }): ReactNode {
  const { data, viewed, act } = useScreen();
  // The version of the result. When the files are not saved, it is the closest tested version, and a proposal starts
  // from its saved files (the server needs a saved version); the confirm says so.
  const tested = testedOf(data, viewed);
  const versionId = tested.id;
  const raw = resultOn(test, versionId);
  const [pick, setPick] = useState<TestPick | null>(test.decision?.pick ?? null);
  const [error, setError] = useState<string | null>(null);
  if (raw?.grade && versionId) return <InformationCard key={raw.logId} test={test} result={raw} versionId={versionId} older={tested.other} />;
  if (raw?.fileCheck && versionId) return <ReportCard><Cells wide left={<><p>The earlier run checked the file and quote.</p><RunOne test={test} versionId={versionId} saves={false} label="Run with the new check" /></>} /></ReportCard>;
  if (raw?.legacyGrading && versionId && !raw.grade) return <ReportCard><Cells wide left={<>{raw.reason} {raw.verdict === "missed" && <a className="ps-text-btn" href="#test-answer">Review the answer</a>}</>} /></ReportCard>;
  if (!done(raw) || !versionId) return null;
  const result = raw;
  const kind = caseOf(test, result);
  if (!kind) return null;
  const place = placeName(data);

  // The pick shows at once. When the server refuses it, the pick from before comes back with the error.
  const choose = async (next: TestPick) => {
    const before = pick;
    setPick(next);
    setError(null);
    try { await act("screen-test-decide", { id: test.id, pick: next }); } catch (failure) { setPick(before); setError(errorText(failure)); }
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

    {wantFix && <FixPaths test={test} versionId={versionId} older={tested.other} asked={kind !== "fix"} />}
  </ReportCard>;
}

function InformationCard({test,result,versionId,older}: {test:Test;result:TestResult;versionId:string;older:boolean}) {
  const {act} = useScreen();
  const editor = useExpectedEditor();
  const [choosing,setChoosing] = useState(false);
  const [reduceReads,setReduceReads] = useState(false);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const code = result.reasonCode;
  const conflict = result.flags?.conflicts[0];
  const send = async (action:string, values:Record<string,unknown>) => {
    setBusy(true);
    setError("");
    try { await act(action,{id:test.id,versionId,logId:result.logId,...values}); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  };
  const pick = (choice:TestPick) => void send("screen-test-decide",{pick:choice});
  const opposing = conflict?.opposing;
  const first = conflict?.other;
  const selected = result.chosenExpectation;
  const edit = () => {
    if (selected) editor?.open({kind:"hand",way:"context-line",draft:{answer:selected.quote,points:[selected.quote],mode:"file",file:selected.path,quote:selected.quote}});
    else {
      editor?.start("hand");
      if (result.missedPoint != null) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-edit-point="${result.missedPoint}"]`)?.focus());
    }
  };
  const needsEdit = selected || code === "incomplete-test" || (code === "answer-missed" && !result.checkedWrong);
  const retry = code === "check-failed" || code === "answer-missed";
  const needsFix = ["duplicate","missing-content","hard-to-find"].includes(code ?? "") || code === "conflict" && result.pick && !selected;
  const source = (undo:boolean) => void send("screen-test-source",{rev:result.rev,...(undo ? {undoOf:result.sourceId} : {file:result.sourceTarget,previous:result.previousSource ?? null})});
  return <ReportCard className="ps-fx" data={{"data-action-card":test.id,"data-case":code ?? ""}}>
    <Cells wide left={<>
      <p>{result.reason}</p>
      {(code === "missing-content" || code === "hard-to-find") && result.missedPoint != null && <p>{result.reference?.points[result.missedPoint]}</p>}
      {code === "update-source" && <><p>{result.reference?.source ?? "Your words"} to {result.sourceTarget}</p><Btn disabled={busy} onClick={() => source(false)}>Update the test</Btn></>}
      {code === "source-updated" && <TextBtn onClick={() => source(true)}>Undo source update</TextBtn>}
      {(code === "update-source" || code === "duplicate") && (result.duplicateFiles?.length ?? 0) > 1 && <p>These files explain the answer: {result.duplicateFiles?.join(", ")}.</p>}
      {code === "duplicate" && <TextBtn onClick={() => pick("both")}>Both files are fine</TextBtn>}
      {code === "conflict" && opposing && <>
        <p>Which one is true now?</p>
        <p>{first ? first.path + ":" + first.from : "What you said"}: <q>{first?.quote ?? result.reference?.quote}</q></p>
        <p>{opposing.path}:{opposing.from}: <q>{opposing.quote}</q></p>
        {!result.pick && !choosing && <Btn onClick={() => setChoosing(true)}>Choose what is true</Btn>}
        {(choosing || result.pick) && <div role="radiogroup">{([first ? "first-file" : "owner",first ? "second-file" : "context"] as TestPick[]).map((value,i) =>
          <button type="button" key={value} role="radio" aria-checked={result.pick === value} data-pick={value} disabled={busy} onClick={() => pick(value)}>
            {first ? i ? opposing.path : first.path : i ? "The file is right" : "The expected answer is right"}</button>)}</div>}
      </>}
      {needsEdit && <Btn onClick={edit}>Edit the expected answer</Btn>}
      {retry && <RunOne test={test} versionId={versionId} saves={false} primary={!needsEdit} />}
      {(code === "missing-content" || code === "answer-missed" && result.checkedWrong) && <TextBtn onClick={edit}>Edit the expected answer</TextBtn>}
      <a className="ps-text-btn tight" href="#test-evidence" onClick={e => {e.preventDefault(); const el=document.querySelector<HTMLDetailsElement>("#test-evidence"); if(el){el.open=true;el.scrollIntoView();el.querySelector("summary")?.focus();}}}>Review the evidence</a>
      {result.heavy && result.grade === "pass" && !needsFix && !reduceReads && <p>This answer took {result.heavy} times the usual tokens. <TextBtn onClick={() => setReduceReads(true)}>Propose changes</TextBtn></p>}
      {error && <p role="alert">{error}</p>}
    </>} />
    {needsFix || reduceReads ? <FixPaths test={test} versionId={versionId} older={older} asked={!!result.pick} logId={result.logId} label={code === "duplicate" ? "Clean the duplicate" : "Propose changes"} /> :
      test.fix && <Proposal test={test} fix={test.fix} />}
  </ReportCard>;
}

// The confirm of Propose changes shows after a click, unless a proposal of this test runs now. A finished job (done or
// failed) stays in the screen data, so it must not hide the confirm of a second click.
export const proposeConfirm = (asking: boolean, job: { state: string } | null) => asking && job?.state !== "running";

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

// What the handbook says is true: the handbook line becomes the expected answer, or the test leaves. Use the line opens
// the editor of the Expected column (test-expected.tsx) with the line of the file filled in, saved as context-line.
function ContextLine({ test, other }: { test: Test; other: Test | null }) {
  const { data, act } = useScreen();
  const editor = useExpectedEditor();
  const place = placeName(data);
  const [removing, setRemoving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-retire", { id: test.id, why: `What the ${place} says is true now` }); setRemoving(false); } catch (failure) { setError(errorText(failure)); }
    setSending(false);
  };
  // While the editor is open, the Expected column holds the line, and its Save writes it.
  if (editor?.editing) return null;
  return <>
    <Cells wide data={{ "data-context-line": "" }} left={removing
      ? <Confirm actions={<><Btn onClick={() => void remove()} disabled={sending} data={{ "data-context-remove-go": "" }}>{sending ? "Removing" : "Remove the test"}</Btn><Btn ghost onClick={() => setRemoving(false)}>Cancel</Btn></>}>
          <p>The test leaves the list and the runs. Its results stay. {other ? `Test ${other.n} keeps the ${place} line.` : ""}</p>
        </Confirm>
      : <Act>
        <Btn onClick={() => editor?.start("context")} disabled={!editor} data={{ "data-context-use": "" }}>Use the {place} line as the expected answer</Btn>
        <Cost>No model call.{other ? ` Test ${other.n} already expects this line.` : ""}</Cost>
        <ActEnd><TextBtn onClick={() => setRemoving(true)} data={{ "data-context-remove": "" }}>Remove this test</TextBtn></ActEnd>
      </Act>} />
    {error && <Cells wide left={<p className="ps-error" role="alert" data-fx-error="context">{error}</p>} />}
  </>;
}

// ---------- fix the context ----------

function FixPaths({ test, versionId, older, asked, logId, label="Propose changes" }: { test: Test; versionId: string; older: boolean; asked: boolean; logId?:number; label?:string }) {
  const { data, act, read } = useScreen();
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
      const answer = await read<{ prompt: string }>("screen-test-prompt", { id: test.id, versionId, logId });
      setPrompt(answer.prompt);
    } catch (failure) { setError({ where: "prompt", text: errorText(failure) }); setShowing(false); }
  };
  const propose = async () => {
    setSending(true);
    setError(null);
    try { await act("screen-test-fix", { id: test.id, versionId, logId, confirmed: true }); setAsking(false); } catch (failure) { setError({ where: "propose", text: errorText(failure) }); }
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
        <Btn ghost={!!logId || showing || taken} onClick={() => void showPrompt()} data={{ "data-show-prompt": "" }}>Show the prompt</Btn>
        <Cost>No model call here.</Cost>
        {error?.where === "prompt" && <p className="ps-error" role="alert" data-fx-error="prompt">{error.text}</p>}
      </div>
      <div className={`ps-cell ps-fx-path${asking || job || fix ? " on" : ""}`} data-path="propose">
        <span className="ps-fx-path-name">Propose changes</span>
        <p>An agent writes the changes and saves them as a draft version. Your {place} does not change.</p>
        <Btn ghost={showing || taken || asking} onClick={() => setAsking(true)} disabled={taken || busy || asking} data={{ "data-propose": "" }}>{label}</Btn>
        <Cost>1 agent run (Opus).</Cost>
      </div>
    </div>

    {proposeConfirm(asking, job) && <Cells wide data={{ "data-propose-confirm": "" }} left={<>
      <Confirm actions={<><Btn onClick={() => void propose()} disabled={sending || busy} data={{ "data-propose-go": "" }}>{sending ? "Starting" : "Propose changes"}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>}>
        <p>An agent reads this test and changes a copy of the saved files{version ? ` of ${version.name}` : ""}: 1 agent run (Opus). It saves the changes as a draft version. Your {place} does not change.{older && version ? ` The ${place} changed after ${version.name}, and the draft does not have those changes.` : ""}</p>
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
  // The words of Use this version (which files stay, the version saved before). After the write the row is used, so
  // OnDraft leaves the page, and the line of this part says them.
  const [used, setUsed] = useState<string | null>(null);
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
      ? <Line ok data={{ "data-fix-status": "used" }}>{used ?? <>Used. <b>{name}</b> is in the {place} now.</>}</Line>
      : <Line ok data={{ "data-draft-saved": fix.draftId ?? "" }}>Saved as the draft <b>{name}</b>. Your {place} did not change.</Line>}
    {draft && fix.status === "ready" && <OnDraft test={test} fix={fix} draft={draft} parent={parent} onUsed={setUsed} />}
  </>;
}

// The same test on the parent version and on the draft, then the steps that use the draft.
function OnDraft({ test, fix, draft, parent, onUsed }: { test: Test; fix: FixWork; draft: Version; parent: Version | null; onUsed: (text: string) => void }) {
  const { data, act, href } = useScreen();
  const place = placeName(data);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const before = done(resultOn(test, fix.parentId)) ? resultOn(test, fix.parentId) : null;
  const after = done(resultOn(test, draft.id)) ? resultOn(test, draft.id) : null;
  // After this test ran on the draft, the tests with no result there are the other ones.
  const others = notRunOn(data, draft.id);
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
    ["Tokens", cell(before, (r) => r.tokens != null ? fmtTokFine(r.tokens) : ""), cell(after, (r) => r.tokens != null ? fmtTokFine(r.tokens) : "")],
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
        {after ? <RunTests versionId={draft.id} label={others === 1 ? "Run the other test on the draft" : `Run the other ${others} tests on the draft`} primary={false} />
          : <RunOne test={test} versionId={draft.id} saves={false} label="Run this test on the draft" />}
        <ActEnd><TextBtn onClick={() => void discard()} data={{ "data-discard": fix.id }}>{closing ? "Discarding" : "Discard the draft"}</TextBtn></ActEnd>
      </div>
      {error && <p className="ps-error" role="alert" data-fx-error="discard">{error}</p>}
    </>} />
    <Cells wide data={{ "data-draft-use": "" }} left={<UseVersion version={draft} tested={tested} onUsed={onUsed}
      cmp={<TextBtn tight href={href({ tab: "versions", sub: "compare", a: fix.parentId, b: draft.id })} data={{ "data-compare": "" }}>Compare</TextBtn>} />} />
  </>;
}

// The note of the band before and after: what changed for this test, in the tone of the change.
function drafted(before: TestResult | null, after: TestResult | null): [string, "ok" | "bad" | "warn"] | null {
  if (!before || !after || before.method !== after.method || before.verdict === "waiting" || after.verdict === "waiting") return null;
  if (before.verdict !== after.verdict) return after.verdict === "found" ? ["found on the draft", "ok"] : ["missed on the draft", "bad"];
  const turn = better(before, after);
  if (before.steps != null && after.steps != null && before.steps !== after.steps) return [`${plural(after.steps, "step")} instead of ${before.steps}`, after.steps < before.steps ? "ok" : "warn"];
  return turn === 1 ? ["fewer tokens on the draft", "ok"] : turn === -1 ? ["more tokens on the draft", "warn"] : ["the same result", "ok"];
}
