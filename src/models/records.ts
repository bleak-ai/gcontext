import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";
import { callSpan } from "../gateway/timings.js";

// The runner input is saved before execution. Each retry is a separate record.
export type ModelRecord = {
  id: string; label: string; provider: string; started: string; state: "running" | "done" | "failed";
  request: ModelRequest; reply?: ModelReply; error?: string; durationMs?: number;
};
type Scope = { folder?: string; records?: ModelRecord[]; changed?: () => void };
const scopes = new AsyncLocalStorage<Scope>();
export const withModelRecords = <T>(scope: Scope, run: () => T): T => scopes.run(scope, run);

export function observedRunner(runner: ModelRunner): ModelRunner {
  function begin(request: ModelRequest) {
    // The call span of the timings of a capture (gateway/timings.ts), with or without a scope of records.
    const span = callSpan(request, runner.name);
    const scope = scopes.getStore();
    if (!scope) return (reply?: ModelReply, error?: unknown) => span(reply, error);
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
    return (reply?: ModelReply, error?: unknown) => {
      span(reply, error);
      record.durationMs = Date.now() - started;
      record.state = error || reply?.error || reply?.answer === null ? "failed" : "done";
      if (reply) record.reply = reply;
      if (error) record.error = error instanceof Error ? error.message : String(error);
      else if (reply?.error) record.error = reply.error;
      save();
    };
  }
  return {
    name: runner.name,
    ...(runner.systemApart && { systemApart: true }),
    async run(request) {
      const finish = begin(request);
      try { const reply = await runner.run(request); finish(reply); return reply; }
      catch (error) { finish(undefined, error); throw error; }
    },
    runSync(request) {
      const finish = begin(request);
      try { const reply = runner.runSync(request); finish(reply); return reply; }
      catch (error) { finish(undefined, error); throw error; }
    },
  };
}
