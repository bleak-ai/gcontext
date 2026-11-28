import { sessionRowKey } from "./contract.js";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import { existingInstance } from "../../src/gateway/state/paths.js";
import { lockHeld } from "../../src/gateway/state/lock.js";
import type { CaptureControl, CaptureReply, CaptureStop, Job, Preview, RowItem } from "./contract.js";

type Execute = (action: string, body: unknown, output?: (text: string) => void, control?: CaptureControl) => Promise<unknown>;
type Request = { instance?: unknown; id?: unknown; revision?: unknown; input?: unknown; path?: unknown; dir?: unknown; control?: unknown; choice?: unknown; reason?: unknown; next?: unknown; confirmed?: unknown; marks?: unknown };
// wait: the gate of the handbook is held by another job; the page sends the request again until it is free.
export class QueueConflict extends Error { constructor(message: string, public job?: Job, public wait = false) { super(message); } }
// The gate of the route (route.ts): one job at a time for each handbook. waiter: the word of the action in the message.
type Gate = {
  take: (instance: string, waiter: string, kind: "capture" | "accept") => void; release: (instance: string) => void;
  control: (job: Job, instance: string, row?: { input: string; path: string }) => CaptureControl;
};

// A single disk record is the authority. Reads never launch a worker.
export class GuidedQueues {
  private records = new Map<string, Job>();
  private workers = new Set<string>();
  // The steps of the queue of one handbook run one after the other. The queues of two handbooks do not wait for each other.
  private tails = new Map<string, Promise<unknown>>();
  constructor(private execute: Execute, private gate: Gate) {}
  serial<T>(instance: string, run: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(instance) ?? Promise.resolve()).then(run);
    this.tails.set(instance, result.catch(() => {}));
    return result;
  }
  private file(instance: string) { return resolve(existingInstance(instance).root, "guided-queue.json"); }
  private save(job: Job) {
    const meta = job.guided!;
    meta.revision += 1;
    try {
      const file = this.file(meta.instance);
      writeFileSync(file + ".next", JSON.stringify(job, null, 2) + "\n");
      renameSync(file + ".next", file);
    } catch (error) {
      meta.phase = "blocked";
      meta.error = `Queue save failed: ${String(error)}`;
      throw error;
    }
  }
  private load(instance: string): Job | null {
    if (this.records.has(instance)) return this.records.get(instance)!;
    const file = this.file(instance);
    if (!existsSync(file)) return null;
    const job = JSON.parse(readFileSync(file, "utf8")) as Job;
    const meta = job.guided;
    if (!meta || meta.schema !== 1 || meta.instance !== instance || !Array.isArray(job.queue) || !Number.isInteger(meta.cursor) || meta.cursor < 0 || meta.cursor >= job.queue.length) throw new Error("The saved queue cannot be read safely.");
    this.records.set(instance, job);
    if (meta.phase === "running") {
      meta.phase = "blocked"; meta.interrupted = true;
      meta.error = "The capture was interrupted. Read its saved result before retrying.";
      job.storing = false; job.stopping = false;
      this.save(job);
    }
    return job;
  }
  async current(instance: string): Promise<Job | null> {
    return this.serial(instance, async () => {
      const job = this.load(instance);
      if (job) await this.reconcile(job);
      return job;
    });
  }
  reserved(job: Job | null): Set<string> {
    return new Set(!job?.guided || job.guided.phase === "done" ? [] : job.queue!.filter((item) => !["accepted", "rejected", "no-change", "skipped"].includes(item.outcome ?? "")).map((item) => sessionRowKey(item.input, item.path)));
  }
  private async reconcile(job: Job) {
    const meta = job.guided!, item = job.queue![meta.cursor]!;
    if (this.workers.has(job.id) || meta.phase === "done") return;
    if (meta.interrupted && !item.prepared) return;
    if (meta.interrupted && !item.dir) {
      const view = await this.execute("preview", { instance: meta.instance, input: item.input, path: item.path }) as Preview;
      if (view.previous?.dir && view.previous.dir !== item.previousDir) item.dir = view.previous.dir;
    }
    if (meta.interrupted && lockHeld(existingInstance(meta.instance).lock)) return;
    if (!item.dir) return;
    const result = await this.execute("capture-outcome", { instance: meta.instance, dir: item.dir }) as { status?: string; error?: string; dir?: string };
    if (result.dir && result.dir !== item.dir && result.status && ["proposed", "accepted", "rejected", "no-change"].includes(result.status)) { item.dir = result.dir; this.save(job); }
    if (result.status === "failed" && meta.phase === "review") {
      item.outcome = "failed"; item.state = "failed"; item.error = result.error;
      meta.phase = "blocked"; meta.error = result.error; this.save(job);
    }
    if (result.status && ["proposed", "accepted", "rejected", "no-change"].includes(result.status)) {
      const outcome = result.status as "proposed" | "accepted" | "rejected" | "no-change";
      const phase = meta.paused ? "paused" : outcome === "proposed" ? "review" : "ready";
      if (item.outcome !== outcome || meta.phase !== phase || meta.interrupted) {
        item.outcome = outcome; item.state = "done"; item.error = undefined;
        meta.phase = phase; meta.error = undefined; meta.interrupted = false;
        this.save(job);
      }
    }
  }
  async start(instance: string, items: RowItem[], to?: CaptureStop): Promise<Job> {
    return this.serial(instance, async () => {
      const old = this.load(instance);
      if (old && old.guided!.phase !== "done") throw new QueueConflict("Finish the current queue first.", old);
      this.gate.take(instance, "queue", "capture");
      try {
        // A row that does not read, or a session that is still open, refuses the whole queue before it starts.
        const readable = await this.execute("readable", { instance, items, capture: true }) as { error?: string };
        if (readable.error) throw new Error(readable.error);
        const job: Job = { id: randomUUID(), state: "running", queue: items.map((item) => ({ ...item, name: basename(item.path), state: "waiting", ...(to && { to }) })), guided: { schema: 1, instance, revision: 0, cursor: 0, phase: "ready", paused: false } };
        this.records.set(instance, job); this.save(job);
        this.launch(job);
        return job;
      } catch (error) { this.gate.release(instance); throw error; }
    });
  }
  private launch(job: Job) {
    const meta = job.guided!, item = job.queue![meta.cursor]!;
    const failedDir = item.dir;
    const failedFile = failedDir && resolve(failedDir, "addition/status.json");
    const retryIndexFailure = failedFile && existsSync(failedFile) && JSON.parse(readFileSync(failedFile, "utf8")).phase === "index";
    meta.phase = "running"; meta.error = undefined; meta.interrupted = false;
    item.state = "running"; item.error = undefined; item.outcome = undefined; item.prepared = !!retryIndexFailure; item.dir = retryIndexFailure ? failedDir : undefined; job.stopping = false;
    this.save(job); this.workers.add(job.id);
    void (async () => {
      let result: CaptureReply;
      try {
        if (retryIndexFailure) {
          result = await this.execute("queue-index-retry", { instance: meta.instance, dir: failedDir, confirmed: true }, undefined, this.gate.control(job, meta.instance, item)) as CaptureReply;
        } else {
          const selection = { instance: meta.instance, input: item.input, path: item.path };
          const view = await this.execute("preview", selection) as Preview & { error?: string };
          if (view.error) throw new Error(view.error);
          item.previousDir = view.previous?.dir; item.dir = undefined; item.prepared = true;
          // Persist the binding before the action can create a trace.
          this.save(job);
          result = await this.execute("capture", { ...selection, revision: view.revision, confirmed: true, ...(item.to && { to: item.to }) }, undefined, this.gate.control(job, meta.instance, item)) as CaptureReply;
        }
      } catch (error) { result = { error: String(error) }; }
      await this.serial(meta.instance, async () => {
        item.dir = result.error && retryIndexFailure ? failedDir : result.dir; item.error = result.error;
        item.state = result.error ? "failed" : result.stopped ? "stopped" : "done";
        item.outcome = result.error ? "failed" : result.stopped ? "stopped" : undefined;
        meta.phase = "blocked"; meta.error = result.error ?? (result.stopped ? "Capture stopped. Retry or skip this session." : "The capture outcome is unavailable.");
        job.storing = false;
        this.workers.delete(job.id);
        try { this.save(job); if (!result.error && !result.stopped) await this.reconcile(job); }
        finally { this.gate.release(meta.instance); }
      });
    })().catch((error) => { meta.phase = "blocked"; meta.error = String(error); this.workers.delete(job.id); this.gate.release(meta.instance); });
  }
  async mutate(body: Request, decide = false): Promise<Job> {
    return this.serial(String(body.instance), async () => {
      if (typeof body.instance !== "string") throw new Error("Name the handbook.");
      const job = this.load(body.instance);
      if (!job) throw new QueueConflict("No queue exists for this handbook.");
      await this.reconcile(job);
      const meta = job.guided!, item = job.queue![meta.cursor]!;
      if (body.id !== job.id || body.revision !== meta.revision || body.input !== item.input || body.path !== item.path) throw new QueueConflict("The queue changed. Read its current state.", job);
      if (decide) {
        if (meta.phase === "running" || item.outcome !== "proposed" || body.dir !== item.dir || !["accept", "reject"].includes(String(body.choice))) throw new QueueConflict("Open the current proposal before its decision.", job);
        if (body.reason !== undefined && (typeof body.reason !== "string" || body.reason.trim().length > 500)) throw new Error("The reason must have at most 500 characters.");
        if (body.next === true && body.confirmed !== true) throw new Error("Confirm the next capture.");
        // Accept takes the gate of the handbook; Reject only marks the proposal, so it waits for no capture.
        const accepting = body.choice === "accept";
        if (accepting) this.gate.take(meta.instance, "queue-decide", "accept");
        try {
          const result = await this.execute(body.choice === "accept" ? "addition-accept" : "addition-reject", { instance: meta.instance, dir: item.dir, reason: body.reason, ...(body.choice === "accept" && typeof body.marks === "string" && { marks: body.marks }) }) as { error?: string };
          if (result.error) { meta.error = result.error; this.save(job); return job; }
          item.outcome = body.choice === "accept" ? "accepted" : "rejected";
          meta.phase = meta.paused ? "paused" : "ready"; meta.error = undefined;
          this.save(job);
        } finally { if (accepting) this.gate.release(meta.instance); }
        if (body.next === true && !meta.paused && meta.cursor + 1 < job.queue!.length) {
          try { this.next(job); }
          catch (error) { meta.error = `Decision saved. Next capture did not start: ${String(error)}`; }
        }
        return job;
      }
      switch (body.control) {
        case "pause": meta.paused = true; if (meta.phase !== "running") meta.phase = "paused"; this.save(job); break;
        case "resume": if (meta.phase === "running") throw new QueueConflict("The current capture must finish first.", job); meta.paused = false; meta.phase = item.outcome === "proposed" ? "review" : ["accepted", "rejected", "no-change", "skipped"].includes(item.outcome ?? "") ? "ready" : "blocked"; this.save(job); break;
        case "next":
          if (body.confirmed !== true || meta.paused || meta.phase !== "ready") throw new QueueConflict("Use Next capture from a ready queue.", job);
          this.next(job); break;
        case "retry":
          if (body.confirmed !== true || meta.paused || meta.phase !== "blocked" || item.outcome === "proposed") throw new QueueConflict("This capture cannot retry now.", job);
          if (lockHeld(existingInstance(meta.instance).lock)) throw new QueueConflict("The handbook is locked. Wait for its capture to finish, or resolve its lock.", job);
          this.gate.take(meta.instance, "queue-control", "capture"); try { this.launch(job); } catch (error) { this.gate.release(meta.instance); throw error; } break;
        case "skip":
          if (meta.phase !== "blocked" || lockHeld(existingInstance(meta.instance).lock)) throw new QueueConflict("Resolve the current capture before skipping.", job);
          item.outcome = "skipped"; item.state = "done"; meta.phase = meta.paused ? "paused" : "ready"; meta.error = undefined; this.save(job); break;
        case "finish":
          if (meta.phase === "running" || item.outcome === "proposed" || (meta.interrupted && lockHeld(existingInstance(meta.instance).lock))) throw new QueueConflict("Finish the current capture and review first.", job);
          for (const row of job.queue!) if (!row.outcome) { row.outcome = "skipped"; row.state = "not started"; }
          meta.phase = "done"; job.state = "done"; this.save(job); break;
        default: throw new Error("Unknown queue control.");
      }
      return job;
    });
  }
  private next(job: Job) {
    const meta = job.guided!;
    if (meta.cursor + 1 >= job.queue!.length) throw new QueueConflict("There is no next session. Finish the queue.", job);
    this.gate.take(meta.instance, "queue-control", "capture");
    try { meta.cursor += 1; this.launch(job); } catch (error) { this.gate.release(meta.instance); throw error; }
  }
}
