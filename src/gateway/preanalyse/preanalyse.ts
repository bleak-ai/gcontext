// The Preanalyse of one session: one model call that says what happened in the session. The
// Preanalyse button of the viewer (viewer/server/actions.ts, the actions map and maps) and gcontext preanalyse
// (src/cli/gcontext.ts) run this same code, so both write and read the same files under maps/ of the state folder.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { withModelRecords, type ModelRecord } from "../../models/records.js";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import type { LlmProvider } from "../../models/provider.js";
import { parseJson, selectProvider } from "../../models/provider.js";
import { closeMarks } from "../../readers/claude-code/cuts.js";
import { hash, inspectSource, recordKey, savedInput, selected, signalsFor, type Preview } from "../../readers/capture-selection.js";
import { adapterByName } from "../../readers/index.js";
import type { SavedInput } from "../../readers/inputs.js";
import { cachedRevisions, type Revisions } from "../../readers/row-cache.js";
import type { Source } from "../contracts/source.js";
import { systemText } from "../extraction/extraction.js";
import { existingInstance } from "../state/paths.js";
import { readSettings } from "../state/settings.js";
import { tracedStep } from "../timings.js";
import { agentLabel } from "../agents/senders.js";
// The OpenInference name of the session attribute (otlp.ts), as text: this file does not import the exporter.
const SESSION_ID = "session.id";
import { MAP_LIMIT, MAP_VERSION, MapAnswer, MapRefusal, citedEntries, looseAnswer, mapNotes, type MapInput, type MapResult, type MapRevisions, type RecordMap, type SavedMap } from "./contract.js";

// The label of the call for the model runner (src/models/runner.ts): replay, record, and stub find the answer of a
// preanalysis by it.
export const MAP_LABEL = "preanalyse";
// The system text of the call. Its hash is a revision of each saved preanalysis.
export const MAP_PROMPT = readFileSync(new URL("./prompt.md", import.meta.url), "utf8");
const CONTEXT_PROMPT = readFileSync(new URL("./context.md", import.meta.url), "utf8");
// The preanalyses that gcontext preanalyse runs at the same time. The job of the viewer has the same number (MAP_LANES
// of viewer/server/route.ts). The route does not import it: Vite bundles the route into its config.
export const MAP_LANES = 4;

// The JSON schema of the answer, as the prompt gives it to the model.
export const mapSchema = () => z.toJSONSchema(MapAnswer, { target: "draft-7" });

// The texts of the one call: the system text of prompt.md with the about of the reader, and the prompt with the
// entries of the session as one JSON value and the answer format. The source goes as numbered entries, so an item can
// cite them. Nothing of the handbook goes in. The entries are data: prompt.md says so.
export function mapCall(input: MapInput, prompt: string): { system: string; prompt: string; characters: number } {
  const system = systemText(prompt, input.about) + (input.source.context?.length ? `\n\n${CONTEXT_PROMPT}` : "");
  const data = { entries: input.source.paragraphs.map((part) => ({ entry: part.index, ...(part.kind && { kind: part.kind }), text: part.text })),
    ...(input.source.context?.length && { earlierContext: input.source.context.map(part => ({ kind: part.kind, text: part.text })) }) };
  const text = `## Input\n${JSON.stringify(data, null, 2)}\n\n## Answer\nReturn only one JSON value that matches this JSON Schema. Use the exact field names. No Markdown, no other text.\n${JSON.stringify(mapSchema())}`;
  return { system, prompt: text, characters: system.length + text.length };
}

// The preanalysis: one model call, with no correction call and no retry. It reads no file: runPreanalyse passes
// MAP_PROMPT. An input over MAP_LIMIT is refused before the call (MapRefusal). Only an answer that is not JSON fails.
// Any JSON answer is a preanalysis (looseAnswer), and the cited entries that are not in the session are notes
// (mapNotes). The call sends no response_format: with it, the provider of src/models/provider.ts makes a second call
// when the answer is not JSON. The answer format is in the prompt, and the text is parsed here.
export async function mapSession(input: MapInput, deps: { llm: LlmProvider; prompt: string }): Promise<MapResult> {
  const call = mapCall(input, deps.prompt);
  if (call.characters > MAP_LIMIT) throw new MapRefusal(call.characters, MAP_LIMIT);
  const response = await deps.llm.generate({ system: call.system, prompt: call.prompt }) as { data?: unknown; text?: unknown; provider?: unknown; model?: unknown; usage?: Record<string, unknown> } | null;
  const text = typeof response?.text === "string" ? response.text : "";
  const meta = { provider: String(response?.provider ?? ""), model: String(response?.model ?? ""), ...(response?.usage && { usage: response.usage }), text };
  const json = response?.data !== undefined ? { ok: true as const, value: response.data } : parseJson(text);
  if (!json.ok) return { ok: false, errors: ["the answer is not JSON"], ...meta };
  const answer = looseAnswer(json.value);
  return { ok: true, answer, notes: mapNotes(answer, input), ...meta };
}

// The saved preanalyses of one record: <state folder>/maps/v2/<input id>/<record key>/<started>.json, one file for each
// Preanalyse request, so a saved answer is never replaced. The newest file is the preanalysis of the record. A
// one-record location has the key ".", so its folder is record. The map/1 files of <state folder>/maps/v1/ and the old
// check answers of <state folder>/checks/ stay as they are and are not read.
export const mapsFolder = (instance: string, input: SavedInput) => resolve(existingInstance(instance).root, "maps", MAP_VERSION.replace("map/", "v"), input.id);
export function mapFolder(instance: string, input: SavedInput, path: string): string {
  const key = recordKey(input, path);
  return resolve(mapsFolder(instance, input), key === "." ? "record" : key);
}
// The newest saved preanalysis of a record folder, or undefined.
async function newestMap(folder: string): Promise<SavedMap | undefined> {
  if (!existsSync(folder)) return undefined;
  const name = (await readdir(folder)).filter((item) => item.endsWith(".json")).sort().at(-1);
  return name ? JSON.parse(await readFile(resolve(folder, name), "utf8")) as SavedMap : undefined;
}

// The input of one preanalysis and its revisions, from the view of the preview (the source with its saved edit) and
// the about of the reader. Nothing of the handbook: no file, no folder, and no line of rules.md.
function mapInput(view: Preview): { context: MapInput; revisions: MapRevisions } {
  const context: MapInput = { about: adapterByName(view.adapter).about, source: view.source };
  return { context, revisions: {
    session: hash(view.original), edits: view.edited ? hash(view.source) : null, adapter: hash(context.about),
    prompt: hash(MAP_PROMPT + (view.source.context?.length ? CONTEXT_PROMPT : "")), schema: hash([MAP_VERSION, mapSchema()]),
  } };
}
const REVISIONS: Array<keyof MapRevisions> = ["session", "edits", "adapter", "prompt", "schema"];
// The first 200 characters of each cited entry, so the saved file names the evidence with no other read.
function evidenceOf(answer: MapAnswer, source: Source): Record<string, string> {
  const cited = new Set(citedEntries(answer));
  return Object.fromEntries(source.paragraphs.filter((part) => cited.has(part.index)).map((part) => [String(part.index), `${part.kind ? `${part.kind}: ` : ""}${part.text}`.slice(0, 200)]));
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error);

// The preanalysis of one record: exactly one model call, with no correction call and no retry. It reads the source as
// Preview shows it, so a saved source edit applies, and the about of the reader. It does not read the handbook: nothing
// of the handbook and no line of rules.md goes into the call. The call goes to the model runner (src/models/runner.ts)
// with the label preanalyse and the model of settings.json. The revisions of the inputs are computed before the call,
// so a result whose inputs changed during the call reads as older. An input over the limit is refused before the call.
// Any JSON answer is a preanalysis, with a note for each cited entry that is not in the session. Only an answer that is
// not JSON fails. The preanalysis writes only its own new file under maps/: it does not capture, discard, or change the
// handbook, and it does not enter the capture or the trace. It takes an open session. It returns the saved file. A
// session that does not read throws before any write. deps.llm: only a proof passes it, to give a stub provider.
export async function runPreanalyse(request: { instance: string; input: string; path: string }, deps: { llm?: LlmProvider } = {}): Promise<SavedMap> {
  const input = await savedInput(request.instance, request.input);
  const model = readSettings(request.instance).model;
  const { view } = await inspectSource(request);
  const { context, revisions } = mapInput(view);
  const found = await selected(input, request.path, await closeMarks(request.instance));
  const signals = signalsFor(input.adapter, found.record, found.cut?.revision);
  const started = new Date().toISOString();
  const folder = mapFolder(request.instance, input, request.path);
  const file = resolve(folder, `${started.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}.json`);
  const characters = mapCall(context, MAP_PROMPT).characters;
  const attempts: ModelRecord[] = [];
  const base = { version: MAP_VERSION, input: input.id, path: request.path, session: view.source.id, started, revisions, size: { characters, limit: MAP_LIMIT }, signals, attempts };
  const save = async (value: SavedMap) => {
    await mkdir(folder, { recursive: true });
    await writeFile(file + ".next", `${JSON.stringify(value, null, 2)}\n`);
    await rename(file + ".next", file);
    return value;
  };
  if (characters > MAP_LIMIT) return save({ ...base, state: "failed", time: started, calls: 0, refused: true, error: new MapRefusal(characters, MAP_LIMIT).message });
  await save({ ...base, state: "pending", time: started, calls: 0 });
  // sent: the request went to the model runner. A runner that does not start makes a failed preanalysis with no call.
  let sent = false;
  try {
    // Only a confirmed preanalysis enables the runner here.
    let llm = deps.llm;
    if (!llm) { process.env.GCONTEXT_MODEL_PROVIDER ||= "claude"; llm = selectProvider(MAP_LABEL, model); }
    sent = true;
    // The agent that sent the session, for the trace only (src/gateway/agents/senders.ts).
    const agent = process.env.GCONTEXT_OTLP_URL ? await agentLabel(request.instance, input, view) : undefined;
    // The call is its own trace in Phoenix when GCONTEXT_OTLP_URL is set (timings.ts, tracedStep). No timings.json.
    const result = await tracedStep("preanalyse", { [SESSION_ID]: view.source.id, handbook: request.instance, ...(agent && { agent }) }, () => withModelRecords({ records: attempts, changed: () => {
      writeFileSync(file + ".next", JSON.stringify({ ...base, state: "pending", time: started, calls: attempts.length }, null, 2) + "\n");
      renameSync(file + ".next", file);
    } }, () => mapSession(context, { llm: llm!, prompt: MAP_PROMPT })));
    const meta = { provider: result.provider, model: result.model, ...(result.usage && { usage: result.usage }), text: result.text };
    if (!result.ok) return save({ ...base, ...meta, state: "failed", time: new Date().toISOString(), calls: 1, errors: result.errors, error: "The answer is not JSON. No correction call was made." });
    return save({ ...base, ...meta, state: "done", time: new Date().toISOString(), calls: 1, answer: result.answer, evidence: evidenceOf(result.answer, view.source), ...(result.notes.length && { notes: result.notes }) });
  } catch (error) {
    const refused = error instanceof MapRefusal;
    return save({ ...base, state: "failed", time: new Date().toISOString(), calls: refused || !sent ? 0 : 1, ...(refused && { refused }), error: message(error) });
  }
}

// A saved preanalysis as the list reads it. A done preanalysis is ready when every revision matches the inputs of now,
// else older, with the revisions that changed. The handbook has no revision here, so a handbook change or an accept
// never makes a preanalysis older. A failed or pending preanalysis shows as it is. The raw answer text stays in the
// file. The list does not carry it. A record that does not read throws.
// revisions: the revisions of a maps listing through the row cache (cachedRevisions of src/readers/row-cache.ts).
async function currentMap(instance: string, input: SavedInput, saved: SavedMap, full = false, revisions?: Revisions<MapRevisions>): Promise<RecordMap> {
  const { text: _text, attempts: _attempts, ...summary } = saved;
  const map = full ? saved : summary;
  if (saved.state !== "done") return { ...map, current: saved.state };
  const compute = async () => mapInput((await inspectSource({ instance, input: input.id, path: saved.path })).view).revisions;
  const now = { revisions: revisions ? await revisions(input, saved.path, compute) : await compute() };
  const changed = REVISIONS.filter((key) => now.revisions[key] !== saved.revisions[key]);
  return { ...map, answer: looseAnswer(saved.answer), evidence: saved.evidence ?? {}, current: changed.length ? "older" : "ready", ...(changed.length && { changed }) };
}

// The newest saved preanalysis of a record folder, when it belongs there: the current version, the same input, and the
// folder of its own path. Each file names its input, so a preanalysis of input A never shows on a row of input B.
async function newestOf(instance: string, input: SavedInput, folder: string): Promise<SavedMap | undefined> {
  const saved = await newestMap(folder);
  if (!saved || saved.version !== MAP_VERSION || saved.input !== input.id || mapFolder(instance, input, saved.path) !== folder) return undefined;
  return saved;
}

// The saved preanalyses of these inputs: the newest preanalysis of each record. Reads files only: no model call, and no
// write. A record that went, or that no longer reads, has no preanalysis. The map/1 files and the old check answers
// are not read.
// The revisions of now come from the row cache when the record and the gcontext state did not change.
export async function savedMaps(instance: string, inputs: SavedInput[]): Promise<RecordMap[]> {
  const found: RecordMap[] = [];
  const revisions = await cachedRevisions<MapRevisions>(instance);
  for (const input of inputs) {
    const folder = mapsFolder(instance, input);
    for (const name of existsSync(folder) ? (await readdir(folder)).sort() : []) {
      try {
        const saved = await newestOf(instance, input, resolve(folder, name));
        if (saved) found.push(await currentMap(instance, input, saved, false, revisions));
      } catch { /* A record that went, or that no longer reads, has no preanalysis. */ }
    }
  }
  return found;
}

// The preanalysis of one session, as the list of the viewer reads it, or undefined with none. Reads files only. A
// session that does not read throws.
export async function preanalysisOf(instance: string, input: SavedInput, path: string): Promise<RecordMap | undefined> {
  const saved = await newestOf(instance, input, mapFolder(instance, input, path));
  return saved && currentMap(instance, input, saved, true);
}
