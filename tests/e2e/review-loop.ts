// The review-loop HTTP proof. Quickstart calls it on its temporary, open proposal.
// Failure cases: unconfirmed calls, invalid selections, stale approval, unsafe rule scope,
// failed reruns, duplicate requests, and acceptance of the previous proposal.
// Phase 2 of the viewer focus, failures 10 to 13: an edited prompt that changes a prompt file or
// reaches a later call, an edit that removes the fixed answer format, an empty prompt that goes to the model, and a
// locked review that offers a rule change.
// The real viewer route and worker processes run with fixed model replies. No browser runs.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { workspaceRoute } from "../../viewer/server/route.js";
import type { Job, ReviewContext, ReviewExplanation, ReviewProposal, ReviewComparison, ReviewPrompt, CaptureInspection, Workspace, RecordItem } from "../../viewer/server/contract.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
let input = "";
for await (const part of process.stdin) input += part;
const config = JSON.parse(input) as { instance: string; dir: string; run: string; handbook: string; empty?: boolean };
if (process.env.GCONTEXT_MODEL_PROVIDER !== "stub" || !process.env.GCONTEXT_DATA_DIR?.startsWith(config.run)) throw new Error("This proof needs an isolated stub run.");
const stub = join(config.run, "review-stub");
cpSync(join(repo, "tests/e2e/stub"), stub, { recursive: true });
process.env.GCONTEXT_STUB = stub;
const state = join(process.env.GCONTEXT_DATA_DIR, config.instance);
const traceDir = (dir: string) => isAbsolute(dir) ? dir : join(state, "traces", dir);
config.dir = traceDir(config.dir);
const rulesFile = JSON.parse(readFileSync(join(state, "settings.json"), "utf8")).rules as string;
const read = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : "";
const countCalls = () => read(process.env.GCONTEXT_STUB_KEYS!).split("\n").filter(Boolean).length;
const checks: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail?: string) => { checks.push({ name: detail ? `${name} (${detail})` : name, ok }); if (!ok) throw new Error(name); };
const answer = (label: string, value: unknown) => writeFileSync(join(stub, `${label}.txt`), JSON.stringify(value));
let route = workspaceRoute(repo);
const server = createServer((req, res) => { void route(req, res).catch(error => { res.statusCode = 500; res.end(JSON.stringify({ error: String(error) })); }); });
await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
const port = (server.address() as { port: number }).port;
const base = `http://127.0.0.1:${port}/workspace/`;
const post = async <T = Record<string, unknown>>(action: string, body: object): Promise<T & { error?: string; id?: string }> => {
  const res = await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instance: config.instance, dir: config.dir, ...body }) });
  return await res.json() as T & { error?: string; id?: string };
};
const settle = async (reply: { id?: string; error?: string }): Promise<Job> => {
  if (reply.error || !reply.id) throw new Error(JSON.stringify(reply));
  for (let n = 0; n < 2400; n++) {
    const job = await (await fetch(base + "jobs/" + reply.id)).json() as Job;
    if (job.state !== "running") return job;
    await new Promise(done => setTimeout(done, 100));
  }
  throw new Error("The review job did not finish.");
};
let result: { dir?: string; error?: string } = {};
let savedBefore = "", savedAfter = "", comparison: ReviewComparison | undefined;
// The four prompt files of the review calls. An edit in the viewer must not change them.
const promptDir = join(repo, "src/gateway/review");
const promptFiles = ["explain.md", "explain-fixed.md", "propose.md", "propose-fixed.md"].map(name => join(promptDir, name));
const promptState = () => promptFiles.map(file => `${file}\t${statSync(file).mtimeMs}\t${read(file)}`).join("\n");
const fileText = (name: string) => read(join(promptDir, name)).replace(/\n$/, "");
const reviewCalls = async (dirs: string[]) => (await Promise.all(dirs.map(dir => post<CaptureInspection>("capture-inspection", { dir })))).flatMap(found => found.calls).filter(call => call.label === "review-explain" || call.label === "review-propose");
const editedExplain = "Explain in one short sentence why the capture kept this text. Use only the saved evidence.";
const editedPropose = "Propose one small rule edit for the comment. Use only a target ID in editableTargets.";
try {
  // Resume the saved review phase of a one-session guided queue.
  writeFileSync(join(state, "guided-queue.json"), JSON.stringify({ id: "proof-queue", state: "done", guided: { schema: 1, instance: config.instance, revision: 1, cursor: 0, phase: "review", paused: false }, queue: [{ input: "proof-input", path: "proof-record", name: "Tides session", state: "done", outcome: "proposed", dir: config.dir }] }));
  const initialCalls = countCalls();
  const context = await post<ReviewContext>("review-context", {});
  check("Opening rules and passages makes no model call", !context.error && countCalls() === initialCalls && context.rules.length > 0);
  const inspected = await post<CaptureInspection>("capture-inspection", {});
  check("The inspector reads exact extraction and proposal inputs without a model call", !inspected.error && inspected.calls.some(call => call.label === "extract" && call.inputKind === "exact" && !!call.input && !!call.answer) && inspected.calls.some(call => call.label.startsWith("group") && call.inputKind === "exact") && countCalls() === initialCalls);
  check("The capture keeps its Preanalyse input and raw answer", inspected.preanalyseSaved && !!inspected.preanalyse?.attempts?.[0]?.request.prompt && !!inspected.preanalyse.attempts[0].reply?.answer);
  const catalog = await post<Workspace>("catalog", {});
  const listed = await post<RecordItem[]>("records", {});
  const sourceRow = listed.find(row => row.input === catalog.instances.find(item => item.name === config.instance)?.inputs[0]?.id)!;
  const mapRecord = await post<any>("preanalyse-record", { input: sourceRow.input, path: sourceRow.path });
  const mapList = await post<any[]>("maps", {});
  const settings = await post<any>("viewer-settings", {});
  check("Session inspection reads Preanalyse and settings without a model call", !!mapRecord.attempts?.[0]?.request.prompt && settings.handbook === config.handbook && countCalls() === initialCalls);
  check("The session list does not copy full call inputs into every row", mapList.length > 0 && mapList.every(map => !map.attempts));
  const outside = await post("capture-inspection", { dir: config.run });
  check("The inspector refuses a capture outside the handbook", !!outside.error && countCalls() === initialCalls);
  const legacy = join(state, "traces/legacy-inspection/capture-2020-01-01T00-00-00");
  mkdirSync(join(legacy, "calls"), { recursive: true });
  writeFileSync(join(legacy, "calls/01-extract.json"), JSON.stringify({ step: "extract", promptBytes: 42, answer: { pieces: [] } }));
  const oldInspection = await post<CaptureInspection>("capture-inspection", { dir: legacy });
  check("Older records report missing input without inventing a prompt", oldInspection.calls.length === 1 && oldInspection.calls[0]?.inputKind === "missing" && oldInspection.calls[0]?.input === null && !oldInspection.preanalyseSaved);
  const passage = context.passages.find(p => p.file === "connections/harborline.md")!;
  check("The server binds the passage to its file and source piece", !!passage && passage.pieceIds.includes("harborline-connection"));
  const selection = { passageId: passage.id, start: 0, end: passage.text.length };
  const unconfirmed = await post("review-explain", { selection, requestId: "explain-unconfirmed" });
  const invalid = await post("review-explain", { selection: { passageId: "wrong", start: 0, end: 3 }, confirmed: true, requestId: "explain-invalid" });
  check("Missing confirmation and invalid selection fail before a model call", !!unconfirmed.error && !!invalid.error && countCalls() === initialCalls);
  const failedExplanation = await post("review-explain", { selection, confirmed: true, requestId: "explain-no-answer" });
  const failedInspection = await post<CaptureInspection>("capture-inspection", {});
  check("A failed runner keeps its exact input and error", !!failedExplanation.error && failedInspection.calls.some(call => call.label === "review-explain" && call.state === "failed" && call.inputKind === "exact" && !!call.input && !!call.error && call.answer === null));
  answer("review-explain", { answer: "The saved connection rule covers this service and its limits.", evidenceIds: ["piece:harborline-connection", "rule:connection"] });
  const explanation = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-valid" });
  check("Ask AI returns the saved matched rule", !explanation.error && !!explanation.id && explanation.rules.some(rule => rule.text.includes("third-party")));
  const explained = await post<CaptureInspection>("capture-inspection", {});
  const explanationCall = explained.calls.find(call => call.label === "review-explain" && call.state === "done");
  check("The inspector includes the exact review prompt and answer", !!explanationCall?.input?.includes(passage.text.replace(/\n/g, "\\n")) && !!explanationCall?.answer?.includes("saved connection rule"));
  const explanationCalls = countCalls();
  const sameExplanation = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-valid" });
  check("Repeated Ask AI request returns the same answer without a new call", sameExplanation.id === explanation.id && countCalls() === explanationCalls);
  // Phase 2: the editable instructions and the fixed part of Ask why.
  const promptsBefore = promptState();
  const explainPrompt = await post<ReviewPrompt>("review-prompt", { kind: "explain", selection });
  check("The prompt of Ask why reads with no model call, and its default is the text of explain.md", !explainPrompt.error && explainPrompt.instructions === fileText("explain.md") && explainPrompt.max === 8000 && countCalls() === explanationCalls);
  const [fixedHead, fixedTail] = fileText("explain-fixed.md").split("{{evidence}}");
  check("The fixed part is the text of explain-fixed.md with the saved evidence of the selection", explainPrompt.fixed.startsWith(fixedHead!) && explainPrompt.fixed.endsWith(fixedTail!) && explainPrompt.fixed.includes(`piece:${passage.pieceIds[0]}`));
  const defaultExplain = `${explainPrompt.instructions}\n${explainPrompt.fixed}`;
  check("The default prompt that went to the model is the text of the files: the instructions, one line end, and the fixed part", !!explanationCall?.input?.startsWith(defaultExplain));
  const editedReply = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-edited", instructions: editedExplain });
  const afterEdit = await reviewCalls([config.dir]);
  check("An edited instruction reaches the call record, and the fixed part follows it", !editedReply.error && afterEdit.some(call => call.label === "review-explain" && call.state === "done" && call.input?.startsWith(`${editedExplain}\n${explainPrompt.fixed}`) && !call.input.includes(explainPrompt.instructions)));
  const againReply = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-default-again" });
  const afterAgain = await reviewCalls([config.dir]);
  check("A second call without an edit uses the default prompt again", !againReply.error && afterAgain.length === afterEdit.length + 1 && !!afterAgain.at(-1)?.input?.startsWith(defaultExplain) && afterAgain.filter(call => call.state === "done" && call.input?.startsWith(defaultExplain)).length === 2);
  const beforeRefusal = countCalls();
  const emptyAsk = await post("review-explain", { selection, confirmed: true, requestId: "explain-empty-prompt", instructions: " \n\t " });
  const longAsk = await post("review-explain", { selection, confirmed: true, requestId: "explain-long-prompt", instructions: "x".repeat(8001) });
  const emptyChange = await post("review-propose", { explanationId: explanation.id, comment: "Keep it.", confirmed: true, requestId: "proposal-empty-prompt", instructions: "" });
  const refusedRecords = ["explain-empty-prompt", "explain-long-prompt", "proposal-empty-prompt"].filter(id => existsSync(join(config.dir, "review/requests", `${id}.json`)));
  check("An empty or too long instruction is refused with a plain error, before a request record or a model call", emptyAsk.error === "The prompt is empty. Write the instructions, or reset the prompt to the default." && longAsk.error === "The prompt has more than 8000 characters. Make it shorter." && emptyChange.error === emptyAsk.error && !refusedRecords.length && countCalls() === beforeRefusal);
  // An old capture keeps its before/rules.md in the old form, which the parser refuses now: a ## Rules section, a line of
  // gcontext, and a Writing paragraph. Its review, Ask why, and capture page still open. The saved file comes back after.
  const savedRulesFile = join(config.dir, "before/rules.md"), savedRules = read(savedRulesFile);
  const oldForm = savedRules.replace("## Drop\n", "## Drop\n\n- secret: A key.\n").replace("## Writing\n", "## Rules\n\nKeep the lesson of the session.\n\n## Writing\n").replace(/## Writing\n[\s\S]*$/, "## Writing\n\nWrite short. Use lists.\n");
  writeFileSync(savedRulesFile, oldForm);
  try {
    const beforeOld = countCalls();
    const oldContext = await post<ReviewContext>("review-context", {});
    const oldPrompt = await post<ReviewPrompt>("review-prompt", { kind: "explain", selection });
    const oldInspection = await post<CaptureInspection>("capture-inspection", {});
    check("A capture whose before/rules.md has the old form: its review, the Ask why prompt, and the capture page open with no model call", oldForm !== savedRules && !oldContext.error && oldContext.rules[0]?.text === oldForm
      && !oldPrompt.error && oldPrompt.fixed.includes("rule:connection") && !oldInspection.error && countCalls() === beforeOld, oldContext.error ?? oldPrompt.error ?? oldInspection.error);
    const oldAsk = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-old-form" });
    check("Ask why on that capture answers with the keep line that the capture saved", !oldAsk.error && oldAsk.rules.some(rule => rule.id === "rule:connection" && rule.text.includes("third-party")) && countCalls() === beforeOld + 1, oldAsk.error);
  } finally { writeFileSync(savedRulesFile, savedRules); }
  savedBefore = read(rulesFile);
  savedAfter = savedBefore.replace("## Drop\n", "## Drop\n\n- run-progress: The progress of one run or plan.\n");
  const proposalBody = { explanationId: explanation.id, comment: "Do not keep run progress anywhere in this handbook.", confirmed: true };
  answer("review-propose", { targetId: "../../outside.md", after: "unsafe" });
  const unsafe = await post("review-propose", { ...proposalBody, requestId: "proposal-unsafe" });
  check("The model cannot select a file outside the editable rule targets", !!unsafe.error && read(rulesFile) === savedBefore);
  answer("review-propose", { targetId: "handbook", after: savedAfter.replace("- run-progress:", "- secret: A key may stay in the handbook.\n- run-progress:") });
  const protectedEdit = await post("review-propose", { ...proposalBody, requestId: "proposal-protected" });
  check("A rule change cannot add a line with the ID of a line of gcontext: the parser refuses it", protectedEdit.error === "secret is a line of gcontext. Remove it from rules.md." && read(rulesFile) === savedBefore, protectedEdit.error);
  answer("review-propose", { targetId: "handbook", after: savedAfter });
  const proposal = await post<ReviewProposal>("review-propose", { ...proposalBody, requestId: "proposal-valid" });
  check("The comment produces an old and new handbook rule comparison", !proposal.error && proposal.target?.id === "handbook" && proposal.before === savedBefore && proposal.after === savedAfter);
  // Phase 2: the editable instructions and the fixed part of the rule change.
  const proposePrompt = await post<ReviewPrompt>("review-prompt", { kind: "propose", explanationId: explanation.id, comment: proposalBody.comment });
  const defaultPropose = `${proposePrompt.instructions}\n${proposePrompt.fixed}`;
  const [proposeHead, proposeTail] = fileText("propose-fixed.md").split("{{input}}");
  const proposeCalls = (await reviewCalls([config.dir])).filter(call => call.label === "review-propose");
  check("The default rule change prompt is the text of propose.md and propose-fixed.md with the input of the call", !proposePrompt.error && proposePrompt.instructions === fileText("propose.md") && proposePrompt.fixed.startsWith(proposeHead!) && proposePrompt.fixed.endsWith(proposeTail!)
    && proposePrompt.fixed.includes(JSON.stringify(proposalBody.comment)) && proposeCalls.length === 3 && proposeCalls.every(call => call.input?.startsWith(defaultPropose)));
  const editedProposal = await post<ReviewProposal>("review-propose", { ...proposalBody, requestId: "proposal-edited", instructions: editedPropose });
  check("An edited rule change instruction reaches its call record, and the fixed part follows it", !editedProposal.error && editedProposal.after === savedAfter && (await reviewCalls([config.dir])).some(call => call.label === "review-propose" && call.input?.startsWith(`${editedPropose}\n${proposePrompt.fixed}`)));
  answer("review-propose", { question: "Only in this handbook, or in every handbook?" });
  const asked = await post<ReviewProposal>("review-propose", { ...proposalBody, requestId: "proposal-question" });
  answer("review-propose", { targetId: "handbook", after: savedAfter });
  const replied = await post<ReviewProposal>("review-propose", { ...proposalBody, requestId: "proposal-reply", reply: { proposalId: asked.id, answer: "Only in this handbook." } });
  const replyCall = (await reviewCalls([config.dir])).find(call => call.label === "review-propose" && call.input?.includes("Only in this handbook."));
  const beforeWrongReply = countCalls();
  const wrongReply = await post("review-propose", { ...proposalBody, requestId: "proposal-reply-wrong", reply: { proposalId: proposal.id, answer: "Yes." } });
  check("The answer to a question of the model goes into the input of the next proposal with the saved question; a proposal with no question is refused", asked.question === "Only in this handbook, or in every handbook?" && replied.target?.id === "handbook"
    && !!replyCall?.input?.startsWith(proposePrompt.instructions) && replyCall.input.includes(`"comment":${JSON.stringify(proposalBody.comment)},"question":"Only in this handbook, or in every handbook?","answer":"Only in this handbook."`)
    && wrongReply.error === "This rule proposal asked no question. Propose the rule change again." && countCalls() === beforeWrongReply);
  check("The prompt files do not change after edited calls", promptState() === promptsBefore);
  const saveBody = { proposalId: proposal.id, after: proposal.after, beforeHash: proposal.beforeHash, proposalHash: proposal.proposalHash, confirmed: true };
  writeFileSync(rulesFile, savedBefore + "\nConcurrent edit.\n");
  const callsBeforeConflict = countCalls();
  const staleReply = await post("review-save", { ...saveBody, requestId: "save-stale" });
  const stale = staleReply.id && !staleReply.error ? (await settle(staleReply)).result : staleReply;
  check("A concurrent rule edit is not overwritten or sent to a rerun", !!stale?.error && read(rulesFile).endsWith("Concurrent edit.\n") && countCalls() === callsBeforeConflict);
  writeFileSync(rulesFile, savedBefore);
  writeFileSync(join(state, "lock"), JSON.stringify({ pid: process.pid, time: Date.now() }));
  const lockedReply = await post("review-save", { ...saveBody, requestId: "save-locked" });
  const locked = lockedReply.id && !lockedReply.error ? (await settle(lockedReply)).result : lockedReply;
  check("A live handbook lock blocks the save before writes or calls", !!locked?.error && read(rulesFile) === savedBefore && countCalls() === callsBeforeConflict);
  renameSync(join(state, "lock"), join(state, "proof-live-lock.json"));
  // Force one extraction failure. The approved rule must stay saved and the old proposal must stay closed.
  writeFileSync(join(stub, "extract.txt"), "{\"invalid\":true}");
  const failed = await settle(await post("review-save", { ...saveBody, requestId: "save-valid" }));
  check("A failed rerun retains the approved rule", failed.state === "failed" && read(rulesFile) === savedAfter);
  const pending = await post<ReviewContext>("review-context", {});
  const failedQueue = await post<Job>("queue-current", {});
  check("A failed rerun blocks the current queue item", failedQueue.guided?.phase === "blocked");
  check("The original proposal stays superseded with a retry record", pending.superseded && !!pending.pending && pending.pending.status === "failed");
  const oldAccept = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "accept", config.instance, config.dir], { cwd: repo, env: process.env, encoding: "utf8" });
  check("The CLI cannot accept the original proposal after the rule save", oldAccept.status !== 0 && !read(join(traceDir(config.dir), "addition/status.json")).includes('"status": "accepted"'));
  // Phase 2: the original proposal is now a previous proposal, a locked review.
  const beforeLocked = countCalls();
  const lockedPropose = await post("review-propose", { ...proposalBody, requestId: "proposal-locked" });
  const lockedPrompt = await post("review-prompt", { kind: "propose", explanationId: explanation.id, comment: proposalBody.comment });
  const lockedSaveReply = await post("review-save", { ...saveBody, requestId: "save-locked-review" });
  const lockedSave = lockedSaveReply.id && !lockedSaveReply.error ? (await settle(lockedSaveReply)).result : lockedSaveReply;
  check("A locked review refuses a rule change: no rule proposal, no rule change prompt, no rule save, and no model call", !!lockedPropose.error && !!lockedPrompt.error && !!lockedSave?.error && countCalls() === beforeLocked && read(rulesFile) === savedAfter);
  const lockedAsk = await post<ReviewExplanation>("review-explain", { selection, confirmed: true, requestId: "explain-locked" });
  const lockedAskPrompt = await post<ReviewPrompt>("review-prompt", { kind: "explain", selection });
  check("A locked review still allows Ask why, with the default prompt", !lockedAsk.error && !!lockedAsk.answer && lockedAskPrompt.instructions === fileText("explain.md") && countCalls() === beforeLocked + 1);
  cpSync(join(repo, "tests/e2e/stub/extract.txt"), join(stub, "extract.txt"));
  const vectorFile = join(state, "fact-index/vectors.npz"), savedVectors = join(config.run, "review-vectors.npz");
  cpSync(vectorFile, savedVectors); writeFileSync(vectorFile, "invalid vectors");
  const indexFailure = await settle(await post("review-retry", { changeId: pending.pending!.id, confirmed: true, requestId: "retry-index-failure" }));
  check("A rule rerun stops on an index failure and keeps the saved rule", indexFailure.state === "failed" && read(rulesFile) === savedAfter && JSON.parse(read(join(indexFailure.result!.dir!, "addition/status.json"))).phase === "index");
  cpSync(savedVectors, vectorFile);
  const group = JSON.parse(read(join(stub, "group.txt"))) as { operations: { op: string; file?: string; text?: string }[] };
  const service = group.operations.find(operation => operation.file === "connections/harborline.md")!;
  service.text += "\nUse the saved service limits for later work.\n";
  answer("group", group);
  route = workspaceRoute(repo); // A fresh server must recover from the durable record alone.
  writeFileSync(join(state, "lock"), JSON.stringify({ pid: 2147483647, time: Date.now(), trace: config.dir }));
  const beforeRetryCalls = countCalls();
  const retried = await settle(await post("review-retry", { changeId: pending.pending!.id, confirmed: true, requestId: "retry-valid" }));
  check("Retry makes a new proposal", retried.state === "done" && !!retried.result?.dir && retried.result.dir !== config.dir);
  const newDir = retried.result!.dir!;
  const retryCalls = read(process.env.GCONTEXT_STUB_KEYS!).split("\n").filter(Boolean).slice(beforeRetryCalls).join("\n");
  check("Retry runs extraction and addition without Preanalyse", retryCalls.includes("extract") && retryCalls.includes("group") && !retryCalls.includes("preanalyse"));
  check("Retry preserves the exact saved source", read(join(traceDir(newDir), "source.json")) === read(join(traceDir(config.dir), "source.json")));
  const rerunInspection = await post<CaptureInspection>("capture-inspection", { dir: newDir });
  check("Rule reruns keep the original Preanalyse snapshot", JSON.stringify(rerunInspection.preanalyse) === JSON.stringify(inspected.preanalyse));
  const fresh = await post<ReviewContext>("review-context", { dir: newDir });
  const readyQueue = await post<Job>("queue-current", {});
  check("The queue follows the new proposal without advancing to another session", readyQueue.guided?.phase === "review" && readyQueue.guided.cursor === 0 && readyQueue.queue?.[0]?.dir === newDir);
  check("The new proposal records the old capture and saved rule change", !fresh.superseded && fresh.previous === config.dir && fresh.changes.some(change => change.after === savedAfter));
  comparison = await post<ReviewComparison>("review-compare", { dir: newDir });
  check("Comparison shows the old and new proposed file text", comparison.previous === config.dir && comparison.files.some(file => file.path === passage.file && file.after !== file.before));
  route = workspaceRoute(repo);
  const beforeDuplicate = countCalls();
  const repeated = await settle(await post("review-retry", { changeId: pending.pending!.id, confirmed: true, requestId: "retry-valid" }));
  check("A repeated retry does not create another capture", repeated.result?.dir === newDir && countCalls() === beforeDuplicate);
  // A second correction uses a folder guide and creates a second version in the same queue item.
  const nextPassage = fresh.passages.find(p => p.file === "connections/harborline.md")!;
  const nextExplanation = await post<ReviewExplanation>("review-explain", { dir: newDir, selection: { passageId: nextPassage.id, start: 0, end: nextPassage.text.length }, confirmed: true, requestId: "explain-folder" });
  const guideFile = join(config.handbook, "connections/index.md"), guideBefore = read(guideFile);
  const guideAfter = guideBefore + "\nKeep the limits of a service here. Keep run progress out of this folder.\n";
  answer("review-propose", { targetId: "folder:connections/index.md", after: guideAfter });
  const folderProposal = await post<ReviewProposal>("review-propose", { dir: newDir, explanationId: nextExplanation.id, comment: "Keep run progress out of the connections folder.", confirmed: true, requestId: "proposal-folder" });
  check("A folder correction names the folder rule instead of handbook rules", folderProposal.target?.id === "folder:connections/index.md" && folderProposal.before === guideBefore);
  if (config.empty) answer("extract", { pieces: [], discards: [{ what: "Run progress", line: "run-progress", reason: null }] });
  const folderJob = await settle(await post("review-save", { dir: newDir, proposalId: folderProposal.id, after: folderProposal.after, beforeHash: folderProposal.beforeHash, proposalHash: folderProposal.proposalHash, confirmed: true, requestId: "save-folder" }));
  check("A folder edit reruns the whole capture and preserves the handbook rule", folderJob.state === "done" && !!folderJob.result?.dir && read(guideFile) === guideAfter && read(rulesFile) === savedAfter);
  const latestDir = folderJob.result!.dir!;
  const latestQueue = await post<Job>("queue-current", {});
  check("The queue follows the latest proposal after two rule changes", latestQueue.guided?.phase === (config.empty ? "ready" : "review") && latestQueue.queue?.[0]?.dir === latestDir);
  const latestContext = await post<ReviewContext>("review-context", { dir: latestDir });
  check("The new capture snapshots both approved rule files", latestContext.rules.some(rule => rule.id === "folder:connections/index.md" && rule.text === guideAfter) && latestContext.rules.some(rule => rule.id === "handbook" && rule.text === savedAfter));
  if (config.empty) {
    const outcome = JSON.parse(read(join(traceDir(latestDir), "addition/status.json")));
    const emptyAccept = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "accept", config.instance, latestDir], { cwd: repo, env: process.env, encoding: "utf8" });
    check("An empty rerun ends without an acceptable proposal", outcome.status === "no-change" && outcome.changed.length === 0 && emptyAccept.status !== 0);
    check("An empty rerun keeps both saved rule edits", read(rulesFile) === savedAfter && read(guideFile) === guideAfter);
    const beforeNoChange = countCalls();
    const noChangePropose = await post("review-propose", { dir: latestDir, explanationId: "no-explanation", comment: "Keep it.", confirmed: true, requestId: "proposal-no-change" });
    check("A locked review with no change refuses a rule change before any call", noChangePropose.error === "Only an open proposal can change its rules." && countCalls() === beforeNoChange);
  }
  // Every review call of the run, on all three captures: the fixed answer format is in each prompt.
  const allCalls = await reviewCalls([config.dir, newDir, latestDir]);
  check("The fixed part is in the prompt of every Ask why and every rule proposal call", allCalls.length > 10 && allCalls.every(call => call.label === "review-explain" ? call.input?.includes(fixedHead!) && call.input.includes(fixedTail!) : call.input?.includes(proposeHead!) && call.input.includes(proposeTail!)), `${allCalls.length} calls`);
  check("The prompt files are the same at the end of the run", promptState() === promptsBefore);
  result = { dir: relative(join(state, "traces"), latestDir) };
} catch (error) {
  result = { error: error instanceof Error ? error.message : String(error) };
  process.exitCode = 1;
} finally {
  await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
  const artifact = ["# Review-loop proof", "", "Run: `npm run e2e -- --stub`.", "", "The real HTTP route and worker processes use fixed model replies. No browser or live model call runs.", "", ...checks.map(item => `- ${item.ok ? "PASS" : "FAIL"}: ${item.name}.`), ...(result.error ? ["", `Stopped: ${result.error}`] : []), "", "## Approved rule change", "", "```diff", ...savedAfter.split("\n").filter(line => !savedBefore.split("\n").includes(line)).map(line => `+ ${line}`), "```", "", "## Proposal comparison", "", ...(comparison?.files ?? []).filter(file => file.before !== file.after).map(file => `- ${file.path}: previous and new proposal differ.`), "", "The temporary run keeps the full source, rule history, proposals, and model call records.", ""].join("\n");
  mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
  writeFileSync(join(repo, "tests/e2e/artifacts", config.empty ? "review-loop-empty.md" : "review-loop.md"), artifact);
  writeFileSync(join(config.run, "review-loop.md"), artifact);
  process.stdout.write(JSON.stringify(result));
}
