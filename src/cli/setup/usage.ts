import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { configRoot, type Host } from "../../local/install.js";
import { type Project, projectRoot, safe, walk } from "../../local/registry.js";
import { messages } from "../../local/messages.js";
import { CaptureProblem } from "../../local/problem.js";
const say = messages(new URL("../../local/messages.md", import.meta.url));
export function hostStore(host: Host, project: string) {
  return host === "codex"
    ? join(configRoot(host), "sessions")
    : join(configRoot(host), "projects", project.replace(/[^a-zA-Z0-9]/g, "-"));
}
type Row = Record<string, any>;
// A session belongs to the project when it ran in the project or in any folder inside it, also a nested repository
// such as an app's data folder.
const sameProject = (cwd: unknown, project: string) => {
  if (typeof cwd !== "string") return false;
  try {
    const path = realpathSync(cwd);
    return path === project || path.startsWith(project + "/") || projectRoot(cwd) === project;
  } catch {
    return cwd === project || cwd.startsWith(project + "/");
  }
};
// Session metadata can include lengthy host instructions. Read just the first line.
// null is a complete header that does not belong here. An unreadable header can be retried.
export function rolloutHeader(file: string, project: string): Row | null | undefined {
  const fd = openSync(file, "r"), parts: Buffer[] = [];
  try {
    while (true) {
      const chunk = Buffer.allocUnsafe(32768), n = readSync(fd, chunk);
      if (!n) break;
      const end = chunk.subarray(0, n).indexOf(10);
      parts.push(chunk.subarray(0, end < 0 ? n : end));
      if (end >= 0) break;
    }
    const row = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (row.type === "session_meta" && sameProject(row.payload?.cwd, project) && typeof row.payload.id === "string") {
      return row.payload;
    }
    return null;
  } catch {
    return undefined;
  } finally {
    closeSync(fd);
  }
}
export const backgroundRollout = (meta: Row) => typeof meta.source === "object" || meta.source === "exec";

export function transcript(host: Host, project: string, id: string, hint?: string) {
  const root = hostStore(host, project);
  const paths = hint
    ? [hint]
    : walk(root, (k) => host === "claude" && k.includes("/")).filter((k) =>
      k.endsWith(".jsonl") && (!id || host === "codex" || k.includes(id))
    ).map((k) => join(root, k));
  for (const file of paths) {
    if (!file.startsWith(root + "/") || !file.endsWith(".jsonl")) continue;
    const path = safe(root, file.slice(root.length + 1));
    if (!existsSync(path) || !lstatSync(path).isFile() || lstatSync(path).nlink !== 1) continue;
    if (host === "codex" && !hint && rolloutHeader(path, project)?.id !== id) continue;
    const lines = readFileSync(path, "utf8").split("\n").filter((s) => s.trim());
    let rows: Row[];
    try {
      rows = lines.map((s) => JSON.parse(s));
    } catch {
      throw new CaptureProblem("no-record", say("session-record-is-still-incomplete"));
    }
    if (host === "codex") {
      const meta = rows[0]?.type === "session_meta" && rows[0].payload;
      if (
        meta?.id !== id || !sameProject(meta.cwd, project) || backgroundRollout(meta)
      ) {
        continue;
      }
    } else if (
      !sameProject(rows.find(r => r.cwd)?.cwd, project) || !rows.some(r => r.sessionId === id) ||
      rows.some((r) => r.sessionId && r.sessionId !== id)
    ) {
      continue;
    }
    return { file, rows };
  }
  return undefined;
}

export function measure(p: Project) {
  try {
    const rows = p.session && transcript(p.host as Host, p.project, p.session)?.rows;
    if (!rows) return;
    let before = { input: 0, output: 0 };
    const usage = new Map<string, typeof before>();
    for (const row of rows) {
      const after = Date.parse(row.timestamp) >= Date.parse(p.yesAt);
      const u = p.host === "claude" ? row.message?.usage : row.payload?.info?.total_token_usage;
      if (!u || !Number.isSafeInteger(u.input_tokens) || !Number.isSafeInteger(u.output_tokens)) continue;
      if (p.host === "claude" && after && row.type === "assistant" && row.message.id) {
        usage.set(row.message.id, { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens });
      } else if (p.host === "codex") {
        const total = { input: u.input_tokens - (u.cached_input_tokens ?? 0), output: u.output_tokens };
        if (!after) before = total;
        else usage.set("total", { input: total.input - before.input, output: total.output - before.output });
      }
    }
    if (usage.size) return [...usage.values()].reduce((a, b) => ({ input: a.input + b.input, output: a.output + b.output }));
  } catch { /* Token measurement is optional. */ }
}
