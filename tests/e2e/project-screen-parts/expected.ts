// Part "expected" (package P6): the three ways to change the expected answer of a test (by hand, the owner's words,
// Rewrite with AI), Undo, the number check of an old page, the decision, and "accept both files". Everything goes
// through the real route of the viewer, and the only model is the fake claude: the find agent and the rewrite agent
// answer from files that this part writes. The part makes its own test, so it runs alone with --only=expected.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Ctx } from "./context.js";

const FIND = "context-health-map-find-v1", REWRITE = "context-health-expected-rewrite-v1";
const QUESTION = "Which command starts the tides pipeline, for the expected answer part?";

export default async function expected(ctx: Ctx) {
  const { check, cmd, post, project, key } = ctx;
  ctx.section("The expected answer: by hand, your words, Rewrite with AI, Undo, accept both files");
  const store = await import(pathToFileURL(join(ctx.repo, "health/src/ui/map-versions.mjs")).href);
  const inspection = await import(pathToFileURL(join(ctx.repo, "health/src/request-inspection.mjs")).href);
  const dir = join(ctx.health, key);

  await sourceProof(ctx);
  // ---------- the test of this part ----------
  let versionId = cmd("bench", project, "--state").value?.working?.versionId as string | undefined;
  if (!versionId) {
    cmd("bench", project, "--save-version", "Files for the expected answer");
    versionId = cmd("bench", project, "--state").value?.working?.versionId as string | undefined;
  }
  const snapshot = versionId ? store.readSnapshot({ dir, versionId }) as { files: Array<{ path: string; text: string }> } : { files: [] };
  const runText = snapshot.files.find((f) => f.path === "docs/run.md")?.text ?? "";
  const quote = (runText.split("\n").find((line) => line.startsWith("Run the pipeline")) ?? "").split(". ")[0]!.replace(/\.?$/, ".");
  // Another file with a real sentence that is not the expected one: the agent cites it, so the result is "found in another file".
  const other = snapshot.files.find((f) => f.path !== "docs/run.md" && !f.text.includes(quote) && f.text.split("\n").some((l) => /^-?\s*[A-Z].{11,}\.$/.test(l.trim())));
  const otherQuote = (other?.text.split("\n").map((l) => l.replace(/^-\s*/, "").trim()).find((l) => /^[A-Z].{11,}\.$/.test(l)) ?? "");
  store.importQuestions({ dir, root: project, questions: [{ question: QUESTION, quote, source: "docs/run.md", points: ["make run"], answer: "With make run.", kind: "how" }] });
  // The store as the health tool reads it (bench --state gives a shorter view with no expected answer).
  const testNow = () => (store.mapState({ dir }).questions ?? []).find((q: { question: string }) => q.question === QUESTION) as any;
  const id = testNow()?.id as string;
  check("The part has its test: a find test that expects a line of docs/run.md, and another file with a real sentence",
    !!versionId && !!id && quote.length > 12 && !!other && !!otherQuote, `${versionId?.slice(0, 8)}, ${id?.slice(0, 8)}, "${quote}", ${other?.path}: "${otherQuote}"`);
  const resultNow = () => (store.mapState({ dir }).results ?? []).find((r: { questionId: string; versionId: string }) => r.questionId === id && r.versionId === versionId) as any;
  const history = () => store.resultHistory({ dir, questionId: id }) as Array<any>;
  const runTest = () => cmd("bench", project, "--run", "--version", versionId ?? "", "--question-id", id, "--yes");
  ctx.fake(FIND, { [QUESTION]: [
    { result: { source: "docs/run.md", quote }, steps: [{ tool: "Read", path: "docs/run.md" }], modelUsage: { "fixture-sonnet": {} } },
    { result: { source: other?.path ?? "", quote: otherQuote }, steps: [{ tool: "Read", path: other?.path ?? "" }], modelUsage: { "fixture-sonnet": {} } },
  ] });
  const first = runTest();
  check("A first run finds the expected line", first.status === 0 && resultNow()?.status === "found", resultNow()?.status ?? first.stderr);

  // ---------- the quote check ----------
  const words = await post("screen-test-quote-check", { project: key, versionId, file: "docs/run.md", words: quote.replace(/\.$/, "") });
  const notThere = await post("screen-test-quote-check", { project: key, versionId, file: "docs/run.md", words: "Deploy it with make ship." });
  const noFile = await post("screen-test-quote-check", { project: key, versionId, file: "docs/none.md", words: "make run" });
  const runLine = runText.split("\n").findIndex((line) => line.startsWith("Run the pipeline")) + 1;
  check("`screen-test-quote-check` finds the exact words and their line, and says no for words or a file that is not there",
    words.status === 200 && words.body?.found === true && words.body?.line === runLine && words.body?.match === "exact"
    && notThere.status === 200 && notThere.body?.found === false && notThere.body?.line === null && noFile.body?.found === false && !!noFile.body?.reason,
    `line ${words.body?.line} of ${runLine}; ${notThere.body?.found}; ${noFile.body?.reason}`);

  // Free text that starts with "- " (a list line of a file) goes to the health tool as a value, never as an option.
  const listFile = snapshot.files.find((f) => f.text.split("\n").some((line) => line.startsWith("- ")));
  const listAt = listFile ? listFile.text.split("\n").findIndex((line) => line.startsWith("- ")) : -1;
  const listLine = await post("screen-test-quote-check", { project: key, versionId, file: listFile?.path ?? "CLAUDE.md", words: listFile?.text.split("\n")[listAt] ?? "- none" });
  check("Words that start with \"- \" (a list line) are checked as words, not read as an option",
    !!listFile && listLine.status === 200 && listLine.body?.found === true && listLine.body?.line === listAt + 1, `${listFile?.path}: ${listLine.status} ${JSON.stringify(listLine.body)}`);

  // ---------- by hand ----------
  const set = (way: string, rev: number, reference: object) => post("screen-test-expected-set", { project: key, id, way, rev, reference });
  // The version of the page goes with the save: the server checks the quote in the files of that version. A version that
  // no store holds is refused, also when the words are in the files of the version in the project.
  const otherVersion = await post("screen-test-expected-set", { project: key, id, way: "by-hand", rev: 1, versionId: "00000000-0000-4000-8000-0000000000ee",
    reference: { answer: "With make run, from the other version.", points: ["make run"], quote, source: "docs/run.md", mine: false } });
  check("Save with the version of the page checks the quote in that version: an unknown version is refused, and the test does not change",
    otherVersion.status !== 200 && otherVersion.body?.error === "Choose a saved version." && testNow()?.answer !== "With make run, from the other version." && !testNow()?.expectedRev,
    `${otherVersion.status} ${otherVersion.body?.error ?? ""}`);
  const badId = await post("screen-test-expected-set", { project: key, id: "q1", way: "by-hand", rev: 1,
    reference: { answer: "With make run.", points: ["make run"], quote, source: "docs/run.md", mine: false } });
  check("A body that fails its check gives one plain sentence, not the list of issues", badId.status !== 200 && badId.body?.error === "Choose a saved test.", JSON.stringify(badId.body?.error));
  const nine = await set("by-hand", 1, { answer: "With make run.", points: Array.from({ length: 9 }, (_, n) => `point ${n + 1}`), quote, source: "docs/run.md", mine: false });
  check("Nine points are refused by the route with the limit of the store, 8, and the test does not change",
    nine.status !== 200 && nine.body?.error === "Keep 8 points or fewer." && !testNow()?.expectedRev, `${nine.status} ${nine.body?.error ?? ""}`);
  const wrong = await set("by-hand", 1, { answer: "With make ship.", points: ["make ship"], quote: "Deploy it with make ship.", source: "docs/run.md", mine: false });
  const afterWrong = testNow();
  check("A quote that is not in the file is refused, and the test does not change",
    wrong.status !== 200 && /not in the file/.test(wrong.body?.error ?? "") && afterWrong?.quote === quote && afterWrong?.source === "docs/run.md" && !afterWrong?.expectedRev && resultNow()?.status === "found",
    wrong.body?.error ?? "");

  // History (Tested versions) counts the results as the Tests view does: only on the expected answer of now.
  const benchOf = async () => (await post("health-history", { project: key })).body?.versions?.list?.find((v: any) => v.id === versionId)?.bench;
  const benchBefore = await benchOf();
  const byHand = await set("by-hand", 1, { answer: "The other file says it.", points: ["the other file"], quote: otherQuote, source: other?.path ?? "", mine: false });
  const t2 = testNow();
  const old = history().find((r) => r.status === "found");
  check("By hand with a file saves: the new number is 2, the old result goes to the history, and the test is not run on the new answer",
    byHand.status === 200 && byHand.body?.rev === 2 && t2?.expectedRev === 2 && t2?.source === other?.path && t2?.quote === otherQuote
    && !resultNow() && !!old && old.current === false && old.rev === 1,
    `${byHand.status} ${byHand.body?.error ?? ""} rev ${byHand.body?.rev}; result now ${resultNow()?.status ?? "none"}; history ${history().map((r) => `${r.status} rev ${r.rev} ${r.current ? "current" : "old"}`).join(", ")}`);

  const benchEdited = await benchOf();
  check("History stops counting the result of the old expected answer, as Tests says not run",
    !!benchBefore && (benchEdited?.run ?? 0) + (benchEdited?.waiting ?? 0) === benchBefore.run + benchBefore.waiting - 1 && (benchEdited?.passed ?? 0) === benchBefore.passed - 1,
    `before ${JSON.stringify(benchBefore)}, after ${JSON.stringify(benchEdited)}`);
  const stale = await set("by-hand", 1, { answer: "Something else.", points: ["else"], quote, source: "docs/run.md", mine: false });
  check("A change from an old page (its number is behind) is refused, and the test keeps its answer",
    stale.status !== 200 && /changed since/.test(stale.body?.error ?? "") && testNow()?.expectedRev === 2 && testNow()?.quote === otherQuote, stale.body?.error ?? "");

  const undo = await post("screen-test-expected-undo", { project: key, id, changeId: byHand.body?.changeId });
  const t3 = testNow();
  check("Undo puts the expected answer of before back, and the old result counts again",
    undo.status === 200 && undo.body?.rev === 1 && t3?.quote === quote && t3?.source === "docs/run.md" && resultNow()?.status === "found",
    `${undo.status} ${undo.body?.error ?? ""}; result ${resultNow()?.status ?? "none"}`);

  const benchUndone = await benchOf();
  check("After Undo, History counts the old result again", JSON.stringify(benchUndone) === JSON.stringify(benchBefore), `${JSON.stringify(benchUndone)}`);

  // ---------- my words ----------
  const ownerWords = "Start it with make run, and never by hand.";
  const mine = await set("by-hand", 1, { answer: "make run, never by hand.", points: ["make run", "never by hand"], quote: ownerWords, source: null, mine: true });
  const t4 = testNow();
  const changes = store.questionChangesOf({ dir, questionId: id }) as Array<any>;
  check("\"My words\" makes a gap test: the quote is the owner's words, with no file, and the change is in the history with Undo",
    mine.status === 200 && t4?.inContext === false && t4?.source == null && t4?.quote === ownerWords && !resultNow()
    && changes.at(-1)?.way === "by-hand" && changes.at(-1)?.canUndo === true && changes.at(-1)?.after?.inContext === false,
    `${mine.status} ${mine.body?.error ?? ""}; inContext ${t4?.inContext}, source ${t4?.source}; ${changes.map((c) => c.way).join(", ")}`);
  await post("screen-test-expected-undo", { project: key, id, changeId: mine.body?.changeId });
  check("Undo of the gap test brings the file test and its result back", testNow()?.inContext !== false && resultNow()?.status === "found", resultNow()?.status ?? "none");

  // ---------- accept both files ----------
  const second = runTest();
  const elsewhere = resultNow();
  const callsBefore = ctx.calls().length;
  const accept = await post("screen-test-accept-file", { project: key, id, file: other?.path });
  const regraded = resultNow();
  const t5 = testNow();
  check("Accept both files turns \"found in another file\" into found, with no model call",
    second.status === 0 && elsewhere?.status === "found-elsewhere" && accept.status === 200 && regraded?.status === "found" && !!regraded?.regradedAt
    && ctx.calls().length === callsBefore && JSON.stringify(t5?.accepted) === JSON.stringify([other?.path]) && t5?.quote === quote,
    `${elsewhere?.status} then ${regraded?.status}; ${accept.body?.error ?? JSON.stringify(accept.body?.regraded)}; ${ctx.calls().length - callsBefore} calls`);
  check("The result of before stays in the history, and the regraded one keeps the finding and the steps of the run",
    history().some((r) => r.status === "found-elsewhere" && r.current === false) && regraded?.finding?.source === other?.path && (regraded?.steps?.length ?? 0) > 0,
    history().map((r) => `${r.status} ${r.current ? "current" : "old"}`).join(", "));
  const again = await post("screen-test-accept-file", { project: key, id, file: other?.path });
  check("The same file cannot be accepted twice", again.status !== 200 && !!again.body?.error, again.body?.error ?? "");

  // ---------- the decision ----------
  const decide = await post("screen-test-decide", { project: key, id, pick: "both" });
  const badPick = await post("screen-test-decide", { project: key, id, pick: "maybe" });
  check("The decision is saved with the number of the expected answer, and a pick that is not known is refused",
    decide.status === 200 && testNow()?.decision?.pick === "both" && testNow()?.decision?.rev === testNow()?.expectedRev && badPick.status !== 200,
    JSON.stringify(testNow()?.decision ?? null));

  // ---------- Rewrite with AI ----------
  const rewriteCalls = () => ctx.calls().filter((call) => call.stdin.includes(`"task":"${REWRITE}"`));
  const revBefore = testNow()?.expectedRev, quoteBefore = testNow()?.quote;
  const unconfirmed = await post("screen-test-rewrite", { project: key, id, versionId, sentence: "It starts with make run." });
  check("Rewrite with AI asks for a confirm first, and makes no call without it", unconfirmed.status !== 200 && rewriteCalls().length === 0, unconfirmed.body?.error ?? "");
  const proposal = { answer: "Start the pipeline with make run.", points: ["make run"], inContext: true, quote, source: "docs/run.md", searched: ["make run", "docs/run.md"] };
  ctx.fake(REWRITE, { [QUESTION]: [
    { result: { ...proposal, quote: "Start the pipeline with make go." }, steps: [{ tool: "Read", path: "docs/run.md" }], modelUsage: { "fixture-sonnet": {} } },
    { result: proposal, steps: [{ tool: "Grep", query: "make run" }, { tool: "Read", path: "docs/run.md" }], modelUsage: { "fixture-sonnet": {} } },
    { result: { ...proposal, quote: "Start the pipeline with make go." }, steps: [{ tool: "Read", path: "docs/run.md" }], modelUsage: { "fixture-sonnet": {} } },
  ] });
  const runFile = join(dir, "map-versions", "rewrite-run.json");
  const failedStart = await post("screen-test-rewrite", { project: key, id, versionId, sentence: "It starts with make run.", confirmed: true });
  const failedJob = await ctx.waitJob();
  const failedWork = (store.readTestWork({ dir, questionId: id, kind: "rewrite" }) as Array<any>)[0];
  check("A proposal with a quote that no file holds is saved as failed, with the reason, and the test does not change",
    failedStart.status === 200 && failedJob?.state === "done" && failedWork?.status === "failed" && /not in the file/.test(failedWork?.reason ?? "")
    && testNow()?.expectedRev === revBefore && testNow()?.quote === quoteBefore,
    `${failedJob?.state} ${failedJob?.error ?? ""}; ${failedWork?.status}: ${failedWork?.reason}`);

  const callsAt = rewriteCalls().length;
  const start = await post("screen-test-rewrite", { project: key, id, versionId, sentence: "It starts with make run.", confirmed: true });
  const job = await ctx.waitJob();
  const works = store.readTestWork({ dir, questionId: id, kind: "rewrite" }) as Array<any>;
  const work = works[0];
  const input = JSON.parse(rewriteCalls().at(-1)?.stdin ?? "{}");
  check("Rewrite with the fake makes one call, with the question, the kind, the expected answer of now and the sentence",
    start.status === 200 && job?.state === "done" && rewriteCalls().length - callsAt === 1 && input.question === QUESTION && input.kind === "how"
    && input.sentence === "It starts with make run." && input.expected?.quote === quoteBefore && !existsSync(runFile),
    `${job?.state} ${job?.error ?? ""}; ${rewriteCalls().length - callsAt} calls`);
  check("The proposal is saved as ready, with the quote checked by code and its line, its recorded call, and the older proposal closed",
    work?.status === "ready" && work?.proposal?.quote === quote && work?.quoteCheck?.found === true && work?.quoteCheck?.line === runLine
    && !!work?.trace?.runId && works.find((w) => w.id === failedWork?.id)?.status === "discarded",
    `${work?.status} line ${work?.quoteCheck?.line}; trace ${work?.trace?.runId?.slice(0, 8)}; older ${works.find((w) => w.id === failedWork?.id)?.status}`);
  // The row keeps the spending of the run; the page payload gets only the fields of RewriteWork.
  const shownWork = ((await post("screen", { project: key })).body?.tests?.list ?? []).find((t: any) => t.id === id)?.rewrite;
  check("The page gets the proposal with only its typed fields: no spending of the run",
    shownWork?.id === work?.id && shownWork?.status === "ready" && !!work?.run && !("run" in (shownWork ?? {})) && !("model" in (shownWork ?? {}))
    && !/costUsd|usage|modelUsage/.test(JSON.stringify(shownWork ?? {})),
    `${Object.keys(shownWork ?? {}).join(",")}; row ${Object.keys(work ?? {}).join(",")}`);
  const runs = await inspection.listTraceRuns({ dir, root: project, operation: "rewrite", versionId }) as Array<{ id: string; label: string }>;
  const run = runs.find((item) => item.id === work?.trace?.runId);
  check("The recorded run of Rewrite with AI has its label for the request inspection", run?.label === "Rewrite the expected answer", run?.label);
  check("Nothing changes on the test before Save", testNow()?.expectedRev === revBefore && testNow()?.quote === quoteBefore && testNow()?.answer !== proposal.answer,
    `rev ${testNow()?.expectedRev}, answer ${testNow()?.answer}`);

  // A rewrite that fails while a proposal is ready keeps the ready proposal. Its sentence starts with "- ", as a list line.
  const listSentence = "- It starts with make run.";
  const failedAgain = await post("screen-test-rewrite", { project: key, id, versionId, sentence: listSentence, confirmed: true });
  const failedAgainJob = await ctx.waitJob();
  const afterFail = store.readTestWork({ dir, questionId: id, kind: "rewrite" }) as Array<any>;
  check("A rewrite that fails after a ready one keeps the ready proposal, keeps the failed run closed with its reason, and says it failed",
    failedAgain.status === 200 && failedAgainJob?.state === "failed" && /The new rewrite failed/.test(failedAgainJob?.error ?? "")
    && afterFail.find((w) => w.id === work?.id)?.status === "ready" && afterFail[0]?.id !== work?.id && afterFail[0]?.status === "discarded"
    && /not in the file/.test(afterFail[0]?.reason ?? "") && JSON.parse(rewriteCalls().at(-1)?.stdin ?? "{}").sentence === listSentence,
    `${failedAgainJob?.state} ${failedAgainJob?.error ?? ""}; ${afterFail.map((w) => w.status).join(", ")}`);

  const save = await post("screen-test-expected-set", { project: key, id, way: "ai", rev: revBefore ?? 1, versionId, workId: work?.id,
    reference: { answer: proposal.answer, points: proposal.points, quote: proposal.quote, source: proposal.source, mine: false } });
  const savedChange = (store.questionChangesOf({ dir, questionId: id }) as Array<any>).at(-1);
  const closed = (store.readTestWork({ dir, id: work?.id }) as Array<any>)[0];
  check("Save as the expected answer writes the proposal, keeps the sentence and the call in the change, and marks the proposal as saved",
    save.status === 200 && testNow()?.answer === proposal.answer && savedChange?.way === "ai" && savedChange?.note?.sentence === "It starts with make run."
    && savedChange?.note?.trace?.runId === work?.trace?.runId && closed?.status === "saved",
    `${save.status} ${save.body?.error ?? ""}; ${savedChange?.way}; ${closed?.status}`);
}

export async function sourceProof(ctx: Ctx) {
  const s = ctx.v6Store();
  const fs = await import("node:fs");
  fs.writeFileSync(join(s.dir,"settings.json"),JSON.stringify({root:s.root}));
  const store = await import(join(ctx.repo,"health/src/ui/map-versions.mjs"));
  const text = "Run the pipeline with make run.";
  const pointer = "- [How to run](run.md)";
  const question = "Which command starts this saved pipeline?";
  store.addQuestion({dir:s.dir,root:s.root,question,quote:pointer,source:"docs/index.md",answer:"Use make run.",points:["make run"]});
  const state = store.mapWorkingState({dir:s.dir,root:s.root});
  const id = state.saved.questions.find((q: any) => q.question === question).id;
  const versionId = state.working.versionId;
  ctx.fake("context-health-test-answer-v2",{[question]:{result:{answer:"Use make run.",citations:[{path:"docs/run.md",quote:text}]},steps:[{tool:"Read",path:"docs/run.md"}]}});
  ctx.fake("context-health-test-points-v2",{[question]:{result:{marks:[{point:0,stated:true,answerSpan:"make run",support:[{block:"docs/run.md:1",quote:text}]}],
    answerContradicts:false,usesOldAnswer:false,unsupportedClaim:null,conflicts:[]}}});
  ctx.cmd("bench",s.root,"--run","--information","--version",versionId,"--question-id",id,"--yes");
  const history = () => store.resultHistory({dir:s.dir,questionId:id});
  const before = history().at(-1);
  const event = store.readTestWork({dir:s.dir,questionId:id,kind:"source"})[0];
  ctx.check("A pass on the current pointer updates its source and keeps the original result",before.grade === "pass" &&
    event?.origin === "automatic" && event?.after.path === "docs/run.md" && before.reference.quote === pointer,JSON.stringify(event));
  const args = {project:s.key,id,versionId,rev:1,logId:before.logId};
  const calls = ctx.calls().length;
  const undo = await ctx.post("screen-test-source",{...args,undoOf:event?.id});
  const repeat = await ctx.post("screen-test-source",{...args,undoOf:event?.id});
  const stale = await ctx.post("screen-test-source",{...args,logId:before.logId+1,file:"docs/run.md"});
  const update = await ctx.post("screen-test-source",{...args,previous:undo.body?.id,file:"docs/run.md"});
  ctx.check("Undo, repeat and explicit source update keep the same answer, revision and log id",undo.status === 200 && repeat.body?.id === undo.body?.id &&
    stale.status !== 200 && update.body?.after?.quote === text && JSON.stringify(history().at(-1)) === JSON.stringify(before) &&
    ctx.calls().length === calls,JSON.stringify([undo.status,repeat.status,stale.status,update.status]));
}
