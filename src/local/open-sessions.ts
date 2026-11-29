import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { ZodError } from "zod";
import { basename, join } from "node:path";
import { backgroundRollout, hostStore, rolloutHeader, transcript } from "../cli/setup/usage.js";
import { withLock } from "../gateway/state/lock.js";
import { inboxFolder } from "../readers/package/inbox.js";
import { writePackage } from "../readers/package/write.js";
import { readParts } from "./events.js";
import { localTitle, userTexts } from "./recent.js";
import { json, projectLock, record, registered, registration, plain, sha, walk, type Project } from "./registry.js";

export type Start = {
  id: string; session: string; start: string; ended: boolean; endedAt?: string; background?: boolean; found?: boolean;
  first?: string; last?: string; fileTime?: number; writtenAt?: number;
};
export function starts(p: Project) {
  const dir = join(registration(p.project), "starts");
  return (existsSync(dir) ? readdirSync(dir) : []).filter(f => f.endsWith(".json")).map(f => json<Start>(join(dir, f)));
}

// The first row identifies a Codex rollout for its lifetime, including rollouts of other projects.
const rolloutSessions = new Map<string, { session?: string; incompleteAt?: number }>();
function rolloutSession(file: string, project: string, fileTime: number) {
  const key = project + "\0" + file;
  const cached = rolloutSessions.get(key);
  if (cached && (cached.incompleteAt === undefined || cached.incompleteAt === fileTime)) return cached.session;
  const meta = rolloutHeader(file, project);
  const session: string | undefined = meta && !backgroundRollout(meta) ? meta.id : undefined;
  rolloutSessions.set(key, meta === undefined ? { incompleteAt: fileTime } : { session });
  return session;
}

export async function syncOpenSessions(p: Project) {
  const dir = registration(p.project), lock = projectLock(p.project, "events");
  for (const host of ["claude", "codex"] as const) {
    const root = hostStore(host, p.project);
    if (!existsSync(root)) continue;
    let paths: string[];
    try { paths = host === "claude" ? readdirSync(plain(root)) : walk(root); } catch { continue; }
    for (const key of paths.filter(k => k.endsWith(".jsonl"))) {
      let file: string, fileTime: number, session: string | undefined;
      try {
        file = plain(join(root, key));
        const stat = lstatSync(file);
        if (!stat.isFile() || stat.nlink !== 1 || stat.mtimeMs < Date.parse(p.since)) continue;
        fileTime = stat.mtimeMs;
        session = host === "claude" ? basename(file, ".jsonl") : rolloutSession(file, p.project, fileTime);
      } catch { continue; }
      if (!session) continue;
      const dest = join(dir, "starts", sha(host + "\0" + session) + ".json");
      const snapshot = existsSync(dest) ? json<Start>(dest) : undefined;
      let legacyEnd: string | undefined;
      if (snapshot?.ended && !snapshot.endedAt) {
        const queue = join(dir, "queue", snapshot.id + ".json");
        if (existsSync(queue)) legacyEnd = json<{ time: string }>(queue).time;
      }
      const start = await withLock(lock, async () => {
        if (registered(p.project)?.phase !== "active") return;
        const old = existsSync(dest) ? json<Start>(dest) : undefined;
        if (old?.ended) {
          if (!old.endedAt && legacyEnd && snapshot?.id === old.id) {
            old.endedAt = legacyEnd;
            record(dest, old);
          }
          const end = old.endedAt;
          if (!end || !(fileTime > Date.parse(end) + 10000)) return;
        } else if (old) {
          if (old.fileTime === fileTime || Date.now() - (old.writtenAt ?? 0) < 30000) return;
          return old;
        }
        const next: Start = { id: randomUUID(), session, start: old ? new Date().toISOString() : p.since, ended: false, found: true };
        if (old) next.first = next.start;
        record(dest, next);
        return next;
      });
      if (!start) continue;
      let rec, parts;
      try {
        rec = transcript(host, p.project, session, file);
        if (!rec) continue;
        parts = readParts(p, { host, session, hint: file }, rec);
      } catch { continue; }
      if (!parts.length) continue;
      const first: string | undefined = start.first ?? rec.rows.find(r => Number.isFinite(Date.parse(r.timestamp)))?.timestamp;
      const last = parts.findLast(part => part.at)?.at ?? new Date(fileTime).toISOString();
      const title = localTitle(userTexts(parts), first ?? start.start);
      await withLock(lock, async () => {
        if (registered(p.project)?.phase !== "active" || !existsSync(dest)) return;
        const current = json<Start>(dest);
        if (current.ended || current.id !== start.id || current.fileTime !== start.fileTime) return;
        if (current.found && current.start === p.since && !current.first && first && Date.parse(first) > Date.parse(p.since)) {
          current.start = first;
        }
        try {
          await writePackage(inboxFolder(p.name), { schema: 1, handbook: p.name, session: current.id, agent: { name: host },
            startedAt: current.start, sentAt: last, ended: false, title, parts });
        } catch (error) {
          if (error instanceof ZodError) return;
          throw error;
        }
        record(dest, { ...current, first, last, fileTime, writtenAt: Date.now() });
      });
    }
  }
}
