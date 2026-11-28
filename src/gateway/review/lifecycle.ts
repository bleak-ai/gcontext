import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { adapterByName } from "../../readers/index.js";
import { readRecord } from "../../readers/record.js";
import { selectProvider } from "../../models/provider.js";
import { Source } from "../contracts/source.js";
import { capture } from "../extraction/capture.js";
import { refusal } from "../extraction/evidence.js";
import { USER_STOP } from "../extraction/trace.js";
import { addToHandbook, type CaptureControl, type CaptureReply } from "../capture-flow.js";
import { writeStatus } from "../proposal/addition.js";
import { decisionLock } from "../proposal/marks.js";
import { handbookIndex, readSetup } from "../state/handbook.js";
import { takeLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { writeJson } from "../state/files.js";
import type { ReviewComparison, ReviewProposal, RuleChange } from "../review-contract.js";
import { Base, RequestId, assertOpen, directory, digest, optional, read, targets, validateEdit } from "./evidence.js";
import { queueGuard } from "./requests.js";
import { timedCapture } from "../timings.js";
import { recoverReviewLock } from "./recovery.js";

type Transaction = RuleChange & { fingerprint: string; saved: boolean; pid?: number };
const Save = Base.extend({ proposalId: RequestId, after: z.string().min(1).max(200000), beforeHash: z.string(), proposalHash: z.string(), requestId: RequestId, confirmed: z.literal(true) });
const Retry = Base.extend({ changeId: RequestId, confirmed: z.literal(true) });
const alive = (pid?: number) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
const changeFile = (dir: string) => resolve(dir, "review/change.json");
async function persist(instance: string, dir: string, value: Transaction) {
  // The local marker is authoritative for acceptance. History is only a display copy.
  await writeJson(changeFile(dir), value);
  await writeJson(resolve(existingInstance(instance).root, "rule-changes", `${value.id}.json`), value);
}
export async function savedInput(dir: string) {
  const source = Source.parse(read(resolve(dir, "source.json")));
  const trace = read<{ adapter: string; title?: string }>(resolve(dir, "trace.json"));
  const files = (await readdir(resolve(dir, "session"))).filter((file) => file !== "assets.json");
  if (files.length !== 1) throw new Error("The saved session input is missing or ambiguous. The capture cannot rerun.");
  const input = await readRecord(resolve(dir, "session", files[0]!));
  const original = adapterByName(trace.adapter);
  // The source snapshot is authoritative. It includes any edit used by this capture.
  const adapter = { ...original, toSource: () => source };
  return { source, trace, input, adapter };
}
export async function saveRule(body: unknown, control?: CaptureControl): Promise<CaptureReply> {
  const request = Save.parse(body);
  const dir = directory(request.instance, request.dir);
  const fingerprint = digest(JSON.stringify(request));
  const lock = await takeLock(existingInstance(request.instance).lock, 0);
  // The lock of the decision on this proposal (proposal/marks.ts): a Reject or a mark of the same proposal does not
  // change it while the rule change is saved.
  let decision: Awaited<ReturnType<typeof takeLock>> | undefined;
  let change: Transaction;
  try {
    await mkdir(dirname(decisionLock(dir)), { recursive: true });
    decision = await takeLock(decisionLock(dir), 5000);
    await decision.name("Rule save");
    queueGuard(request.instance, dir);
    const known = optional<Transaction>(changeFile(dir));
    if (known) {
      if (known.id !== request.requestId || known.fingerprint !== fingerprint) throw new Error("This proposal already has a saved rule change. Open its result.");
      return { ...(known.rerun && { dir: known.rerun }), ...(known.status !== "done" && { error: known.error ?? "The rule change is saved. Use Retry capture." }) };
    }
    assertOpen(dir);
    await savedInput(dir); // Refuse before saving when the original input cannot be reproduced.
    const proposal = read<ReviewProposal>(resolve(dir, "review/proposals", `${request.proposalId}.json`));
    if (!proposal.target || proposal.before === undefined || proposal.after === undefined || proposal.beforeHash !== request.beforeHash || proposal.proposalHash !== request.proposalHash
      || digest(JSON.stringify([proposal.target.id, proposal.before, proposal.after])) !== request.proposalHash) throw new Error("The reviewed rule proposal changed. Request a new proposal.");
    const target = targets(request.instance).find((item) => item.id === proposal.target!.id);
    if (!target || digest(target.text) !== request.beforeHash) throw new Error("The rule changed since this comparison. Request a new proposal.");
    validateEdit(target, target.text, request.after);
    change = { id: request.requestId, target: proposal.target, before: target.text, after: request.after, date: new Date().toISOString(), sourceCapture: dir, status: "pending", saved: false, fingerprint };
    // Intent blocks old acceptance before the atomic rule save. A crash can resume this exact approved edit.
    await persist(request.instance, dir, change);
    await atomicRule(target.absolute, request.after);
    change.saved = true;
    await persist(request.instance, dir, change);
  } finally { await decision?.release(); await lock.release(); }
  return rerun(request.instance, dir, change!, control);
}
async function atomicRule(file: string, text: string) {
  const next = `${file}.review-${process.pid}.next`;
  await writeFile(next, text);
  await rename(next, file);
}
export async function retryRule(body: unknown, control?: CaptureControl): Promise<CaptureReply> {
  const request = Retry.parse(body);
  let dir = directory(request.instance, request.dir);
  if (!existsSync(changeFile(dir))) {
    const lineage = optional<{ previous: string }>(resolve(dir, "review/lineage.json"));
    if (lineage) dir = directory(request.instance, lineage.previous);
  }
  const change = read<Transaction>(changeFile(dir));
  if (change.id !== request.changeId) throw new Error("This is not the saved rule change.");
  queueGuard(request.instance, dir);
  await recoverReviewLock(existingInstance(request.instance).lock);
  return rerun(request.instance, dir, change, control);
}
// The rerun after a saved rule (saveRule, retryRule) writes timings.json in its new capture folder, as a capture does
// (timings.ts).
function rerun(instance: string, dir: string, prior: Transaction, control?: CaptureControl): Promise<CaptureReply> {
  return timedCapture("rule rerun", { handbook: instance }, () => rerunSteps(instance, dir, prior, control));
}
async function rerunSteps(instance: string, dir: string, prior: Transaction, control?: CaptureControl): Promise<CaptureReply> {
  const lock = await takeLock(existingInstance(instance).lock, 0);
  let change: Transaction;
  try {
    queueGuard(instance, dir);
    change = read<Transaction>(changeFile(dir));
    if (change.id !== prior.id) throw new Error("The saved rule change changed.");
    if (change.status === "done") return { dir: change.rerun };
    if (change.status === "running" && alive(change.pid)) throw new Error("This capture rerun is already running.");
    if (change.rerun) {
      const status = optional<{status: string}>(resolve(change.rerun, "addition/status.json"));
      if (status && ["proposed", "accepted", "rejected", "no-change"].includes(status.status)) {
        change.status = "done"; change.error = undefined; change.pid = undefined;
        await persist(instance, dir, change);
        return { dir: change.rerun };
      }
    }
    const target = targets(instance).find((item) => item.id === change.target.id);
    if (!target) throw new Error("The saved rule target is no longer available.");
    if (!change.saved) {
      if (target.text === change.before) await atomicRule(target.absolute, change.after);
      else if (target.text !== change.after) throw new Error("The rule changed during the interrupted save. Restore the reviewed rule before retrying.");
      change.saved = true;
    }
    if (readFileSync(target.absolute, "utf8") !== change.after) throw new Error("The saved rule changed. Restore it before retrying this capture.");
    await savedInput(dir);
    change.status = "running"; change.pid = process.pid; change.error = undefined;
    await persist(instance, dir, change);
  } finally { await lock.release(); }
  try {
    const input = await savedInput(dir);
    const setup = readSetup(instance);
    const result = await capture(input.adapter, input.input, instance, {
      llm: selectProvider("extract", setup.model), index: handbookIndex(setup), refuse: refusal(setup), split: 150000,
      ...(input.trace.title && { title: input.trace.title }), ...(control && { signal: control.signal }),
      verify: async () => {
        const current = targets(instance).find((item) => item.id === change.target.id);
        if (current?.text !== change.after) throw new Error("The saved rule changed before the rerun.");
      },
      onTrace: async (next: string) => {
        change.rerun = next;
        if (existsSync(resolve(dir, "preanalyse.json"))) await writeJson(resolve(next, "preanalyse.json"), read(resolve(dir, "preanalyse.json")));
        await writeJson(resolve(next, "review/lineage.json"), { previous: dir, changeId: change.id });
        await persist(instance, dir, change);
        writeStatus(resolve(next, "addition"), { status: "waiting" });
      },
    });
    if (result.stopped?.stoppedAfter === USER_STOP) {
      writeStatus(resolve(result.dir, "addition"), { status: "failed", error: "The user stopped the capture." });
      change.status = "failed"; change.error = "The user stopped the capture. Retry capture when ready.";
      change.pid = undefined; await persist(instance, dir, change);
      return { dir: result.dir, stopped: true };
    }
    await control?.onStorage();
    await addToHandbook(instance, result.dir);
    change.status = "done"; change.pid = undefined;
    await persist(instance, dir, change);
    return { dir: result.dir };
  } catch (error) {
    change!.status = "failed"; change!.pid = undefined; change!.error = error instanceof Error ? error.message : String(error);
    const outcome = change!.rerun && optional<{ status: string }>(resolve(change!.rerun, "addition/status.json"));
    if (outcome && ["proposed", "accepted", "rejected", "no-change"].includes(outcome.status)) {
      change!.status = "done"; change!.error = undefined;
      await persist(instance, dir, change!);
      return { dir: change!.rerun };
    }
    if (change!.rerun) writeStatus(resolve(change!.rerun!, "addition"), { ...optional<any>(resolve(change!.rerun!, "addition/status.json")), status: "failed", error: change!.error });
    await persist(instance, dir, change!);
    return { ...(change!.rerun && { dir: change!.rerun }), error: change!.error };
  }
}
export function compare(instance: string, raw: string): ReviewComparison {
  const dir = directory(instance, raw);
  const lineage = read<{ previous: string }>(resolve(dir, "review/lineage.json"));
  const previous = directory(instance, lineage.previous);
  const files = new Set<string>();
  for (const folder of [dir, previous]) for (const path of optional<{changed: string[]}>(resolve(folder, "addition/status.json"))?.changed ?? []) files.add(path);
  const text = (folder: string, path: string) => {
    if (path.startsWith("/") || path.split(/[\\/]/).includes("..")) throw new Error("The proposal has an unsafe file path.");
    const file = resolve(folder, "addition/after", path);
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  };
  return { previous, files: [...files].map((path) => ({ path, before: text(previous, path), after: text(dir, path) })).filter((file) => file.before !== file.after) };
}
