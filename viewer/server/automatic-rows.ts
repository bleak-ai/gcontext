// The parts of a session row and its automatic capture. One
// conversation is one row. Each capture that ran on it is one part, oldest first, with its result word, and an automatic
// part says so and why: "automatic, " and the words of its reason, from ready of the client file of its agent. A failed
// or refused automatic capture of the session shows its message on the row. Reads files only, no model call.
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { readyWords } from "../../src/gateway/agents/clients.js";
import { readAgent } from "../../src/gateway/agents/presets.js";
import { additionLink } from "../../src/gateway/capture-flow.js";
import { automaticOf, lastMark, pendingFiles } from "../../src/gateway/ready/marks.js";
import { existingInstance } from "../../src/gateway/state/paths.js";
import type { CapturePart, RecordItem } from "./contract.js";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
// The result word of one part, as the status word of a row says it.
function resultOf(dir: string): string | undefined {
  const link = additionLink(dir);
  if (!link) return undefined;
  if (link.status === "accepted") return link.changed ? `accepted, ${plural(link.changed, "file", "files")}` : "accepted, no change";
  if (link.status === "proposed") return "proposal to review";
  if (link.status === "no-change") return link.stopReason || "no change";
  if (link.status === "rejected") return "rejected";
  if (link.status === "failed") return "failed";
  return undefined;
}

// The words of a reason of an agent, for example "the conversation ended". The words come from the client file of the
// agent; an unknown reason shows as its word.
export type Words = (agent: string, reason: string) => string;
export function wordsOf(instance: string): Words {
  const clients = new Map<string, Record<string, string> | undefined>();
  return (agent, reason) => {
    if (!clients.has(agent)) {
      let client: string | undefined;
      try { client = readAgent(instance, agent)?.client; } catch { client = undefined; }
      clients.set(agent, client ? readyWords(client) : undefined);
    }
    return clients.get(agent)?.[reason] ?? reason;
  };
}

// The parts of the session with this source ID: the capture folders of its traces with a result.
export function captureParts(instance: string, session: string, words: Words): CapturePart[] {
  let folder: string;
  try { folder = existingInstance(instance).trace(session); } catch { return []; }
  if (!existsSync(folder)) return [];
  const parts: CapturePart[] = [];
  for (const name of readdirSync(folder).filter((item) => /^(capture|rerun)-/.test(item))) {
    const dir = resolve(folder, name);
    const result = resultOf(dir);
    if (!result) continue;
    let time = "";
    try { time = (JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { startedAt?: string }).startedAt ?? ""; } catch { continue; }
    const automatic = automaticOf(dir);
    const reason = automatic && words(automatic.agent, automatic.reason);
    parts.push({ dir, time, result, ...(automatic && { automatic: `automatic, ${reason}`, reason: reason!, agent: automatic.agent }) });
  }
  return parts.sort((a, b) => a.time.localeCompare(b.time) || a.dir.localeCompare(b.dir));
}

// The fields of a row: its parts, the message of its last automatic capture when it failed, and waiting when a mark of
// the session waits or runs. pending: the files of the marks that wait, read once for the listing.
export function automaticFields(instance: string, file: string, session: string, words: Words, pending: Set<string>): Pick<RecordItem, "captures" | "automatic" | "waiting"> {
  const captures = captureParts(instance, session, words);
  // The marks name the real path of the file.
  try { file = realpathSync(file); } catch { /* a row of a file that went: no mark */ }
  const last = lastMark(instance, file);
  const failed = last?.result.state === "failed" ? { error: last.result.error ?? "The automatic capture failed.", words: words(last.agent, last.reason), at: last.result.ended } : undefined;
  return { ...(captures.length && { captures }), ...(failed && { automatic: failed }), ...(pending.has(file) && { waiting: true as const }) };
}
export const pendingOf = pendingFiles;
