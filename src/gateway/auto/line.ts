// The start line: one visible line at the start of a Claude Code session of a handbook of the local version, in
// systemMessage of the SessionStart hook. It names what the captures that ended since the last line changed, each one
// time, and it says when a capture runs and when one failed. Nothing happened: no line. No model call here. Only Node
// modules and the marks: the hook runs at each start.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { savedCaptureId } from "../state/paths.js";
import { proposalLooksSecret } from "../proposal/secret.js";
import { catchUpWaits, MAX_TRIES, newResults, running, showResult, shownResults, waiting, workerRuns, type AutoResult } from "./marks.js";

const FILES = 4, TITLE = 60;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clip = (text: string) => { const line = text.replace(/[\x00-\x1f\x7f-\x9f"]/g, " ").replace(/\s+/g, " ").trim(); return line.length > TITLE ? `${line.slice(0, TITLE - 3)}...` : line; };
const lines = (file: { added: number; removed: number }) => [file.added || !file.removed ? `+${file.added}` : "", file.removed ? `-${file.removed}` : ""].filter(Boolean).join(" ");

// The captures that gcontext undo took back, by their ID: they are no news.
function undone(root: string): Set<string> {
  const folder = resolve(root, "changes"), ids = new Set<string>();
  let names: string[];
  try { names = readdirSync(folder); } catch { return ids; }
  for (const name of names) try {
    const change = JSON.parse(readFileSync(resolve(folder, name, "change.json"), "utf8")) as { kind?: string; capture?: string; undone?: string };
    if (change.kind === "capture" && change.undone && change.capture) ids.add(savedCaptureId(change.capture));
  } catch { /* Not a record. */ }
  return ids;
}
const stillProposed = (root: string, result: AutoResult) => {
  try { return result.state === "proposed" && (JSON.parse(readFileSync(resolve(root, "traces", result.dir!, "addition/status.json"), "utf8")) as { status?: string }).status === "proposed"; } catch { return false; }
};
const looksSecret = (root: string, result: AutoResult) => {
  try { return proposalLooksSecret(resolve(root, "traces", result.dir!, "addition")); } catch { return false; }
};

export function startLine(root: string, name: string): string | undefined {
  // Before the results: a capture that ends in between shows as a result, at this start or the next one.
  const runs = workerRuns(root);
  const queued = waiting(root), later = queued.filter((mark) => mark.retryAfter && Date.parse(mark.retryAfter) > Date.now());
  const busy = running(root).some((mark) => runs || mark.tries < MAX_TRIES) || queued.some((mark) => mark.tries < MAX_TRIES && !later.includes(mark));
  const results = newResults(root).filter((result) => showResult(root, result));
  const parts: string[] = [];
  const gone = results.some((result) => result.state === "accepted") ? undone(root) : new Set<string>();
  const changed = results.filter((result) => result.state === "accepted" && !gone.has(result.dir ?? ""));
  if (changed.length) {
    const files = new Map<string, { added: number; removed: number }>();
    for (const result of changed) for (const file of result.files ?? []) {
      const known = files.get(file.path) ?? { added: 0, removed: 0 };
      files.set(file.path, { added: known.added + file.added, removed: known.removed + file.removed });
    }
    const list = [...files].slice(0, FILES).map(([path, file]) => `${clip(path)} ${lines(file)}`);
    if (files.size > FILES) list.push(plural(files.size - FILES, "more file"));
    const first = changed[0]!;
    parts.push(`captured ${changed.length > 1 ? plural(changed.length, "session") : first.title ? `"${clip(first.title)}"` : "1 session"}: ${list.join(", ")}`);
  }
  const empty = results.filter((result) => result.state === "empty").length;
  if (empty) parts.push(`read ${plural(empty, "session")}, nothing new for the handbook`);
  if (results.some((result) => stillProposed(root, result))) {
    const open = new Set([...shownResults(root)].filter((result) => stillProposed(root, result)).map((result) => result.dir)).size;
    const secret = [...results, ...shownResults(root)].some((result) => stillProposed(root, result) && (result.error?.includes("looks like it holds a secret") || looksSecret(root, result)));
    parts.push(secret ? `${plural(open, "change")} ${open === 1 ? "waits" : "wait"}, one looks like it holds a secret: gcontext viewer` : `${plural(open, "change")} ${open === 1 ? "waits" : "wait"}: gcontext viewer`);
  }
  // A session that failed and has no capture after it.
  const failed = new Set(results.filter((result) => result.state === "failed" && !results.some((later) => later.session === result.session && later.state !== "failed" && later.ended > result.ended)).map((result) => result.session)).size;
  if (failed) parts.push(`${failed === 1 && results.at(-1)!.state === "failed" ? "the last capture" : plural(failed, "capture")} failed: gcontext log ${name}`);
  for (const reason of ["Claude gave no answer.", "The handbook folder is missing.", "The rules file is missing."]) {
    const count = later.filter((mark) => mark.error === reason).length;
    if (count) parts.push(`${plural(count, "capture")} ${count === 1 ? "waits" : "wait"}: ${reason} ${count === 1 ? "It is" : "They are"} tried again later`);
  }
  const waits = catchUpWaits(root);
  if (waits) parts.push(`${plural(waits, "older session")} still to catch up`);
  if (busy) parts.push("a capture runs now");
  if (!parts.length) return undefined;
  // The viewer command opens the first screen of the viewer, which shows the change.
  return `gcontext: ${parts.map((part, index) => index ? `${part[0]!.toUpperCase()}${part.slice(1)}` : part).join(". ")}.${changed.length ? " See it: gcontext viewer" : ""}`;
}
