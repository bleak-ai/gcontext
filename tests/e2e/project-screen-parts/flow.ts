// Part "flow" (package P10): the key path of the Tests view, from Suggest tests to a test that is found, on the tides
// project of this proof (its real sessions and report), through the real route, with the fake claude. Each view is
// drawn from the real answer of the `screen` action, not from the fixture.
//
//   Suggest tests, keep 3 tests, run them with the point check, open the page of the gap test, pick "What you said",
//   Propose changes, run the test on the draft, Compare, Use this version, use the agent's answer, run again: found.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. A step works alone (its own part proves it) but not after the step before it: the draft of Suggest tests does
//      not reach Keep, the kept gap test has no conflict, the decision does not open the fix band, the draft of Propose
//      changes is not the version that the run, Compare and Use this version get.
//   2. A view drawn from the real data misses what the fixture has: the decision cells, the diff, the draft note, the
//      before and after band, the better side in Compare, "Use this as the expected answer", the found status.
//   3. A drawn view has a price word, "handbook" in a project with no handbook, or a dash.
//   4. The flow writes a file of the project that no confirm showed, or a model call goes to anything but the fake.
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Ctx, FakeAnswer } from "./context.js";

const GENERATOR = "context-health-map-questions-v3", FIND = "context-health-test-answer-v2", FIX = "context-health-test-fix-v2";
const WRONG = "Any source can feed the pipeline.";
const RIGHT = "Sources are only public records.";

export default async function flow(ctx: Ctx): Promise<void> {
  const { check, post, project, key, text } = ctx;
  ctx.section("The whole flow: Suggest tests to found, on the real data");
  const health = (file: string) => import(pathToFileURL(join(ctx.repo, "health/src", file)).href);
  const { sessionSummary } = await health("ui/map-generator.mjs");
  const { readReportSource } = await health("ui/version-review.mjs");
  const { report } = readReportSource({ dir: join(ctx.health, key), root: project });
  const summary = sessionSummary(report);
  const said = (summary.corrections as Array<{ said: string }>).map((c) => c.said);
  const n = said.findIndex((value) => value.includes("public records"));
  const work = summary.groups[0]?.work as string;
  const screen = async () => (await post("screen", { project: key })).body;
  const testOf = (data: any, question: string) => data?.tests?.list?.find((test: { question: string }) => test.question === question);
  const page = (data: any, id: string, v?: string) => ctx.draw(data, { tab: "tests", open: id, full: "true", ...(v ? { v } : {}) });
  // The action card alone: from its section to the History card or the end.
  const card = (html: string) => {
    const start = html.indexOf("data-action-card=");
    if (start < 0) return "";
    const end = html.indexOf("data-history=", start);
    return html.slice(start, end < 0 ? undefined : end);
  };
  const drawn: Array<{ name: string; html: string }> = [];
  const keep = (name: string, html: string) => { drawn.push({ name: `flow: ${name}`, html }); ctx.rendered.push({ name: `flow: ${name}`, html }); return html; };
  const modelCalls = () => ctx.calls().length;

  // ---------- Suggest tests ----------
  // The project now says the opposite of what the owner said in a session. The new line also makes the files new, so
  // no draft waits for them and Suggest tests runs the generator.
  appendFileSync(join(project, "docs/run.md"), `\n${WRONG}\n`);
  const base = { part: "Pipeline", work, otherSources: [], outdated: "", inContext: true, need: "The agent feeds the pipeline from the wrong sources.", searched: [], conflict: "" };
  const how = { ...base, kind: "how", question: "In the flow, how do you run the tides pipeline?", answer: "With make run.", points: ["make run"],evidence:[{point:0,path:"docs/run.md",quote:"Run the pipeline with make run."}], quote: "Run the pipeline with make run.", source: "docs/run.md" };
  const where = { ...base, kind: "overview", question: "In the flow, what does the method describe?",answer:"The saved guide describes running the pipeline.",points:["pipeline"],quote:how.quote,source:how.source,evidence:how.evidence };
  const gap = { ...base, kind: "rule", question: "In the flow, which sources may feed the tides pipeline?", answer: "Only public records.", points: ["public records"],
    quote: said[n] ?? "", source: "", inContext: false, searched: ["sources"], conflict: `docs/run.md: ${WRONG}` };
  ctx.fake(GENERATOR, { "*": [
    { result: { parts: ["Pipeline"], questions: [how, where, gap], corrections: [{ n, outcome: "question", question: 2 }] }, modelUsage: { "fixture-opus": {} } },
    { result: { drop: [], add: [], corrections: [] }, modelUsage: { "fixture-opus": {} } },
  ] });
  const started = await post("screen-tests-suggest", { project: key, confirmed: true });
  const suggested = await ctx.waitJob();
  const s1 = await screen();
  check("Suggest tests runs the generator and leaves a draft of 3 tests to review", n >= 0 && started.status === 200 && suggested?.state === "done" && s1?.tests?.suggest?.draft?.open === 3,
    `${n} ${started.body?.error ?? suggested?.error ?? suggested?.state} ${JSON.stringify(s1?.tests?.suggest?.draft)}`);
  check("The Tests view offers the review", text(keep("the list with a draft", ctx.draw(s1, { tab: "tests" }))).includes("Review 3 suggested tests"));

  // ---------- Keep 3 tests ----------
  const review = (await post("screen-tests-draft", { project: key })).body;
  const ids = [how, where, gap].map((q) => review?.candidates?.find((c: { question: string }) => c.question === q.question)?.id);
  const kept = await post("screen-tests-keep", { project: key, batchId: review?.batchId, candidates: ids });
  const s2 = await screen();
  const tGap = testOf(s2, gap.question);
  check("Keep saves the 3 tests; the gap test has the owner's words, the line that says the opposite, and the session of the correction",
    kept.status === 200 && kept.body?.added === 3 && tGap?.reference?.mine === true && tGap?.conflict?.file === "docs/run.md" && tGap?.conflict?.text === WRONG
    && !!tGap?.corrections?.[0]?.sessionId, `${kept.body?.error ?? kept.body?.added} ${JSON.stringify(tGap?.conflict)}`);
  const A = s2?.versions?.inHandbook as string;
  check("The list shows the new tests as Not run yet", text(keep("the list after Keep", ctx.draw(s2, { tab: "tests" }))).includes("Not run yet") && !!A);

  const store = await health("ui/map-versions.mjs");
  const dir = join(ctx.health,key);
  const pointer = "- [How to run](run.md)";
  const pointerQuestion = "Which command should a new teammate use to start the saved pipeline?";
  store.addQuestion({dir,root:project,question:pointerQuestion,source:"docs/index.md",quote:pointer,points:how.points,answer:how.answer});
  const pointerId = testOf(await screen(),pointerQuestion).id;
  const beforeParent = JSON.stringify(store.readSnapshot({dir,versionId:A}).files);
  const from = ctx.calls().length;
  const fileTask = "context-health-map-find-v1";
  ctx.fake(fileTask,{[pointerQuestion]:{result:{source:"docs/run.md",quote:how.quote},steps:[{tool:"Read",path:"docs/run.md"}]}});
  const old = ctx.cmd("bench",project,"--run","--yes","--version",A,"--question-id",pointerId);
  const oldCard = page(await screen(),pointerId,A);
  check("The earlier file check shows its passage and offers an information check",old.status === 0 && oldCard.includes("Checked by file") && oldCard.includes("Run with the new check"));

  // ---------- run them with the point check ----------
  const usage = { input_tokens: 900, cache_creation_input_tokens: 400, cache_read_input_tokens: 15000, output_tokens: 200 };
  const found = (source: string, quote: string): FakeAnswer => ({ result: { answer:"The guide says: " + quote,citations:[{path:source,quote}] }, steps: [{ tool: "Read" as const, path: source }], usage, modelUsage: { "fixture-sonnet": {} } });
  const judgeReply = (quote:string, opposing=false) => ({result:{marks:[{point:0,stated:!opposing,answerSpan:"",support:opposing ? [] : [{block:"docs/run.md:1",quote}]}],
    answerContradicts:false,usesOldAnswer:false,unsupportedClaim:null,conflicts:opposing ? [{point:0,opposing:{block:"docs/run.md:1",quote}}] : []}});
  ctx.fake("context-health-test-points-v2",{[pointerQuestion]:judgeReply(how.quote),[how.question]:judgeReply(how.quote),[where.question]:judgeReply(where.quote),
    [gap.question]:[judgeReply(WRONG,true),judgeReply(RIGHT),judgeReply(RIGHT)]});
  ctx.fake(FIND, {
    [pointerQuestion]:found("docs/run.md",how.quote),
    [how.question]: found("docs/run.md", how.quote),
    [where.question]: found(where.source, where.quote),
    [gap.question]: [
      { result: { answer:"",citations:[] }, steps: [{ tool: "Read", path: "docs/run.md" }, { tool: "Grep", query: "sources" }], usage, modelUsage: { "fixture-sonnet": {} } },
      found("docs/run.md", RIGHT), found("docs/run.md", RIGHT),
    ],
  });
  process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT = "1";
  try {
    const judge = () => ctx.calls().filter(call => call.stdin.includes('"task":"context-health-test-points-v2"')).length;
    await post("screen-questions-run",{project:key,versionId:A,questionId:pointerId,expect:1,confirmed:true});
    const pointerJob = await ctx.waitJob();
    const afterPointer = await screen();
    const pointerTest = testOf(afterPointer,pointerQuestion), passed = pointerTest.results[A];
    const event = store.readTestWork({dir,questionId:pointerId,kind:"source"})[0];
    const pointerPage = keep("automatic source update",page(afterPointer,pointerId,A));
    const mark = passed.marks[0], location = mark.support[0];
    check("Passed from the information read; the pointer changes and both checks stay in History",pointerJob.state === "done" &&
      passed.reasonCode === "source-updated" && mark.stated && location.seen && location.path === "docs/run.md" && location.from === 3 &&
      event.origin === "automatic" && event.logId === passed.logId && event.before.quote === pointer && event.after.quote === how.quote &&
      pointerPage.includes("Undo source update") && pointerPage.includes("Checked by file") && pointerPage.includes("Information check"),
      `${passed.grade}, point 1 at ${location.path}:${location.from}, source event ${event.origin}, action Undo source update`);
    const undo = await post("screen-test-source",{project:key,id:pointerId,versionId:A,logId:passed.logId,rev:pointerTest.reference.rev,undoOf:event.id});
    const restored = await screen();
    const same = testOf(restored,pointerQuestion).results[A];
    const restoredPage = keep("after Undo",page(restored,pointerId,A));
    check("Undo restores the pointer and the sole recommended action is Update the test",undo.status === 200 && same.logId === passed.logId &&
      same.grade === "pass" && same.reasonCode === "update-source" && testOf(restored,pointerQuestion).reference.quote === pointer &&
      /data-case="update-source"/.test(restoredPage) && restoredPage.includes("Update the test") &&
      ctx.calls().slice(from).length === 3,"1 earlier file call, 2 information calls, 0 calls for Undo");
    const judgeBefore = judge();
    for (const q of [how, where, gap]) {
      await post("screen-questions-run", { project: key, versionId: A, questionId: testOf(s2, q.question)?.id, expect: 1, confirmed: true });
      const ran = await ctx.waitJob();
      if (ran?.state !== "done") check(`The run of "${q.question}" ends`, false, ran?.error ?? ran?.state);
    }
    const s3 = await screen();
    const r = (q: { question: string }) => testOf(s3, q.question)?.results?.[A];
    check("The 3 runs: found and found with their points marked, the gap test needs a decision with its point missing",
      r(how)?.grade === "pass" && JSON.stringify(r(how)?.points) === "[true]" && r(where)?.verdict === "found" && JSON.stringify(r(where)?.points) === "[true]"
      && r(gap)?.grade === "decision" && r(gap)?.verdict === "waiting" && JSON.stringify(r(gap)?.points) === "[false]",
      `${r(how)?.status} ${JSON.stringify(r(how)?.points)}, ${r(where)?.status} ${JSON.stringify(r(where)?.points)}, ${r(gap)?.status} ${JSON.stringify(r(gap)?.points)}`);
    check("The point check made one judge call for each answer, including the gap test", judge() - judgeBefore === 3, `${judge() - judgeBefore} judge calls`);

    // ---------- the page of the gap test, and the decision ----------
    const id = tGap?.id as string;
    const p1 = keep("the page of the gap test", page(s3, id, A));
    const c1 = card(p1);
    check("The page asks Which one is true now?, with your words and the line of the project, and no fix band before a pick",
      /data-case="conflict"/.test(c1) && text(c1).includes("Which one is true now?") && text(c1).includes("What you said") && text(c1).includes("docs/run.md")
      && text(c1).includes(WRONG) && !/data-band="fix"/.test(c1), text(c1).slice(0, 300));
    const decided = await post("screen-test-decide", { project: key, id,versionId:A,logId:r(gap).logId, pick: "owner" });
    const s4 = await screen();
    const c2 = card(keep("the page after What you said", page(s4, id, A)));
    check("What you said is saved, and the band Fix the context offers Copy a prompt and Propose changes (1 agent run, Opus)",
      decided.status === 200 && testOf(s4, gap.question)?.results[A]?.pick === "owner" && /aria-checked="true"[^>]*data-pick="owner"/.test(c2)
      && /data-band="fix"/.test(c2) && text(c2).includes("Copy a prompt") && text(c2).includes("1 agent run (Opus)."), decided.body?.error);

    // ---------- Propose changes ----------
    ctx.fake(FIX, { [gap.question]: { result: { summary: "docs/run.md now says that sources are only public records." }, modelUsage: { "fixture-opus": {} },
      steps: [{ tool: "Read", path: "docs/run.md" }], edits: [{ path: "docs/run.md", old: WRONG, new: RIGHT }] } });
    const before = ctx.snapshot();
    await post("screen-test-fix", { project: key, id, versionId: A, logId:r(gap).logId, confirmed: true });
    const proposed = await ctx.waitJob();
    const s5 = await screen();
    const fix = testOf(s5, gap.question)?.fix;
    const draft = s5?.versions?.list?.find((v: { id: string }) => v.id === fix?.draftId);
    const c3 = card(keep("the page with the proposed changes", page(s5, id, A)));
    check("Propose changes saves a draft, child of the version of the result, and the project does not change",
      proposed?.state === "done" && fix?.status === "ready" && draft?.draft === true && draft?.parentId === A && draft?.test === id && ctx.snapshot() === before,
      `${proposed?.error ?? proposed?.state} ${fix?.status} ${fix?.reason ?? ""} ${draft?.name}`);
    check("The page shows the diff of the draft, Saved as the draft, and Run this test on the draft",
      /data-band="proposal"/.test(c3) && c3.includes('data-fix-file="docs/run.md"') && c3.includes(`-${WRONG}`) && c3.includes(`+${RIGHT}`)
      && /Saved as the draft .* Your project did not change\./.test(text(c3)) && text(c3).includes("Run this test on the draft") && text(c3).includes("Not run on the draft yet."));

    // ---------- run the test on the draft ----------
    await post("screen-questions-run", { project: key, versionId: draft?.id, questionId: id, expect: 1, confirmed: true });
    const onDraft = await ctx.waitJob();
    const s6 = await screen();
    const rDraft = testOf(s6, gap.question)?.results?.[draft?.id];
    const c4 = card(keep("the page with before and after", page(s6, id, A)));
    check("On the draft the agent finds the rule with its point: found now, and the result on the parent stays",
      onDraft?.state === "done" && rDraft?.reasonCode === "update-source" && rDraft?.verdict === "found" && JSON.stringify(rDraft?.points) === "[true]"
      && testOf(s6, gap.question)?.results?.[A]?.grade === "decision", `${onDraft?.error ?? onDraft?.state} ${rDraft?.status}`);
    check("Before and after says found on the draft, with Compare and Use this version", /data-band="before-after"/.test(c4) && text(c4).includes("Passed")
      && c4.includes(`/versions/compare/${A}/${draft?.id}`) && new RegExp(`data-use="${draft?.id}"`).test(c4));

    // ---------- Compare ----------
    const compare = keep("compare the version and the draft", ctx.draw(s6, { tab: "versions", sub: "compare", a: A, b: draft?.id }));
    const row = compare.split(`<div class="ps-cmp-q">${gap.question}</div>`)[1]?.split('<div class="ps-cmp-row')[0] ?? "";
    const cells = row.split('<div class="ps-cmp-cell');
    check("Compare shows the decision and the pass without picking a winner", !!row && !cells[1]?.includes("ps-better") && !cells[2]?.includes("ps-better") && row.includes("Needs your decision") && row.includes("Passed"), row ? "row drawn" : "no row");

    // ---------- Use this version ----------
    const shown = ((await post("screen-version-diff", { project: key, a: "handbook", b: draft?.id })).body?.changes ?? [])
      .filter((c: { kind: string }) => c.kind !== "removed").map((c: { path: string }) => c.path);
    const used = await post("screen-version-use", { project: key, versionId: draft?.id, shown });
    const was = JSON.parse(before).all as Record<string, string>, now = JSON.parse(ctx.snapshot()).all as Record<string, string>;
    const written = Object.keys(now).filter((path) => now[path] !== was[path]);
    check("Use this version writes only docs/run.md, with the line of the draft", used.status === 200 && JSON.stringify(written) === '["docs/run.md"]'
      && readFileSync(join(project, "docs/run.md"), "utf8").includes(RIGHT) && Object.keys(now).length === Object.keys(was).length,
      `${used.body?.error ?? used.status}, wrote ${written.join(", ")}`);
    const s7 = await screen();
    const B = s7?.versions?.inHandbook as string;
    const p7 = keep("the page after Use this version", page(s7, id, B));
    check("The draft is in the project now, and the page offers Use this as the expected answer", B === draft?.id && /Use this as the expected answer/.test(text(p7)), `${B} ${draft?.id}`);

    // ---------- use the agent's answer, run again ----------
    // The body is the one the page sends: agentFlow and referenceBody of test-expected.tsx, on the result in the project.
    const t7 = testOf(s7, gap.question);
    const expected = await ctx.load("/src/screen/test-expected.tsx");
    const taken = expected.agentFlow(t7, t7?.results?.[B]);
    check("The page offers the agent's answer with its file and its marked point", taken?.kind === "propose" && taken.after.source === "docs/run.md" && taken.after.points.length === 1, JSON.stringify(taken).slice(0, 200));
    const set = await post("screen-test-expected-set", { project: key, id, way: "agent-answer", rev: t7?.reference?.rev ?? 1, versionId: B,
      reference: taken?.kind === "propose" ? expected.referenceBody(taken.after) : null });
    const s8 = await screen();
    const t8 = testOf(s8, gap.question);
    const p8 = keep("the page after Use the agent's answer", page(s8, id, B));
    check("The agent's answer is the expected answer now: a file and a line, and the page says it is not run on it yet",
      set.status === 200 && t8?.reference?.mine === false && t8?.reference?.source === "docs/run.md" && t8?.reference?.quote === RIGHT && !t8?.results?.[B]
      && text(p8).includes("Not run on this expected answer yet"), `${set.body?.error ?? set.status} ${JSON.stringify(t8?.reference)}`);
    const callsBefore = modelCalls();
    await post("screen-questions-run", { project: key, versionId: B, questionId: id, expect: 1, confirmed: true });
    const again = await ctx.waitJob();
    const s9 = await screen();
    const rEnd = testOf(s9, gap.question)?.results?.[B];
    const p9 = keep("the page of the found test", page(s9, id, B));
    check("Run again: found, every point marked, one find call and one judge call", again?.state === "done" && rEnd?.reasonCode === "complete" && rEnd?.verdict === "found"
      && JSON.stringify(rEnd?.points) === "[true]" && modelCalls() - callsBefore === 2, `${again?.error ?? again?.state} ${rEnd?.status} ${modelCalls() - callsBefore} calls`);
    check("The page says Found, with the answer in docs/run.md, and no question to decide", /data-status="pass"/.test(p9) && text(p9).includes("docs/run.md") && /data-case="complete"/.test(p9));
    const sequence = ctx.calls().slice(from).map(c => JSON.parse(c.stdin).task);
    const points = "context-health-test-points-v2";
    const expectedCalls = [fileTask,FIND,points,FIND,points,FIND,points,FIND,points,FIX,FIND,points,FIND,points];
    check("The owner flow runs only the named calls and keeps the saved parent files",JSON.stringify(sequence) === JSON.stringify(expectedCalls) &&
      beforeParent === JSON.stringify(store.readSnapshot({dir,versionId:A}).files),
      `${sequence.length} calls: ${sequence.join(", ")}. Parent snapshot unchanged.`);
  } finally { delete process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT; }

  // ---------- the words of every drawn view ----------
  const words = drawn.map((view) => text(view.html)).join("\n");
  const dashed = drawn.filter((view) => /[\u2013\u2014]/.test(text(view.html)));
  check("No drawn view of the flow says handbook: the project has none", !/\bhandbook\b/i.test(words), words.match(/.{40}\bhandbook\b.{40}/i)?.[0]);
  check("No price word in a drawn view of the flow", !/\$\s?\d|\bprice\b|\bpaid\b|\bUSD\b|\bcosts?\b/i.test(words), words.match(/.{40}(\$\s?\d|\bprice\b|\bpaid\b|\bUSD\b|\bcosts?\b).{40}/i)?.[0]);
  check("No dash in a drawn view of the flow", dashed.length === 0, dashed.map((view) => view.name).join(", ") || `${drawn.length} views`);
}
