import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { json, projects, type Project, record, registration, sha } from "./registry.js";
import type { Receipt } from "./capture.js";
import { SECRET } from "../gateway/proposal/secret.js";
import { askLine } from "../readers/claude-code/title.js";
import type { End, Part } from "./events.js";
import { when } from "./when.js";
import type { Host } from "./install.js";
import { captureRecords } from "../gateway/edit/changes.js";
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
export function queueTitle(e: End) {
  return localTitle(userTexts(e.parts), e.time);
}
export function queued(p: Project) {
  const dir = join(registration(p.project), "queue");
  return (existsSync(dir) ? readdirSync(dir) : []).filter(f => f.endsWith(".json"))
    .map(f => json<End>(join(dir, f))).filter(e => !e.done);
}
export function results(p: Project, waiting = queued(p)) {
  const dir = join(registration(p.project), "results");
  const changes = captureRecords(p.name);
  const failed: Receipt[] = waiting.filter((e) => e.error && (e.attempts ?? 0) >= 8).map((e) => ({
    id: e.id + "-failed",
    capture: e.id + "-failed",
    session: e.session,
    host: e.host,
    title: queueTitle(e),
    time: e.time,
    error: problemText(e.code, e.host),
    items: [],
    left: [],
  }));
  return (existsSync(dir) ? readdirSync(dir) : []).filter((f) => f.endsWith(".json")).map((f) =>
    json<Receipt>(join(dir, f))
  ).filter((r) => !r.probe).concat(failed).map(r => {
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
  if (more > 0) counts.push(more === 1 ? say("recent-more-one") : say("recent-more-many", { n: more }));
  if (r.left.length) counts.push(say("recent-left", { n: r.left.length }));
  const result = r.error ? say("capture-failed", { what: r.error }) : say("left-out-recent", {
    value: r.file ? say("capture-quote", { path: r.file, sentence: r.sentence }) : say("nothing-added"),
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
    const port = doorPort();
    const text = batch.length
      ? [
        say("capture-header"),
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
