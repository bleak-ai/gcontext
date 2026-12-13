import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { json, projects, type Project, record, registration, sha } from "./registry.js";
import type { Receipt } from "./capture.js";
import { SECRET } from "../gateway/proposal/secret.js";
import { askLine } from "../readers/claude-code/title.js";
import type { End, Part } from "./events.js";
import { when } from "./when.js";
import type { Host } from "./install.js";
import { savedCaptureId } from "../gateway/state/paths.js";
import { captureRecords, findSavedCapture, savedCaptures, type Change } from "../gateway/edit/changes.js";
import { address, doorPort } from "./door-address.js";
import { problemText } from "./problem.js";
import { marked, messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
type Claim = { ids: string[]; status: "claimed" | "shown" | "released"; text: string };
export function emptyReceipt(p: Project, e: End) {
  record(join(registration(p.project), "results", e.id + ".json"), {
    id: e.id,
    host: e.host,
    session: e.session,
    title: "Session",
    time: e.time,
    capture: e.id,
    items: [],
    left: [],
  });
}
export function userTexts(parts: Part[] = []) {
  const user = parts.filter(part => part.kind === "user");
  return (user.length ? user : parts).map(part => part.text);
}
export function localTitle(texts: string | (string | undefined)[] | undefined, time: string) {
  let command: string | undefined;
  for (const text of Array.isArray(texts) ? texts : [texts]) {
    if (!text) continue;
    const line = askLine(text);
    const typed = line.startsWith("/") || line.startsWith("$");
    if (line && !typed && !line.startsWith("# AGENTS.md instructions for ") && !SECRET.test(line)) return line.slice(0, 120);
    if (!command) {
      const name = text.trimStart().match(/^<command-(name|message)>\s*\/?([\w:-]+)\s*<\/command-\1>/);
      const raw = text.trimStart().split(/\r?\n/, 1)[0]?.trim();
      const candidate = name ? "/" + name[2] : raw?.startsWith("/") || raw?.startsWith("$") ? raw : undefined;
      if (candidate && !SECRET.test(candidate)) command = candidate;
    }
  }
  return command ?? say("session-at", { time: when(time) });
}
export function activeParts(p: Project, end: End, parts: Part[]) {
  // A queued capture belongs to the active period in which it ended. For an older
  // record that predates the latest resume, its saved start is a known active time.
  const since = Date.parse(end.since ?? (Date.parse(end.time) < Date.parse(p.since) ? end.start : p.since));
  return parts.filter(part => !part.at || Date.parse(part.at) >= since);
}
export function queueTitle(p: Project, e: End) {
  return localTitle(userTexts(activeParts(p, e, e.parts ?? [])), e.time);
}
export function queued(p: Project) {
  const dir = join(registration(p.project), "queue");
  return (existsSync(dir) ? readdirSync(dir) : []).filter(f => f.endsWith(".json"))
    .map(f => json<End>(join(dir, f))).filter(e => !e.done);
}
export function savedReceipt(p: Project, id: string): Receipt | undefined {
  if (!/^[a-f0-9-]+$/.test(id)) return;
  try {
    const row = json<Receipt>(join(registration(p.project), "results", id + ".json"));
    if (row.id === id && !row.probe) return row;
  } catch { /* A session can predate saved results. */ }
}

export function receiptOfChange(p: Project, change: Change) {
  const key = change.capture && savedCaptureId(change.capture).split("/")[0];
  const row = key && savedReceipt(p, key);
  return row && row.change === change.id ? row : undefined;
}

export function savedReceipts(p: Project) {
  const dir = join(registration(p.project), "results");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(file => file.endsWith(".json")).flatMap(file => {
    const row = savedReceipt(p, file.slice(0, -5));
    return row && !row.error ? [row] : [];
  });
}
export function handbookResults(p: Project, session: string) {
  return savedReceipts(p).filter(row => row.host === "claude" && row.session === session)
    .map(row => ({
      receipt: row.id, change: row.change, time: row.time,
      paths: row.change ? findSavedCapture(p.name, row.change)?.change.paths ?? [] : [],
    })).sort((a, b) => b.time.localeCompare(a.time) || b.receipt.localeCompare(a.receipt));
}

export function latestSessionChange(p: Project) {
  for (const change of savedCaptures(p.name)) {
    if (change.undone || !change.paths.length) continue;
    const row = receiptOfChange(p, change);
    if (row) return { id: change.id, title: row.title };
    // Older captures have saved comparisons but no result file. Keep excluded receipts excluded.
    const key = change.capture?.split("/")[0];
    if (change.title === "Handbook write and Undo") continue;
    if (key && /^[a-f0-9-]+$/.test(key) && existsSync(join(registration(p.project), "results", key + ".json"))) continue;
    return { id: change.id, title: change.title ?? "A session", legacyTime: change.done ?? change.time };
  }
}

export function latestQuietSession(p: Project, legacyTime?: string) {
  const receipts = savedReceipts(p).sort((a, b) => b.time.localeCompare(a.time));
  const latest = receipts[0];
  if (!latest || latest.change || (legacyTime && latest.time <= legacyTime)) return;
  if (receipts.some(row => row.time === latest.time && row.change)) return;
  return { id: latest.id, title: latest.title };
}

export function stoppedResults(p: Project, waiting: End[]): Receipt[] {
  return waiting.filter((e) => e.error && (e.attempts ?? 0) >= 8).map((e) => ({
    id: e.id + "-failed",
    capture: e.id + "-failed",
    session: e.session,
    host: e.host,
    title: queueTitle(p, e),
    time: e.time,
    error: problemText(e.code, e.host, p.name),
    items: [],
    left: [],
  }));
}

export function results(p: Project, waiting = queued(p)) {
  const dir = join(registration(p.project), "results");
  const changes = captureRecords(p.name);
  return (existsSync(dir) ? readdirSync(dir) : []).filter((f) => f.endsWith(".json")).map((f) =>
    json<Receipt>(join(dir, f))
  ).filter((r) => !r.probe).concat(stoppedResults(p, waiting)).map(r => {
    const change = changes.find(c => c.id === r.change);
    return { ...r, undone: !!change?.undone, written: !!change?.paths.length };
  }).sort((a, b) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id));
}
export function registeredName(name: string) {
  const p = projects().find(p => p.name === name);
  if (p) return p;
  throw Error(say("unknown-registered-handbook"));
}
const claimFile = (p: Project, host: Host, id: string) =>
  join(registration(p.project), "news", sha(host + ":" + id) + ".json");
export function acknowledge(p: Project, host: Host, id: string, release = false) {
  const file = claimFile(p, host, id);
  if (!existsSync(file)) return;
  const c = json<Claim>(file);
  if (c.status === "claimed") record(file, { ...c, status: release ? "released" : "shown" });
}
export function acknowledgeReceipt(p: Project, key: string) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw Error(say("choose-the-receipt-from-this-chat"));
  const path = join(registration(p.project), "news", key + ".json"), c = json<Claim>(path);
  if (c.status === "claimed") record(path, { ...c, status: "shown" });
}
function recentLine(r: ReturnType<typeof results>[number], number: number, port?: number | null) {
  const title = Array.from(r.title);
  const counts: string[] = [];
  const more = r.items.length - 1;
  const action = r.items.find(item => item.file === r.file && item.sentence === r.sentence)?.action;
  const quote = action === "removed" ? "capture-removed" : action === "replaced" ? "capture-updated" : "capture-quote";
  if (r.change && more > 0) counts.push(more === 1 ? say("recent-more-one") : say("recent-more-many", { n: more }));
  if (r.left.length) counts.push(say("recent-left", { n: r.left.length }));
  const result = r.error ? say("capture-failed", { what: r.error }) : say("left-out-recent", {
    value: r.change && r.file ? say(quote, { path: r.file, sentence: r.sentence }) : say("nothing-added"),
    left: counts.length ? " (" + counts.join(", ") + ")" : "",
  });
  return say("capture-row", {
    number, title: title.length > 60 ? title.slice(0, 60).join("") + "..." : r.title, result,
    link: port ? " " + address(port) + "/c/" + r.id.slice(0, 8) : "",
  });
}
export function start(p: Project, host: Host, id: string, source?: string) {
  const f = claimFile(p, host, id), dir = join(registration(p.project), "news"), all = results(p);
  const before = existsSync(f) ? json<Claim>(f) : undefined;
  let claim = before, visible = "";
  if (!claim && !["compact", "resume"].includes(source ?? "")) {
    const taken = new Set(
      (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.endsWith(".json")).map((n) => json<Claim>(join(dir, n)))
        .filter((c) => c.status !== "released").flatMap((c) => c.ids),
    );
    const batch = all.filter((r) => !r.undone && !taken.has(r.id));
    const applied = batch.filter(r => r.change && !r.error);
    const port = doorPort();
    const text = batch.length
      ? [
        ...(applied.length ? [say(applied.some(r => r.items.some(item => item.action)) ? "capture-changes-header" : "capture-header")] : []),
        ...batch.map((r, i) => recentLine(r, i + 1, port)),
        say("capture-footer", { command: host === "codex" ? "$gcontext" : "/gcontext" }),
      ].join("\n")
      : "";
    claim = { ids: batch.map((r) => r.id), text, status: host === "codex" && text ? "claimed" : "shown" };
    record(f, claim);
    visible = host === "claude" ? text : "";
  }
  const guide = readFileSync(join(p.project, "handbook/index.md"), "utf8");
  const order = claim?.ids.map((id, n) => {
    const r = all.find((r) => r.id === id);
    return r ? (n + 1) + ". capture " + r.capture + ", change " + (r.change ?? "None.") : "";
  }).join("\n");
  const rules = readFileSync(new URL("./start.md", import.meta.url), "utf8").replaceAll(
    "{{handbook}}",
    join(p.project, "handbook"),
  );
  const show = host === "codex" && claim?.status === "claimed"
    ? readFileSync(new URL("./acknowledge.md", import.meta.url), "utf8").trim().replace(
      "{{receipt}}",
      sha(host + ":" + id),
    )
    : "";
  return JSON.stringify({
    ...(visible && { systemMessage: visible }),
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: [rules, guide, claim?.text && marked(claim.text), order, show].filter(Boolean).join("\n\n"),
    },
  });
}
