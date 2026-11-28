import { existsSync, readFileSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";
import { existingInstance } from "../gateway/state/paths.js";
import { readSettings, sessionsBefore } from "../gateway/state/settings.js";
import { readInputs } from "./inputs.js";
import { finalSessionReader } from "./capture-selection.js";
import { sessionEntries, type SessionEntry } from "./row-cache.js";
import { listContext } from "./claude-code/conversation.js";

// One session of the inbox. input and path name it for a capture. label: open (not finished yet), new, captured (a
// capture made a proposal, accepted, rejected, or proposed), discarded, or problem (the session does not read).
// proposal: the capture folder of the capture with a proposal, as a path under traces/, with the status of the
// proposal: proposed, accepted, or rejected. failed: the capture folder of the last capture when it failed or stopped
// with no proposal; such a capture does not take the session.
export type InboxRow = {
  input: string; path: string; session: string; adapter: string; parts?: number; startedAt?: string; title?: string;
  state?: "open" | "done"; label: "open" | "new" | "captured" | "discarded" | "problem"; reason?: string;
  proposal?: { id: string; status: string }; failed?: { id: string; status: string };
};
// hidden: the count of the sessions that start before since of settings.json. They do not show.
export type Inbox = { rows: InboxRow[]; hidden: number; since?: string; locations: string[] };

const PROPOSAL = new Set(["proposed", "accepted", "rejected"]);
// The status of the proposal of a capture folder, or null with no addition/status.json.
const proposalStatus = (dir: string): string | null => {
  const file = resolve(dir, "addition", "status.json");
  if (!existsSync(file)) return null;
  try { return String((JSON.parse(readFileSync(file, "utf8")) as { status?: unknown }).status ?? "unknown"); } catch { return "unknown"; }
};
// The last capture of a session: its proposal, or its failure.
function lastCapture(traces: string, previous?: { dir: string; status: string }): Pick<InboxRow, "proposal" | "failed"> {
  if (!previous) return {};
  const status = proposalStatus(previous.dir);
  const id = relative(traces, previous.dir);
  if (status && PROPOSAL.has(status)) return { proposal: { id, status } };
  // The extraction ended and the proposal failed: the capture failed, and the session stays new.
  if (status === "failed") return { failed: { id, status } };
  return previous.status === "done" ? {} : { failed: { id, status: previous.status } };
}

// The sessions of every source of the handbook (src/readers/inputs.ts), in the order of their start, the oldest first.
// No model call.
export async function listInbox(instance: string): Promise<Inbox> {
  const traces = existingInstance(instance).traces;
  const settings = readSettings(instance);
  const before = sessionsBefore(settings);
  const inputs = (await readInputs(instance)).filter((input) => finalSessionReader(input.adapter));
  const rows: InboxRow[] = [];
  let hidden = 0;
  // A claude-code/2 session closed by hand ends at its close mark. The context reads the marks once, and a claude-code/3
  // record that did not change comes from the row cache (row-cache.ts).
  const context = await listContext(instance);
  for (const input of inputs) {
    // Claude Code makes the session folder of a project with its first session. Until then the list is empty.
    if (!existsSync(input.location)) continue;
    const problem = (path: string, reason: unknown): InboxRow => ({ input: input.id, path, session: basename(path), adapter: input.adapter, label: "problem", reason: reason instanceof Error ? reason.message : String(reason) });
    let paths: string[];
    try {
      // claude-code/2 lists transcript files only: a session folder holds subagent transcripts and tool output.
      paths = input.layout === "record" ? [input.location] : (await readdir(input.location, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(input.adapter === "package/1" ? ".json" : ".jsonl"))
        .map((entry) => resolve(input.location, entry.name)).sort();
    } catch (error) { rows.push(problem(input.location, error)); continue; }
    const key = (path: string) => input.layout === "record" ? "." : relative(input.location, path);
    for (const file of paths) {
      if (input.deleted?.includes(key(file))) continue;
      // A file last written before since holds no session that shows: count it, and do not read it.
      try { const info = await stat(file); if (info.isFile() && before(info.mtime.toISOString())) { hidden += 1; continue; } } catch { /* The read below reports it. */ }
      let found: SessionEntry[];
      try { found = await sessionEntries(instance, input, file, context); }
      catch (error) { rows.push(problem(file, error)); continue; }
      for (const { path, error, read } of found) {
        // A claude-code/2 session has its own mark: <transcript>#<key>.
        if (path !== file && input.deleted?.includes(key(path))) continue;
        try {
          if (!read) throw error;
          const facts = await read(before);
          if (facts === "deleted") continue;
          if (facts === "hidden") { hidden += 1; continue; }
          const { source, title } = facts;
          // Every input here has a final-session reader, so every row has its progress.
          const progress = facts.progress!;
          const label = facts.conversation && progress.discarded || input.discarded?.includes(key(path)) ? "discarded" : progress.label;
          const last = lastCapture(traces, progress.previous);
          rows.push({
            input: input.id, path, session: source.id, adapter: input.adapter, parts: source.parts, ...(source.startedAt && { startedAt: source.startedAt }),
            ...(title && { title }), state: progress.state, label, ...(progress.reason && { reason: progress.reason }), ...last,
          });
        } catch (failure) { rows.push(problem(path, failure)); }
      }
    }
  }
  rows.sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? "") || a.path.localeCompare(b.path));
  return { rows, hidden, ...(settings.since && { since: settings.since }), locations: inputs.map((input) => input.location) };
}
