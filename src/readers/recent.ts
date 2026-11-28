import { existsSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";
import { conversationProgress } from "./claude-code/conversation.js";
import { listed, titleFor, type PackageProgress } from "./capture-selection.js";
import { readInputs } from "./inputs.js";

// The newest Claude Code sessions of a handbook, for gcontext seed-input, newest first. It reads the newest record files
// only, one by one, until it has enough, and it writes nothing: no row cache (listInbox writes it). An automated session
// (claude -p), the current session, and a discarded or deleted one are left out. A record that does not read, or that
// has no message, takes no place. before: the session has messages that no capture took and that are before since.
// since: the one of settings.json. The caller reads it first and then calls ignoreSince (state/settings.ts), so the
// progress of a session holds all its messages.
export type RecentSession = { session: string; title?: string; startedAt?: string; label: PackageProgress["label"]; reason?: string; before: boolean };

export async function recentSessions(instance: string, limit: number, since: string | undefined, current: string | undefined): Promise<{ sessions: RecentSession[]; unread: number }> {
  const cut = since ? Date.parse(since) : NaN;
  const files: Array<{ input: Awaited<ReturnType<typeof readInputs>>[number]; file: string; time: number }> = [];
  for (const input of await readInputs(instance)) {
    if (input.adapter !== "claude-code/3" || !existsSync(input.location)) continue;
    const marks = new Set([...input.discarded ?? [], ...input.deleted ?? []]);
    for (const entry of await readdir(input.location, { withFileTypes: true })) {
      const file = resolve(input.location, entry.name);
      if (!entry.isFile() || !entry.name.endsWith(".jsonl") || marks.has(relative(input.location, file)) || current && basename(file, ".jsonl") === current) continue;
      try { files.push({ input, file, time: (await stat(file)).mtimeMs }); } catch { /* The file went. */ }
    }
  }
  files.sort((a, b) => b.time - a.time || a.file.localeCompare(b.file));
  const found: Array<RecentSession & { last: string }> = [];
  let unread = 0;
  for (const { input, file, time } of files) {
    if (found.length === limit) break;
    try {
      const selection = (await listed(input, file))[0]?.selection;
      if (!selection || selection.source.automated || current && selection.source.id === current) continue;
      const { source, label, reason, discarded, deleted } = await conversationProgress(instance, selection.record);
      // A session with no prompt gives nothing: its capture stops with no model call.
      if (discarded || deleted || source.noPrompt) continue;
      const title = titleFor(input.adapter, selection.record);
      // A record file last written before since does not show either (inbox.ts).
      const before = Number.isFinite(cut) && (time < cut || source.paragraphs.some((part) => Date.parse(part.at ?? "") < cut));
      found.push({ session: selection.source.id, ...(title && { title }), ...(selection.source.startedAt && { startedAt: selection.source.startedAt }), label, ...(reason && { reason }), before, last: selection.source.endedAt ?? "" });
    } catch { unread += 1; }
  }
  found.sort((a, b) => b.last.localeCompare(a.last));
  return { sessions: found.map(({ last: _last, ...session }) => session), unread };
}
