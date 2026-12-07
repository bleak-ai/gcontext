// Part "engine" (package P2): the generator links each correction to its question, and a run with --points marks
// each expected point. All with the fake claude: the generator and the find agent answer from files that this part
// writes, and the judge runs in strict mode (a point is there when its words are in the text the judge reads).
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import type { Ctx } from "./context.js";

const GENERATOR = "context-health-map-questions-v3", FIND = "context-health-map-find-v1", JUDGE = "context-health-map-judge-v1";

export default async function engine(ctx: Ctx) {
  const { check, cmd, project, key } = ctx;
  ctx.section("Engine: the correction links, the point check");
  const health = (file: string) => import(pathToFileURL(join(ctx.repo, "health/src", file)).href);
  const { sessionSummary, correctionSources } = await health("ui/map-generator.mjs");
  const { readReportSource } = await health("ui/version-review.mjs");
  const dir = join(ctx.health, key);
  const { report } = readReportSource({ dir, root: project });
  const summary = sessionSummary(report);
  const sources = correctionSources(report) as Array<{ sessionId: string | null; message: number | null; at: string | null }>;
  const said = summary.corrections.map((c: { said: string }) => c.said) as string[];
  const nOf = (piece: string) => said.findIndex((text) => text.includes(piece));
  const uv1 = nOf("always use uv run"), uv2 = nOf("Use uv run, not python"), src = nOf("sources are only public records");
  check("The session summary keeps its four fields for each correction, and the sources come in the same order",
    uv1 >= 0 && uv2 >= 0 && src >= 0 && summary.corrections.every((c: object) => JSON.stringify(Object.keys(c)) === JSON.stringify(["work", "said", "meaning", "cause"]))
    && sources.length === said.length && sources.every((s) => !!s.sessionId && Number.isInteger(s.message) && !!s.at),
    `${said.length} corrections, ${sources.map((s) => `${s.sessionId?.slice(0, 8)} message ${s.message} at ${s.at}`).join("; ")}`);

  // ---------- the generator ----------
  // The first run drops nothing but misses the set rules, so a repair run follows. The repair drops question 0 and adds
  // one question, and moves the correction about sources to the added question. Final list: 1, 2, 3, added.
  const runLine = readFileSync(join(project, "docs/run.md"), "utf8").split("\n").find((line) => line.startsWith("Run the pipeline")) ?? "";
  const base = { part: "Pipeline", work: "", otherSources: [], outdated: "", inContext: true, need: "The agent runs the pipeline the wrong way.", searched: [], conflict: "" };
  const how = { ...base, kind: "how", question: "How do we start the tides pipeline?", answer: "With make run.", evidence:[{point:0,path:"docs/run.md",quote:"Run the pipeline with make run."}], points: ["make run"], quote: runLine.split(".")[0] + ".", source: "docs/run.md" };
  const gapUv = { ...base, kind: "rule", question: "Which command runs Python in tides?", answer: "uv run, never pip.", points: ["uv run"], quote: said[uv1], source: "", inContext: false, searched: ["uv"] };
  const gapSrc = { ...base, kind: "rule", question: "Which sources may the tides pipeline read?", answer: "Only public records.", points: ["public records"], quote: said[src], source: "", inContext: false, searched: ["sources"] };
  const method = { ...base, kind: "system", question: "What do the docs of tides hold?", answer: "This project is Tides. Run its pipeline with make run.",points:["make run","Tides"],
    quote:how.quote,source:how.source,evidence:[{point:0,path:how.source,quote:how.quote},{point:1,path:"CLAUDE.md",quote:"# Tides"}] };
  const dropped = { ...how, source:"docs/index.md",quote:"How to run",kind: "rule", question: "Can I start the tides pipeline by hand?" };
  ctx.fake(GENERATOR, { "*": [
    { result: { parts: ["Pipeline"], questions: [dropped, how, gapUv, gapSrc], corrections: [
      { n: uv1, outcome: "question", question: 2 }, { n: uv2, outcome: "covered", question: 2 }, { n: src, outcome: "question", question: 3 }] }, modelUsage: { "fixture-opus": {} } },
    { result: { drop: [0], add: [method], corrections: [{ n: src, outcome: "question", question: 4 }] }, modelUsage: { "fixture-opus": {} } },
  ] });
  const state = cmd("bench", project, "--state").value;
  const versionId = state?.working?.versionId as string | undefined;
  const estimate = cmd("bench", project, "--generate-estimate", "--version", versionId ?? "").value;
  check("The tides project has a working version and a report, so the generator can run", !!versionId && estimate?.available === true, estimate?.reason ?? estimate?.error ?? "");

  // The generator runs as its own process, so this part can look for suggest-run.json while it runs.
  const runFile = join(dir, "map-versions", "suggest-run.json");
  const seen: string[] = [];
  const watch = setInterval(() => { try { if (existsSync(runFile)) seen.push(readFileSync(runFile, "utf8")); } catch { /* deleted while read */ } }, 5);
  const generated = await new Promise<{ status: number | null; out: string }>((done) => {
    const child = spawn(process.execPath, [ctx.cli, "bench", project, "--generate", "--version", versionId ?? "", "--revision", estimate?.revision ?? "",
      "--report-key", estimate?.reportKey ?? "", "--yes"], { env: process.env });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("close", (status) => done({ status, out }));
  });
  clearInterval(watch);
  let batch: any = null;
  try { batch = JSON.parse(generated.out.trim().split("\n").at(-1) ?? "").batch; } catch { /* no JSON */ }
  const live = seen.map((text) => { try { return JSON.parse(text); } catch { return null; } }).find((value) => value?.traceRunId);
  const runs = cmd("bench", project, "--inspect-requests", "--operation", "generate", "--version", versionId ?? "").value?.runs ?? [];
  check("While the generator runs, map-versions/suggest-run.json holds the id of its recorded run, and the file is gone at the end",
    generated.status === 0 && !!live && runs.some((run: { id: string }) => run.id === live.traceRunId) && !existsSync(runFile),
    `${generated.status}, ${seen.length} reads, ${live?.traceRunId ?? "no id"}, ${runs.length} recorded runs`);

  const candidates = (batch?.candidates ?? []) as Array<any>;
  const byQuestion = (q: { question: string }) => candidates.find((c) => c.question === q.question);
  const linked = (q: { question: string }) => (byQuestion(q)?.corrections ?? []) as Array<{ n: number; outcome: string; sessionId: string | null; message: number | null; at: string | null }>;
  const same = (link: { sessionId: string | null; message: number | null; at: string | null } | undefined, n: number) =>
    !!link && !!sources[n] && link.sessionId === sources[n]!.sessionId && link.message === sources[n]!.message && link.at === sources[n]!.at;
  check("The draft has the final list: the dropped question is gone, the added one is last and marked as added by the repair run",
    JSON.stringify(candidates.map((c) => c.question)) === JSON.stringify([how, gapUv, gapSrc, method].map((q) => q.question)) && byQuestion(method)?.addedBy === "repair",
    candidates.map((c) => `${c.id} ${c.status}`).join(", "));
  const uvLinks = linked(gapUv), srcLinks = linked(gapSrc), methodLinks = linked(method);
  check("Each candidate carries its corrections with the session and its date: both uv corrections on the uv question, the sources correction on the added question",
    uvLinks.length === 2 && same(uvLinks.find((l) => l.n === uv1 && l.outcome === "question"), uv1) && same(uvLinks.find((l) => l.n === uv2 && l.outcome === "covered"), uv2)
    && srcLinks.length === 0 && methodLinks.length === 1 && same(methodLinks.find((l) => l.n === src && l.outcome === "question"), src) && linked(how).length === 0,
    `uv ${uvLinks.map((l) => `${l.n} ${l.outcome} ${l.sessionId?.slice(0, 8)} ${l.at}`).join(" / ")}; sources ${srcLinks.length}; added ${methodLinks.map((l) => `${l.n} ${l.sessionId?.slice(0, 8)} ${l.at}`).join(" / ")}`);
  check("The draft keeps the work groups with how often they came up", Array.isArray(batch?.groups) && batch.groups.length === summary.groups.length
    && batch.groups.every((g: { work: string; times: number }, i: number) => g.work === summary.groups[i].work && g.times === summary.groups[i].times),
    JSON.stringify(batch?.groups ?? null));

  // ---------- the point check ----------
  const keep = [how, gapUv, method].map((q) => byQuestion(q)?.id as string);
  const kept = cmd("bench", project, "--save-generated", "--batch", batch?.id ?? "", "--version", versionId ?? "", "--revision", estimate?.revision ?? "",
    ...keep.flatMap((id) => ["--candidate", id ?? ""])).value;
  const saved = (cmd("bench", project, "--state").value?.questions ?? []) as Array<{ id: string; question: string }>;
  const idOf = (q: { question: string }) => saved.find((s) => s.question === q.question)?.id ?? "";
  check("Three candidates are saved as tests", kept?.imported?.added === 3 && [how, gapUv, method].every((q) => !!idOf(q)), JSON.stringify(kept?.imported ?? kept?.error ?? null));

  ctx.fake(FIND, {
    [how.question]: { result: { source: "docs/run.md", quote: how.quote }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/run.md" }], modelUsage: { "fixture-sonnet": {} } },
    [gapUv.question]: { result: { source: "", quote: "" }, steps: [{ tool: "Grep", query: "uv" }], modelUsage: { "fixture-sonnet": {} } },
    [method.question]: { result: { source: method.source, quote: method.quote }, steps: [{ tool: "Read", path: "CLAUDE.md" }, { tool: "Read", path: method.source }], modelUsage: { "fixture-sonnet": {} } },
  });
  process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT = "1";
  const judgeCalls = (q?: { question: string }) => ctx.calls().filter((call) => call.stdin.includes(`"task":"${JUDGE}"`) && (!q || call.stdin.includes(JSON.stringify(q.question))));
  const findCalls = () => ctx.calls().filter((call) => call.stdin.includes(`"task":"${FIND}"`));
  const store = join(dir, "map-versions", "versions.sqlite");
  const resultOf = (q: { question: string }) => {
    const db = new DatabaseSync(store, { readOnly: true });
    try {
      const row = db.prepare("SELECT data FROM results WHERE versionId = ? AND questionId = ?").get(versionId ?? "", idOf(q)) as { data: string } | undefined;
      return row ? JSON.parse(row.data) : null;
    } finally { db.close(); }
  };
  const runOne = (q: { question: string }, ...extra: string[]) => cmd("bench", project, "--run", "--version", versionId ?? "", "--question-id", idOf(q), "--yes", ...extra);
  try {
    const before = { judge: judgeCalls().length, find: findCalls().length };
    const ran = [how, gapUv, method].map((q) => runOne(q, "--points"));
    const after = { judge: judgeCalls().length, find: findCalls().length };
    const howResult = resultOf(how), gapResult = resultOf(gapUv), methodResult = resultOf(method);
    check("A run with --points saves one mark for each point: the found test has its one point, the system test has one point and misses the other",
      ran.every((r) => r.status === 0) && JSON.stringify(howResult?.pointCheck?.points) === "[true]" && howResult?.pointCheck?.valid === true
      && JSON.stringify(methodResult?.pointCheck?.points) === "[true,false]" && methodResult?.pointCheck?.contradicts === false && !!methodResult?.pointCheck?.at,
      `${howResult?.status} ${JSON.stringify(howResult?.pointCheck?.points)}, ${methodResult?.status} ${JSON.stringify(methodResult?.pointCheck?.points)}`);
    check("The point check never changes the grade: the found test is still found", howResult?.status === "found" && methodResult?.status === "found", `${howResult?.status}, ${methodResult?.status}`);
    check("A result with no citation makes no judge call, and marks every point as not found by code",
      gapResult?.status === "not-in-context" && judgeCalls(gapUv).length === 0 && JSON.stringify(gapResult?.pointCheck?.points) === "[false]" && gapResult?.pointCheck?.model === null,
      `${gapResult?.status}, ${judgeCalls(gapUv).length} judge calls, ${JSON.stringify(gapResult?.pointCheck?.points)}`);
    check("The three tests made three find calls and two judge calls, one for each cited answer", after.find - before.find === 3 && after.judge - before.judge === 2,
      `${after.find - before.find} find, ${after.judge - before.judge} judge`);
    const judgeInput = judgeCalls(method).at(-1)?.stdin ?? "";
    check("The judge reads the cited file only, not the other files the agent read", judgeInput.includes("docs/run.md (cited)") && !judgeInput.includes("(also read)"));

    const plain = { judge: judgeCalls().length, find: findCalls().length };
    const again = runOne(how);
    const plainResult = resultOf(how);
    check("A run with no --points makes the same calls as before: one find call, no judge call, and no point marks",
      again.status === 0 && findCalls().length - plain.find === 1 && judgeCalls().length === plain.judge && plainResult?.status === "found" && !("pointCheck" in (plainResult ?? {})),
      `${findCalls().length - plain.find} find, ${judgeCalls().length - plain.judge} judge, ${plainResult?.status}`);
    await informationProof(ctx);
  } finally {
    delete process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT;
  }
}

async function informationProof(ctx: Ctx) {
  const store = await import(join(ctx.repo,"health/src/ui/map-versions.mjs"));
  const fixture = ctx.v6Store();
  const saved = store.mapState({dir:fixture.dir});
  const question = saved.questions.find((q: any) => q.grading === "find");
  const parent = saved.versions[0];
  const lines = Array.from({length:33},() => "");
  lines[2] = "Collect the tide readings. Check the station name.";
  lines[18] = "Sort readings by time.";
  lines[32] = "Save the ordered rows.";
  const guide = lines.join("\n");
  const index = "- [Run](guide.md): the tide steps";
  const points = ["Collect readings","Verify station","Order readings","Save rows"];
  store.setExpected({dir:fixture.dir,questionId:question.id,way:"by-hand",rev:1,
    reference:{answer:points.join(". "),points,quote:index,source:"index.md"}});
  const child = (long: boolean) => store.createChildFromFiles({dir:fixture.dir,root:fixture.root,versionId:parent.id,
    revision:parent.revision,name:long ? "Long guide" : "Tide guide",files:[
      {path:"guide.md",text:guide},{path:"index.md",text:index},
      {path:"store.md",text:"Save the ordered rows. Keep the original reading order."+(long ? "\n"+"Archive record.\n".repeat(4000) : "")}
    ],metadata:{draft:true}}).createdVersionId;
  const version = child(false);
  const answerTask = "context-health-test-answer-v2", judgeTask = "context-health-test-points-v2";
  const prose = "Gather the measurements, verify the station, put readings in time order, then store them.";
  const quotes = ["Collect the tide readings.","Check the station name.",lines[18],lines[32]];
  const spans = ["Gather the measurements","verify the station","in time order","store them"];
  const marks = quotes.map((quote,point) => ({point,stated:true,answerSpan:spans[point],support:[{block:"guide.md:1",quote}]}));
  const baseline = {marks,answerContradicts:false,usesOldAnswer:false,unsupportedClaim:null,conflicts:[]};
  const reads = store.readSnapshot({dir:fixture.dir,versionId:version}).files.map((f: {path:string}) => ({tool:"Read",path:f.path}));
  const answer = {result:{answer:prose,citations:[{path:"guide.md",quote:lines[2]}]},steps:reads};
  const attempt = (v: string, agent: import("./context.js").FakeAnswer, judgment: unknown) => {
    ctx.fake(answerTask,{"*":agent});
    ctx.fake(judgeTask,{"*":{result:judgment}});
    const before = ctx.calls().length;
    const run = ctx.cmd("bench",fixture.root,"--run","--information","--version",v,"--question-id",question.id,"--yes");
    const calls = ctx.calls().slice(before).map(c => JSON.parse(c.stdin));
    const result = store.resultHistory({dir:fixture.dir,questionId:question.id}).at(-1);
    ctx.check("One blind answer and one point check", run.status === 0 && calls.length === 2 &&
      calls[0].task === answerTask && calls[1].task === judgeTask && Object.keys(calls[0]).sort().join() === "entryFiles,question,task",JSON.stringify(run.value));
    return {result,input:calls[1]};
  };
  const full = attempt(version,answer,baseline);
  ctx.check("The answer earns four points from the text read at lines 3, 19 and 33",full.result.grade === "pass" &&
    full.result.answer === prose && full.result.trace.callId !== full.result.judgeTrace.callId &&
    full.result.marks.map((m: any) => m.support[0]?.from).join() === "3,3,19,33" &&
    full.input.passages.filter((p: any) => p.text === guide).length === 1, JSON.stringify(full.result.marks));
  const omitted = attempt(version,{...answer,result:{...answer.result,answer:prose.split(", then")[0]}},
    {...baseline,marks:marks.map(m => m.point === 3 ? {...m,stated:false,answerSpan:""} : m)});
  ctx.check("Leaving out a point the agent read gives answer-missed",omitted.result.reasonCode === "answer-missed");
  const partial = { ...answer,steps:[{tool:"Read",input:{file_path:"guide.md",offset:3,limit:1},text:lines[2]},
    {tool:"Read",input:{file_path:"guide.md",offset:19},text:lines[18],error:true},
    {tool:"Grep",input:{output_mode:"files_with_matches"},text:"guide.md"}] };
  const unreached = attempt(version,partial,baseline);
  ctx.check("An offset read, a failed read and a file name cannot support unseen lines",unreached.result.reasonCode === "hard-to-find" &&
    unreached.result.marks[0].support[0].seen && !unreached.result.marks[2].support[0].seen);
  const split = attempt(version,answer,{...baseline,marks:marks.map(m => m.point === 3 ?
    {...m,support:[{block:full.input.passages.find((p: any) => p.path === "store.md").id,quote:lines[32]}]} : m)});
  ctx.check("The point check accepts support across two read files",split.result.grade === "pass" && split.result.marks[3].support[0].path === "store.md");
  for (const v of [version,child(true)]) {
    const bad = attempt(v,answer,{...baseline,marks:marks.map(m => m.point === 0 ? {...m,support:[{block:"guide.md:1",quote:"Invented text."}]} : m)});
    ctx.check("Missing support gives missing-content even with partial coverage",bad.result.reasonCode === "missing-content" &&
      bad.result.coverage.complete === (v === version));
  }
  const empty = {result:{answer:"",citations:[]},steps:reads};
  const conflict = attempt(version,empty,{...baseline,marks:marks.map(m => ({...m,stated:false,answerSpan:""})),
    conflicts:[{point:2,opposing:{block:"store.md:1",quote:"Keep the original reading order."},other:{block:"guide.md:1",quote:lines[18]}}]});
  ctx.check("An empty answer still reaches the judge and can need a decision",conflict.result.grade === "decision");
  const failed = attempt(version,answer,{...baseline,marks:[]});
  ctx.check("The latest invalid point check stays visible and retryable",failed.result.grade === "unchecked" && failed.result.reasonCode === "check-failed");
}
