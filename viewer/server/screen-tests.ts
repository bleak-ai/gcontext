// The actions of the Tests view of the project screen. Each one checks its body with zod, then runs one command of the
// health tool (health/src/screen-tests.mjs), which prints one JSON object. Every value goes as --name=value, so free
// text that starts with "-" (a list line of a file) is a value, never an option. The action names are the command names with
// screen- in front. Three of them call the model and run as jobs of the project (screen.ts): screen-tests-suggest
// (1 or 2 calls, Opus), screen-test-rewrite (1 call, Sonnet) and screen-test-fix (1 agent run, Opus). They need
// confirmed: true, and the page asks screen-job how they stand. The others make no model call.
import { z } from "zod";
import { HealthRequest } from "./health.js";
import { VersionId, jobView, run, runningJob, startJob, target } from "./screen.js";

const TestId = z.string().regex(/^[0-9a-f-]{36}$/, "Choose a saved test.");
const RowId = z.string().regex(/^[0-9a-f-]{36}$/, "Reload the page and try again.");
const CandidateId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "Choose a suggested test of the list.");
// A file of the project: a relative path, never out of the project.
const FilePath = z.string().trim().min(1, "Choose a file.").max(1024)
  .refine((file) => !file.startsWith("/") && !file.split(/[\\/]/).includes(".."), "Choose a file of the project.");
const Way = z.enum(["by-hand", "agent-answer", "ai", "context-line", "accept-file"]);
const Pick = z.enum(["owner", "context", "both", "clean", "other","first-file","second-file"]);
// A new expected answer. mine: the quote is the owner's words, and the test has no source (a gap test). Else the quote
// must be the exact words of the source file. The health tool checks the words in the file.
const Reference = z.object({
  answer: z.string().trim().min(1, "Write the expected answer.").max(4000),
  // The same limit as the store (checkedExpected in health/src/ui/map-versions.mjs) and the rewrite prompt: 8 points.
  points: z.array(z.string().trim().min(1).max(500)).max(8, "Keep 8 points or fewer."),
  quote: z.string().trim().max(2000).nullable(),
  source: FilePath.nullable(),
  mine: z.boolean(),
}).refine((value) => value.mine ? value.source === null && !!value.quote : value.source !== null && !!value.quote,
  "Give the exact words and their file, or your own words with no file.");

const confirmed = (body: unknown, text: string) => {
  if ((body as { confirmed?: unknown } | null)?.confirmed !== true) throw new Error(text);
};
// A change to the tests waits while the tests run: the run would grade on the old test.
const notWhileTestsRun = (key: string) => {
  if (runningJob(key)?.kind === "questions") throw new Error("The tests are running. Try again when the run is over.");
};

// ---------- Suggest tests, and the list (health/src/test-suggest.mjs) ----------

// Suggest tests: the draft of this version when one exists (no call), else the generator (1 or 2 model calls, Opus).
export function screenTestsSuggest(body: unknown) {
  confirmed(body, "Confirm before it makes model calls.");
  const { root, key } = target(body);
  return jobView(key, startJob(key, root, "suggest", ["tests-suggest", root, "--yes"]));
}

// The newest draft, each suggested test with its state.
export function screenTestsDraft(body: unknown) {
  const { root } = target(body);
  return run(["tests-draft", root]);
}

// Keep the picked suggested tests: they become saved tests.
export function screenTestsKeep(body: unknown) {
  const request = HealthRequest.extend({ batchId: RowId, candidates: z.array(CandidateId).min(1, "Pick at least one test.").max(100) }).parse(body);
  const { root, key } = target(request);
  notWhileTestsRun(key);
  return run(["tests-keep", root, `--batch=${request.batchId}`, ...request.candidates.map((id) => `--candidate=${id}`)]);
}

// Take a test out of the list and the runs. Its results stay, and Undo puts it back.
export function screenTestRetire(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, why: z.string().trim().max(500).default("") }).parse(body);
  const { root, key } = target(request);
  notWhileTestsRun(key);
  return run(["test-retire", root, `--id=${request.id}`, `--why=${request.why}`]);
}

export function screenTestRestore(body: unknown) {
  const request = HealthRequest.extend({ id: TestId }).parse(body);
  const { root } = target(request);
  return run(["test-restore", root, `--id=${request.id}`]);
}

// ---------- the expected answer (health/src/test-edit.mjs) ----------

// Are these exact words in that file of that version, and on which line.
export function screenTestQuoteCheck(body: unknown) {
  const request = HealthRequest.extend({ versionId: VersionId, file: FilePath, words: z.string().trim().min(1, "Paste the exact words.").max(2000) }).parse(body);
  const { root } = target(request);
  return run(["test-quote-check", root, `--version=${request.versionId}`, `--file=${request.file}`, `--words=${request.words}`]);
}

// Save a new expected answer. rev: the number of the expected answer that the page showed. versionId: the version the
// page shows, whose files the quote check reads (else the version in the project). workId: the proposal of Rewrite with
// AI that the page saves.
export function screenTestExpectedSet(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, way: Way, rev: z.number().int().min(1).max(100000), reference: Reference,
    versionId: VersionId.optional(), workId: RowId.optional() }).parse(body);
  const { root, key } = target(request);
  notWhileTestsRun(key);
  return run(["test-expected-set", root, `--id=${request.id}`, `--way=${request.way}`, `--rev=${request.rev}`, `--json=${JSON.stringify(request.reference)}`,
    ...(request.versionId ? [`--version=${request.versionId}`] : []), ...(request.workId ? [`--work=${request.workId}`] : [])]);
}

// Put the expected answer of before a change back.
export function screenTestExpectedUndo(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, changeId: RowId }).parse(body);
  const { root, key } = target(request);
  notWhileTestsRun(key);
  return run(["test-expected-undo", root, `--id=${request.id}`, `--change=${request.changeId}`]);
}

// Accept a file as a right place too, and grade the kept answers again by code.
export function screenTestAcceptFile(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, file: FilePath }).parse(body);
  const { root, key } = target(request);
  notWhileTestsRun(key);
  return run(["test-accept-file", root, `--id=${request.id}`, `--file=${request.file}`]);
}

const ResultId = z.number().int().positive();
export function screenTestSource(body: unknown) {
  const input = HealthRequest.extend({id:TestId,versionId:VersionId,rev:ResultId,logId:ResultId,file:FilePath.optional(),
    previous:RowId.nullish(),undoOf:RowId.optional()}).parse(body);
  const {root} = target(input);
  return run(["test-source",root,`--id=${input.id}`,`--version=${input.versionId}`,`--rev=${input.rev}`,`--result=${input.logId}`,
    ...(input.file ? [`--file=${input.file}`] : []), ...(input.previous ? [`--previous=${input.previous}`] : []),
    ...(input.undoOf ? [`--undo=${input.undoOf}`] : [])]);
}

export function screenTestDecide(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, pick: Pick,versionId:VersionId.optional(),logId:ResultId.optional() }).parse(body);
  const { root } = target(request);
  return run(["test-decide", root, `--id=${request.id}`, `--pick=${request.pick}`,...(request.logId ? [`--result=${request.logId}`,`--version=${request.versionId}`] : [])]);
}

// Rewrite with AI: one agent run (1 model call, Sonnet) proposes a new expected answer from one sentence of the owner.
// Nothing changes on the test until the owner saves the proposal.
export function screenTestRewrite(body: unknown) {
  confirmed(body, "Confirm before it makes a model call.");
  const request = HealthRequest.extend({ id: TestId, versionId: VersionId, sentence: z.string().trim().min(1, "Write what the expected answer should say.").max(1000) }).parse(body);
  const { root, key } = target(request);
  return jobView(key, startJob(key, root, "rewrite", ["test-rewrite", root, `--id=${request.id}`, `--version=${request.versionId}`, `--sentence=${request.sentence}`, "--yes"], request.id));
}

// ---------- the fix from a test (health/src/test-fix.mjs) ----------

// The prompt to copy for the owner's own agent.
export function screenTestPrompt(body: unknown) {
  const request = HealthRequest.extend({ id: TestId, versionId: VersionId,logId:ResultId.optional() }).parse(body);
  const { root } = target(request);
  return run(["test-prompt", root, `--id=${request.id}`, `--version=${request.versionId}`,...(request.logId ? [`--result=${request.logId}`] : [])]);
}

// Propose changes: one agent run (Opus) in a copy of the saved files. The result is a draft version. No file of the
// project changes.
export function screenTestFix(body: unknown) {
  confirmed(body, "Confirm before the agent runs.");
  const request = HealthRequest.extend({ id: TestId, versionId: VersionId,logId:ResultId.optional() }).parse(body);
  const { root, key } = target(request);
  return jobView(key, startJob(key, root, "test-fix", ["test-fix", root, `--id=${request.id}`, `--version=${request.versionId}`,...(request.logId ? [`--result=${request.logId}`] : []), "--yes"], request.id));
}

// Discard a proposal of Rewrite with AI, or a draft of Propose changes.
export function screenTestWorkClose(body: unknown) {
  const request = HealthRequest.extend({ workId: RowId }).parse(body);
  const { root } = target(request);
  return run(["test-work-close", root, `--work=${request.workId}`]);
}
