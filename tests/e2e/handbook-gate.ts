// The proof of the gate of each handbook (the viewer review, item 5)
// and of the lock with a dead process.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. A capture in handbook X blocks a mark, a switch, or a Reject in handbook Y.
//  2. A capture in X blocks a mark on another session of X.
//  3. A mark on the proposal under its own Accept is saved under the Accept, or is lost with no message.
//  4. An Accept during a capture of the same handbook runs at the same time as the capture.
//  5. The message of an action that waits names no job.
//  6. An Accept that waits does not run by itself when the capture ends: the person must click again.
//  7. A lock file whose process is gone blocks the next taker (a capture waits 10 minutes and fails).
//  8. A build whose status.json says running, with its process gone, shows building forever after a server start.
//  9. The proof writes outside its temporary folder, or makes a model call.
//
// The route of the viewer runs in this process with the real actions (the run option of a proof). Only the capture is a
// stand-in: it holds until the proof ends it, so the proof can act while it runs, and it makes no model call. The
// waiting Accept goes through the real client call of the page (viewer/src/workspace.tsx), which sends it again until
// the server runs it.
//
//   npm run e2e:gate   writes tests/e2e/artifacts/handbook-gate.md. Exit 0 only when every check passes.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-gate-")));
const data = join(run, "data"), bin = join(run, "bin"), claudeCalls = join(run, "claude-calls.jsonl"), stubKeys = join(run, "model-calls.txt");
mkdirSync(data, { recursive: true });
mkdirSync(bin, { recursive: true });
// A fake claude command: it records each call. Nothing in this proof may call it.
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
Object.assign(process.env, { GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "replies"), GCONTEXT_STUB_KEYS: stubKeys, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` });

const { diff } = await import("../../src/gateway/proposal/folders.js");
const { fileRecord, hash, save } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata, manifest } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { decisionLock } = await import("../../src/gateway/proposal/marks.js");
const { lockHeld, takeLock } = await import("../../src/gateway/state/lock.js");
const { saveAgent } = await import("../../src/gateway/agents/presets.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
type Ledger = import("../../src/gateway/facts/ledger.js").Ledger;

const lines: string[] = [];
const shown: string[] = [];
const covered = new Set<number>();
let failed = 0;
const check = (ways: number[], title: string, ok: boolean, detail = "") => {
  if (!ok) failed++; else ways.forEach((way) => covered.add(way));
  const text = `${title}${detail ? ` (${detail.replaceAll(run, "<run>")})` : ""}`;
  lines.push(`- ${ok ? "PASS" : "FAIL"}${ways.length ? ` [${ways.join(", ")}]` : ""}: ${text}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${text}`);
};
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const json = (file: string): any => JSON.parse(readFileSync(file, "utf8"));
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const deferred = () => { let open = () => {}; const promise = new Promise<void>((done) => { open = done; }); return { promise, open }; };

// ---------- two handbooks, each with fixed proposals ----------

const NOTES = "# Notes\n\nThe tide server keeps one page for each harbor.\n";
// One handbook: index.md, notes.md, a live fact index, and one capture with a fixed proposal for each session. Each
// proposal adds one line to notes.md.
function handbook(name: string, sessions: string[]) {
  const folder = join(run, "handbooks", name), state = join(data, name);
  write(join(folder, "index.md"), `# ${name}\n\n- [notes.md](notes.md): notes.\n`);
  write(join(folder, "notes.md"), NOTES);
  write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" } }, null, 2) + "\n");
  write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));
  const setup = readSetup(name);
  const live: Ledger = { next: 1, files: { "notes.md": fileRecord(NOTES) }, entries: [], preparation: indexMetadata(folder, included(setup)) };
  save(join(state, "fact-index", "facts.json"), live);
  const captures: Record<string, string> = {};
  for (const session of sessions) {
    const capture = join(state, "traces", session, "capture-2026-11-16T10-00-00-000"), addition = join(capture, "addition");
    const after = `${NOTES}- ${session}: the cache keeps the data for 6 hours.\n`;
    write(join(addition, "before", "index.md"), read(join(folder, "index.md")));
    write(join(addition, "before", "notes.md"), NOTES);
    write(join(addition, "after", "index.md"), read(join(folder, "index.md")));
    write(join(addition, "after", "notes.md"), after);
    save(join(addition, "facts.json"), { next: 1, files: { "notes.md": fileRecord(after) }, entries: [], preparation: indexMetadata(join(addition, "after")) });
    writeFileSync(join(addition, "changes.diff"), diff(addition, false));
    writeFileSync(join(addition, "manifest.json"), JSON.stringify(manifest(join(addition, "before"))));
    writeFileSync(join(addition, "inputs.json"), JSON.stringify({ rules: hash(read(join(state, "rules.md"))), settings: hash(read(join(state, "settings.json"))) }));
    writeFileSync(join(addition, "operations.json"), JSON.stringify({ summary: "", errors: [], pieces: [{ label: "cache", operations: [], summary: "", errors: [] }] }));
    writeFileSync(join(addition, "status.json"), JSON.stringify({ status: "proposed", changed: ["notes.md"], before: { "notes.md": hash(NOTES) }, ledger: hash(read(join(state, "fact-index", "facts.json"))), at: new Date().toISOString() }));
    write(join(capture, "trace.json"), JSON.stringify({ instance: name, id: `${session}/capture-2026-11-16T10-00-00-000`, session, status: "done" }));
    write(join(capture, "source.json"), JSON.stringify({ id: session, paragraphs: [{ index: 0, text: "We keep the cache for 6 hours.", origin: "proof#0" }], excluded: [] }));
    write(join(capture, "units.json"), JSON.stringify({ sourceId: session, discards: [], lines: { keep: [], ban: [] }, pieces: [] }));
    captures[session] = capture;
  }
  return { name, folder, state, captures };
}
const alpha = handbook("alpha", ["a1"]);
// gamma: an Accept changes the snapshot of its handbook, so the Accept of a second proposal needs its own handbook.
const gamma = handbook("gamma", ["g1", "g2"]);
const beta = handbook("beta", ["b1", "b2"]);
saveAgent("beta", { id: "beta-chat", label: "beta chat", client: "connector", does: "both" });

// ---------- the route of the viewer, with a capture that holds ----------

// The capture of alpha holds until the proof opens held; the capture of beta ends at once. The Accept of g1 holds the
// lock of the decision on its proposal, as a running Accept does, until the proof opens accepting.
let held = deferred();
let accepting: ReturnType<typeof deferred> | null = null;
const events: Array<{ at: number; what: string }> = [];
const route = workspaceRoute(repo, { run: async (action, body, onOutput, control) => {
  const request = body as { instance?: string; dir?: string };
  if (action === "capture") {
    events.push({ at: Date.now(), what: `capture of ${request.instance} starts` });
    if (request.instance === "alpha") await held.promise;
    events.push({ at: Date.now(), what: `capture of ${request.instance} ends` });
    return { error: "The proof ended this stand-in capture. No model call." };
  }
  if (action === "addition-accept") {
    events.push({ at: Date.now(), what: `Accept of ${request.dir?.split("/traces/")[1]?.split("/")[0]} starts` });
    if (accepting && request.dir && request.dir === gamma.captures.g1) {
      mkdirSync(dirname(decisionLock(request.dir)), { recursive: true });
      const lock = await takeLock(decisionLock(request.dir), 0);
      await lock.name("Accept");
      await accepting.promise;
      await lock.release();
    }
  }
  const result = await workspaceAction(action, body, onOutput, control);
  if (action === "addition-accept") events.push({ at: Date.now(), what: `Accept of ${request.dir?.split("/traces/")[1]?.split("/")[0]} ends` });
  return result;
} });
const server = httpServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const post = async (action: string, body: object): Promise<{ status: number; body: any; ms: number }> => {
  const start = Date.now();
  const response = await fetch(`${origin}/workspace/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json(), ms: Date.now() - start };
};
// The client call of the page asks /workspace/<action>: the proof gives it the address of its server.
const pageFetch = globalThis.fetch;
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => pageFetch(typeof url === "string" && url.startsWith("/") ? origin + url : url, init)) as typeof fetch;
const at = (capture: string, name: string) => ({ instance: name, dir: capture });
// The page code, loaded as the viewer loads it: the client call (workspace.tsx) and the Fact index panel.
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
type Workspace = <T>(action: string, body: unknown, options?: { onWait?: (message: string | null) => void }) => Promise<T>;
const workspace = (await vite.ssrLoadModule("/src/workspace.tsx")).workspace as Workspace;
const factIndex = await vite.ssrLoadModule("/src/fact-index.tsx");
const statusOf = (capture: string) => json(join(capture, "addition", "status.json")).status as string;

try {
  // A session of alpha to capture: an Ask of the Handbook tab, so its row has a title.
  const asked = await workspaceAction("request-create", { instance: "alpha", text: "Recurring almost full warning on the disk of the server." }) as { input: string; path: string; revision: string };
  const title = (await workspaceAction("row-title", { instance: "alpha", input: asked.input, path: asked.path }) as { title: string }).title;
  const started = await post("capture", { instance: "alpha", input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  check([], "The capture of alpha starts and holds", started.status === 202 && started.body.state === "running", `HTTP ${started.status}`);
  await sleep(300);

  // 1. Handbook beta during the capture of alpha: a mark, a switch, a Reject, and a capture.
  const betaMark = await post("review-marks", { ...at(beta.captures.b1!, "beta"), marks: [] });
  check([1], "A mark in beta saves at once while alpha captures", betaMark.status === 200 && betaMark.body.open === true && existsSync(join(beta.captures.b1!, "review", "marks.json")), `HTTP ${betaMark.status}, ${betaMark.ms} ms`);
  const betaSwitch = await post("agent-change-files", { instance: "beta", agent: "beta-chat", on: true });
  check([1], "A switch in beta saves at once while alpha captures", betaSwitch.status === 200 && json(join(data, "beta", "agents", "beta-chat.json")).changeFiles === true, `HTTP ${betaSwitch.status}, ${betaSwitch.ms} ms`);
  const betaReject = await post("addition-reject", { ...at(beta.captures.b2!, "beta"), reason: "Not now." });
  check([1], "A Reject in beta saves at once while alpha captures", betaReject.status === 200 && statusOf(beta.captures.b2!) === "rejected", `HTTP ${betaReject.status}, ${betaReject.ms} ms`);
  const betaAsk = await workspaceAction("request-create", { instance: "beta", text: "Name the harbors." }) as { input: string; path: string; revision: string };
  const betaCapture = await post("capture", { instance: "beta", input: betaAsk.input, path: betaAsk.path, revision: betaAsk.revision, confirmed: true });
  check([1], "A capture in beta starts while alpha captures", betaCapture.status === 202, `HTTP ${betaCapture.status}`);

  // 2. A mark and the small writes on another session of alpha during its capture.
  const otherMark = await post("review-marks", { ...at(alpha.captures.a1!, "alpha"), marks: [] });
  check([2], "A mark on another session of alpha saves at once during its capture", otherMark.status === 200 && otherMark.body.open === true, `HTTP ${otherMark.status}, ${otherMark.ms} ms`);
  const discard = await post("discard", { instance: "alpha", input: asked.input, path: asked.path, discarded: false });
  check([2], "Discard in alpha waits for no capture", discard.status === 200, `HTTP ${discard.status}, ${discard.ms} ms`);

  // 4 and 5. Accept and a second capture of alpha during its capture wait, and the message names the capture.
  const expected = `A capture of "${title}" runs. Accept waits for it.`;
  const refused = await post("addition-accept", { ...at(alpha.captures.a1!, "alpha"), marks: (await workspaceAction("accept-preview", at(alpha.captures.a1!, "alpha")) as { hash: string }).hash });
  check([4, 5], "An Accept in alpha during its capture waits, and the message names the capture", refused.status === 409 && refused.body.wait === true && refused.body.error === expected && statusOf(alpha.captures.a1!) === "proposed", `HTTP ${refused.status}: ${refused.body.error}`);
  const second = await post("capture", { instance: "alpha", input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  check([4, 5], "A second capture of alpha waits, with the same capture named", second.status === 409 && second.body.wait === true && second.body.error === `A capture of "${title}" runs. Capture waits for it.`, second.body.error);
  shown.push("### The messages of the actions that wait", "", `- ${refused.body.error}`, `- ${second.body.error}`, "");

  // 6. The client call of the page sends the Accept again until the capture ends, with no click.
  const waits: Array<string | null> = [];
  const hash = (await workspaceAction("accept-preview", at(alpha.captures.a1!, "alpha")) as { hash: string }).hash;
  const accepted = workspace<{ status: string; written: string[] }>("addition-accept", { ...at(alpha.captures.a1!, "alpha"), marks: hash }, { onWait: (message: string | null) => waits.push(message) });
  await sleep(2000);
  const stillProposed = statusOf(alpha.captures.a1!) === "proposed";
  const endAt = Date.now();
  held.open();
  const reply = await accepted;
  const acceptStart = events.find((event) => event.what === "Accept of a1 starts")?.at ?? 0;
  const captureEnd = events.find((event) => event.what === "capture of alpha ends")?.at ?? Infinity;
  check([4, 6], "The waiting Accept runs by itself when the capture ends, never during it", stillProposed && reply.status === "accepted" && statusOf(alpha.captures.a1!) === "accepted"
    && acceptStart >= captureEnd && read(join(alpha.folder, "notes.md")).includes("a1: the cache keeps the data for 6 hours."),
    `the capture ended ${captureEnd - endAt} ms after the proof opened it; Accept started ${acceptStart - captureEnd} ms after the capture ended`);
  check([5, 6], "While it waited, the page got the message, and then the end of the wait", waits[0] === expected && waits.at(-1) === null, JSON.stringify(waits));

  // 3. A mark on the proposal under its own Accept is refused with a message; a mark on another proposal saves.
  accepting = deferred();
  const g1Hash = (await workspaceAction("accept-preview", at(gamma.captures.g1!, "gamma")) as { hash: string }).hash;
  const g1Accept = post("addition-accept", { ...at(gamma.captures.g1!, "gamma"), marks: g1Hash });
  for (let n = 0; n < 100 && !existsSync(decisionLock(gamma.captures.g1!)); n++) await sleep(20);
  const underAccept = await post("review-marks", { ...at(gamma.captures.g1!, "gamma"), marks: [] });
  const elsewhere = await post("review-marks", { ...at(gamma.captures.g2!, "gamma"), marks: [] });
  accepting.open();
  const g1Reply = await g1Accept;
  check([3], "A mark on the proposal under Accept waits, then is refused with a clear message, and its marks do not change",
    underAccept.status === 400 && /An Accept of this proposal runs\. The mark is not saved/.test(underAccept.body.error ?? "") && !existsSync(join(gamma.captures.g1!, "review", "marks.json")),
    `${underAccept.ms} ms: ${underAccept.body.error}`);
  check([3], "A mark on another proposal of the same handbook saves during that Accept", elsewhere.status === 200 && elsewhere.body.open === true, `HTTP ${elsewhere.status}, ${elsewhere.ms} ms`);
  check([3], "The Accept ends as accepted", g1Reply.status === 200 && statusOf(gamma.captures.g1!) === "accepted", JSON.stringify(g1Reply.body));
  const late = await post("review-marks", { ...at(gamma.captures.g1!, "gamma"), marks: [] });
  check([3], "A mark after the Accept says the marks are read only", /accepted\. Its marks are read only/.test(late.body.error ?? ""), late.body.error);
  shown.push("### The message of a mark under its own Accept", "", `- ${underAccept.body.error}`, "");

  // 7. A lock file whose process is gone is taken at once.
  const dead = Number(spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" }).stdout);
  const lockFile = join(alpha.state, "lock");
  writeFileSync(lockFile, JSON.stringify({ pid: dead, time: new Date().toISOString(), trace: "a9/capture-2026-11-14T08-00-00-000" }));
  const heldBefore = lockHeld(lockFile);
  const startTake = Date.now();
  const taken = await takeLock(lockFile, 0);
  const took = Date.now() - startTake;
  await taken.release();
  const asideFiles = readdirSync(alpha.state).filter((name) => name.startsWith("lock.") && name.endsWith(".dead"));
  check([7], "A lock whose PID is not alive is free: the next taker takes it at once and moves it aside", !heldBefore && took < 500 && asideFiles.length === 1, `PID ${dead}, taken in ${took} ms, moved to ${asideFiles.join(", ")}`);
  writeFileSync(lockFile, JSON.stringify({ pid: dead, time: new Date().toISOString() }));
  const rulesText = read(join(alpha.state, "rules.md"));
  const rulesSave = await post("rules-save", { instance: "alpha", text: rulesText, base: rulesText });
  check([7], "A viewer action that needs the lock (Save of the rules) passes a dead lock at once", rulesSave.status === 200 && !existsSync(lockFile), `HTTP ${rulesSave.status}, ${rulesSave.ms} ms ${rulesSave.body.error ?? ""}`);
  writeFileSync(lockFile, JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  let liveRefused = "";
  try { await takeLock(lockFile, 0); } catch (error) { liveRefused = error instanceof Error ? error.message : String(error); }
  check([7], "A lock whose PID is alive still blocks", lockHeld(lockFile) && liveRefused.includes("busy"), liveRefused);
  (await import("node:fs")).renameSync(lockFile, `${lockFile}.proof`);

  // 8. A build with status running and no process: stopped after a server start, and the panel says so.
  const buildDir = join(beta.state, "builds", "2026-11-14T10-00-00-000Z");
  const running = { state: "running", started: "2026-11-14T10:00:00.000Z", pid: dead, total: 2, done: 1, failed: 0, groups: [{ files: ["notes.md"], state: "done" }, { files: ["index.md"], state: "running" }] };
  write(join(buildDir, "status.json"), JSON.stringify(running, null, 2));
  const oldBuild = join(alpha.state, "builds", "2026-11-14T11-00-00-000Z");
  const { pid: _pid, ...noPid } = running;
  write(join(oldBuild, "status.json"), JSON.stringify(noPid, null, 2));
  workspaceRoute(repo, { run: async () => ({}) });
  const afterStart = json(join(buildDir, "status.json")), oldAfter = json(join(oldBuild, "status.json"));
  check([8], "On a server start, a build that says running with its process gone becomes stopped", afterStart.state === "stopped" && !!afterStart.ended && afterStart.groups[1].state === "waiting", JSON.stringify({ state: afterStart.state, error: afterStart.error }));
  check([8], "An old status with no PID and no live lock becomes stopped too", oldAfter.state === "stopped", oldAfter.state);
  const state = await post("index-state", { instance: "beta" });
  const phase = factIndex.indexPhase(state.body, null) as string;
  const index = { state: state.body, phase, job: null, error: null, cost: null, costError: null, lastCost: null, start: async () => {}, refresh: () => {} };
  const html = renderToStaticMarkup(h(factIndex.FactIndexBody, { index }));
  const panel = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  check([8], "index-state gives stopped, and the Fact index panel says Stopped with Build again, not building", state.body.build?.status.state === "stopped" && phase === "failed" && panel.includes("Stopped.") && panel.includes("Build again") && !html.includes("data-fact-index-progress"), panel.slice(0, 220));
  shown.push("### The Fact index panel after the server start", "", `> ${panel}`, "");

  // 9. No model call, and every file under the temporary folder.
  check([9], "No model call: no claude -p call and no stub answer", !existsSync(claudeCalls) && !existsSync(stubKeys));
  check([9], "The handbooks and the state folders are under the temporary folder", alpha.folder.startsWith(run) && data.startsWith(run));
} catch (error) {
  check([], "The proof ran to its end", false, error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  held.open(); accepting?.open();
  globalThis.fetch = pageFetch;
  server.close();
  await vite.close();
}

const notCovered = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((way) => !covered.has(way));
const artifact = `# The gate of each handbook, and the lock with a dead process

The proof of the viewer review, item 5, and open item 15. Run: \`npm run e2e:gate\`. Temporary folder: \`<run>\`.
The route of the viewer runs in the proof process with the real actions; the capture is a stand-in that holds, so no
model call runs.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}. Ways it can fail, checked: ${[...covered].sort((a, b) => a - b).join(", ")}.${notCovered.length ? ` Not checked: ${notCovered.join(", ")}.` : ""}

## Checks

${lines.join("\n")}

## What the person sees

${shown.join("\n")}
## The order of the jobs

${events.map((event) => `- ${new Date(event.at).toISOString().slice(11, 23)} ${event.what}`).join("\n")}
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/handbook-gate.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/handbook-gate.md`);
process.exit(failed ? 1 : 0);
