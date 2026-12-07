// Part "fix" (package P7): the fix from a test, "Copy a prompt" and "Propose changes" (health/src/test-fix.mjs), through
// the real route. A gap test on a copy of the version 6 store: the owner said "uv run tides", and docs/run.md says the
// opposite. The fake fix agent (task context-health-test-fix-v1) takes its edits from an answer file. No model call.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import type { Ctx } from "./context.js";

const FIX = "context-health-test-fix-v1", FIND = "context-health-map-find-v1";
const FIND_TEST = "01d61fa8-d64a-4506-9491-aa1185f88284"; // "How do we run the pipeline?": quotes "Run the pipeline with make run."
const QUESTION = "How do I start the tides pipeline?";
const SAID = "Start the pipeline with uv run tides, never with make run.";
const OLD_LINE = "Run the pipeline with make run.";

export default async function fix(ctx: Ctx): Promise<void> {
  const { check, post } = ctx;
  ctx.section("The fix from a test: Copy a prompt and Propose changes");
  const health = (file: string) => import(pathToFileURL(join(ctx.repo, "health/src", file)).href);
  const store = await health("ui/map-versions.mjs");
  const { versionDiff, versionViews } = await health("screen-versions.mjs");
  const s = ctx.v6Store();
  // The route finds the project of a key by its settings.json, as a project with a report has.
  writeFileSync(join(s.dir, "settings.json"), JSON.stringify({ root: s.root }));
  const project = s.key;
  const files = () => {
    const out: Record<string, string> = {};
    const walk = (folder: string) => {
      for (const name of readdirSync(folder)) {
        if (name === ".git") continue;
        const full = join(folder, name);
        if (statSync(full).isDirectory()) walk(full); else out[full.slice(s.root.length + 1)] = readFileSync(full, "utf8");
      }
    };
    walk(s.root);
    return { files: out, git: execFileSync("git", ["-C", s.root, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" }) };
  };
  const waitJob = async () => {
    for (let n = 0; n < 600; n += 1) {
      const job = (await post("screen-job", { project })).body;
      if (job?.state !== "running") return job;
      await new Promise((done) => setTimeout(done, 100));
    }
    return null;
  };
  const fixCalls = () => ctx.calls().filter((call) => call.stdin.startsWith("{") && JSON.parse(call.stdin).task === FIX);

  // ---------- the gap test, its result and the owner's decision ----------
  const versionB = (store.mapState({ dir: s.dir }).versions as any[]).find((v) => v.name === "Version B");
  store.addQuestion({ dir: s.dir, root: s.root, question: QUESTION, quote: SAID, answer: "With uv run tides, never with make run.", points: ["uv run tides"] });
  const db = new DatabaseSync(s.file);
  let gapId = "";
  try {
    const row = db.prepare("SELECT id, metadata FROM questions WHERE question = ?").get(QUESTION) as { id: string; metadata: string };
    gapId = row.id;
    db.prepare("UPDATE questions SET metadata = ? WHERE id = ?").run(JSON.stringify({ ...JSON.parse(row.metadata), inContext: false, source: "",
      kind: "rule", work: "Run the pipeline", need: "The agent starts the pipeline with make and skips uv.",
      conflict: `docs/run.md: ${OLD_LINE}`, searched: ["uv run tides"],
      corrections: [{ n: 0, said: SAID, meaning: "The pipeline starts with uv run tides", outcome: "question", sessionId: null, message: 2, at: "2026-11-20T10:00:00.000Z" }] }), gapId);
  } finally { db.close(); }
  const gap = (store.mapState({ dir: s.dir }).questions as any[]).find((q) => q.id === gapId);
  store.recordResult({ dir: s.dir, revision: versionB.revision, questionRevision: gap.revision, result: { versionId: versionB.id, questionId: gapId,
    method: FIND, status: "not-in-context", finding: { source: "", quote: "" }, right: [], real: false, measuredAt: new Date().toISOString(),
    steps: [{ tool: "Read", path: "CLAUDE.md", query: null, chars: 80 }, { tool: "Read", path: "docs/run.md", query: null, chars: 60 },
      { tool: "Grep", path: ".", query: "uv run tides", chars: 15 }] } });
  store.setDecision({ dir: s.dir, questionId: gapId, pick: "owner" });
  const n = (id: string) => {
    const d = new DatabaseSync(s.file, { readOnly: true });
    try { return (d.prepare("SELECT id FROM questions ORDER BY rowid").all() as Array<{ id: string }>).findIndex((r) => r.id === id) + 1; } finally { d.close(); }
  };
  const gapN = n(gapId), findN = n(FIND_TEST);

  // ---------- Copy a prompt ----------
  const prompt = await post("screen-test-prompt", { project, id: gapId, versionId: versionB.id });
  const text = String(prompt.body?.prompt ?? "");
  check("Copy a prompt answers with the text", prompt.status === 200 && text.length > 200, JSON.stringify(prompt.body).slice(0, 300));
  check("The prompt names the question and the expected answer (the owner's words with their day)",
    text.includes(`Question: ${QUESTION}`) && text.includes(`the words of the owner on 20 Nov:\n"${SAID}"`) && text.includes("- uv run tides"));
  check("The prompt says what the agent cited, in order, and its result",
    text.includes("Result: not in the context") && text.includes("It cited no file.") && text.includes("1. Read CLAUDE.md") && text.includes('3. Search "uv run tides" in the whole project'));
  check("The prompt names the decision and the likely cause",
    text.includes(`What the owner said is true. docs/run.md line 3 says the opposite: "${OLD_LINE}"`) && text.includes("No file says it, and docs/run.md:3 says the opposite."));
  check("The prompt names the other test that quotes the same file, with its words", text.includes(`Test ${findN} ("How do we run the pipeline?") quotes docs/run.md: "${OLD_LINE}"`));
  check("The prompt names the folder of the project and ends with Run this test again", text.includes(s.root) && text.trimEnd().endsWith("Then run this test again in gcontext."));
  check("The prompt has no price, no dash, and says project (no handbook here)",
    !/\$|usd|price|cost|free|paid/i.test(text) && !/[–—]/.test(text) && !/handbook/i.test(text) && text.includes("context files of the project"));
  check("Copy a prompt makes no model call", fixCalls().length === 0);
  // The exact words of a quote stay exact in the prompt, also a long dash: only the frame of the prompt loses its dashes.
  const DASHED = "Start it with uv run tides \u2013 never with make run.";
  const dashChange = store.setExpected({ dir: s.dir, questionId: gapId, way: "by-hand", rev: 1,
    reference: { answer: "With uv run tides.", points: ["uv run tides"], quote: DASHED, source: null, mine: true } });
  const dashed = String((await post("screen-test-prompt", { project, id: gapId, versionId: versionB.id })).body?.prompt ?? "");
  store.undoExpected({ dir: s.dir, questionId: gapId, changeId: dashChange.changeId });
  check("The prompt keeps the exact words of a quote, with their long dash", dashed.includes(`"${DASHED}"`),
    dashed.split("\n").find((line) => line.includes("never with make run")) ?? "no line");

  // ---------- Propose changes ----------
  ctx.fake(FIX, { [QUESTION]: [
    { result: { summary: "docs/run.md now says to start the pipeline with uv run tides." }, modelUsage: { "fixture-opus": {} },
      steps: [{ tool: "Read", path: "docs/run.md" }], edits: [{ path: "docs/run.md", old: OLD_LINE, new: SAID }] },
    { result: { summary: "No change is needed." }, modelUsage: { "fixture-opus": {} } },
    { result: { summary: "docs/run.md now says to start the pipeline with uv run tides." }, modelUsage: { "fixture-opus": {} },
      edits: [{ path: "docs/run.md", old: OLD_LINE, new: SAID }] },
  ] });
  const refused = await post("screen-test-fix", { project, id: gapId, versionId: versionB.id });
  check("Propose changes without confirmed is refused", refused.status !== 200 && fixCalls().length === 0, JSON.stringify(refused.body));
  const before = JSON.stringify(files());
  const versionsBefore = (store.mapState({ dir: s.dir }).versions as any[]).length;
  const started = await post("screen-test-fix", { project, id: gapId, versionId: versionB.id, confirmed: true });
  const job = await waitJob();
  check("Propose changes runs as a job and ends", started.status === 200 && started.body?.kind === "test-fix" && job?.state === "done", JSON.stringify(job));
  const call = fixCalls().at(-1);
  const argv = call?.argv ?? [];
  const arg = (name: string) => argv[argv.indexOf(name) + 1];
  check("One agent run, with Opus, the edit tools, acceptEdits, and --restricted", fixCalls().length === 1 && arg("--model") === "opus"
    && arg("--tools") === "Read,Grep,Glob,Edit,Write" && arg("--permission-mode") === "acceptEdits" && argv.includes("--restricted"), `${arg("--model")} ${arg("--tools")} ${arg("--permission-mode")}`);
  check("The agent ran in a temporary copy, not in the project, and the copy is gone",
    !!call && !call.cwd.startsWith(s.root) && call.cwd.includes("context-health-test-fix-") && !existsSync(call.cwd), call?.cwd);
  const input = call ? JSON.parse(call.stdin) : {};
  check("The agent got the brief: question, expected, actual, decision, cause, other tests, entry files",
    input.question === QUESTION && input.expected?.ownerWords === SAID && input.actual?.status === "not-in-context"
    && /What the owner said is true/.test(input.decision ?? "") && /says the opposite/.test(input.cause ?? "")
    && input.otherTests?.some((t: any) => t.n === findN) && Array.isArray(input.entryFiles), JSON.stringify(input).slice(0, 400));
  check("No file of the project changed (the snapshot before and after is the same)", JSON.stringify(files()) === before);
  const work = (store.readTestWork({ dir: s.dir, questionId: gapId, kind: "fix", open: true }) as any[])[0];
  check("A ready proposal is saved on the test", work?.status === "ready" && work.parentId === versionB.id && !!work.draftId && work.decision === "owner"
    && work.summary?.includes("uv run tides") && /^[0-9a-f-]{36}$/.test(work.trace?.runId ?? ""), JSON.stringify(work).slice(0, 400));
  const { listTraceRuns } = await health("request-inspection.mjs");
  const runs = await listTraceRuns({ dir: s.dir, root: s.root, operation: "test-fix", versionId: versionB.id }) as Array<{ id: string; label: string }>;
  const run = runs.find((item) => item.id === work?.trace?.runId);
  check("The recorded run of Propose changes has its label for the request inspection", run?.label === "Propose changes for a test", run?.label);
  check("It holds only the edit of the fake, with its patch and its line counts", work?.files?.length === 1 && work.files[0].path === "docs/run.md"
    && work.files[0].status === "edited" && work.files[0].add === 1 && work.files[0].rm === 1
    && work.files[0].patch.startsWith("diff --git a/docs/run.md b/docs/run.md") && work.files[0].patch.includes(`-${OLD_LINE}`), work?.files?.[0]?.patch);
  check(`The other test whose words left every file is named (test ${findN})`,
    JSON.stringify(work?.quotesGone) === JSON.stringify([{ testId: FIND_TEST, n: findN, file: "docs/run.md" }]), JSON.stringify(work?.quotesGone));
  const draft = (store.mapState({ dir: s.dir }).versions as any[]).find((v) => v.id === work?.draftId);
  check("The draft is a child of the version of the result, named after the test, with fixes test:<id>", draft?.draft === true && draft.parentId === versionB.id
    && draft.name === `Fix for test ${gapN}` && JSON.stringify(draft.fixes) === JSON.stringify([{ id: `test:${gapId}`, name: `Fix for test ${gapN}` }]), JSON.stringify(draft).slice(0, 300));
  const changed = store.changedFiles(store.readSnapshot({ dir: s.dir, versionId: versionB.id }), store.readSnapshot({ dir: s.dir, versionId: work?.draftId }));
  check("The draft differs from its parent only by that file", changed.length === 1 && changed[0].path === "docs/run.md" && changed[0].after.includes(SAID));
  const listed = versionViews({ dir: s.dir, root: s.root }).list.find((v: any) => v.id === work?.draftId);
  check("The versions list gives the test of the draft", listed?.test === gapId && listed?.draft === true);
  check("The run file of the live link is gone after the run", !existsSync(join(s.dir, "map-versions", "test-fix-run.json")));

  // ---------- run the test on the draft ----------
  ctx.fake("context-health-test-answer-v2",{[QUESTION]:{result:{answer:"Use uv run tides.",citations:[{path:"docs/run.md",quote:SAID}]},steps:[{tool:"Read",path:"docs/run.md"}]}});
  ctx.fake("context-health-test-points-v2",{[QUESTION]:{result:{marks:[{point:0,stated:true,answerSpan:"uv run tides",support:[{block:"docs/run.md:1",quote:SAID}]}],answerContradicts:false,usesOldAnswer:false,unsupportedClaim:null,conflicts:[]}}});
  await post("screen-questions-run", { project, confirmed: true, expect: 1, versionId: work?.draftId, questionId: gapId }); // the body of RunOne (test-run.tsx)
  const ran = await waitJob();
  const results = store.mapState({ dir: s.dir }).results as any[];
  const onDraft = store.mapState({dir:s.dir,information:true}).results.find((r:any) => r.versionId === work?.draftId && r.questionId === gapId);
  const onParent = results.find((r) => r.versionId === versionB.id && r.questionId === gapId);
  check("A run of the test on the draft gives a result there", ran?.state === "done" && onDraft?.grade === "pass" && onDraft?.citations[0]?.path === "docs/run.md",
    `${ran?.state} ${ran?.error ?? ""} ${onDraft?.status}`);
  check("The result on the parent stays", onParent?.status === "not-in-context");

  // ---------- one open proposal, Discard, an empty run ----------
  const again = await post("screen-test-fix", { project, id: gapId, versionId: versionB.id, confirmed: true });
  const second = await waitJob();
  check("A second Propose changes while a proposal is open is refused, with no call", again.status === 200 && second?.state === "failed"
    && /proposal for this test is open/.test(second?.error ?? "") && fixCalls().length === 1, second?.error);
  const closed = await post("screen-test-work-close", { project, workId: work?.id });
  const gone = (store.mapState({ dir: s.dir }).versions as any[]).find((v) => v.id === work?.draftId);
  check("Discard: the proposal is discarded, the version row stays and is marked discarded", closed.status === 200 && closed.body?.work?.status === "discarded"
    && gone?.discarded === true);
  check("Discard: the draft leaves the versions list", !versionViews({ dir: s.dir, root: s.root }).list.some((v: any) => v.id === work?.draftId));
  const history = (await post("health-history", { project })).body?.versions?.list as any[] | undefined;
  check("Discard: the draft leaves the History too", !!history?.length && !history.some((v) => v.id === work?.draftId), `${history?.length} versions`);
  const usedGone = await post("screen-version-use", { project, versionId: work?.draftId, shown: ["docs/run.md"] });
  check("Use this version refuses a discarded draft, and writes nothing", usedGone.status !== 200 && /discarded/.test(usedGone.body?.error ?? "")
    && JSON.stringify(files()) === before, JSON.stringify(usedGone.body));
  const count = (store.mapState({ dir: s.dir }).versions as any[]).length;
  await post("screen-test-fix", { project, id: gapId, versionId: versionB.id, confirmed: true });
  await waitJob();
  const empty = (store.readTestWork({ dir: s.dir, questionId: gapId, kind: "fix" }) as any[])[0];
  check("An agent that changes nothing gives empty, and no draft", empty?.status === "empty" && empty.draftId === null && empty.reason === "The agent proposed no change."
    && (store.mapState({ dir: s.dir }).versions as any[]).length === count, JSON.stringify(empty).slice(0, 300));
  check("The project still has not changed", JSON.stringify(files()) === before && count === versionsBefore + 1);

  // A version that is not saved is refused before the empty proposal is closed: it stays as it was.
  const noVersion = await post("screen-test-fix", { project, id: gapId, versionId: "00000000-0000-4000-8000-0000000000ee", confirmed: true });
  const noVersionJob = await waitJob();
  check("Propose changes on a version that is not saved fails, and the empty proposal stays open",
    noVersion.status === 200 && noVersionJob?.state === "failed" && (store.readTestWork({ dir: s.dir, id: empty?.id }) as any[])[0]?.status === "empty",
    `${noVersionJob?.state} ${noVersionJob?.error ?? ""}; ${(store.readTestWork({ dir: s.dir, id: empty?.id }) as any[])[0]?.status}`);

  // ---------- Use this version ----------
  await post("screen-test-fix", { project, id: gapId, versionId: versionB.id, confirmed: true });
  await waitJob();
  const third = (store.readTestWork({ dir: s.dir, questionId: gapId, kind: "fix" }) as any[])[0];
  const oldEmpty = (store.readTestWork({ dir: s.dir, id: empty?.id }) as any[])[0];
  check("A new run closes the empty proposal and saves a new draft with a free name", third?.status === "ready" && oldEmpty?.status === "discarded"
    && (store.mapState({ dir: s.dir }).versions as any[]).find((v) => v.id === third.draftId)?.name === `Fix for test ${gapN} (2)`);
  const shown = (versionDiff({ dir: s.dir, root: s.root, a: "handbook", b: third?.draftId }).changes as any[]).filter((c) => c.kind !== "removed").map((c) => c.path);
  const wrong = await post("screen-version-use", { project, versionId: third?.draftId, shown: [...shown, "CLAUDE.md"] });
  check("Use this version with another list of files is refused, and writes nothing", wrong.status !== 200 && JSON.stringify(files()) === before, JSON.stringify(wrong.body));
  const used = await post("screen-version-use", { project, versionId: third?.draftId, shown });
  const after = files();
  const old = JSON.parse(before).files as Record<string, string>;
  const writtenPaths = Object.keys(after.files).filter((p) => after.files[p] !== old[p]);
  check("Use this version writes only the shown files", used.status === 200 && JSON.stringify(shown) === '["docs/run.md"]'
    && JSON.stringify(writtenPaths) === '["docs/run.md"]' && (after.files["docs/run.md"] ?? "").includes(SAID) && Object.keys(after.files).length === Object.keys(old).length,
    `${JSON.stringify(used.body).slice(0, 200)} written ${JSON.stringify(writtenPaths)}`);
  check("The used proposal is no longer open", (store.readTestWork({ dir: s.dir, id: third?.id }) as any[])[0]?.status === "used"
    && store.readTestWork({ dir: s.dir, questionId: gapId, open: true }).length === 0);

  // ---------- a change that the store cannot save ----------
  // The agent writes a file whose name the store refuses (a ":"). The proposal is failed, with the reason and the call.
  ctx.fake(FIX, { [QUESTION]: { result: { summary: "A new page." }, modelUsage: { "fixture-opus": {} }, edits: [{ path: "docs/odd:name.md", text: "# Odd\n" }] } });
  const versionsAt = (store.mapState({ dir: s.dir }).versions as any[]).length;
  await post("screen-test-fix", { project, id: gapId, versionId: versionB.id, confirmed: true });
  const oddJob = await waitJob();
  const odd = (store.readTestWork({ dir: s.dir, questionId: gapId, kind: "fix" }) as any[])[0];
  check("A change that the store cannot save gives a failed proposal with its reason and its recorded call, and no draft",
    oddJob?.state === "done" && odd?.status === "failed" && /could not be saved/.test(odd?.reason ?? "") && /^[0-9a-f-]{36}$/.test(odd?.trace?.runId ?? "")
    && odd?.draftId === null && (store.mapState({ dir: s.dir }).versions as any[]).length === versionsAt,
    `${oddJob?.state} ${oddJob?.error ?? ""}; ${odd?.status}: ${odd?.reason}`);

  const infoTask = "context-health-test-fix-v2";
  const point = "Start with uv run tides.";
  const versionId = versionB.id;
  const baseline = JSON.stringify(files());
  for (const reason of ["missing-content","hard-to-find","duplicate","conflict"]) {
    const source = {path:"docs/run.md",from:3,to:3,seen:reason !== "hard-to-find",quote:OLD_LINE};
    const opposing = {point:0,opposing:source,other:null};
    const reference = { answer:SAID,points:[point],quote:SAID,source:null,mine:true,accepted:[],rev:1,line:null };
    store.recordResult({dir:s.dir,revision:versionB.revision,questionRevision:gap.revision,result:{
      method:store.INFORMATION_METHOD,versionId,questionId:gapId,answer:"I found make run.",reference,
      marks:[{point:0,stated:false,support:reason === "missing-content" ? [] : [source],answerSpan:""}],
      citations:[],flags:{conflicts:reason === "conflict" ? [opposing] : []},grade:reason === "conflict" ? "decision" : reason === "duplicate" ? "pass" : "miss",
      status:reason === "conflict" ? "decision" : reason === "duplicate" ? "found" : "missed",reasonCode:reason}});
    const logId = store.resultHistory({dir:s.dir,questionId:gapId}).at(-1).logId;
    const body = {project,id:gapId,versionId,logId};
    if (reason === "conflict") {
      const count = ctx.calls().length;
      const refused = await post("screen-test-prompt",body);
      ctx.check("A conflict needs its own decision before a fix",refused.status !== 200 && ctx.calls().length === count);
      const pick = await post("screen-test-decide",{...body,pick:"owner"});
      ctx.check("The owner chooses on this result",pick.status === 200 && pick.body?.logId === logId);
    }
    const copied = await post("screen-test-prompt",body);
    ctx.check("The copied fix brief contains the answer, reason and point evidence",copied.status === 200 && copied.body.prompt.includes(reason) &&
      copied.body.prompt.includes("I found make run.") && copied.body.prompt.includes(point),reason);
    const edit = reason === "hard-to-find" ? {path:"docs/index.md",text:"Read [the pipeline](run.md) for the start command."}
      : {path:"docs/run.md",text:reason === "duplicate" ? "See [the command](../CLAUDE.md)." : SAID};
    ctx.fake(infoTask,{[QUESTION]:{result:{summary:"Updated the saved guide."},edits:[edit]}});
    await post("screen-test-fix",{...body,confirmed:true});
    const job = await waitJob();
    const proposal = store.readTestWork({dir:s.dir,questionId:gapId,kind:"fix"})[0];
    const sent = JSON.parse(ctx.calls().at(-1)!.stdin);
    ctx.check("The fix uses the same evidence and saves only the draft",job.state === "done" && proposal.status === "ready" &&
      sent.task === infoTask && sent.cause === reason && sent.actual.answer === "I found make run." && JSON.stringify(files()) === baseline,reason);
    if (proposal.status === "ready") await post("screen-test-work-close",{project,workId:proposal.id});
  }
}
