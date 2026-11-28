import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { build, indexCost, stoppedBuild, writeAtomic, type BuildStatus, type IndexUpdate } from "../../src/gateway/facts/build.js";
import { dataDirectory, instancePaths, NAME } from "../../src/gateway/state/paths.js";
import { isIndex, load } from "../../src/gateway/facts/ledger.js";
import { hasInformation } from "../../src/gateway/facts/preparation.js";
import { included, paths, readSetup } from "../../src/gateway/state/handbook.js";
import type { IndexCost, IndexReport, IndexState } from "./contract.js";

// The fact index of a handbook for the viewer: the first build is a
// step that the person starts. index-state reads files only. index-cost is the dry run: no model call. index-build is
// the build itself, with model calls: the route runs it in the background, under the same lock as a capture, and the
// page follows status.json of its build folder through index-state.
const Request = z.object({ instance: z.string().min(1) });

const readJson = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };

// The newest build folder with a progress file. A dry run and a build from before 2026-11-14 have none.
function newestBuild(instance: string): IndexState["build"] {
  const folder = paths(instance).builds;
  if (!existsSync(folder)) return undefined;
  for (const name of readdirSync(folder).sort().reverse()) {
    const dir = join(folder, name);
    let status = readJson<BuildStatus>(join(dir, "status.json"));
    if (!status) continue;
    // A build that says running while its process is gone becomes stopped (open item 15), and stays so on disk.
    const stopped = stoppedBuild(status, instancePaths(instance).lock);
    if (stopped) { try { writeAtomic(join(dir, "status.json"), stopped); } catch { /* The panel shows stopped anyway. */ } status = stopped; }
    const report = status.state === "running" ? undefined : readJson<IndexReport>(join(dir, "build.json"));
    return { dir, status, ...(report && { report }) };
  }
  return undefined;
}

// The last update: updated.json of the fact index folder. A fact index from before it has none: the newest build that
// ended stands in for it.
function lastUpdate(instance: string, build: IndexState["build"]): IndexUpdate | undefined {
  const noted = readJson<IndexUpdate>(join(paths(instance).vectors, "updated.json"));
  if (noted) return noted;
  if (!build?.report || !build.status.ended) return undefined;
  return { time: build.status.ended, by: "build", calls: build.report.calls, dir: build.dir };
}

// The capture that made an update "by a capture": the newest capture of the handbook that started before the update.
// One capture runs at a time in a handbook (the gate of route.ts), so it is the capture whose proposal updated the index.
function captureOf(instance: string, time: string): { dir: string; title: string } | undefined {
  const traces = instancePaths(instance).traces;
  let best: { dir: string; title: string; started: string } | undefined;
  let sessions: string[] = [];
  try { sessions = readdirSync(traces); } catch { return undefined; }
  for (const session of sessions) {
    let names: string[] = [];
    try { names = readdirSync(join(traces, session)).filter((name) => /^(capture|rerun)-/.test(name)); } catch { continue; }
    for (const name of names) {
      const trace = readJson<{ startedAt?: string; title?: string }>(join(traces, session, name, "trace.json"));
      if (!trace?.startedAt || trace.startedAt > time || (best && best.started >= trace.startedAt)) continue;
      best = { dir: join(traces, session, name), title: trace.title ?? session, started: trace.startedAt };
    }
  }
  return best && { dir: best.dir, title: best.title };
}

// At the start of the server: the newest build of each handbook that says running while its process is gone becomes
// stopped. index-state does the same at each read. Answers the handbooks whose build it stopped.
export function stopDeadBuilds(): string[] {
  const root = dataDirectory(), stopped: string[] = [];
  let names: string[] = [];
  try { names = readdirSync(root); } catch { return stopped; }
  for (const name of names) {
    if (!NAME.test(name) || !existsSync(join(root, name, "settings.json"))) continue;
    try { if (newestBuild(name)?.status.state === "stopped") stopped.push(name); } catch { /* A handbook that does not read keeps its files. */ }
  }
  return stopped;
}

export function indexState(body: unknown): IndexState {
  const { instance } = Request.parse(body);
  const setup = readSetup(instance), files = included(setup), ledger = load(paths(instance).ledger);
  const information = hasInformation(setup.handbook, files);
  const firstBuild = !ledger ? "none" : ledger.firstBuild === "open" ? "open" : "done";
  const build = newestBuild(instance);
  const current = ledger ? ledger.entries.filter((entry) => entry.status === "current") : [];
  const counts = new Map<string, number>();
  for (const entry of current) counts.set(entry.file, (counts.get(entry.file) ?? 0) + 1);
  const byFile = Object.keys(ledger?.files ?? {}).sort().map((file) => ({ file, facts: counts.get(file) ?? 0 }));
  const updated = lastUpdate(instance, build);
  const capture = updated?.by === "capture" ? captureOf(instance, updated.time) : undefined;
  return {
    ...(capture && { updatedBy: capture }),
    ready: firstBuild === "done" || !information, firstBuild, information,
    facts: current.length, files: ledger ? Object.keys(ledger.files).length : 0, byFile,
    contentFiles: files.filter((file) => !isIndex(file)).length, ...(build && { build }), ...(updated && { updated }),
  };
}

export async function indexCostOf(body: unknown): Promise<IndexCost> {
  return indexCost(Request.parse(body).instance);
}

// The build: the same code as gcontext build. It answers the state of the fact index after it, with the report.
export async function indexBuild(body: unknown): Promise<IndexState> {
  const { instance } = z.object({ instance: z.string().min(1), confirmed: z.literal(true) }).parse(body);
  await build(instance);
  return indexState({ instance });
}
