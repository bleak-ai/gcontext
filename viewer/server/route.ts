import { failureText, sessionRowKey } from "./contract.js";
import { GuidedQueues, QueueConflict } from "./guided-queue.js";
import { AutomaticCaptures } from "./automatic.js";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { liveRun, openHealthDashboard, setAuto, startOnce } from "../../src/local/health-tool.js";
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BUILD, importSource, nodeArgs } from "../../src/built.js";
import { readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { USER_STOP } from "../../src/gateway/extraction/trace.js";
import type { CaptureControl, CaptureReply, CaptureStop, HealthRun, Job, MapJobItem, RowItem } from "./contract.js";
import { stopDeadBuilds } from "./fact-index.js";
import { HomeEvents, type Stamp } from "./events.js";
import { benchActions, benchBusy, benchFailure, dashboardBench } from "./dashboard-bench.js";
import { HealthRequest, rootOf } from "./health.js";
import { TRACE_PREFIX, traceRoute } from "./trace.js";
import { z } from "zod";
import { dataDirectory } from "../../src/gateway/state/paths.js";

const actions = new Set(["index-retry", "review-context", "review-prompt", "review-explain", "review-propose", "review-save", "review-retry", "review-compare", "catalog", "handbook-texts", "gcontext-texts", "discard", "close", "records", "preview", "edit", "capture", "queue", "resolve-editor", "map", "maps", "delete", "stop", "capture-job", "addition-accept", "addition-reject", "handbook-files", "handbook-file", "addition-review", "queue-current", "queue-control", "queue-decide", "review-marks", "accept-preview"]);
for (const action of ["capture-inspection", "preanalyse-record", "viewer-settings", "rules-view", "rules-examples", "rules-save", "connection", "connection-check", "clients", "handbook-create"]) actions.add(action);

// The rows of a queue or a preanalysis request: items, each with its input, or the short form of one input with paths
// (plans/sessions-any-rows.md, D6). null: the request names no row, a bad row, or a row twice.
function requestRows(request: { instance?: unknown; input?: unknown; paths?: unknown; items?: unknown }): { instance: string; items: RowItem[] } | null {
  if (typeof request.instance !== "string") return null;
  const items: unknown[] | null = request.items !== undefined
    ? (request.input === undefined && request.paths === undefined && Array.isArray(request.items) ? request.items : null)
    : typeof request.input === "string" && Array.isArray(request.paths) ? request.paths.map((path) => ({ input: request.input, path })) : null;
  if (!items || !items.length || items.length > 500) return null;
  const good = (item: unknown): item is RowItem => !!item && typeof item === "object" && typeof (item as RowItem).input === "string" && !!(item as RowItem).input
    && typeof (item as RowItem).path === "string" && !!(item as RowItem).path;
  if (!items.every(good) || new Set(items.map((item) => sessionRowKey(item.input, item.path))).size !== items.length) return null;
  return { instance: request.instance, items };
}
// The actions that run in the server process, with the action code loaded once. Each one only reads files, makes no
// model call, and ends fast: a worker process costs 0.5 to 0.7 s of start and module load on a small server. The row
// cache of records and maps writes only its own files under <state folder>/cache/. The decision for each action:
//   in process: catalog, records, maps, viewer-settings, handbook-texts, gcontext-texts, handbook-files, handbook-file,
//     connection and clients (the Connection tab and the cards of New handbook, viewer/server/connection.ts; in
//     process, connection sees the counts of the log that wait in memory), connection-check (the server side of the
//     Test of an agent: reads, and makes the folder of the sends when it is missing),
//     rules-view, rules-examples, capture-inspection, review-context, review-compare, review-prompt (the prompt text,
//     no call), addition-review, preview (reads the record and the saved edit, no write), preanalyse-record (reads the
//     saved preanalysis, no call), readable (the check before a queue or a preanalysis job), capture-outcome (the
//     guided queue reads the outcome of a capture), accept-preview (the result of the marks for the Accept panel),
//     review-marks (a read, or a save of the small review/marks.json of one capture: a small write, with the lock of
//     the decision on that proposal). queue-current reads the queue in the route, and its preview and capture-outcome
//     run here.
//   worker: capture, queue-index-retry, index-retry, map, review-explain, review-propose, review-save, review-retry
//     (model calls); edit, discard, close, delete, addition-accept, addition-reject, rules-save, handbook-create (writes); resolve-editor
//     (reads every record of the handbook, so it can run long). queue, queue-control, and queue-decide start their
//     captures and decisions as worker actions. stop and capture-job run in the route with no action code.
// A long action blocks no other request in a worker. An action of the server process that throws answers an error.
const IN_PROCESS = new Set(["catalog", "records", "maps", "viewer-settings", "handbook-texts", "gcontext-texts", "handbook-files", "handbook-file", "connection", "connection-check", "clients",
  "rules-view", "rules-examples", "capture-inspection", "review-context", "review-compare", "review-prompt", "addition-review", "preview",
  "preanalyse-record", "readable", "capture-outcome", "review-marks", "accept-preview"]);
// handbook-start: the Start box of the Agents tab (start.ts): the prompt and the checks of a handbook of Start a
// handbook. It reads files only and ends fast, so it runs in the server process; the page asks it every 2 seconds.
actions.add("handbook-start");
IN_PROCESS.add("handbook-start");
// agent-add: Add an agent with a name on the Connection tab (agent-add.ts). A write of one agent file, in a worker.
actions.add("agent-add");
// agent-automatic: the switch Automatic capture on the card of an agent. A write of one agent file, in a worker. It is a
// small write: it waits for no capture (see the gate of each handbook in workspaceRoute).
actions.add("agent-automatic");
// agent-copy: the switch Handbook copy on the card of an agent, the same way as agent-automatic.
actions.add("agent-copy");
// agent-change-files: the switch Change files on the card of an agent, the same way as agent-automatic.
actions.add("agent-change-files");
// agent-flow: the switches Read and Write on the card of an agent, the same way as agent-automatic.
actions.add("agent-flow");
// request-create: Ask on the Handbook tab (request.ts). A write of one new request file in the text folder, in a worker.
// It is a small write: it waits for no capture.
actions.add("request-create");
// The displays of the Handbook page (displays.ts): displays (a
// read), display-save and display-remove (a write of one small file under <state folder>/displays/). In process: each
// ends fast and makes no model call. The two writes take no lock and do not wait for a capture or another write, as a
// preanalysis writes only under maps/: no capture, accept, or rules save reads or writes displays/, and the handbook
// does not change.
for (const action of ["displays", "display-save", "display-remove"]) { actions.add(action); IN_PROCESS.add(action); }
// The folder visuals of the Branches display (visuals.ts):
// folder-visuals (a read) and folder-visual-generate (one Jev call of about 200 ms, then a write of one small file
// under the state folder). In process, so the generates of one handbook run one after the other (visuals.ts). They take
// no gate: no capture, accept, or rules save reads or writes folder-visuals.json, and the handbook does not change.
for (const action of ["folder-visuals", "folder-visual-generate"]) { actions.add(action); IN_PROCESS.add(action); }
// The fact index (fact-index.ts): index-state reads files, in
// process. index-cost is the dry run: no model call, but it stages a copy of the handbook into a build folder, so it
// runs in a worker. index-build makes the model calls of the build: a job in the background, as a capture, so a build
// and a capture of this server never run at the same time; the lock of the handbook keeps out the other processes.
for (const action of ["index-state", "index-cost", "index-build"]) actions.add(action);
IN_PROCESS.add("index-state");
// Direct changes (src/gateway/edit/changes.ts): direct-changes and
// direct-change-texts read files, in process. direct-change-undo writes the handbook files of one change, in a worker,
// so it waits for a capture or another write of the same handbook.
for (const action of ["direct-changes", "direct-change-texts", "direct-change-undo"]) actions.add(action);
for (const action of ["direct-changes", "direct-change-texts"]) IN_PROCESS.add(action);
// row-title: the title of one session row, for the message of an action that waits for its capture. A read, in process.
actions.add("row-title"); IN_PROCESS.add("row-title");
// handbook-changes: the Changes list of the Handbook tab (handbook-changes.ts). A read, in process.
actions.add("handbook-changes"); IN_PROCESS.add("handbook-changes");
// The first screen of a handbook of the local version (home.ts): home, home-file, and home-stamp read files, in process.
// home-undo runs gcontext undo in a worker. It takes the lock of the handbook with no wait, as the command does, and it
// refuses while a capture runs, so it takes no gate. gcontext serve has none of them.
// home-marks and home-about are the reads of the Files page (home.ts, files-about.ts).
const HOME = new Set(["home", "home-change", "home-file", "home-stamp", "home-undo", "home-marks", "home-about"]);
for (const action of HOME) { actions.add(action); if (action !== "home-undo") IN_PROCESS.add(action); }
// review-problems: the Problems tab of Review (session-problems.ts). It reads the saved checks once, in process. No model
// call and no write. gcontext serve has no projects, so it has none.
actions.add("review-problems"); IN_PROCESS.add("review-problems");
// The Dashboard of a project (health.ts): health and health-projects read the report of context-health, in process.
for (const action of ["health", "health-projects", "health-auto", "health-map", "health-history", "session-view"]) { actions.add(action); IN_PROCESS.add(action); }
// health-root reads where a run of a project goes, in process. health-estimate asks the context-health command what an
// analysis would run, in process: it only waits for the command, and it keeps the answer for a minute. session-read
// starts the page of show-context for one session, in a worker. None makes a model call. health-run, health-job, and
// health-stop are the run itself, which this route keeps (see below).
// gcontext serve has none of the Dashboard actions: it has no sign-in, and they read the projects of the machine.
for (const action of ["health-root", "health-estimate"]) { actions.add(action); IN_PROCESS.add(action); }
// health-check counts the files of a project again with the context-health command, with no model call and no save,
// in a folder of the temp folder (health.ts). In process: it waits for the command, one check of a project at a time.
actions.add("health-check"); IN_PROCESS.add("health-check");
// The project screen (screen.ts): reads and short writes, in process. The long jobs (screen-check, screen-prepare) start
// a child process and answer at once.
const SCREEN = ["screen", "screen-projects", "screen-check", "screen-job", "screen-prepare", "screen-draft", "screen-apply", "screen-dismiss", "screen-problem-apply", "screen-problem-undo", "screen-problem-propose", "screen-problem-rewrite", "screen-auto", "screen-read-older", "screen-file", "screen-questions-run", "screen-question-add", "screen-question-remove", "screen-version-new", "screen-version-diff", "screen-version-map", "screen-version-use",
  // The Tests view (screen-tests.ts). screen-tests-suggest, screen-test-rewrite and screen-test-fix are long jobs as above.
  "screen-tests-suggest", "screen-tests-draft", "screen-tests-keep", "screen-test-retire", "screen-test-restore", "screen-test-quote-check",
  "screen-test-expected-set", "screen-test-expected-undo", "screen-test-accept-file", "screen-test-source", "screen-test-decide", "screen-test-rewrite",
  "screen-test-prompt", "screen-test-fix", "screen-test-work-close"];
for (const action of SCREEN) { actions.add(action); IN_PROCESS.add(action); }
const HEALTH_RUN = new Set(["health-run", "health-job", "health-stop"]);
for (const action of ["health-estimate", "session-read", ...HEALTH_RUN]) actions.add(action);
for (const action of benchActions) actions.add(action);
const BENCH = new Set<string>(benchActions);
function acceptsInspectHost(header: string | undefined) {
  const host = header?.match(/^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::\d+)?$/i)?.[1]?.toLowerCase();
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return true;
  return (process.env.GCONTEXT_HOSTS ?? "").toLowerCase().split(",").some((entry) => {
    const allowed = entry.trim();
    return host === allowed || allowed.startsWith(".") && (host === allowed.slice(1) || host.endsWith(allowed));
  });
}
actions.add("dashboard-open");
const HEALTH = new Set([...SCREEN, "dashboard-open", "health", "health-projects", "health-auto", "health-map", "health-history", "session-view", "health-root", "health-estimate", "health-check", "session-read", ...HEALTH_RUN]);
const otherRun = liveRun;
// The end of a run: its whole process group, so the model calls that it started end too. Else the process alone.
function endGroup(pid: number | undefined) {
  if (!pid || pid <= 1) return;
  try { process.kill(-pid, "SIGTERM"); } catch { try { process.kill(pid, "SIGTERM"); } catch { /* it ended */ } }
}
type Action = (action: string, body: unknown) => Promise<unknown>;
// The action code, loaded once for the process with the same TypeScript runner as the worker. The Vite config of the
// viewer does not bundle it, and the package has it as a built file (src/built.ts). A load that fails is tried again at the next action, and that action runs in a worker.
let loaded: Promise<Action> | undefined;
const realData = () => { const data = dataDirectory(); try { return realpathSync(data); } catch { return data; } };
const actionCode = (repoRoot: string): Promise<Action> => loaded ??= importSource<{ workspaceAction: Action }>(pathToFileURL(resolve(repoRoot, "viewer/server/actions.ts")), "actions")
  .then((module) => module.workspaceAction)
  .catch((error: unknown) => { loaded = undefined; throw error; });

// The preanalyses of one job that run at the same time. Each is its own action, so each is its own process.
const MAP_LANES = 4;
// The stop of a capture: none, or "extract". Any other value is refused (D22).
const stopOf = (value: unknown): CaptureStop | undefined | null => value === undefined ? undefined : value === "extract" ? "extract" : null;

// One route for every reader. Workers and the actions of the server process use the root TypeScript runner and the real
// reader list. The actions are in actions.ts; IN_PROCESS above says where each one runs.
// run replaces the worker and the server process for each action. Only a proof passes it, to run the actions of its own
// process. trace: only a proof passes it, to learn where each action ran: "process", "worker", or "run".
export function workspaceRoute(repoRoot: string, options: {
  run?: (action: string, body: unknown, onOutput?: (text: string) => void, control?: CaptureControl) => Promise<unknown>;
  trace?: (action: string, where: "process" | "worker" | "run") => void;
  // automatic: true starts the worker of automatic capture at once. Else the server starts it with startAutomatic.
  // lookEvery: how often it looks for a mark, in milliseconds (LOOK_EVERY of automatic.ts by default).
  automatic?: boolean; lookEvery?: number;
} = {}) {
  const jobs = new Map<string, Job>();
  const owners = new Map<string, string>();
  const reviewJobs = new Map<string, Job>();
  let mapping = false;
  const healthRuns = new Map<string, { child: ReturnType<typeof spawn>; view: HealthRun }>();
  // The gate of each handbook (the viewer review, item 5).
  // One job at a time for each handbook that writes handbook files or starts a capture: a capture (of the page, of the
  // queue, or automatic), a build of the fact index, an Accept, a save of the rules, an Undo of a direct change. A job of
  // one handbook never blocks another handbook. The small writes (a mark, a switch, Ask why, a rule proposal, Discard,
  // Close, Delete, an edit of a source, Reject, Ask) take no gate: each writes its own small file, and the ones that
  // share a file run one after the other (smallWrites below). An action that must wait answers 409 with wait: true and
  // a message that names the job, for example: A capture of "Recurring almost full warning" runs. Accept waits for it.
  // The page sends it again until the gate is free (viewer/src/workspace.tsx), so it runs by itself when the job ends.
  // owner: who took the hold, so only that owner frees it. title: the session of a capture, once it is read.
  type Hold = { kind: "capture" | "build" | "accept" | "rules" | "undo"; owner: "page" | "queue" | "automatic"; title?: string };
  const holds = new Map<string, Hold>();
  // The last time an action of a person waited for the gate of a handbook. The automatic worker leaves that handbook
  // alone for WAITED_MS, so the waiting action gets the gate when the job ends.
  const waited = new Map<string, number>();
  const WAITED_MS = 5000;
  const holdWords = (hold: Hold) => hold.kind === "capture" ? (hold.title ? `A capture of "${hold.title}" runs.` : "A capture runs.")
    : hold.kind === "build" ? "A build of the fact index runs." : hold.kind === "accept" ? "An Accept runs."
    : hold.kind === "rules" ? "A save of the rules runs." : "An Undo of a direct change runs.";
  // The word of the action that waits, in the message.
  const WAITER: Record<string, string> = {
    capture: "Capture", "review-save": "The save of the rule", "review-retry": "Retry capture", "index-retry": "Retry capture", "index-build": "The build",
    "addition-accept": "Accept", "rules-save": "The save of the rules", "direct-change-undo": "Undo", queue: "The capture queue", "queue-decide": "Accept", "queue-control": "The next capture",
  };
  const waitMessage = (instance: string, waiter: string) => `${holdWords(holds.get(instance)!)} ${WAITER[waiter] ?? "This action"} waits for it.`;
  // Take the gate of a handbook, or throw the wait message. The error has wait: true.
  const take = (instance: string, hold: Hold, waiter: string): Hold => {
    if (holds.has(instance)) {
      waited.set(instance, Date.now());
      throw new QueueConflict(waitMessage(instance, waiter), undefined, true);
    }
    holds.set(instance, hold);
    return hold;
  };
  const release = (instance: string, hold: Hold) => { if (holds.get(instance) === hold) holds.delete(instance); };
  const releaseOwner = (instance: string, owner: Hold["owner"]) => { if (holds.get(instance)?.owner === owner) holds.delete(instance); };
  // The small writes of one handbook that share a file run one after the other: discard and delete (capture-inputs.json),
  // the switches (the agent files), marks, edits, and Reject. Each ends in milliseconds.
  const smallWrites = new Map<string, Promise<unknown>>();
  const serially = <T>(instance: string, run: () => Promise<T>): Promise<T> => {
    const result = (smallWrites.get(instance) ?? Promise.resolve()).then(run);
    smallWrites.set(instance, result.catch(() => {}));
    return result;
  };
  // The row of each single capture that runs, by job ID. A delete refuses it (plans/sessions-any-rows.md, D27).
  const singles = new Map<string, { instance: string; key: string }>();
  // The capture that runs now in each handbook, of a single capture, of a queue, or automatic: its job and its stop (D37).
  const currents = new Map<string, { job: Job; controller: AbortController }>();
  const endCapture = (instance: string, job: Job) => { if (currents.get(instance)?.job === job) currents.delete(instance); };
  // The control of the next capture of a job. The capture reports through onStorage the point after which it does not
  // stop (the proposal is being made): from then on the job says storing, and Stop is off (D38). row: the session, for
  // the title in the message of an action that waits.
  const captureControl = (job: Job, instance: string, row?: { input: string; path: string }): CaptureControl => {
    const controller = new AbortController();
    currents.set(instance, { job, controller });
    job.storing = false;
    const hold = holds.get(instance);
    if (hold?.kind === "capture" && row) {
      void execute("row-title", { instance, input: row.input, path: row.path }).then((value) => {
        const title = (value as { title?: unknown } | null)?.title;
        if (typeof title === "string" && title) hold.title = title.length > 80 ? `${title.slice(0, 79)}…` : title;
      }, () => { /* The message names no title. */ });
    }
    return { signal: controller.signal, onStorage: () => { job.storing = true; } };
  };
  const rowKey = sessionRowKey;
  // The rows in a capture or a preanalysis job that has not ended: the queue and preanalysis items that wait or run,
  // and the single captures.
  const busyRows = (instance: string) => {
    const busy = new Set([...singles.values()].filter((row) => row.instance === instance).map((row) => row.key));
    for (const job of jobs.values()) {
      if (job.state !== "running" || (job.guided?.instance ?? owners.get(job.id)) !== instance) continue;
      for (const item of [...(job.queue ?? []), ...(job.maps ?? [])]) if (item.state === "waiting" || item.state === "running") busy.add(rowKey(item.input, item.path));
    }
    return busy;
  };
  // onOutput gets the stderr of the worker as it comes.
  // control: a capture worker gets a channel. The stop goes to the process as { stop: true }, and the process reports
  // the point after which it does not stop as { storage: true } (command.ts).
  const worker = (action: string, body: unknown, onOutput?: (text: string) => void, control?: CaptureControl): Promise<unknown> => new Promise((done) => {
    const child = spawn(process.execPath, [...nodeArgs(pathToFileURL(resolve(repoRoot, "viewer/server/command.ts")), "command"), action], {
      cwd: repoRoot, env: process.env, stdio: control ? ["pipe", "pipe", "pipe", "ipc"] : ["pipe", "pipe", "pipe"],
    }) as ChildProcessWithoutNullStreams;
    if (control) {
      const stop = () => { if (child.connected) child.send({ stop: true }, () => { /* A closed channel: the capture ended. */ }); };
      child.on("message", (message: { storage?: unknown } | null) => {
        if (message?.storage === true) void control.onStorage();
      });
      if (control.signal.aborted) stop(); else control.signal.addEventListener("abort", stop, { once: true });
    }
    let out = "";
    let err = "";
    child.stdout.on("data", (part) => { out += part; });
    child.stderr.on("data", (part) => { err += part; onOutput?.(String(part)); });
    child.stdin.on("error", () => { /* The child error or close event supplies the result. */ });
    child.on("error", (error) => done({ error: error.message }));
    child.on("close", () => {
      try { done(JSON.parse(out)); }
      catch { done({ error: err.trim() || "The workspace action returned no result." }); }
    });
    child.stdin.end(JSON.stringify(body));
  });
  const failure = (error: unknown) => ({ error: failureText(error) });
  // An action of the server process. Its error is its answer, as the worker answers it: it never stops the server.
  const inProcess = async (action: string, body: unknown): Promise<unknown> => {
    let code: Action;
    try { code = await actionCode(repoRoot); }
    catch { options.trace?.(action, "worker"); return worker(action, body); }
    options.trace?.(action, "process");
    // The answer goes through JSON, as the answer of a worker does: a field with no value is not in it.
    try { return JSON.parse(JSON.stringify(await code(action, body) ?? null)); } catch (error) { return failure(error); }
  };
  const execute = (action: string, body: unknown, onOutput?: (text: string) => void, control?: CaptureControl): Promise<unknown> => {
    if (options.run) { options.trace?.(action, "run"); return options.run(action, body, onOutput, control).catch(failure); }
    if (IN_PROCESS.has(action) && !control) return inProcess(action, body);
    options.trace?.(action, "worker");
    return worker(action, body, onOutput, control);
  };
  // The queue takes the gate of its handbook for each capture and each Accept.
  const guided = new GuidedQueues(execute, {
    take: (instance, waiter, kind) => { take(instance, { kind, owner: "queue" }, waiter); },
    release: (instance) => { releaseOwner(instance, "queue"); const running = currents.get(instance); if (running?.job.guided) currents.delete(instance); },
    control: captureControl,
  });
  // The worker of automatic capture (automatic.ts): the ready
  // marks of every handbook, one capture at a time, through the same gate as the captures and the writes of the page.
  // It runs on gcontext serve, where the agents send (the preview server of vite.config.ts starts it, not the build),
  // or when a proof asks for it.
  // The automatic worker takes the gate of the handbook of each mark. A handbook whose gate is held, or where an action
  // of a person waits, is left for later; the marks of other handbooks still run.
  const automatic = new AutomaticCaptures(execute, {
    free: (instance) => !holds.has(instance) && Date.now() - (waited.get(instance) ?? 0) > WAITED_MS,
    take: (instance) => { take(instance, { kind: "capture", owner: "automatic" }, "capture"); },
    release: (instance) => { releaseOwner(instance, "automatic"); const running = currents.get(instance); if (running?.job.id.startsWith("automatic-")) currents.delete(instance); },
    control: captureControl,
    reserved: async (instance) => guided.reserved(await guided.current(instance)),
    rowKey: (input, path) => rowKey(input, path),
  });
  if (options.automatic) automatic.start(options.lookEvery);
  // A build of the fact index that says running while its process is gone becomes stopped (open item 15).
  try { stopDeadBuilds(); } catch { /* index-state does it again at each read. */ }
  // The preanalysis job preanalyses up to MAP_LANES records at a time, each with one map action: one model call, with
  // no correction call and no retry (Preanalyse). Each lane takes the next waiting record, in
  // the order of the request. A failed preanalysis does not stop the job, and it is not tried again. The job ends when
  // every record has ended.
  const runMaps = async (job: Job, items: MapJobItem[], instance: string) => {
    let next = 0;
    const lane = async () => {
      while (next < items.length) {
        const item = items[next++]!;
        item.state = "running";
        item.started = new Date().toISOString();
        try {
          const result = await execute("map", { instance, input: item.input, path: item.path, confirmed: true }) as { error?: string };
          if (result.error) item.error = result.error;
          item.state = result.error ? "failed" : "done";
        } catch (error) {
          item.error = error instanceof Error ? error.message : String(error);
          item.state = "failed";
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(MAP_LANES, items.length) }, lane));
    job.state = items.every((item) => item.state === "done") ? "done" : "failed";
  };
  const events = new HomeEvents((instance, sync) => execute("home-stamp", { instance, ...(sync && { sync }) }) as ReturnType<Stamp>);
  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const send = (status: number, value: unknown) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      // An action that returns nothing answers null, never an empty body.
      res.end(JSON.stringify(value ?? null));
    };
    const url = new URL(req.url ?? "/", "http://localhost");
    // A page of this server only. Behind tailscale serve the page has the https address of the same host name.
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) return send(403, { error: "Open gcontext on this local server before using this action." });
    // The recorded model calls of a project (trace.ts): local viewer only, GET only, from this machine.
    if (url.pathname.startsWith(TRACE_PREFIX)) {
      if (process.env.GCONTEXT_SERVE === "1") return send(404, { error: "Unknown workspace action." });
      if (!acceptsInspectHost(req.headers.host)) return send(403, { error: "Open gcontext on this machine to see what the agent did." });
      if (req.method !== "GET") return send(405, { error: "GET only." });
      return traceRoute(req, res, send);
    }
    if (url.pathname.startsWith("/workspace/jobs/")) {
      if (req.method !== "GET") return send(405, { error: "GET only." });
      let job = jobs.get(url.pathname.slice("/workspace/jobs/".length));
      if (job?.guided) job = await guided.current(job.guided.instance) ?? undefined;
      return job ? send(200, job) : send(404, { error: "This capture job is no longer on this server. Refresh the handbook to find its capture." });
    }
    const action = url.pathname.slice("/workspace/".length);
    const served = process.env.GCONTEXT_SERVE === "1";
    // The viewer of this machine: who answers on this port (src/cli/open.ts asks it), and the events of the first screen.
    if (!served && req.method === "GET" && action === "alive") return send(200, { viewer: "gcontext", pid: process.pid, data: realData(), version: BUILD ?? "checkout", background: process.env.GCONTEXT_VIEWER === "background" });
    if (!served && req.method === "GET" && action === "events") {
      const refusal = await events.open(url.searchParams.get("instance") ?? "", res);
      return refusal === undefined ? undefined : send(404, { error: refusal });
    }
    if (!actions.has(action) || served && (HOME.has(action) || HEALTH.has(action) || BENCH.has(action) || action === "review-problems")) return send(404, { error: "Unknown workspace action." });
    // The workspace middleware can run before Vite checks Host.
    if (action === "health-bench-inspect-requests" && !acceptsInspectHost(req.headers.host)) {
      return send(403, { error: "Open the Dashboard on this machine to inspect model requests." });
    }
    if (req.method !== "POST") return send(405, { error: "POST only." });
    if (!req.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "Send JSON." });
    let body: unknown;
    try {
      let text = "";
      for await (const part of req) {
        text += part;
        if (text.length > 1_200_000) return send(413, { error: "The request is too large." });
      }
      body = JSON.parse(text || "{}");
    } catch { return send(400, { error: "The request is not valid JSON." }); }
    const localAddress = req.headers.origin ?? `http://${req.headers.host}`;
    const localParent = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? "") && URL.canParse(localAddress)
      ? new URL(localAddress).origin : null;
    if (action === "dashboard-open") {
      if (!localParent) {
        return send(403, { error: "Open gcontext on this machine to use the Dashboard." });
      }
      const target = HealthRequest.extend({ content: z.boolean().optional() }).strict().safeParse(body);
      if (!target.success || Number(!!target.data.instance) + Number(!!target.data.project) !== 1) {
        return send(400, { error: "Choose one project." });
      }
      let destination: ReturnType<typeof rootOf>;
      try { destination = rootOf(target.data); }
      catch { return send(404, { error: "This project is not registered on this machine." }); }
      try {
        const url = await openHealthDashboard(destination.root, target.data.content ? localParent : undefined);
        const back = destination.handbook ? "#/home/" + encodeURIComponent(destination.handbook)
          : "#/project/" + encodeURIComponent(target.data.project!) + "/history";
        return send(200, { url, back });
      }
      catch (error) { return send(503, { error: error instanceof Error ? error.message : "Context Health could not open." }); }
    }
    if (action === "session-read") {
      const input = body as { content?: unknown } | null;
      if (input?.content) {
        if (!localParent) return send(403, { error: "Open gcontext on this machine to view sessions." });
        body = { ...input, workspaceParent: localParent };
      } else if (input && Object.hasOwn(input, "workspaceParent")) return send(400, { error: "Invalid session request." });
    }
    const bench = benchActions.find((name) => name === action);
    if (bench) {
      try {
        return send(bench === "health-bench-start" || bench === "health-bench-generate-start" ? 202 : 200, await dashboardBench(bench, body));
      } catch (error) {
        const failure = benchFailure(error);
        return send(failure.status, { error: failure.message });
      }
    }
    if (action === "queue-current" || action === "queue-control" || action === "queue-decide") {
      try {
        const request = body as { instance?: unknown };
        if (typeof request?.instance !== "string") return send(400, { error: "Name the handbook." });
        const job = action === "queue-current" ? await guided.current(request.instance) : await guided.mutate(request, action === "queue-decide");
        if (job) jobs.set(job.id, job);
        return send(200, job);
      } catch (error) { return send(error instanceof QueueConflict ? 409 : 400, { error: error instanceof Error ? error.message : String(error), ...(error instanceof QueueConflict && { job: error.job, ...(error.wait && { wait: true }) }) }); }
    }
    // Resolve reservations from disk, including after a server restart. A close is wired as a discard.
    if (["capture", "discard", "close", "delete", "edit"].includes(action)) {
      try {
        const request = body as { instance?: unknown; input?: unknown; path?: unknown; paths?: unknown; items?: unknown };
        if (typeof request?.instance === "string") {
          const queue = await guided.current(request.instance);
          const reserved = guided.reserved(queue);
          const rows = requestRows(request) ?? (typeof request.input === "string" && typeof request.path === "string" ? { items: [{ input: request.input, path: request.path }] } : null);
          if (rows?.items.some((row) => reserved.has(rowKey(row.input, row.path)))) return send(409, { error: "A selected session is reserved by the guided queue." });
        }
      } catch (error) { return send(400, { error: String(error) }); }
    }
    if (action === "capture" || action === "review-save" || action === "review-retry" || action === "index-retry") {
      if (!body || typeof body !== "object" || !("confirmed" in body) || body.confirmed !== true) return send(400, { error: "Confirm this capture before it makes model calls." });
      if (stopOf((body as { to?: unknown }).to) === null) return send(400, { error: "A capture stops after the extraction or runs in full." });
      const reviewKey = action === "capture" ? null : JSON.stringify([action, body]);
      if (reviewKey && reviewJobs.has(reviewKey) && ((action !== "review-retry" && action !== "index-retry") || reviewJobs.get(reviewKey)!.state === "running" || reviewJobs.get(reviewKey)!.state === "done")) return send(202, reviewJobs.get(reviewKey));
      const instance = String((body as { instance?: unknown }).instance ?? "");
      let hold: Hold;
      try { hold = take(instance, { kind: "capture", owner: "page" }, action); }
      catch (error) { return send(409, { error: (error as Error).message, wait: true }); }
      const job: Job = { id: randomUUID(), state: "running" };
      jobs.set(job.id, job);
      if (reviewKey) reviewJobs.set(reviewKey, job);
      const row = body as { input?: unknown; path?: unknown };
      singles.set(job.id, { instance, key: rowKey(row.input, row.path) });
      const control = captureControl(job, instance, typeof row.input === "string" && typeof row.path === "string" ? { input: row.input, path: row.path } : undefined);
      void execute(action, body, undefined, control).then((value) => {
        job.result = value as CaptureReply;
        job.state = job.result.error ? "failed" : job.result.stopped ? "stopped" : "done";
      }).catch((error) => {
        job.result = { error: error instanceof Error ? error.message : String(error) };
        job.state = "failed";
      }).finally(() => { release(instance, hold); singles.delete(job.id); job.storing = false; endCapture(instance, job); });
      return send(202, job);
    }
    if (HEALTH_RUN.has(action)) {
      // The run of the context analysis for one project. health-run starts the context-health command: with calls it
      // analyzes the sessions that wait, with model calls, only after a confirmed click. With no calls it reads a
      // project that has no report yet. One run for each project. The run is also a small file beside the reports
      // (.runs/<report folder>.json: the process, the calls, the sessions), so a viewer that starts later finds a run
      // that still goes on and does not start a second one. health-job says how the run stands. health-stop ends it.
      const target = await execute("health-root", body) as { key?: string; root?: string; command?: string; mark?: string; report?: boolean; error?: string };
      if (!target.key || !target.root || !target.command || !target.mark) return send(400, { error: target.error ?? "No report of this project." });
      const mark = target.mark;
      const current = healthRuns.get(target.key);
      const mine = current?.view.state === "running" ? current : undefined;
      const other = mine ? undefined : otherRun(mark, target.root);
      const view: HealthRun = mine?.view ?? (other ? { state: "running", calls: other.calls, ...(other.sessions !== undefined && { sessions: other.sessions }) } : current?.view ?? { state: "none" });
      if (action === "health-job") return send(200, view);
      if (action === "health-stop") {
        if (mine) { mine.view = { ...mine.view, state: "stopped" }; endGroup(mine.child.pid); try { unlinkSync(mark); } catch { /* gone */ } return send(200, mine.view); }
        if (other) { endGroup(other.pid); try { unlinkSync(mark); } catch { /* gone */ } return send(200, { ...view, state: "stopped" }); }
        return send(200, view);
      }
      const request = (body && typeof body === "object" ? body : {}) as { calls?: unknown; confirmed?: unknown; sessions?: unknown };
      const calls = request.calls === true;
      if (calls && request.confirmed !== true) return send(400, { error: "Confirm the analysis before it makes model calls." });
      if (!calls && target.report) return send(400, { error: "This project has a report. Analyze its sessions to update it." });
      if (view.state === "running") return send(409, { error: "An analysis of this project runs. Wait for it to end, or stop it." });
      // The first analysis that the user starts sets the update by itself, by the choice in its question: on only when the
      // request says auto: true, else off. A choice stays. It is saved only after the run started, so a start that fails
      // leaves no choice.
      // Its own process group, so Stop also ends the model calls that it started.
      // The start is one step with the start of a run by the hook (startOnce): a run that began this instant is seen.
      // A write that fails (a full disk, a lock that stays busy) is an answer with the reason, never a request with none.
      const sessions = typeof request.sessions === "number" ? request.sessions : undefined;
      // The file of the run is there before the command starts: an empty file is a run that starts this instant
      // (liveRun), so a Start or a hook in the same instant starts no second one. The process number follows. A start
      // that throws after the spawn (the write of the number, the release of the lock) ends the command, so no paid
      // run goes on that the page calls "could not start".
      let made: ReturnType<typeof spawn> | undefined;
      const begin = async () => {
        return startOnce(mark, () => {
          if (otherRun(mark, target.root!)) return null;
          writeFileSync(mark, "");
          made = spawn(process.execPath, [target.command!, target.root!, calls ? "--yes" : "--no-calls", "--no-open"], { stdio: ["ignore", "ignore", "pipe"], detached: true, env: { ...process.env, GCONTEXT_BACKGROUND: "1" } });
          // A start that fails says so as an event. This listener is there at once, so it never stops the viewer.
          made.on("error", () => { /* the listener below sets the state */ });
          writeFileSync(mark, JSON.stringify({ pid: made.pid, calls, sessions }));
          return made;
        });
      };
      let child: Awaited<ReturnType<typeof begin>>;
      try { child = await begin(); }
      catch (error) {
        if (made) { endGroup(made.pid); try { made.kill(); } catch { /* gone */ } }
        try { if (!readFileSync(mark, "utf8").trim() || (JSON.parse(readFileSync(mark, "utf8")) as { pid?: number } | null)?.pid === made?.pid) unlinkSync(mark); } catch { /* gone, or not a file */ }
        return send(500, { error: `gcontext could not start the analysis: ${(error instanceof Error ? error.message : String(error)).replace(/[.\s]+$/, "")}.` });
      }
      if (!child) return send(409, { error: "An analysis of this project runs. Wait for it to end, or stop it." });
      // The listeners come first: a command that ends while the choice below waits for its lock is still seen.
      const entry: { child: typeof child; view: HealthRun } = { child, view: { state: "running", calls, ...(sessions !== undefined && { sessions }) } };
      healthRuns.set(target.key, entry);
      let errors = "";
      child.stderr?.on("data", (chunk) => { errors = (errors + String(chunk)).slice(-4000); });
      // The file goes only when it is still the file of this run: a newer run of the project may have written it again.
      const end = (next: HealthRun) => {
        try { if ((JSON.parse(readFileSync(mark, "utf8")) as { pid?: number } | null)?.pid === child.pid) unlinkSync(mark); } catch { /* gone */ }
        if (entry.view.state === "running") entry.view = next;
      };
      child.on("error", (error) => end({ ...entry.view, state: "failed", error: error.message }));
      child.on("close", (code) => {
        const line = errors.trim().split("\n").map((text) => text.trim()).filter((text) => text && !/^(Node\.js v|at |\^|node:)/.test(text)).at(-1);
        end(code === 0 ? { ...entry.view, state: "done" } : { ...entry.view, state: "failed", error: line || "The analysis did not finish." });
      });
      // A write of the choice that fails does not stop the run: the choice stays unset, and the next first run asks again.
      if (calls && child.pid !== undefined) { try { await setAuto(target.key!, { on: (body as { auto?: unknown }).auto === true }, true); } catch { /* unset */ } }
      return send(202, entry.view);
    }
    if (action === "index-build") {
      // One confirmed click starts the build: one model call for each group of files. The page follows its progress with
      // index-state (status.json of the build folder) or with the job.
      if (!body || typeof body !== "object" || (body as { confirmed?: unknown }).confirmed !== true) return send(400, { error: "Confirm the build of the fact index before it makes model calls." });
      if (typeof (body as { instance?: unknown }).instance !== "string") return send(400, { error: "Name the handbook." });
      const instance = (body as { instance: string }).instance;
      let hold: Hold;
      try { hold = take(instance, { kind: "build", owner: "page" }, action); }
      catch (error) { return send(409, { error: (error as Error).message, wait: true }); }
      const job: Job = { id: randomUUID(), state: "running" };
      jobs.set(job.id, job);
      owners.set(job.id, instance);
      void execute(action, body).then((value) => {
        const error = value && typeof value === "object" && "error" in value ? String((value as { error: unknown }).error) : undefined;
        job.result = error ? { error } : {};
        job.state = error ? "failed" : "done";
      }).catch((error) => {
        job.result = { error: error instanceof Error ? error.message : String(error) };
        job.state = "failed";
      }).finally(() => { release(instance, hold); });
      return send(202, job);
    }
    if (action === "stop" || action === "capture-job") {
      // Stop makes no model call. It ends the capture of this server that runs on the instance at the next model call
      // boundary (D37). It is refused while the proposal is made (D38). capture-job reads that capture job, so the
      // capture page can show Stop: the job, or null when no capture of this server runs on the instance.
      const instance = body && typeof body === "object" ? (body as { instance?: unknown }).instance : undefined;
      if (typeof instance !== "string" || !instance) return send(400, { error: "Name the handbook." });
      const found = currents.get(instance);
      const running = found && found.job.state === "running" ? found : null;
      if (action === "capture-job") return send(200, running?.job ?? null);
      if (!running) return send(409, { error: "No capture of this page runs on this handbook. A capture of the command stops where it runs." });
      if (running.job.storing) return send(409, { error: "Making the proposal. The capture cannot stop now." });
      running.job.stopping = true;
      running.controller.abort(USER_STOP);
      return send(202, running.job);
    }
    if (action === "edit") {
      // An edit of a source waits for no capture, but a session in a capture that runs is refused: its capture read the
      // source before the edit.
      const request = (body && typeof body === "object" ? body : {}) as { instance?: unknown; input?: unknown; path?: unknown };
      if (typeof request.instance === "string" && busyRows(request.instance).has(rowKey(request.input, request.path))) return send(409, { error: "This session is in a capture that runs. Edit it when the capture ends." });
    }
    if (action === "delete") {
      // Delete asks once in the page and makes no model call. A record in a capture or a preanalysis job is refused
      // whole, before any move or mark (D27). The rows come as items or in the short form of one input.
      const rows = requestRows((body && typeof body === "object" ? body : {}) as { instance?: unknown; input?: unknown; paths?: unknown; items?: unknown });
      if (!rows) return send(400, { error: "Select one or more session records." });
      const busy = busyRows(rows.instance);
      if (rows.items.some((item) => busy.has(rowKey(item.input, item.path)))) return send(409, { error: "A selected session is in a capture or a preanalysis. Wait for it to finish." });
    }
    if (action === "queue") {
      // One confirmation covers every record in the list. The list holds only the records that the user selected.
      // to: "extract" stops each capture of the queue after the extraction (plans/sessions-any-rows.md, D22).
      // A row that does not read, or a session that is still open, refuses the whole request before the job starts
      // (guided.start asks the action readable with capture).
      const request = (body && typeof body === "object" ? body : {}) as { instance?: unknown; input?: unknown; paths?: unknown; items?: unknown; confirmed?: unknown; to?: unknown };
      if (request.confirmed !== true) return send(400, { error: "Confirm these captures before they make model calls." });
      const to = stopOf(request.to);
      if (to === null) return send(400, { error: "A capture stops after the extraction or runs in full." });
      const rows = requestRows(request);
      if (!rows) return send(400, { error: "Select one or more session records." });
      try {
        const job = await guided.start(rows.instance, rows.items, to);
        jobs.set(job.id, job);
        return send(202, job);
      } catch (error) { return send(error instanceof QueueConflict ? 409 : 400, { error: error instanceof Error ? error.message : String(error), ...(error instanceof QueueConflict && { job: error.job, ...(error.wait && { wait: true }) }) }); }
    }

    if (action === "map") {
      // One confirmed click of Preanalyse preanalyses every selected record. Each preanalysis makes one model call, so
      // the click is the yes for each record. One preanalysis job at a time. A preanalysis does not wait for a capture,
      // and a capture does not wait for a preanalysis: it writes only under maps/ of the state folder, and it takes no
      // lock. maps (the listing) makes no call.
      const request = (body && typeof body === "object" ? body : {}) as { instance?: unknown; input?: unknown; paths?: unknown; items?: unknown; confirmed?: unknown };
      if (request.confirmed !== true) return send(400, { error: "Confirm these preanalyses before they make model calls." });
      const rows = requestRows(request);
      if (!rows) return send(400, { error: "Select one or more session records." });
      if (mapping) return send(409, { error: "A preanalysis is in progress. Wait for it to finish." });
      mapping = true;
      // A record that does not read can only be discarded. Preanalyse refuses the whole request before its job starts.
      // A session that is still open reads, so Preanalyse takes it.
      const readable = await execute("readable", rows) as { error?: string };
      if (readable.error) { mapping = false; return send(400, readable); }
      const items: MapJobItem[] = rows.items.map((item) => ({ input: item.input, path: item.path, state: "waiting" }));
      const job: Job = { id: randomUUID(), state: "running", maps: items };
      owners.set(job.id, rows.instance);
      jobs.set(job.id, job);
      void runMaps(job, items, rows.instance).finally(() => { mapping = false; });
      return send(202, job);
    }
    // handbook-create writes only the folders of a new handbook, so it waits for no capture or write. Two Creates of one
    // name at the same moment: one makes the state folder, the other is refused (viewer/server/create.ts).
    // The big writes take the gate of their handbook (see the gate above). A capture of another process holds the lock
    // of the handbook, and the action refuses then (its own lock).
    const instance = body && typeof body === "object" && typeof (body as { instance?: unknown }).instance === "string" ? (body as { instance: string }).instance : null;
    const big = action === "addition-accept" ? "accept" as const : action === "rules-save" ? "rules" as const : action === "direct-change-undo" ? "undo" as const : null;
    // The small writes: each writes its own small file, waits for no capture, and runs after the other small writes of
    // its handbook. A mark checks the Accept of its own proposal (the lock of the decision, actions.ts).
    const marksSave = action === "review-marks" && !!body && typeof body === "object" && (body as { marks?: unknown }).marks !== undefined;
    const small = marksSave || ["request-create", "agent-automatic", "agent-copy", "agent-change-files", "agent-flow", "discard", "close", "delete", "edit", "addition-reject"].includes(action);
    let hold: Hold | null = null;
    if (big && instance) {
      try { hold = take(instance, { kind: big, owner: "page" }, action); }
      catch (error) { return send(409, { error: (error as Error).message, wait: true }); }
    }
    try {
      const result = await (small && instance ? serially(instance, () => execute(action, body)) : execute(action, body));
      // A failure is an answer with an error. A job of the project screen always has the key, with null while it runs.
      const failed = !!result && typeof result === "object" && "error" in result && (result as { error: unknown }).error != null;
      if ((action === "addition-accept" || action === "addition-reject") && result && typeof result === "object" && !failed && instance) await guided.current(instance);
      send(failed ? 400 : 200, result);
    } catch (error) {
      send(500, { error: error instanceof Error ? error.message : String(error) });
    } finally { if (hold && instance) release(instance, hold); }
  };
  // startAutomatic: the preview server of gcontext serve starts the worker of automatic capture. automatic: the worker,
  // for a proof.
  // Streams can stay open while the viewer is idle. Only active jobs keep it busy.
  return Object.assign(handler, { startAutomatic: (every?: number) => automatic.start(every), automatic, events, busy: () => holds.size > 0 || mapping || benchBusy() || [...healthRuns.values()].some((run) => run.view.state === "running") });
}
