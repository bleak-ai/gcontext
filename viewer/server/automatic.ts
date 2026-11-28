// The worker of automatic capture. One worker for the whole
// server: it takes the ready marks of every handbook (src/gateway/ready/marks.ts), the oldest first, one at a time, and
// runs for each the same flow as the viewer: the preview (for its revision), the capture, then the Accept of the
// proposal. The handbook changes with no click. It shares the gate of each handbook with the page (route.ts): a mark
// whose handbook runs a capture or a write waits, and the marks of other handbooks run. A capture of the page waits for
// the automatic capture of its handbook. The worker still runs one capture at a time.
// A capture takes only the messages after the last capture, as a capture of the page does. A mark with no new message,
// of a discarded session, or of an agent whose switch is off now, starts nothing. A refusal (no first fact index, the
// lock of another process, rules that changed, a file that changed after the proposal) does not loop: the mark ends
// with its message, the row of the session shows it, and the next mark of the session tries again.
// The capture folder of an automatic capture gets automatic.json: the reason of its mark and its agent.
// The worker runs only on gcontext serve (route.ts); the model calls of a capture go to the model of settings.json.
import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { readAgent } from "../../src/gateway/agents/presets.js";
import { automaticOf, requeueRunning, settleMark, takeMark, waitingMarks, writeAutomatic, type Mark, type MarkResult } from "../../src/gateway/ready/marks.js";
import { readInputs } from "../../src/readers/inputs.js";
import { recordKey } from "../../src/readers/capture-selection.js";
import type { CaptureControl, CaptureReply, Job, Preview } from "./contract.js";

type Execute = (action: string, body: unknown, output?: (text: string) => void, control?: CaptureControl) => Promise<unknown>;
// The gate of the route for each handbook: free is false while a capture or a write of that handbook runs, or while an
// action of a person waits for it. reserved: the rows of the capture queue of the page that has not ended. control: the
// stop of the capture, so Stop of the page reaches it too.
export type AutomaticGate = {
  free: (instance: string) => boolean; take: (instance: string) => void; release: (instance: string) => void;
  control: (job: Job, instance: string, row?: { input: string; path: string }) => CaptureControl; reserved: (instance: string) => Promise<Set<string>>;
  rowKey: (input: string, path: string) => string;
};
// How often the worker looks for a new mark, in milliseconds. The send of a mark is a file, so a mark that comes while
// the server restarts waits for the next start.
export const LOOK_EVERY = 1000;

const real = (path: string) => { try { return realpathSync(path); } catch { return path; } };
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

export class AutomaticCaptures {
  private busy = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  // The marks that this worker settled, in order, for a proof.
  readonly settled: Array<Mark & { result: MarkResult }> = [];
  constructor(private execute: Execute, private gate: AutomaticGate) {}

  start(every = LOOK_EVERY) {
    if (this.timer) return;
    // A mark that ran when the server stopped waits again: its capture may have ended, and the preview says so.
    requeueRunning();
    this.timer = setInterval(() => void this.tick(), every);
    this.timer.unref?.();
    void this.tick();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = undefined; }

  // One mark: the oldest mark of the oldest handbook whose gate is free. A younger mark of a handbook never runs before
  // an older one of the same handbook. The next one comes at the next tick, or at once after this one.
  async tick(): Promise<void> {
    if (this.busy) return;
    let marks: Mark[];
    try { marks = waitingMarks(); } catch { return; }
    const seen = new Set<string>();
    const mark = marks.find((item) => { const first = !seen.has(item.handbook); seen.add(item.handbook); return first && this.gate.free(item.handbook); });
    if (!mark) return;
    const instance = mark.handbook;
    this.busy = true;
    try { this.gate.take(instance); } catch { this.busy = false; return; }
    let more = false;
    try {
      if (!takeMark(mark)) return;
      let result: Omit<MarkResult, "ended">;
      try { result = await this.run(mark); } catch (error) { result = { state: "failed", error: messageOf(error) }; }
      this.settled.push(settleMark(mark, result));
      more = true;
    } finally {
      this.gate.release(instance);
      this.busy = false;
    }
    if (more) setImmediate(() => void this.tick());
  }

  private async run(mark: Mark): Promise<Omit<MarkResult, "ended">> {
    const instance = mark.handbook;
    let on = false;
    try { on = readAgent(instance, mark.agent)?.automatic === true; } catch { on = false; }
    if (!on) return { state: "nothing", error: `The switch Automatic capture of the agent ${mark.agent} is off.` };
    const file = real(mark.file);
    const input = (await readInputs(instance)).find((item) => real(item.location) === dirname(file));
    if (!input) return { state: "failed", error: "The session is not in a session source of the handbook any more." };
    const path = file;
    // A discarded session stays discarded: no new work from it.
    let key: string | undefined;
    try { key = recordKey(input, path); } catch { key = undefined; }
    if (key && input.discarded?.includes(key)) return { state: "nothing", error: "The session is discarded." };
    if ((await this.gate.reserved(instance)).has(this.gate.rowKey(input.id, path))) {
      return { state: "failed", error: "The session is in the capture queue of the page. The next ready mark tries again." };
    }
    const selection = { instance, input: input.id, path };
    const view = await this.execute("preview", selection) as Preview & { error?: string };
    if (view.error) return { state: "failed", error: view.error };
    // A proposal that waits. The proposal of an automatic capture of an earlier mark is accepted now (the server
    // stopped between the capture and the Accept). A proposal of a person stays for the person.
    if (view.addition?.status === "proposed" && view.previous?.dir) {
      if (automaticOf(view.previous.dir)) return this.accept(instance, view.previous.dir);
      return { state: "failed", error: "This session has a proposal to review. Accept or reject it first." };
    }
    if (view.packageLabel === "captured") return { state: "nothing", error: "No new message since the last capture." };
    const job: Job = { id: `automatic-${mark.id}`, state: "running" };
    const reply = await this.execute("capture", { ...selection, revision: view.revision, confirmed: true }, undefined, this.gate.control(job, instance, { input: input.id, path })) as CaptureReply;
    if (reply.dir) writeAutomatic(reply.dir, mark);
    if (reply.error || reply.stopped || !reply.dir) return { state: "failed", error: reply.error ?? (reply.stopped ? "The capture was stopped." : "The capture gave no capture folder."), ...(reply.dir && { dir: reply.dir }) };
    const outcome = await this.execute("capture-outcome", { instance, dir: reply.dir }) as { status?: string; error?: string; dir?: string };
    const dir = outcome.dir ?? reply.dir;
    if (outcome.status === "proposed") return this.accept(instance, dir);
    if (outcome.status === "no-change") return { state: "captured", dir, status: "no-change" };
    return { state: "failed", dir, error: outcome.error ?? `The capture ended with ${outcome.status ?? "no outcome"}.` };
  }

  // The Accept of a proposal, with no mark of a review: the files of the proposal go to the handbook.
  private async accept(instance: string, dir: string): Promise<Omit<MarkResult, "ended">> {
    const accepted = await this.execute("addition-accept", { instance, dir }) as { status?: string; written?: string[]; error?: string };
    if (accepted.error) return { state: "failed", dir, error: `The proposal is not accepted: ${accepted.error}` };
    return { state: "captured", dir, status: "accepted", written: accepted.written ?? [] };
  }
}
