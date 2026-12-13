// Part "problems-told" (slice 2 of the Problems view): the told check (health/src/told-check.mjs), with the fake model.
// It runs through the real commands: `told --yes`, `screen`, and `check --yes` (Check again).
//
// The ways it can fail, written before the code. Each one is a check.
//   1. A kind comes out wrong: "nothing" is not You explained, "different" is not Out of date, "same" on a start load
//      line or on a file read before is not Ignored, "same" on a line the agent never saw is not Not found.
//   2. A cite of a line from the list of another fact is kept (it may not have existed at that minute), so the need is
//      not You explained.
//   3. A quote that is not on the cited line at that minute is kept.
//   4. A session where every answer is no still makes the notes call.
//   5. A second run with no new session makes a call, or `screen` makes a call.
//   6. A failed call is saved as ok, or the next run does not try that session again.
//   7. Check again does not run the told check on a new session, or runs it on the old ones again.
//   8. The model input misses the head that names the task and the session, the "before" question, or "when unsure".
//   9. Check again records no run, or its calls land in more than one run: the session analysis of the child process in
//      a run of its own, or the rule and told calls in no run at all. Its run file map-versions/check-run.json is never
//      written, keeps another id than the run, or stays after the job.
//  10. While Check again runs, the job view has no traceRunId, or the page draws no link to the page of that run, or
//      draws the trace inside the page instead of a link that opens a new tab. After the job, the id stays.
//  11. A problem row has no "See the trace" to the call that found it (the rule check of that session for a rule
//      problem, the told check for a told problem), or the link has another run or call, or does not open a new tab.
//  12. A problem whose check left no recorded call (a told check run alone, or a saved answer) still draws a link.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { B, C, D, E, NOTES_B, TELLS_B, toldProject, writeSession, A } from "./problems-fixture.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: the told check");
  const p = toldProject(ctx, "told-check");
  const answer = (name: string, value: unknown) => writeFileSync(join(ctx.answers, name), JSON.stringify(value));
  answer(`${B}.told-tells.json`, { result: TELLS_B });
  answer(`${B}.told-notes.json`, { result: NOTES_B });
  answer(`${C}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "thanks" }] } });
  answer(`${D}.told-tells.json`, { exit: 1, stderr: "fake failure" });
  const told = () => ctx.calls().filter((call) => call.stdin.startsWith("context-health told-"));
  const of = <T extends { stdin: string }>(list: T[], id: string) => list.filter((call) => call.stdin.split("\n", 1)[0]!.endsWith(`session ${id}`));
  const saved = (id: string) => { try { return JSON.parse(readFileSync(join(p.dir, "told-check", `${id}.json`), "utf8")); } catch { return null; } };
  const runs: Array<{ name: string; calls: number }> = [];

  let before = told().length;
  const first = ctx.cmd("told", p.root, "--yes");
  const firstCalls = told().slice(before);
  runs.push({ name: "told --yes, the first run", calls: firstCalls.length });
  const b = saved(B);
  const kinds = Object.fromEntries((b?.problems ?? []).map((item: { factId: string; kind: string }) => [item.factId, item.kind]));
  const flags = (id: string) => (b?.problems ?? []).find((item: { factId: string }) => item.factId === id)?.flags ?? [];
  ctx.check("The first run checks B, C and D (A has one message), and saves B as ok with 7 facts", first.status === 0 && b?.ok === true && b?.facts?.length === 7
    && saved(A) === null && first.value?.sessions === 3, first.value?.error ?? JSON.stringify(first.value));
  ctx.check("nothing gives You explained, different gives Out of date", kinds.f4 === "you-explained" && kinds.f3 === "out-of-date", JSON.stringify(kinds));
  const line = (id: string) => (b?.problems ?? []).find((item: { factId: string }) => item.factId === id)?.line;
  ctx.check("same on a start load line gives Ignored (seen at the start), same on a file read before gives Ignored (read before)",
    kinds.f2 === "ignored" && line("f2")?.seen === "start load" && kinds.f1 === "ignored" && line("f1")?.seen === "read before" && line("f1")?.line === 4,
    `f1 ${line("f1")?.path}:${line("f1")?.line} ${line("f1")?.seen}, f2 ${line("f2")?.path}:${line("f2")?.line} ${line("f2")?.seen}`);
  const excerpt = line("f1")?.excerpt;
  ctx.check("The saved citation includes its numbered context from the replayed edit", excerpt?.source === "replay"
    && excerpt.first === 3 && excerpt.lines[0] === "Run the pipeline with make run." && excerpt.lines[1] === line("f1").text);
  ctx.check("same on a line the agent never saw gives Not found", kinds.f5 === "not-found" && line("f5")?.path === "docs/sources.md" && line("f5")?.seen === null);
  ctx.check("A cite of the line of another fact is rejected, and the need is You explained", kinds.f6 === "you-explained" && !line("f6")
    && flags("f6").some((flag: string) => flag.includes("not in the list of f6")), flags("f6").join("; "));
  ctx.check("A quote that is not on the line at that minute is rejected, and the need is You explained", kinds.f7 === "you-explained" && !line("f7")
    && flags("f7").some((flag: string) => flag.includes("quote")), flags("f7").join("; "));
  ctx.check("B made one tells call and one notes call; C, where every answer is no, made no notes call",
    of(firstCalls, B).length === 2 && of(firstCalls, C).length === 1 && of(firstCalls, C).every((call) => call.stdin.startsWith("context-health told-tells ")) && saved(C)?.ok === true && saved(C)?.problems?.length === 0,
    `B ${of(firstCalls, B).length}, C ${of(firstCalls, C).length}`);
  const tellsIn = of(firstCalls, B).find((call) => call.stdin.startsWith("context-health told-tells "));
  const notesIn = of(firstCalls, B).find((call) => call.stdin.startsWith("context-health told-notes "));
  ctx.check("The tells input names the task and the session, keeps the opening apart, and gives each message its kind", !!tellsIn
    && tellsIn.stdin.startsWith(`context-health told-tells told-tells-v1 session ${B}\n`) && tellsIn.stdin.includes("### u4 (queued, user message 4")
    && tellsIn.stdin.includes("### u3 (answer to a question") && !tellsIn.stdin.includes("### u1 "));
  ctx.check("The notes input labels each candidate line with its fact id, the line of session A included", !!notesIn
    && notesIn.stdin.includes("[f1 | docs/run.md:4] Run one city with make run-city") && notesIn.stdin.includes("[f2 | CLAUDE.md:3] - Run Python with uv run."));
  const system = (call: { argv: string[] } | undefined) => call?.argv.join(" ") ?? "";
  ctx.check("The tells prompt asks if the notes should have told it BEFORE the user said it, and says no when unsure",
    system(tellsIn).includes("should the project notes have told the agent this BEFORE the user said it?") && system(tellsIn).includes("When you are unsure, answer `no`."));
  ctx.check("A failed call saves ok: false for D", saved(D)?.ok === false && of(firstCalls, D).length >= 1, `${of(firstCalls, D).length} calls, ok ${saved(D)?.ok}`);

  answer(`${D}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "yes", fact: "Deploys happen on Fridays only.", terms: ["deploy", "fridays"], why: "a rule" }] } });
  answer(`${D}.told-notes.json`, { result: { facts: [{ id: "f1", notes: "nothing", why: "no line" }] } });
  before = told().length;
  ctx.cmd("told", p.root, "--yes");
  const second = told().slice(before);
  runs.push({ name: "told --yes again, D answers now", calls: second.length });
  ctx.check("The next run tries D again, and makes no call for B and C", of(second, D).length === 2 && second.length === 2 && saved(D)?.ok === true
    && saved(D)?.problems?.[0]?.kind === "you-explained", `${second.length} calls`);
  before = told().length;
  ctx.cmd("told", p.root, "--yes");
  runs.push({ name: "told --yes with no new session", calls: told().length - before });
  ctx.check("A run with no new session makes no call", told().length === before, `${told().length - before} calls`);
  before = ctx.calls().length;
  const screen = ctx.cmd("screen", p.root);
  runs.push({ name: "screen", calls: ctx.calls().length - before });
  ctx.check("`screen` makes no call", screen.status === 0 && ctx.calls().length === before, `${ctx.calls().length - before} calls`);

  // Check again: a new session E, then `check --yes` as the Check again button runs it.
  writeSession(p.home, p.root, E, [{ at: "2026-12-01T11:00:00.000Z", user: "Run the pipeline." }, { at: "2026-12-01T11:00:10.000Z", agent: "Done." },
    { at: "2026-12-01T11:01:00.000Z", user: "Good, thanks." }]);
  answer(`${E}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "thanks" }] } });
  for (const id of [A, B, C, D, E]) answer(`${id}.intents.json`, { result: { intents: [{ start: 1, goal: "Run the pipeline", corrections: [] }] } });
  before = told().length;
  const checked = ctx.cmd("check", p.root, "--yes");
  const third = told().slice(before);
  runs.push({ name: "check --yes (Check again) with the new session E", calls: third.length });
  ctx.check("Check again runs the told check on the new session only", checked.status === 0 && checked.value?.told?.checked === 4 && third.length === 1
    && of(third, E).length === 1 && saved(E)?.ok === true, checked.value?.error ?? `${third.length} calls, ${JSON.stringify(checked.value?.told)}`);

  await traceOfCheck(ctx, p, answer);

  ctx.note("");
  ctx.note("Told check calls per run:");
  ctx.note("");
  ctx.note("| Run | Told check calls |");
  ctx.note("| --- | --- |");
  for (const run of runs) ctx.note(`| ${run.name} | ${run.calls} |`);
  ctx.note("");
  ctx.note("The saved answers of the fixture sessions:");
  ctx.note("");
  ctx.note("| Session | ok | Later messages | Fact | Kind | Line | Seen | Flags |");
  ctx.note("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const id of [B, C, D, E]) {
    const value = saved(id);
    if (!value?.problems?.length) { ctx.note(`| ${id.slice(0, 8)} | ${value?.ok} | ${value?.asked ?? ""} | none | | | | |`); continue; }
    for (const item of value.problems) ctx.note(`| ${id.slice(0, 8)} | ${value.ok} | ${value.asked} | ${item.factId}: ${item.fact} | ${item.kind} | ${item.line ? `${item.line.path}:${item.line.line}` : ""} | ${item.line?.seen ?? ""} | ${item.flags.join("; ")} |`);
  }
}

// Check again through the real route, with one more session F that gives a told problem and a broken rule. The part
// reads the run file and the job while the job runs, then the recorded run, the screen data and the drawn page.
async function traceOfCheck(ctx: Ctx, p: ReturnType<typeof toldProject>, answer: (name: string, value: unknown) => void) {
  const F = `${"f".repeat(8)}-0000-0000-0000-000000000000`, F8 = F.slice(0, 8);
  writeSession(p.home, p.root, F, [{ at: "2026-12-01T12:00:00.000Z", start: ["CLAUDE.md"] }, { at: "2026-12-01T12:00:01.000Z", user: "Run the pipeline." },
    { at: "2026-12-01T12:00:10.000Z", agent: "I ran python pipeline.py." }, { at: "2026-12-01T12:01:00.000Z", user: "The output goes to the out folder." }]);
  answer(`${F}.intents.json`, { result: { intents: [{ start: 1, goal: "Run the pipeline", corrections: [] }] } });
  answer(`${F}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "yes", fact: "The output goes to the out folder.", terms: ["output", "out folder"], why: "where the output goes" }] } });
  answer(`${F}.told-notes.json`, { result: { facts: [{ id: "f1", notes: "nothing", why: "no line" }] } });
  answer(`${F}.rule-check.json`, { result: { rules: [{ file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times: 1,
    evidence: [{ step: "S1", quote: "python pipeline.py" }], why: "The agent ran python.", title: "Ran python instead of uv run" }] } });
  const runsDir = join(p.dir, "traces", "runs");
  const headers = () => (existsSync(runsDir) ? readdirSync(runsDir).filter((name) => name.endsWith(".jsonl")) : [])
    .map((name) => { try { return JSON.parse(readFileSync(join(runsDir, name), "utf8").split("\n", 1)[0]!); } catch { return null; } }).filter(Boolean);
  const analysisBefore = headers().filter((h) => h.meta?.operation === "analysis").length;
  const runFile = join(p.dir, "map-versions", "check-run.json");
  const fileIds = new Set<string>(), jobIds = new Set<string>();
  let runningJob: any = null;
  const started = await ctx.post("screen-check", { project: p.key, confirmed: true });
  let job: any = started.body;
  for (let n = 0; n < 3000 && job?.state === "running"; n += 1) {
    try { const id = JSON.parse(readFileSync(runFile, "utf8")).traceRunId; if (id) fileIds.add(id); } catch { /* not there, or written now */ }
    job = (await ctx.post("screen-job", { project: p.key })).body;
    if (job?.state === "running" && job.traceRunId) { jobIds.add(job.traceRunId); runningJob ??= job; }
    await new Promise((done) => setTimeout(done, 5));
  }
  const runId = [...fileIds][0] ?? null;
  const run = headers().find((h) => h.id === runId);
  const lines = run ? readdirSync(runsDir).filter((name) => name.endsWith(".jsonl")).map((name) => readFileSync(join(runsDir, name), "utf8"))
    .find((text) => text.startsWith(`{"type":"run","v":1,"id":"${runId}"`))!.trim().split("\n").map((line) => JSON.parse(line)) : [];
  const done = new Map<string, string>();
  for (const line of lines) if (line.type === "call.end" && line.status === "done") done.set(line.label, line.id);
  const { listTraceRuns } = await import(pathToFileURL(join(ctx.repo, "health/src/request-inspection.mjs")).href);
  const recorded = await listTraceRuns({ dir: p.dir, root: p.root, operation: "check" }) as Array<{ id: string; status: string }>;
  const status = recorded.find(entry => entry.id === runId)?.status;
  const labels = [`Session analysis: ${F}`, `Rule check ${F8}`, `Told check ${F8}`, `Told check notes ${F8}`];
  ctx.check("Check again records one run (operation check) with the session analysis, the rule check and the told check of the new session in it, and the run has ended",
    job?.state === "done" && run?.meta?.operation === "check" && labels.every((label) => done.has(label)) && lines.filter((line) => line.type === "run").length === 1
      && (status === "done" || status === "failed")
      && headers().filter((h) => h.meta?.operation === "analysis").length === analysisBefore,
    `${job?.state} ${job?.error ?? ""}, ${run?.meta?.operation ?? "no run"}, trace status: ${status}, calls: ${[...done.keys()].join("; ")}`);
  ctx.check("While it runs, map-versions/check-run.json holds the id of that run, and the file is gone at the end",
    fileIds.size === 1 && !!run && !existsSync(runFile), `${[...fileIds].join(", ") || "never seen"}, gone ${!existsSync(runFile)}`);
  ctx.check("While it runs, the job view carries that run id, and after the job it is null", jobIds.size === 1 && jobIds.has(runId ?? "") && job?.traceRunId === null,
    `${[...jobIds].join(", ") || "none"}, after ${job?.traceRunId}`);
  const s1 = await ctx.post("screen", { project: p.key });
  const runningPage = ctx.draw({ ...s1.body, job: runningJob, check: { ...s1.body.check,
    running: { sessions: ["Save the new project rule"], done: 1, total: 1, traceRunId: runId } } }, { tab: "problems" });
  const runLink = runningPage.match(/<a [^>]*data-check-trace="[^"]*"[^>]*>[^<]*<\/a>/)?.[0] ?? "";
  ctx.check("While it runs, the check status draws one link \"Watch it live\" that opens the page of that run in a new tab, and no viewer inside the page",
    runLink.includes(`href="/workspace/trace/${encodeURIComponent(p.key)}/view/${runId}"`) && runLink.includes(`target="_blank"`) && runLink.includes("Watch it live")
      && !runningPage.includes("<agent-trace"), runLink || "no link");
  const rows = [...(s1.body?.problems?.list ?? []), ...(s1.body?.problems?.dismissed ?? [])];
  const told = rows.find((row: any) => row.id === `told:${F8}:f1`);
  const rule = rows.find((row: any) => row.id === "rule:CLAUDE.md:3");
  const ruleF = rule?.happened?.find((item: any) => item.session === F);
  const tracesOf = (id: string) => `${id} ${JSON.stringify(rows.find((row: any) => row.id === id)?.happened?.map((item: any) => item.trace))}`;
  ctx.check("The told problem of F carries the run and the call of \"Told check ffffffff\", the rule problem the call of \"Rule check ffffffff\" for F",
    told?.happened?.[0]?.trace?.runId === runId && told.happened[0].trace.callId === done.get(`Told check ${F8}`)
      && ruleF?.trace?.runId === runId && ruleF.trace.callId === done.get(`Rule check ${F8}`),
    `${tracesOf(`told:${F8}:f1`)}; ${tracesOf("rule:CLAUDE.md:3")}`);
  const drawn = (id: string) => ctx.draw(s1.body, { tab: "problems", open: id });
  const toldPage = drawn(`told:${F8}:f1`);
  const toldLink = toldPage.match(/<a [^>]*data-problem-trace="[^"]*"[^>]*>[^<]*<\/a>/)?.[0] ?? "";
  ctx.check("The opened told row draws \"See the trace\" in Where it happened, to that run and call, in a new tab, and no viewer inside the page",
    toldLink.includes(`href="/workspace/trace/${encodeURIComponent(p.key)}/view/${runId}?call=${done.get(`Told check ${F8}`)}"`) && toldLink.includes(`target="_blank"`)
      && !toldPage.includes("<agent-trace"), toldLink || "no link");
  const bRow = rows.find((row: any) => row.id.startsWith(`told:${B.slice(0, 8)}:`));
  const bPage = bRow ? drawn(bRow.id) : "";
  ctx.check("A problem of B, whose told check ran alone and left no recorded call, has no trace and draws no link",
    !!bRow && bRow.happened.every((item: any) => item.trace === null) && bPage.includes(`data-ev="${bRow.id}"`) && !bPage.split(`data-ev="${bRow.id}"`)[1]!.split("</article>")[0]!.includes("data-problem-trace"),
    bRow ? tracesOf(bRow.id) : "no row of B");
  ctx.rendered.push({ name: "problems while Check again runs", html: runningPage }, { name: "a told problem with its trace", html: toldPage });
}
