import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { captureDir } from "../../src/gateway/capture-flow.js";
import { traceUrl } from "../../src/gateway/phoenix.js";
import type { ModelRecord } from "../../src/models/records.js";
import type { CaptureInspection, InspectorCall } from "./contract.js";

export function inspectCapture(instance: string, raw: string): CaptureInspection {
  const dir = captureDir(instance, raw);
  const read = (path: string): any => {
    const file = resolve(dir, path);
    if (!existsSync(file)) return null;
    const rel = relative(dir, realpathSync(file));
    if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("The call file is outside this capture.");
    return JSON.parse(readFileSync(file, "utf8"));
  };
  const list = (folder: string) => existsSync(resolve(dir, folder)) ? readdirSync(resolve(dir, folder)).filter(name => name.endsWith(".json")).sort() : [];
  const records = list("ai-calls").map(name => read(`ai-calls/${name}`) as ModelRecord);
  const current: InspectorCall[] = records.map(record => ({
    id: record.id, label: record.label, provider: record.provider, model: record.reply?.model ?? record.request.model,
    started: record.started, state: record.state, durationMs: record.durationMs ?? null,
    input: record.request.prompt, system: record.request.system ?? null, inputKind: "exact",
    answer: record.reply?.answer ?? null, error: record.error ?? null, details: record,
  }));
  const calls: InspectorCall[] = [];
  // Older captures keep provider input parts. These are not exact runner input.
  for (const name of list("calls")) {
    const record = read(`calls/${name}`);
    if (records.some(item => item.label === record.step)) continue;
    calls.push({ id: `legacy-${name}`, label: record.step ?? "Model call", provider: record.provider ?? null, model: record.model ?? null,
      started: record.startedAt ?? null, state: record.error ? "failed" : "done", durationMs: record.durationMs ?? null,
      input: record.prompt ?? null, system: record.system ?? null, inputKind: record.prompt ? "parts" : "missing",
      answer: record.text ?? (record.answer == null ? null : JSON.stringify(record.answer, null, 2)), answerKind: record.text == null ? "processed" : "raw", error: record.error ?? null, details: record });
  }
  for (const path of ["addition/index/calls.json", "addition/calls.json"]) for (const [index, record] of (read(path) ?? []).entries()) {
    if (!record) continue;
    if (records.some(item => item.label === record.label)) continue;
    calls.push({ id: `${path}-${index}`, label: record.label ?? "Proposal", provider: null, model: record.model ?? null,
      started: record.startedAt ?? null, state: record.error ? "failed" : "done", durationMs: typeof record.seconds === "number" ? record.seconds * 1000 : null,
      input: record.prompt ?? null, system: null, inputKind: record.prompt ? "exact" : "missing", answer: record.answer ?? null, error: record.error ?? null, details: record });
  }
  const trace = traceUrl(dir);
  return { calls: [...calls, ...current], preanalyse: read("preanalyse.json"), preanalyseSaved: existsSync(resolve(dir, "preanalyse.json")), ...(trace && { trace }) };
}
