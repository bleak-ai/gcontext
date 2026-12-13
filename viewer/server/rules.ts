// The Rules page, This handbook. rules-view and rules-examples read files only: no
// write and no model call. rules-save writes rules.md, the one file of the state folder that the page changes.
import { existsSync } from "node:fs";
import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { GCONTEXT_IDS, GCONTEXT_LINES } from "../../src/gateway/extraction/gcontext-rules.js";
import { lockHeld, takeLock } from "../../src/gateway/state/lock.js";
import { existingInstance } from "../../src/gateway/state/paths.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { CAPTURE_RUNNING, CHANGED_ELSEWHERE, lineName, rulesParts, saveProblem, type RulesParts } from "../../src/gateway/state/rules-text.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import { inspectCapture } from "./inspection.js";
import { agentSwitches } from "./connection.js";
import type { LineExamples, RulesExamples, RulesVersion, RulesView } from "./contract.js";

export { CAPTURE_RUNNING, CHANGED_ELSEWHERE };
// The discards that code made, not a line: the evidence check of the quotes (capture.ts). They are no example of a line.
const REFUSED = "Refused by the gateway rules";
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

// The captures of a handbook that read rules: <traces>/<session>/<capture-* or rerun-*> with before/rules.md, oldest
// first. time: from the name of the folder, in UTC (stamp of extraction/trace.ts). A capture with no before/ made no
// model call and read no rules.
const FOLDER = /^(?:capture|rerun)-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:-\d+)?$/;
type Captured = { dir: string; time: string; rules: string };
async function capturesOf(instance: string): Promise<Captured[]> {
  const traces = existingInstance(instance).traces;
  if (!existsSync(traces)) return [];
  const out: Captured[] = [];
  for (const session of await readdir(traces, { withFileTypes: true })) {
    if (!session.isDirectory()) continue;
    for (const name of await readdir(resolve(traces, session.name))) {
      const found = FOLDER.exec(name), file = resolve(traces, session.name, name, "before/rules.md");
      if (!found || !existsSync(file)) continue;
      out.push({ dir: resolve(traces, session.name, name), time: `${found[1]}T${found[2]}:${found[3]}:${found[4]}.000Z`, rules: await readFile(file, "utf8") });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.dir.localeCompare(b.dir));
}

const proposalCall = /^(?:(?:group operations|operations|request)(?: after need)?|group sentences again|write group [0-9]+)$/;
type CallTarget = { dir: string; call: string };

function lastCalls(instance: string, captures: Captured[]) {
  let lastExtraction: CallTarget | null = null, lastProposal: CallTarget | null = null;
  let lastPreanalyse: CallTarget | null = null, lastIndex: CallTarget | null = null;
  for (let index = captures.length - 1; index >= 0 && !(lastExtraction && lastProposal && lastPreanalyse && lastIndex); index--) {
    const { dir } = captures[index]!;
    const needCalls = (!lastExtraction || !lastProposal || !lastIndex) && ["calls", "ai-calls", "addition/calls.json", "addition/index/calls.json"].some(path => existsSync(resolve(dir, path)));
    const needPreanalyse = !lastPreanalyse && existsSync(resolve(dir, "preanalyse.json"));
    if (!needCalls && !needPreanalyse) continue;
    try {
      const { calls, preanalyse } = inspectCapture(instance, dir);
      if (needPreanalyse && preanalyse && preanalyse.calls > 0) {
        const attempt = preanalyse.attempts?.findLast(record => record.id && record.request?.prompt);
        if (attempt) lastPreanalyse = { dir, call: attempt.id };
      }
      for (const call of calls.slice().reverse()) {
        if (!call.input) continue;
        if (!lastIndex && call.label.startsWith("build ")) lastIndex = { dir, call: call.id };
        if (!lastExtraction && call.label === "extract") lastExtraction = { dir, call: call.id };
        if (!lastProposal && proposalCall.test(call.label)) lastProposal = { dir, call: call.id };
      }
    } catch { /* An incomplete capture cannot open its call inspector. */ }
  }
  return { lastExtraction, lastProposal, lastPreanalyse, lastIndex };
}

// The parts of a text, or the error of the parser.
function partsOf(text: string): { parts: RulesParts; parseError: null } | { parts: null; parseError: string } {
  try { return { parts: rulesParts(parseRules(text)), parseError: null }; } catch (error) { return { parts: null, parseError: message(error) }; }
}

// What changed between two versions that read, in words: the lines added, removed, or with a new text, the purpose, the
// agents, and Writing.
function changesOf(a: RulesParts, b: RulesParts): string[] {
  const out: string[] = [];
  for (const [kind, label] of [["keep", "Keep"], ["ban", "Drop"]] as const) {
    const was = new Map(a[kind].map((line) => [line.id, line.text])), is = new Map(b[kind].map((line) => [line.id, line.text]));
    for (const [id, text] of is) if (!was.has(id)) out.push(`Added the ${label} line ${lineName(id)}.`); else if (was.get(id) !== text) out.push(`Changed the text of ${lineName(id)}.`);
    for (const id of was.keys()) if (!is.has(id)) out.push(`Removed the ${label} line ${lineName(id)}.`);
  }
  if (a.purpose !== b.purpose) out.push("Changed the purpose.");
  if (a.agents !== b.agents) out.push("Changed the agents.");
  if (a.writing.join("\n") !== b.writing.join("\n")) out.push("Changed How it writes.");
  return out.length ? out : ["Changed the text."];
}

// The versions of rules.md: the texts of before/rules.md of the captures, equal texts as one version, each counted once
// for each capture and dated by its first capture. The current text is the version with its text. When no capture used
// it, it is a new version with no capture, dated by the time of the file. Each version says what changed since the one
// before it in time; the oldest says The first rules. An older version that the parser refuses, such as the old form
// that old captures keep, says An older form of the rules. A version that reads, after one that does not, says Changed
// the form of the rules. The current version that does not read says the message of the parser. The current version
// first, then the others, newest first.
const OLDER_FORM = "An older form of the rules.";
const NEW_FORM = "Changed the form of the rules.";
function versionsOf(text: string, fileTime: string, captures: Captured[]): RulesVersion[] {
  const groups = new Map<string, { date: string; captures: number }>();
  for (const capture of captures) {
    const group = groups.get(capture.rules);
    if (group) group.captures += 1; else groups.set(capture.rules, { date: capture.time, captures: 1 });
  }
  const chain = [...groups].map(([rules, group]) => ({ rules, ...group }));
  if (!groups.has(text)) chain.push({ rules: text, date: fileTime, captures: 0 });
  const read = chain.map((version) => partsOf(version.rules));
  const changesAt = (index: number): string[] => {
    const now = read[index]!, current = chain[index]!.rules === text;
    if (!now.parts) return current ? [`gcontext could not read these rules: ${now.parseError}`] : [OLDER_FORM];
    if (index === 0) return ["The first rules."];
    const before = read[index - 1]!;
    return before.parts ? changesOf(before.parts, now.parts) : [NEW_FORM];
  };
  const versions = chain.map((version, index): RulesVersion => ({
    date: version.date, captures: version.captures, current: version.rules === text, changes: changesAt(index),
  }));
  return [...versions.filter((version) => version.current), ...versions.filter((version) => !version.current).reverse()];
}

// The folders that the root guide of the handbook lists: its lines "- [name](path): ...". null: no root guide.
async function folderCount(instance: string): Promise<number | null> {
  try { return [...(await readFile(resolve(readSettings(instance).handbook, "index.md"), "utf8")).matchAll(/^- \[[^\]]+\]\([^)]+\):/gm)].length; }
  catch { return null; }
}

// agents: the agents with their switches, for the texts of the flow. last: the newest capture that read rules. Its AI calls are the last calls of the steps of How it works.
// A handbook of Start a handbook with no rules.md yet: none, and no text, parts, or versions.
export async function rulesView(instance: string): Promise<RulesView> {
  const paths = existingInstance(instance);
  if (!existsSync(paths.rules)) {
    const latest = (await capturesOf(instance)).at(-1);
    const recovery = latest || readSettings(instance).start !== "empty"
      ? { copy: latest ? resolve(latest.dir, "before/rules.md") : null } : undefined;
    return { path: paths.rules, text: "", parts: null, parseError: null, none: true, recovery, gcontext: GCONTEXT_LINES.map((line) => ({ ...line })),
      folders: await folderCount(instance), versions: [], last: null, lastExtraction: null, lastProposal: null, lastPreanalyse: null, lastIndex: null, agents: agentSwitches(instance) };
  }
  const contents = readFile(paths.rules, "utf8").catch((error: unknown) => {
    const reason = message(error);
    if (reason.includes(paths.rules)) throw error;
    throw new Error(`${paths.rules}: ${reason}`, { cause: error });
  });
  const [text, info, captures] = await Promise.all([contents, stat(paths.rules), capturesOf(instance)]);
  return {
    path: paths.rules, text, ...partsOf(text), gcontext: GCONTEXT_LINES.map((line) => ({ ...line })), folders: await folderCount(instance),
    versions: versionsOf(text, info.mtime.toISOString(), captures), last: captures.at(-1)?.dir ?? null, ...lastCalls(instance, captures), agents: agentSwitches(instance),
  };
}

// The items that each line took, from units.json of each capture: the pieces by their keep line, the discards by their
// drop line. A line counts only in the captures whose saved lines (lines of units.json: the lines that the extraction
// got, with the lines of gcontext) have its ID, so a line that a later version added is not counted in older captures.
// No parse of before/rules.md: an old capture keeps it in a form that the parser refuses now. A discard that code made
// counts for no line. last: the newest 3 texts.
type Units = { pieces?: { line?: unknown; text?: unknown }[]; discards?: { line?: unknown; what?: unknown; reason?: unknown }[]; lines?: { keep?: { id: string }[]; ban?: { id: string }[] } };
export async function rulesExamples(instance: string): Promise<RulesExamples> {
  const lines: Record<string, LineExamples> = {};
  let captures = 0;
  for (const capture of (await capturesOf(instance)).reverse()) {
    let units: Units;
    try { units = JSON.parse(await readFile(resolve(capture.dir, "units.json"), "utf8")); } catch { continue; }
    captures += 1;
    const had = new Set([...(units.lines?.keep ?? []), ...(units.lines?.ban ?? [])].map((line) => line.id));
    for (const id of had) lines[id] ??= { count: 0, last: [] };
    const items = [
      ...(units.pieces ?? []).map((piece) => ({ line: piece.line, text: piece.text })),
      ...(units.discards ?? []).filter((item) => !(typeof item.reason === "string" && item.reason.startsWith(REFUSED))).map((item) => ({ line: item.line, text: item.what })),
    ];
    for (const item of items) {
      if (typeof item.line !== "string" || !had.has(item.line)) continue;
      const entry = lines[item.line]!;
      entry.count += 1;
      if (entry.last.length < 3 && typeof item.text === "string") entry.last.push(item.text);
    }
  }
  return { captures, lines };
}

// The save of the page: the whole new text, and base, the text that the page read. The lock of the handbook with no wait:
// a capture holds it, and a capture fails when the rules change during it, so the save waits for no capture and refuses.
// Then rules.md must still be base, else another tab or an editor changed it. A text that saveProblem refuses is not
// written. The new text goes into a file next to rules.md, and a rename puts it in place, so a crash leaves the old
// file or the new one, never half of one.
const Save = z.object({ instance: z.string().min(1), text: z.string().max(200000), base: z.string() });
export async function saveRules(body: unknown): Promise<RulesView> {
  const request = Save.parse(body);
  const paths = existingInstance(request.instance);
  let lock: Awaited<ReturnType<typeof takeLock>>;
  try { lock = await takeLock(paths.lock, 0); }
  catch (error) { if (lockHeld(paths.lock)) throw new Error(CAPTURE_RUNNING); throw error; }
  try {
    // The first rules of a handbook of Start a handbook come from its agent (PUT /rules/<name>), not from this page.
    if (!existsSync(paths.rules)) throw new Error("This handbook has no rules yet.");
    if (await readFile(paths.rules, "utf8") !== request.base) throw new Error(CHANGED_ELSEWHERE);
    const problem = saveProblem(request.text, GCONTEXT_IDS, request.base);
    if (problem) throw new Error(problem);
    if (request.text !== request.base) {
      const next = `${paths.rules}.page-${process.pid}.next`;
      await writeFile(next, request.text);
      await rename(next, paths.rules);
    }
  } finally { await lock.release(); }
  return rulesView(request.instance);
}
