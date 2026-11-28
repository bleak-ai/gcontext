import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { AdapterInput } from "../gateway/contracts/connection.js";
import type { Source } from "../gateway/contracts/source.js";
import { existingInstance } from "../gateway/state/paths.js";
import { parseRules } from "../gateway/state/rules.js";
import type { SavedInput } from "./inputs.js";
import { checkedBrief, editPath, expand, finalSessionReader, inLocation, listed, located, requestFor, senderFor, sessionProgress, signalsFor, titleFor, type PackageProgress } from "./capture-selection.js";
import { isMessage, keyOf, spans, splitCutPath, timeOf, type CloseMark } from "./claude-code/cuts.js";
import { conversationProgress, mainMessage, messageFact, closeRevision, originOf as partOrigin, partsByOrigin, progressOf, listContext, type ConversationFacts, type ListContext } from "./claude-code/conversation.js";
import { originOf } from "./claude-code/records.js";
import type { SessionSignals } from "./claude-code/signals.js";
import { cacheCode, cacheOn, fileKey, readCache, sameFile, writeCache } from "./file-cache.js";

// The session rows of a listing: the records action of the viewer, gcontext inbox, and the maps action of the viewer.
// A row has two parts.
// 1. The part that depends only on the record file and the reader: the source ID, times, counts, title, work signals,
//    and for each main message its ID, a short content hash, its line, its time, its count of source parts, and the
//    first line of its first part. For claude-code/3 it is cached in <state folder>/cache/rows/<input id>/<hash of the
//    path>.json, keyed by the path, the size, the times, and the inode of the file, the project of the input, the reader,
//    and the version of the reader code (file-cache.ts). It holds no text of the record beyond the first line (140
//    characters at most) of each message and the title: about 3% of the size of the record.
// 2. The part that depends on gcontext state: captures, marks, discards, close marks, since. It is computed again at
//    each listing from part 1, with no read of the record (progressOf of claude-code/conversation.ts).
// A changed file has another key, so it is read again at once. A file that changes during its read is not cached.
// GCONTEXT_ROW_CACHE=off reads every record at each listing, as before the cache.

// The row source: what a row shows of the source of the session.
export type RowSource = { id: string; startedAt?: string; endedAt?: string; parts: number; excluded: number; first: string };
// The facts of one row. signals: lazy, because gcontext inbox does not show them.
export type RowFacts = {
  source: RowSource; title?: string; signals: () => SessionSignals; origin: string; rawRevision?: string; conversation: boolean;
  // request: a request of the owner (Ask on the Handbook tab). The row shows the mark Request.
  request?: true;
  // sender: the agent name of a session package (senderFor of capture-selection.ts).
  sender?: string;
  progress?: PackageProgress & { discarded?: boolean; deleted?: boolean };
};
// One session of a listed file. read: its row facts, or "deleted" (a deleted conversation) or "hidden" (it starts
// before since). With no read, error says why the session does not read.
export type SessionEntry = { path: string; error?: unknown; read?: (hidden: (time?: string) => boolean) => Promise<RowFacts | "deleted" | "hidden"> };

const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const firstLine = (text: string) => (text.split("\n").find((line) => line.trim() !== "") ?? "").trim().slice(0, 140);
export function rowSource(source: Source): RowSource {
  return { id: source.id, ...(source.startedAt && { startedAt: source.startedAt }), ...(source.endedAt && { endedAt: source.endedAt }),
    parts: source.paragraphs.length, excluded: source.excluded.reduce((sum, group) => sum + group.origins.length, 0), first: firstLine(source.paragraphs[0]!.text) };
}

// The sessions of one listed file. The claude-code/3 reader uses the row cache. Every other reader, and every reader
// with GCONTEXT_ROW_CACHE=off, reads the file.
export async function sessionEntries(instance: string, input: SavedInput, file: string, context: ListContext): Promise<SessionEntry[]> {
  if (input.adapter === "claude-code/3" && cacheOn()) return conversationEntries(instance, input, file, context);
  return (await listed(input, file, context.closes)).map(({ path, selection, error }) => ({ path, error, ...(selection && { read: async (hidden: (time?: string) => boolean) => {
    const { source: fullSource, record, cut } = selection;
    const conversation = input.adapter === "claude-code/3" ? await conversationProgress(instance, record) : undefined;
    if (conversation?.deleted) return "deleted" as const;
    const source = conversation?.source ?? fullSource;
    // since of settings.json applies to every session, also to an open one.
    if (hidden(conversation ? source.endedAt : source.startedAt)) return "hidden" as const;
    const progress = conversation ?? (finalSessionReader(input.adapter) ? await sessionProgress(instance, input.adapter, record) : undefined);
    const title = titleFor(input.adapter, record);
    return { source: rowSource(source), ...(title && { title }), signals: () => signalsFor(input.adapter, record, cut?.revision),
      origin: cut ? originOf(cut.folders, cut.branches, input.project) : "", ...(cut && { rawRevision: cut.revision }), conversation: !!conversation, ...(progress && { progress }),
      ...(requestFor(input.adapter, record) && { request: true as const }), ...(senderFor(input.adapter, record) && { sender: senderFor(input.adapter, record)! }) };
  } }) }));
}

// The cached part of a claude-code/3 conversation. messages: [ID, short content hash, line, time, count of source
// parts, first line of the first part]. times and kinds: for each line of the file, its time, and 0 (no message), 1 (a
// message that is not a main message), or 2 (a main message), for the old claude-code/2 marks of one session.
type Conversation = {
  path: string; sourceId: string; startedAt?: string; endedAt?: string; excluded: number; revision: string; title?: string;
  signals: SessionSignals | { error: string }; messages: Array<[string, string, number, number | null, number, string]>; times: Array<number | null>; kinds: string;
};
type Entry = Conversation | { error: string } | { empty: true };
const valid = (value: unknown): value is Entry => {
  const entry = value as Record<string, unknown> | null;
  if (!entry || typeof entry !== "object") return false;
  if (typeof entry.error === "string" || entry.empty === true) return true;
  return typeof entry.path === "string" && typeof entry.sourceId === "string" && typeof entry.revision === "string" && typeof entry.excluded === "number"
    && Array.isArray(entry.messages) && entry.messages.every((item) => Array.isArray(item) && item.length === 6) && Array.isArray(entry.times)
    && typeof entry.kinds === "string" && entry.kinds.length === entry.times.length && !!entry.signals && typeof entry.signals === "object";
};

function conversationOf(record: AdapterInput, source: Source, path: string): Conversation {
  const parts = partsByOrigin(source);
  const firsts = new Map<string, string>();
  for (const part of source.paragraphs) if (!firsts.has(partOrigin(part))) firsts.set(partOrigin(part), firstLine(part.text));
  const lineOf = (origin: string) => Number(origin.slice(origin.lastIndexOf("#") + 1));
  const count = record.records.reduce((most, line) => Math.max(most, lineOf(line.origin)), 0);
  const times: Array<number | null> = Array.from({ length: count }, () => null);
  const kinds = Array.from({ length: count }, () => "0");
  for (const line of record.records) {
    const index = lineOf(line.origin) - 1;
    times[index] = timeOf(line.value);
    kinds[index] = mainMessage(line) ? "2" : isMessage(line.value) ? "1" : "0";
  }
  let signals: Conversation["signals"];
  try { signals = signalsFor("claude-code/3", record, undefined); } catch (error) { signals = { error: message(error) }; }
  const title = titleFor("claude-code/3", record);
  return { path, sourceId: source.id, ...(source.startedAt && { startedAt: source.startedAt }), ...(source.endedAt && { endedAt: source.endedAt }),
    excluded: source.excluded.reduce((sum, group) => sum + group.origins.length, 0), revision: closeRevision(record), ...(title && { title }), signals,
    messages: record.records.filter(mainMessage).map((line) => { const fact = messageFact(line); return [fact.id, fact.hash, lineOf(line.origin), timeOf(line.value), parts.get(line.origin) ?? 0, firsts.get(line.origin) ?? ""]; }),
    times, kinds: kinds.join("") };
}

// The cached part of one claude-code/3 record file, from the cache or from one read of the file. key: the key of the
// cache file, with the size and times of the record file.
async function conversationEntry(instance: string, input: SavedInput, file: string): Promise<{ entry: Entry; key: unknown }> {
  const before = await stat(file);
  const key = { kind: "conversation", code: cacheCode(), adapter: input.adapter, project: input.project ?? "", file, record: fileKey(before) };
  const cacheFile = resolve(existingInstance(instance).root, "cache", "rows", input.id, digest(file).slice(0, 32) + ".json");
  const cached = await readCache<Entry>(cacheFile, key);
  if (valid(cached)) return { entry: cached, key };
  let entry: Entry;
  try {
    const found = (await listed(input, file))[0];
    entry = found?.selection ? conversationOf(found.selection.record, found.selection.source, found.path) : { empty: true };
  } catch (error) { entry = { error: message(error) }; }
  // A file that changed during its read is not cached: the next listing reads it again.
  try { if (sameFile(before, await stat(file))) await writeCache(cacheFile, key, entry); } catch { /* The file went. */ }
  return { entry, key };
}

// The facts of the progress, from the cached part.
function factsOf(entry: Conversation): ConversationFacts {
  const name = basename(entry.path);
  return {
    sourceId: entry.sourceId, file: entry.path, revision: entry.revision,
    messages: entry.messages.map(([id, hash, line, time, parts]) => ({ id, hash, origin: `${name}#${line}`, time, parts })),
    // The claude-code/2 sessions of the file, as readClaudeCuts of claude-code/cuts.ts cuts them, from the lines.
    sessions: async (closes: CloseMark[]) => {
      const ends = new Map(closes.filter((mark) => mark.transcript === name).map((mark) => [mark.key, mark.lines]));
      const lines = entry.times.map((_, index) => index);
      const found = spans(lines, (index) => entry.times[index] ?? null, (span) => ends.get(keyOf(span.first)))
        .filter((span) => entry.kinds.slice(span.from, span.to + 1).split("").some((kind) => kind !== "0"));
      if (!found.length && /[12]/.test(entry.kinds)) throw new Error("The transcript has no valid time.");
      const ids = new Map(entry.messages.map(([id, , line]) => [line - 1, id]));
      return found.map((span) => ({ name: `${name}#${keyOf(span.first)}`, ids: lines.slice(span.from, span.to + 1).flatMap((index) => entry.kinds[index] === "2" ? [ids.get(index)!] : []) }));
    },
  };
}

// The row source of a conversation: the pending messages, or the whole conversation with no pending part.
function conversationSource(entry: Conversation, pending: Set<string> | undefined, parts: number | undefined): RowSource {
  const name = basename(entry.path);
  const counted = pending && parts ? entry.messages.filter(([, , line]) => pending.has(`${name}#${line}`)) : entry.messages;
  return { id: entry.sourceId, ...(entry.startedAt && { startedAt: entry.startedAt }), ...(entry.endedAt && { endedAt: entry.endedAt }),
    parts: counted.reduce((sum, item) => sum + item[4], 0), excluded: entry.excluded, first: counted.find((item) => item[4] > 0)?.[5] ?? "" };
}

async function conversationEntries(instance: string, input: SavedInput, file: string, context: ListContext): Promise<SessionEntry[]> {
  await inLocation(input, splitCutPath(expand(file)).file);
  const { entry } = await conversationEntry(instance, input, file);
  if ("error" in entry) throw new Error(entry.error);
  if ("empty" in entry) return [];
  return [{ path: entry.path, read: async (hidden) => {
    const { pending, parts, ...progress } = await progressOf(instance, factsOf(entry), new Date(), context);
    if (progress.deleted) return "deleted";
    const source = conversationSource(entry, pending, parts);
    if (hidden(source.endedAt)) return "hidden";
    const signals = entry.signals;
    if ("error" in signals) throw new Error(signals.error);
    return { source, ...(entry.title && { title: entry.title }), signals: () => signals, origin: "", conversation: true, progress };
  } }];
}

// The revisions of the saved preanalyses of a maps listing. A done preanalysis compares the revisions of its inputs with
// the revisions of now, and they need the preview of the session: a read of the whole record. For claude-code/3 they are
// cached in <state folder>/cache/maps/<input id>/<hash of the path>.json, keyed by the cached part of the record, the
// pending messages (from the gcontext state of now), the saved source edit (its size and times), the input, and the
// code. Any change of these reads the preview again. The key does not hold rules.md: it does not change the revisions,
// and a rules.md that does not read stops every preview, so then no revision comes from the cache.
export type Revisions<T> = (input: SavedInput, path: string, compute: () => Promise<T>) => Promise<T>;
export async function cachedRevisions<T>(instance: string): Promise<Revisions<T> | undefined> {
  if (!cacheOn()) return undefined;
  try { checkedBrief(parseRules(await readFile(existingInstance(instance).rules, "utf8")).brief); } catch { return undefined; }
  let context: ListContext;
  try { context = await listContext(instance); } catch { return undefined; }
  return async (input, path, compute) => {
    if (input.adapter !== "claude-code/3") return compute();
    let key: string;
    try {
      const file = splitCutPath(expand(path)).file;
      await inLocation(input, file);
      const { entry, key: record } = await conversationEntry(instance, input, file);
      if (!("revision" in entry)) return compute();
      const progress = await progressOf(instance, factsOf(entry), new Date(), context);
      const edit = editPath(instance, input.id, entry.path);
      const state = progress.label === "problem" ? "problem" : progress.parts ? digest([...progress.pending!].sort()) : "none";
      key = JSON.stringify({ code: cacheCode(), input: located(input), path, record, state, edit: existsSync(edit) ? fileKey(await stat(edit)) : null });
    } catch { return compute(); }
    const cacheFile = resolve(existingInstance(instance).root, "cache", "maps", input.id, digest(path).slice(0, 32) + ".json");
    const list = { kind: "maps", code: cacheCode() };
    const saved = await readCache<Array<{ key: string; revisions: T }>>(cacheFile, list);
    const known = Array.isArray(saved) ? saved.filter((item) => item && typeof item.key === "string") : [];
    const hit = known.find((item) => item.key === key);
    if (hit) return hit.revisions;
    const revisions = await compute();
    // The last 8 states of the record, so a change back finds its revisions.
    await writeCache(cacheFile, list, [{ key, revisions }, ...known.filter((item) => item.key !== key)].slice(0, 8));
    return revisions;
  };
}
