import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";
import { callSpan } from "../gateway/timings.js";

// The runner input is saved before execution. Each retry is a separate record.
export type ModelExecution = {
  command: "claude -p" | "codex exec";
  cwd: string;
  tools: string[] | null;
};
export type ModelRecord = {
  id: string; label: string; provider: string; started: string; state: "running" | "done" | "failed";
  request: ModelRequest; execution?: ModelExecution; reply?: ModelReply; error?: string; durationMs?: number;
};
type Scope = { folder?: string; records?: ModelRecord[]; changed?: () => void };
const scopes = new AsyncLocalStorage<Scope>();
const activeExecution = new AsyncLocalStorage<(execution: ModelExecution) => void>();
export const withModelRecords = <T>(scope: Scope, run: () => T): T => scopes.run(scope, run);
export const recordModelExecution = (execution: ModelExecution): void => activeExecution.getStore()?.(execution);

export function observedRunner(runner: ModelRunner): ModelRunner {
  function begin(request: ModelRequest) {
    // The call span of the timings of a capture (gateway/timings.ts), with or without a scope of records.
    const span = callSpan(request, runner.name);
    const scope = scopes.getStore();
    if (!scope) return { finish: span, started: () => {} };
    const record: ModelRecord = { id: randomUUID(), label: request.label, provider: runner.name, started: new Date().toISOString(), state: "running", request: { ...request } };
    const started = Date.now();
    const file = scope.folder && resolve(scope.folder, `${record.started.replace(/[:.]/g, "-")}-${record.id}.json`);
    const save = () => {
      if (file) {
        mkdirSync(scope.folder!, { recursive: true });
        writeFileSync(file + ".next", JSON.stringify(record, null, 2) + "\n");
        renameSync(file + ".next", file);
      }
      scope.changed?.();
    };
    scope.records?.push(record);
    save();
    const finish = (reply?: ModelReply, error?: unknown) => {
      span(reply, error);
      record.durationMs = Date.now() - started;
      record.state = error || reply?.error || reply?.answer === null ? "failed" : "done";
      if (reply) record.reply = reply;
      if (error) record.error = error instanceof Error ? error.message : String(error);
      else if (reply?.error) record.error = reply.error;
      save();
    };
    return { finish, started(execution: ModelExecution) { record.execution = execution; save(); } };
  }
  return {
    name: runner.name,
    ...(runner.systemApart && { systemApart: true }),
    async run(request) {
      const { finish, started } = begin(request);
      try { const reply = await activeExecution.run(started, () => runner.run(request)); finish(reply); return reply; }
      catch (error) { finish(undefined, error); throw error; }
    },
    runSync(request) {
      const { finish, started } = begin(request);
      try { const reply = activeExecution.run(started, () => runner.runSync(request)); finish(reply); return reply; }
      catch (error) { finish(undefined, error); throw error; }
    },
  };
}
