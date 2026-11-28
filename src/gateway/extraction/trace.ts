import { copyFile, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { withModelRecords } from "../../models/records.js";
import type { ModelProvider } from "../contracts/connection.js";
import type { CallRecord, Stage, StageName, Trace } from "../contracts/trace.js";
import { writeJson } from "../state/files.js";
import type { InstancePaths } from "../state/paths.js";
import { sessionKey } from "../state/paths.js";
import { included, readSetup } from "../state/handbook.js";

// The trace of a capture: traces/<session>/capture-<time>/. The call files come from the provider wrapper that each
// step gets.

export type { CallRecord } from "../contracts/trace.js";

// Gives each step its own provider, so each call record knows its step. The records are numbered across the whole capture.
export type Traced = { step: (name: string) => ModelProvider; records: CallRecord[] };

// The signal that a capture stops before its next call: the stop of the user. The provider wrapper throws it before the
// call, so the call does not happen and has no call file. capture.ts catches it and closes the stage as stopped.
export class CaptureStopped extends Error {
  constructor(readonly stoppedAfter: string, readonly next: string) {
    super(stoppedAfter === USER_STOP ? `The user stopped the capture before ${next}.` : `The capture stopped after ${stoppedAfter}, before the call of ${next}.`);
    this.name = "CaptureStopped";
  }
}

// The stop of the user: the caller aborts the signal of the capture (CaptureControl) with this reason. The provider
// wrapper checks it before each call, so the capture ends at the next call boundary. trace.json gets stoppedAfter "user".
// An abort with any other reason stays a failure.
export const USER_STOP = "user";
export const stoppedByUser = (signal?: AbortSignal) => !!signal?.aborted && signal.reason === USER_STOP;

// llm is null for a source-only capture: it has no model provider, and a call through it throws before it starts.
// signal: the stop of the user. A signal aborted with USER_STOP refuses the next call before it starts.
export function traced(llm: ModelProvider | null, dir: string | null, signal?: AbortSignal): Traced {
  const records: CallRecord[] = [];
  const step = (name: string): ModelProvider => ({
    health: async () => llm?.health() ?? null,
    generate: async (input) => {
      if (!llm) throw new Error(`A source-only capture has no model provider. The call of ${name} did not run.`);
      if (stoppedByUser(signal)) throw new CaptureStopped(USER_STOP, name);
      const startedAt = new Date();
      const index = records.length;
      const record: CallRecord = {
        call: index + 1, step: name, pieceIds: promptPieceIds(input.prompt), startedAt: startedAt.toISOString(), durationMs: 0,
        systemBytes: Buffer.byteLength(input.system ?? "", "utf8"), promptBytes: Buffer.byteLength(input.prompt, "utf8"), system: input.system ?? null, prompt: input.prompt,
        schema: input.response_format?.schema, provider: providerName(llm),
        answer: null, text: null, model: null, usage: null, error: null,
      };
      records.push(record);
      // The file is written at once, also on error, so a failed capture keeps the call that failed.
      const write = async () => {
        record.durationMs = Date.now() - startedAt.getTime();
        if (dir) await writeJson(resolve(dir, "calls", `${String(record.call).padStart(2, "0")}-${name}.json`), record);
      };
      try {
        const output = await withModelRecords({ folder: dir ? resolve(dir, "ai-calls") : undefined }, () => llm.generate({ ...input, metadata: { ...input.metadata, step: name } }));
        // The type says unknown. The providers return { data, text, model, usage }; a missing field stays null.
        const { data, text, model, usage, requestId } = (output ?? {}) as { data?: unknown; text?: string; model?: string; usage?: Record<string, unknown>; requestId?: string };
        Object.assign(record, { requestId, answer: data ?? null, text: text ?? null, model: model ?? null, usage: usage ?? null });
        await write();
        return output;
      } catch (error) {
        if (error && typeof error === "object" && "requestId" in error && typeof error.requestId === "string") record.requestId = error.requestId;
        record.error = error instanceof Error ? error.message : String(error);
        await write();
        throw error;
      }
    },
  });
  return { step, records };
}

// The piece IDs of a prompt: every object with an id and a text in its JSON sections.
function promptPieceIds(prompt: string): string[] {
  const ids = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    if (typeof item.id === "string" && typeof item.text === "string") ids.add(item.id);
    Object.values(item).forEach(walk);
  };
  for (const part of [prompt, ...prompt.split(/^## [^\n]*\n/m)]) {
    try { walk(JSON.parse(part.trim())); } catch { /* text, not JSON */ }
  }
  return [...ids];
}

// The time in a folder name: 2026-10-17T13-05-00.
export const stamp = (time: Date) => time.toISOString().replace(/:/g, "-").slice(0, 19);

// A new folder <base>/<stem>, with a -2 suffix on a clash.
async function newFolder(base: string, stem: string): Promise<{ name: string; dir: string }> {
  await mkdir(base, { recursive: true });
  for (let suffix = 1; ; suffix += 1) {
    const name = suffix === 1 ? stem : `${stem}-${suffix}`;
    const dir = resolve(base, name);
    try {
      await mkdir(dir);
      return { name, dir };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export type CaptureTrace = Awaited<ReturnType<typeof openCapture>>;

// Opens the folder of one capture. trace.json is written when a stage ends or fails: the stages so far, then the rest
// "not reached". There is no running status.
// The folder starts with before/rules.md, the rules of the handbook at the time of the capture.
// A source-only capture gives no provider (llm null). It writes no before/: it changes no state.
// signal: the stop of the user (USER_STOP).
export async function openCapture(paths: InstancePaths, session: string, adapter: string, instance: string, llm: ModelProvider | null, signal?: AbortSignal, title?: string) {
  const started = new Date();
  const folder = await newFolder(paths.trace(session), `capture-${stamp(started)}`);
  if (llm) {
    await mkdir(resolve(folder.dir, "before"), { recursive: true });
    await copyFile(paths.rules, resolve(folder.dir, "before", "rules.md"));
    const setup = readSetup(instance);
    const guides = await Promise.all(included(setup).filter((path) => path === "index.md" || path.endsWith("/index.md")).map(async (path) => ({ path, text: await readFile(resolve(setup.handbook, path), "utf8") })));
    await writeJson(resolve(folder.dir, "before/guides.json"), guides);
  }
  const id = `${sessionFolder(session)}/${folder.name}`;
  const calls = traced(llm, folder.dir, signal);
  const stages: Stage[] = (["extraction", "classification"] as const).map((name) => ({ name, status: "not reached", durationMs: 0, calls: 0, summary: "" }));
  let error: string | null = null;
  // Set when the capture stops: "extract" after the extraction, USER_STOP when the user stopped it, "source" for a
  // source-only capture.
  let stoppedAfter: string | null = null;
  const write = async () => {
    const status: Trace["status"] = stages.some((stage) => stage.status === "failed") ? "failed"
      : stoppedAfter !== null ? "stopped" : "done";
    const trace: Trace = {
      provider: providerName(llm), ...(llm?.metadata ? { providerMetadata: llm.metadata } : {}),
      id, instance, adapter, session, ...(title ? { title } : {}), ...(stoppedAfter !== null ? { stoppedAfter } : {}),
      startedAt: started.toISOString(), durationMs: Date.now() - started.getTime(), status, error, stages,
    };
    await writeJson(resolve(folder.dir, "trace.json"), trace);
  };
  const stage = (name: StageName) => {
    const begin = Date.now();
    const firstCall = calls.records.length;
    const entry = stages.find((item) => item.name === name)!;
    const end = (status: Stage["status"], summary: string, count?: number) => {
      Object.assign(entry, { status, summary, durationMs: Date.now() - begin, calls: count ?? calls.records.length - firstCall });
      return write();
    };
    return {
      done: (summary: string, count?: number) => end("done", summary, count),
      fail: (failure: unknown) => {
        error = failure instanceof Error ? failure.message : String(failure);
        return end("failed", error);
      },
      // The capture stopped in this stage, before the call of stop.next: the user stopped it, or a source-only capture.
      stop: (stop: CaptureStopped) => {
        stoppedAfter = stop.stoppedAfter;
        const count = calls.records.length - firstCall;
        const ran = `${count} ${count === 1 ? "call" : "calls"}`;
        return end("stopped", stop.stoppedAfter === USER_STOP ? `stopped by the user: ${ran}, then the capture stopped before ${stop.next}`
          : `stopped after ${stop.stoppedAfter}: ${ran}, the call of ${stop.next} did not run`);
      },
    };
  };
  // The capture ends after the extraction stage. The classification stage stays not reached.
  const stopAfterStage = (value: string) => { stoppedAfter = value; return write(); };
  return {
    provider: providerName(llm), id, dir: folder.dir, startedAt: started, llm: calls, stage, stopAfterStage,
    file: (name: string, value: unknown) => writeJson(resolve(folder.dir, name), value),
  };
}

// The session as a folder name.
export const sessionFolder = sessionKey;

// The provider name for trace.json: the runner of the provider, "none" for a source-only capture, or "code" for a
// caller that passed a provider with no runner name.
export const providerName = (provider?: ModelProvider | null) => provider === null ? "none" : provider?.metadata?.mode ?? "code";
