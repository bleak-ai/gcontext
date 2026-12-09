import { randomUUID } from "node:crypto";
import { existsSync, lstatSync } from "node:fs";
import { basename, join } from "node:path";
import { hostStore, transcript } from "../cli/setup/usage.js";
import type { Host } from "./install.js";
import { healthData, healthKey, requestCheck } from "./health-tool.js";
import { endSession } from "./events.js";
import { json, record, registered, safe, sha, type Project } from "./registry.js";

export type Start = {
  id: string; session: string; start: string; ended: boolean; endedAt?: string; background?: boolean; found?: boolean;
  first?: string; last?: string; fileTime?: number; fileSize?: number; writtenAt?: number; empty?: boolean;
};

export function reopenIfGrew(path: string, old: Start, fileTime?: number, fileSize?: number): Start {
  if (!old.ended || !old.endedAt || !Number.isFinite(fileTime) || !Number.isFinite(fileSize)) return old;
  if (typeof old.fileSize !== "number") {
    const same = { ...old, fileTime, fileSize };
    record(path, same);
    return same;
  }
  if (fileSize === old.fileSize || fileTime! <= Date.parse(old.endedAt) + 10000) return old;
  const next: Start = {
    id: randomUUID(),
    session: old.session,
    start: new Date().toISOString(),
    ended: false,
    ...(old.found && { found: true }),
  };
  record(path, next);
  return next;
}

type Finished = {
  root: string;
  host: Host;
  session: string;
  file?: string;
  reason: "ended" | "quiet";
  waitMs?: number;
};

function sessionFile(input: Finished): string | undefined {
  if (input.file) {
    const root = hostStore(input.host, input.root);
    if (!input.file.startsWith(root + "/") || !input.file.endsWith(".jsonl")) return;
    try { return safe(root, input.file.slice(root.length + 1)); } catch { return; }
  }
  try { return transcript(input.host, input.root, input.session, input.file)?.file; } catch { return undefined; }
}

export async function sessionFinished(input: Finished): Promise<void> {
  const project: Project | undefined = registered(input.root);
  const captureId = project?.phase === "active"
    ? await endSession(project, input.host, input.session, input.file)
    : undefined;
  if (input.host === "codex" && project?.phase === "active" && !captureId) return;
  const data = healthData();
  if (!data) return;
  const key = healthKey(input.root), folder = join(data, key);
  if (!existsSync(join(folder, "settings.json"))) return;
  const file = sessionFile(input);
  if (!file) return;
  let stat;
  try { stat = lstatSync(file); } catch { return; }
  if (!stat.isFile() || stat.nlink !== 1) return;
  const name = basename(input.session) === input.session && /^[A-Za-z0-9._-]+$/.test(input.session)
    ? input.session
    : sha(input.host + "\0" + input.session);
  const note = join(folder, "finished", name + ".json");
  if (existsSync(note)) {
    const old = json<{ size?: number; mtime?: number }>(note);
    if (old.size === stat.size && old.mtime === stat.mtimeMs) return;
  }
  record(note, {
    sessionId: input.session,
    host: input.host,
    file,
    reason: input.reason,
    finishedAt: new Date().toISOString(),
    size: stat.size,
    mtime: stat.mtimeMs,
    ...(captureId && { captureId }),
  });
  await requestCheck(input.root, input.waitMs);
}
