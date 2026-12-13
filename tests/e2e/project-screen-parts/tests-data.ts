// Part "tests-data" (package P5): the real screen data of the Tests view, and Suggest tests, through the real route,
// with the fake claude (the generator, the find agent and a strict judge answer from files that this part writes).
//
// The ways it can fail, written before the code. Each one is a check.
//   1. Suggest tests: the job saves no draft, or calls the model again when a draft for these files and this report
//      waits; tests.suggest does not count the open candidates; the review (tests-draft) misses the kind, the work or
//      the corrections with their session and date.
//   2. Keep: the kept tests lose their kind, work, work times or corrections, or their numbers move.
//   3. A run: the status of the owner's screen is wrong (found, found in another file, fine, not in the context), the
//      steps, the session tokens, the point marks or the line of the quote are missing.
//   4. A gap test that the agent cannot find counts as found (bench counts "not in the context" as found), and in
//      Compare the version where the agent now finds it does not win.
//   5. Remove a test deletes it or its results; Put back does not bring it back with the same number.
//   6. An old store (version 6): the old phrase test or the generated test leaves the list, the read upgrades the
//      store, or a test saved before 5 Dec does not get its work times and corrections from its recorded generator run.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import type { Ctx } from "./context.js";

const GENERATOR = "context-health-map-questions-v3", FIND = "context-health-test-answer-v2";

export default async function testsData(ctx: Ctx) {
  const { check, post, project, key, text } = ctx;
  ctx.section("Tests data: the list, Suggest tests, the run");
  const health = (file: string) => import(pathToFileURL(join(ctx.repo, "health/src", file)).href);
  const { sessionSummary } = await health("ui/map-generator.mjs");
  const { readReportSource } = await health("ui/version-review.mjs");
  const { report } = readReportSource({ dir: join(ctx.health, key), root: project });
  const summary = sessionSummary(report);
  const said = summary.corrections.map((c: { said: string }) => c.said) as string[];
  const uv1 = said.findIndex((value) => value.includes("always use uv run")), uv2 = said.findIndex((value) => value.includes("Use uv run, not python"));
  const work = summary.groups[0]?.work as string, times = summary.groups[0]?.times as number;

  // ---------- Suggest tests ----------
  const base = { part: "Pipeline", work, otherSources: [], outdated: "", inContext: true, need: "The agent runs the pipeline the wrong way.", searched: [], conflict: "" };
  const how = { ...base, kind: "how", question: "Which command starts the tides pipeline?", answer: "make run.", points: ["make run"], evidence:[{point:0,path:"docs/run.md",quote:"Run the pipeline with make run."}],quote: "Run the pipeline with make run.", source: "docs/run.md" };
  const fine = { ...base, kind: "overview", question: "Who supplies the tides tables?",answer:"The harbor office.",points:["harbor office"],quote:"The tables come from the harbor office.",source:"docs/run.md",evidence:[{point:0,path:"docs/run.md",quote:"The tables come from the harbor office."}] };
  const gap = { ...base, kind: "rule", question: "How must Python commands run in tides?", answer: "With uv run, never pip.", points: ["uv run"], quote: said[uv1], source: "", inContext: false, searched: ["uv"] };
  ctx.fake(GENERATOR, { "*": [
    { result: { parts: ["Pipeline"], questions: [how, {...fine, source:"docs/index.md",quote:"How to run"}, gap,{...fine, question:"Which guide?",source:"docs/index.md",quote:"[How to run](run.md)"}], corrections: [{ n: uv1, outcome: "question", question: 2 }, { n: uv2, outcome: "covered", question: 2 }] }, modelUsage: { "fixture-opus": {} } },
    { result: { drop: [1], add: [fine], corrections: [] }, modelUsage: { "fixture-opus": {} } },
  ] });
  // A new line, so the files now are not saved yet: Suggest tests saves them first, and no draft waits for them.
  appendFileSync(join(project, "docs/run.md"), "\nThe tables come from the harbor office.\n");
  const generatorCalls = () => ctx.calls().filter((call) => call.stdin.includes(`"task":"${GENERATOR}"`)).length;
  const before = generatorCalls();
  const started = await post("screen-tests-suggest", { project: key, confirmed: true });
  const job = await ctx.waitJob();
  const s1 = (await post("screen", { project: key })).body;
  const draft = s1?.tests?.suggest?.draft;
  check("Suggest tests through the real route runs the generator (1 or 2 model calls) and saves a draft with 3 open tests", started.status === 200 && job?.kind === "suggest" && job?.state === "done"
    && generatorCalls() > before && draft?.open === 3 && draft?.kept === 0 && draft?.stale === false && s1?.tests?.suggest?.ready === true,
    `${started.body?.error ?? job?.error ?? job?.state}, ${generatorCalls() - before} calls, ${JSON.stringify(s1?.tests?.suggest)}`);
  const listPage = ctx.draw(s1, { tab: "tests" });
  ctx.rendered.push({ name: "tests, a draft to review", html: listPage });
  check("The Tests view offers the review of the 3 suggested tests", text(listPage).includes("Review 3 suggested tests"));
  const between = generatorCalls();
  await post("screen-tests-suggest", { project: key, confirmed: true });
  const again = await ctx.waitJob();
  check("A second click makes no model call: the draft for these files and this report waits", again?.state === "done" && generatorCalls() === between, `${again?.error ?? again?.state}, ${generatorCalls() - between} calls`);
  const review = (await post("screen-tests-draft", { project: key })).body;
  const candidate = (q: { question: string }) => review?.candidates?.find((c: { question: string }) => c.question === q.question);
  const gapLinks = candidate(gap)?.corrections ?? [];
  check("tests-draft gives each candidate with its kind, work, state and corrections, each with its session and date", review?.batchId === draft?.batchId && review?.candidates?.length === 4
    && candidate(how)?.kind === "how" && candidate(how)?.work === work && candidate(how)?.state === "available" && candidate(gap)?.inContext === false
    && gapLinks.length === 2 && gapLinks.every((c: { sessionId: string | null; at: string | null }) => !!c.sessionId && /^2026-11-2/.test(c.at ?? "")),
    `${review?.error ?? ""} ${(review?.candidates ?? []).map((c: { id: string; kind: string; state: string }) => `${c.id} ${c.kind} ${c.state}`).join(", ")}; gap ${JSON.stringify(gapLinks)}`);

  const invalid = candidate({question:"Which guide?"});
  const refused = await post("screen-tests-keep",{project:key,batchId:review?.batchId,candidates:[invalid?.id]});
  check("Keep refuses a navigation row sent directly to the route",invalid?.state === "rejected" && refused.status !== 200);
  check("Repair keeps the overview with its factual source",candidate(fine)?.addedBy === "repair" && candidate(fine)?.evidence[0]?.path === fine.source);

  // ---------- Keep ----------
  const kept = await post("screen-tests-keep", { project: key, batchId: review?.batchId, candidates: [how, fine, gap].map((q) => candidate(q)?.id) });
  const s2 = (await post("screen", { project: key })).body;
  const testOf = (data: any, q: { question: string }) => data?.tests?.list?.find((test: { question: string }) => test.question === q.question);
  const [tHow, tFine, tGap] = [how, fine, gap].map((q) => testOf(s2, q));
  const ns = [tHow, tFine, tGap].map((test) => test?.n);
  check("Keep saves the 3 tests with their kind, work and how often the work came up, and the draft counts them as kept", kept.status === 200 && kept.body?.added === 3
    && tHow?.kind === "how" && tGap?.kind === "rule" && tHow?.work === work && tHow?.workTimes === times && s2?.tests?.suggest?.draft?.kept === 3 && s2?.tests?.suggest?.draft?.open === 0,
    `${kept.body?.error ?? kept.body?.added}, ${tHow?.kind} ${tHow?.work} ${tHow?.workTimes}`);
  const replay = await post("screen-tests-keep", { project: key, batchId: review.batchId, candidates: [candidate(how).id] });
  check("A second review keeping an already saved question reports one skipped and zero added",
    replay.status === 200 && replay.body?.added === 0 && replay.body?.skipped === 1);
  check("The gap test keeps your correction with its session and date, and the expected answer is your words with no file",
    tGap?.corrections?.length === 2 && tGap.corrections[0].said === said[uv1] && !!tGap.corrections[0].sessionId && /^2026-11-2/.test(tGap.corrections[0].at ?? "")
    && tGap?.reference?.mine === true && tGap?.reference?.source === null && tGap?.reference?.quote === said[uv1], JSON.stringify(tGap?.corrections));
  check("Each test has its own number, in the order they were saved, after the tests saved before", ns.every((n) => Number.isInteger(n)) && ns[0] < ns[1] && ns[1] < ns[2]
    && ns[0] > Math.max(0, ...(s2?.tests?.list ?? []).filter((test: any) => ![tHow, tFine, tGap].includes(test)).map((test: any) => test.n)), ns.join(", "));
  check("The reference of the find test has its line in the file of the version", tHow?.reference?.source === "docs/run.md" && tHow?.reference?.line === 3, String(tHow?.reference?.line));

  // ---------- a run ----------
  const usage = { input_tokens: 1000, cache_creation_input_tokens: 500, cache_read_input_tokens: 20000, output_tokens: 300 };
  const judge = (quote:string, stated=true, conflict="") => ({result:{
    marks:[{point:0,stated,answerSpan:"",support:quote ? [{block:"docs/run.md:1",quote}] : []}],
    answerContradicts:false,usesOldAnswer:false,unsupportedClaim:null,
    conflicts:conflict ? [{point:0,opposing:{block:"docs/run.md:1",quote:conflict}}] : []}});
  ctx.fake("context-health-test-points-v2",{[how.question]:judge(how.quote),[fine.question]:judge(fine.quote),
    [gap.question]:[judge("",false),judge("Python runs with uv run, never pip.")]});
  ctx.fake(FIND, {
    [how.question]: { result: { answer:how.answer,citations:[{path:"docs/run.md",quote:how.quote}] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Grep", query: "make" }, { tool: "Read", path: "docs/run.md" }], usage, modelUsage: { "fixture-sonnet": {} } },
    [fine.question]: { result: { answer:fine.answer,citations:[{path:"docs/run.md",quote:fine.quote}] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/run.md" }], usage, modelUsage: { "fixture-sonnet": {} } },
    [gap.question]: [{ result: { answer:"",citations:[] }, steps: [{ tool: "Grep", query: "uv" }], usage, modelUsage: { "fixture-sonnet": {} } },
      { result: { answer:gap.answer,citations:[{path:"docs/run.md",quote:"Python runs with uv run, never pip."}] }, steps: [{ tool: "Read", path: "docs/run.md" }], usage, modelUsage: { "fixture-sonnet": {} } }],
  });
  process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT = "1";
  try {
    const A = s2?.versions?.inHandbook as string;
    for (const test of [tHow, tFine, tGap]) {
      await post("screen-questions-run", { project: key, versionId: A, questionId: test?.id, expect: 1, confirmed: true });
      const ran = await ctx.waitJob();
      if (ran?.state !== "done") check(`The run of "${test?.question}" ends`, false, ran?.error ?? ran?.state);
    }
    const s3 = (await post("screen", { project: key })).body;
    const rHow = testOf(s3, how)?.results?.[A], rFine = testOf(s3, fine)?.results?.[A], rGap = testOf(s3, gap)?.results?.[A];
    check("A found result: status found, its steps, reads and searches, the tokens of the whole session, the point marks and the cited line",
      rHow?.grade === "pass" && rHow?.verdict === "found" && rHow?.steps === 3 && rHow?.reads === 2 && rHow?.searches === 1 && rHow?.tokens === 21800
      && rHow?.readTokens > 0 && rHow?.readTokens < 21800 && JSON.stringify(rHow?.points) === "[true]" && rHow?.model === "fixture-sonnet" && rHow?.citedLine === 3
      && rHow?.reason === "The agent answered every point. Nothing to do.",
      JSON.stringify({ ...rHow, files: undefined }));
    check("The repaired overview finds the factual line in the file", rFine?.grade === "pass" && rFine?.verdict === "found" && !rFine?.fine, rFine?.reason);
    check("A gap test that the agent cannot find has the verdict missed, with its reason in the words of a project with no handbook",
      rGap?.reasonCode === "missing-content" && rGap?.verdict === "missed" && JSON.stringify(rGap?.points) === "[false]" && rGap?.reason === "The check found no file that says this point.",
      `${rGap?.status} ${rGap?.verdict} ${rGap?.reason}`);

    // The owner writes the rule in the docs. A run on the files now saves them as version B, where the agent finds it.
    appendFileSync(join(project, "docs/run.md"), "Python runs with uv run, never pip.\n");
    await post("screen-questions-run", { project: key, questionId: tGap?.id, expect: 1, confirmed: true });
    const fixedRun = await ctx.waitJob();
    const s4 = (await post("screen", { project: key })).body;
    const B = s4?.versions?.inHandbook as string;
    const rNow = testOf(s4, gap)?.results?.[B];
    check("On the new version the agent cites the rule with every point: found now, verdict found", fixedRun?.state === "done" && B !== A && rNow?.reasonCode === "update-source" && rNow?.verdict === "found"
      && JSON.stringify(rNow?.points) === "[true]", `${fixedRun?.error ?? fixedRun?.state}, ${rNow?.status} ${rNow?.verdict} ${JSON.stringify(rNow?.points)}`);
    const compare = ctx.draw(s4, { tab: "versions", sub: "compare", a: A, b: B });
    ctx.rendered.push({ name: "compare, the gap test found on the new version", html: compare });
    const row = compare.split(`<div class="ps-cmp-q">${gap.question}</div>`)[1]?.split('<div class="ps-cmp-row')[0] ?? "";
    const cells = row.split('<div class="ps-cmp-cell');
    check("In Compare the version where the agent finds the gap test wins", !!row && !cells[1]?.includes("ps-better") && !!cells[2]?.includes("ps-better"), row ? "row drawn" : "no row");

    // Rerun one saved question against the same snapshot with different observed evidence.
    for (const [cause,read,valid] of [["answer-missed",true,true],["hard-to-find",false,true],["check-failed",true,false]] as const) {
      ctx.fake(FIND,{[how.question]:{result:{answer:"I cannot tell.",citations:[]},steps:read ? [{tool:"Read",path:"docs/run.md"}] : []}});
      ctx.fake("context-health-test-points-v2",{[how.question]:valid ? judge(how.quote,false) : {result:{marks:[]}}});
      await post("screen-questions-run",{project:key,versionId:A,questionId:tHow.id,expect:1,confirmed:true});
      await ctx.waitJob();
      const shown = (await post("screen",{project:key})).body;
      const test = testOf(shown,how), result = test.results[A];
      const bench = ctx.cmd("bench",project,"--information","--state").value.versions.find((v:any) => v.id === A).results;
      const rows = shown.tests.list.map((t:any) => t.results[A]).filter((r:any) => r && !r.fileCheck);
      const html = ctx.draw(shown,{tab:"tests",open:test.id,full:"true",v:A});
      check("The real screen and bench agree on " + cause,result.reasonCode === cause && test.older.some((r:any) => r.rev === result.rev && r.grade === "pass") &&
        ["found","missed","waiting"].every(v => bench[v] === rows.filter((r:any) => r.verdict === v).length) &&
        html.includes(cause === "answer-missed" ? "Edit the expected answer" : cause === "hard-to-find" ? "Propose changes" : "Run again"),
        `${result.grade}, ${bench.found} passed, ${bench.missed} missed, ${bench.waiting} waiting`);
    }
  } finally { delete process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT; }

  // ---------- remove and put back ----------
  // The reason starts with "- ", as a list line: the health tool takes it as a value, not as an option.
  const removed = await post("screen-test-retire", { project: key, id: tFine?.id, why: "- Not a good test." });
  const s5 = (await post("screen", { project: key })).body;
  const back = await post("screen-test-restore", { project: key, id: tFine?.id });
  const s6 = (await post("screen", { project: key })).body;
  check("Remove takes the test out of the list, and Put back brings it back with its number and its results",
    removed.status === 200 && !testOf(s5, fine) && back.status === 200 && testOf(s6, fine)?.n === tFine?.n && Object.keys(testOf(s6, fine)?.results ?? {}).length > 0,
    `${removed.body?.error ?? removed.status}, ${back.body?.error ?? back.status}`);

  // ---------- an old store ----------
  const v6 = ctx.v6Store();
  // The recorded run of the generator that made the draft of the fixture store, as a run of 5 Dec has it.
  const batchId = (() => { const db = new DatabaseSync(v6.file, { readOnly: true }); try { return (db.prepare("SELECT id FROM questionBatches").get() as { id: string }).id; } finally { db.close(); } })();
  const runs = join(v6.dir, "traces", "runs");
  mkdirSync(runs, { recursive: true });
  const input = { task: GENERATOR, sessions: { groups: [{ work: "Run the pipeline", times: 4, goals: [], files: [] }], corrections: [{ work: "Run the pipeline", said: "use make run, not the script", meaning: "make run", cause: "missing-context" }] } };
  const answer = { parts: [], questions: [{}, {}, {}], corrections: [{ n: 0, outcome: "question", question: 1 }] };
  writeFileSync(join(runs, "2026-12-05T12-00-00.000Z_generate-from-project_fixture.jsonl"), [
    { type: "run", id: "fixture-run", meta: { operation: "generate" } },
    { type: "call.start", sent: { input: JSON.stringify(input) } },
    { type: "call.end", text: JSON.stringify(answer) },
    { type: "run.meta", meta: { batchId } },
  ].map((line) => JSON.stringify(line)).join("\n") + "\n");
  const old = ctx.cmd("screen", v6.root).value;
  const findTest = old?.tests?.list?.find((test: { question: string }) => test.question === "How do we run the pipeline?");
  const phrase = old?.tests?.list?.find((test: { question: string }) => test.question === "Fixture judged: complete");
  const userVersion = (() => { const db = new DatabaseSync(v6.file, { readOnly: true }); try { return (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version; } finally { db.close(); } })();
  const results = (test: any) => Object.values(test?.results ?? {}) as any[];
  check("An old store: both tests stay in the list with their results, the phrase test keeps its verdict, and the read leaves the store at version 6",
    old?.tests?.list?.length === 2 && results(findTest).length === 2 && results(findTest).every((r) => r.status === "found") && results(phrase).length === 1
    && results(phrase)[0].status === null && results(phrase)[0].verdict === "missed" && results(phrase)[0].reason === "The answer does not have the expected words." && userVersion === 6,
    `${old?.tests?.list?.length ?? old?.error} tests, version ${userVersion}`);
  check("A test saved before 5 Dec gets its work times and corrections from the recorded run of its draft, with no model call",
    findTest?.workTimes === 4 && findTest?.corrections?.length === 1 && findTest.corrections[0].said === "use make run, not the script" && findTest?.n === 1 && phrase?.n === 2,
    `${findTest?.workTimes} ${JSON.stringify(findTest?.corrections)}`);
}
