// Full reader, capture, proposal, acceptance, and HTTP flow. Fixed answers only.
// Failure cases were recorded before implementation.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import { workspaceRoute } from "../../viewer/server/route.js";
import { readInputs, writeInputs } from "../../src/readers/inputs.js";
import { captureRecord } from "../../src/readers/runtime.js";
import { addToHandbook, acceptCapture, additionLink } from "../../src/gateway/capture-flow.js";
import { selectProvider } from "../../src/models/provider.js";
import { readClaudeCuts } from "../../src/readers/claude-code/cuts.js";
import { savedInput } from "../../src/gateway/review/lifecycle.js";

const run = resolve("tests/e2e/runs", `continuation-${Date.now()}`);
const home = join(run, "home"), project = join(home, "project"), data = join(home, ".gcontext"), name = "continuation";
const handbook = join(home, "handbook"), state = join(data, name), replies = join(run, "replies");
for (const folder of [project, handbook, state, replies]) mkdirSync(folder, { recursive: true });
Object.assign(process.env, { HOME: home, GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies,
  GCONTEXT_STUB_KEYS: join(run, "calls.txt"), UV_CACHE_DIR: resolve("tests/e2e/runs/cache/uv"),
  UV_PYTHON_INSTALL_DIR: resolve("tests/e2e/runs/cache/python"), FASTEMBED_CACHE_PATH: resolve("tests/e2e/runs/cache/fastembed") });
writeFileSync(join(state, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project }, since: "2026-01-01", grouped: false }));
writeFileSync(join(state, "rules.md"), "# Rules of the handbook continuation\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: Decisions with reasons.\n\n## Drop\n\n- task-steps: How one task was done.\n");
writeFileSync(join(handbook, "index.md"), "# Handbook\nProject knowledge.\n");
const emptyAnswer = JSON.stringify({ pieces: [], discards: [] });
writeFileSync(join(replies, "extract.txt"), emptyAnswer);
const [input] = await readInputs(name);
mkdirSync(input!.location, { recursive: true });
const id = "conversation-proof", file = join(input!.location, `${id}.jsonl`);
const event = (uuid: string, text: string, timestamp: string, extra = {}) => ({ uuid, sessionId: id, type: "user", cwd: project, timestamp, message: { content: text }, ...extra });
let events = [event("first", "Use the cached tide source because it works offline.", "2026-10-20T08:00:00Z"),
  event("second", "Should we keep this choice?", "2026-10-20T10:00:00Z")];
const save = () => writeFileSync(file, events.map(item => JSON.stringify(item)).join("\n") + "\n");
save();
const checks: string[] = [];
const check = (text: string, result: unknown) => { if (!result) throw new Error(text); checks.push(text); };
const route = workspaceRoute(resolve("."));
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as {port: number}).port}/workspace/`;
const post = async (action: string, body: object = {}): Promise<any> => (await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instance: name, input: input!.id, path: file, ...body }) })).json();
const rows = () => post("records");
const preview = () => post("preview");
const job = async (started: any): Promise<any> => {
  let value = started;
  for (let n = 0; n < 600 && value.state === "running"; n++) {
    await new Promise(done => setTimeout(done, 50));
    value = await (await fetch(base + "jobs/" + value.id)).json();
  }
  if (value.state === "running") throw new Error("Capture timeout");
  return value;
};
const capture = async () => {
  const view = await preview();
  return job(await post("capture", { revision: view.revision, confirmed: true }));
};
const failed = (value: any) => value.state === "failed" || !!value.error || !!value.result?.error;
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
let failure: string | undefined;
try {
  let listed = await rows();
  check("A two hour pause keeps one row with two messages", listed.length === 1 && listed[0].parts === 2 && listed[0].status === "new");
  const originalId = listed[0].name;
  // Produce an actual old-reader capture, then continue with the new reader.
  const cut = (await readClaudeCuts(file))[0]!.cut!;
  const legacy = await captureRecord(name, "claude-code/2", cut.path, { llm: selectProvider(), index: "" });
  await addToHandbook(name, legacy.dir); await acceptCapture(name, legacy.dir);
  let view = await preview();
  check("Old accepted capture excludes its messages and supplies context", view.source.paragraphs.length === 1 && view.source.paragraphs[0].text === events[1]!.message.content && view.source.context[0].text === events[0]!.message.content);
  check("An old queued path still selects the conversation", (await post("preview", { path: cut.path })).source.id === id);
  const edit = await post("edit", { revision: view.revision, texts: ["Should we retain this choice?"] });
  if (edit.error) throw new Error(`Source edit: ${edit.error}`);
  check("Source edits work on the new message range", !edit.error);
  const first = await capture();
  check("Capture creates a proposal through HTTP", first.state === "done" && !!first.result?.dir && !first.result.error);
  const firstDir = first.result.dir;
  events.push(event("yes", "Yes, keep it.", "2026-10-21T08:00:00Z")); save();
  check("An open proposal blocks the next range", (await rows())[0].status === "captured" && failed(await capture()));
  const rejected = await post("addition-reject", { dir: firstDir });
  check("The proposal can be rejected", !rejected.error);
  view = await preview();
  check("Rejection keeps old messages processed and leaves only the new reply", view.packageLabel === "new" && !view.previous && view.source.paragraphs.length === 1 && view.source.paragraphs[0].text === "Yes, keep it." && view.source.context.length === 2);
  writeFileSync(join(replies, "extract.txt"), JSON.stringify({ pieces: [{ id: "old", type: "decision", line: "decision", text: "Old fact", use: "Later", from: [events[0]!.message.content] }], discards: [] }));
  const invalid = await capture();
  check("An answer with only an old quote fails", failed(invalid));
  // The capture writes its proposal as waiting at its start. The viewer showed a failed extraction as a running capture.
  const failedDir = invalid.result?.dir as string | undefined;
  check("A failed extraction marks its proposal as failed, with the error", !!failedDir && json(join(failedDir, "addition/status.json")).status === "failed" && !!json(join(failedDir, "addition/status.json")).error
    && additionLink(failedDir)?.status === "failed");
  const failedStatus = readFileSync(join(failedDir!, "addition/status.json"), "utf8");
  writeFileSync(join(failedDir!, "addition/status.json"), JSON.stringify({ status: "waiting" }));
  check("A capture saved before the fix, with waiting and a failed trace.json, reads as failed", additionLink(failedDir)?.status === "failed" && !!additionLink(failedDir)?.error);
  writeFileSync(join(failedDir!, "addition/status.json"), failedStatus);
  view = await preview();
  check("A failed extraction keeps the new messages available", view.packageLabel === "new" && view.source.paragraphs[0].text === "Yes, keep it.");
  writeFileSync(join(replies, "extract.txt"), emptyAnswer);
  const second = await capture();
  check("Retry creates a proposal for the new messages", second.state === "done" && !!second.result?.dir && !second.result.error);
  const saved = await savedInput(second.result.dir);
  check("The retry source keeps its exact range and context", saved.source.paragraphs.length === 1 && saved.source.context?.length === 2 && saved.adapter.toSource().paragraphs[0]!.text === "Yes, keep it.");
  check("Accept succeeds", !(await post("addition-accept", { dir: second.result.dir })).error);
  events.push(event("summary", "Automatic summary of old work.", new Date().toISOString(), { isCompactSummary: true, isVisibleInTranscriptOnly: true })); save();
  listed = await rows();
  check("A compaction summary creates no work and does not reset readiness", listed.length === 1 && listed[0].name === originalId && listed[0].status === "captured" && listed[0].state === "done");
  events.push(event("live", "The new source supports daily updates.", new Date().toISOString())); save();
  check("New activity makes the same row new again, and no time makes it open (no 30-minute rule)", (await rows())[0].state === "done" && (await rows())[0].status === "new");
  view = await preview();
  const callsBefore = readFileSync(join(run, "calls.txt"), "utf8");
  check("An active capture still needs approval", failed(await job(await post("capture", { revision: view.revision }))));
  const unchangedRules = readFileSync(join(state, "rules.md"), "utf8");
  writeFileSync(join(state, "rules.md"), unchangedRules + "- schedule: The update schedule.\n");
  check("An active capture refuses an old preview", failed(await job(await post("capture", { revision: view.revision, confirmed: true }))));
  writeFileSync(join(state, "rules.md"), unchangedRules);
  check("Refused active captures make no model calls", readFileSync(join(run, "calls.txt"), "utf8") === callsBefore);
  const activeText = "The new source supports daily updates from the local cache.";
  check("The active source edit saves", !(await post("edit", { revision: view.revision, texts: [activeText] })).error);
  const transcriptBefore = readFileSync(file, "utf8");
  const active = await capture();
  check("One capture request creates a proposal for an active session", active.state === "done" && !!active.result?.dir && !active.result.error);
  const activeSource = await savedInput(active.result.dir);
  check("Active capture uses the saved edit for the current range", activeSource.source.paragraphs.length === 1 && activeSource.source.paragraphs[0]!.text === activeText);
  check("Active capture keeps the transcript intact and needs no close mark", readFileSync(file, "utf8") === transcriptBefore && !existsSync(join(state, "ready-conversations")));
  const callsAfter = readFileSync(join(run, "calls.txt"), "utf8");
  check("A second active capture cannot bypass proposal review", failed(await capture()) && readFileSync(join(run, "calls.txt"), "utf8") === callsAfter);
  check("The active proposal can be accepted", !(await post("addition-accept", { dir: active.result.dir })).error);
  // A capture that runs has a folder with no trace.json yet. The viewer reads the preview every 2 s during a capture.
  const writing = join(active.result.dir, "..", "capture-9999-12-31T00-00-00");
  mkdirSync(writing);
  const during = await preview();
  check("A capture folder with no trace.json yet does not break the preview", !during.error && !!during.source);
  renameSync(writing, join(run, "writing-capture-proof"));
  check("Processed active messages cannot be captured twice", failed(await capture()) && readFileSync(join(run, "calls.txt"), "utf8") === callsAfter);
  const closed = await post("close");
  check("Close refuses a conversation: it is never open, so it needs no close", !!closed.error && (await rows())[0].state === "done");
  events.push(event("later", "One more change.", new Date().toISOString())); save();
  view = await preview();
  check("Later activity stays pending without repeating captured messages", (await rows())[0].state === "done" && (await rows())[0].status === "new" && view.source.paragraphs.length === 1 && view.source.paragraphs[0].text === "One more change.");
  const original = events[0]!.message.content;
  events[0]!.message.content = "Changed old message"; save();
  check("A changed captured message blocks capture", (await rows())[0].status === "failed" && failed(await capture()));
  events[0]!.message.content = original; save();
  check("Restoring the message restores the row", (await rows())[0].status === "new");
  check("The old capture file is unchanged", json(join(legacy.dir, "trace.json")).adapter === "claude-code/2");
  // A prior discard hides its own range only.
  await writeInputs(name, [{ ...input!, discarded: [`${basenameForMark(file)}#20261020T100000Z`] }]);
  check("Old discard choices do not hide later messages", (await preview()).source.paragraphs.some((part: any) => part.text === "One more change."));
  const markedFile = join(input!.location, "marked.jsonl");
  writeFileSync(markedFile, JSON.stringify({ ...event("marked", "Old discarded work.", "2026-10-20T08:00:00Z"), sessionId: "marked" }) + "\n");
  await writeInputs(name, [{ ...input!, discarded: ["marked.jsonl#20261020T080000Z"] }]);
  check("A fully discarded old conversation stays in Discarded", (await rows()).find((row: any) => row.path === markedFile)?.status === "discarded");
  check("Restore removes old cut discard marks", !(await post("discard", { path: markedFile, discarded: false })).error && (await rows()).find((row: any) => row.path === markedFile)?.status === "new");
  await writeInputs(name, [{ ...input!, deleted: ["marked.jsonl#20261020T080000Z"] }]);
  check("A fully deleted old conversation stays hidden", !(await rows()).some((row: any) => row.path === markedFile));
  writeFileSync(join(state, "guided-queue.json"), JSON.stringify({ id: "old-path", state: "running", guided: { schema: 1, instance: name, revision: 0, cursor: 0, phase: "ready", paused: false },
    queue: [{ input: input!.id, path: cut.path, state: "waiting" }] }));
  const reserved = await post("close");
  check("An old queued cut reserves the full conversation row", reserved.error?.includes("reserved"));
} catch (error) { failure = String(error); process.exitCode = 1; }
finally {
  server.closeAllConnections(); server.close();
  const artifact = ["# Session continuation proof", "", "Run: `npm run e2e:session-continuation`.", "", "Fixed answers. No browser. No live model calls.", "", ...checks.map(text => `- PASS: ${text}.`), ...(failure ? ["", `FAIL: ${failure}`] : []), "", `Run files: ${relative(process.cwd(), run)}`, ""].join("\n");
  writeFileSync("tests/e2e/artifacts/session-continuation.md", artifact);
  console.log(artifact);
}
function basenameForMark(path: string) { return path.split("/").at(-1)!; }
