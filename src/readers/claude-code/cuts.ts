import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { z } from "zod";
import type { AdapterInput, RecordLine } from "../../gateway/contracts/connection.js";
import { existingInstance } from "../../gateway/state/paths.js";
import { insideProject, recordRevision } from "./records.js";

// claude-code/2: the reader of Claude Code transcripts. Claude Code 2.1 keeps a resume and a
// compaction in the same transcript file. One file can hold several sessions: a gap of more than 30 minutes between
// two timed lines ends a session, and so does a close mark of the handbook (CloseMark). Each session is one row, one
// capture, and one ID: the transcript ID and the time of its first timed line. A captured session never changes,
// because later activity comes after a gap or a close and is a new session.
export const QUIET_MS = 30 * 60_000;
export const claudeReader = (adapter: string) => adapter === "claude-code/2" || adapter === "claude-code/3";

// The path of one session: the transcript file, "#", and the key of the session. The viewer and the command use it.
const CUT = /^(.+\.jsonl)#(\d{8}T\d{6}Z)$/;
export const cutPath = (file: string, key: string) => `${file}#${key}`;
export function splitCutPath(path: string): { file: string; key?: string } {
  const match = CUT.exec(path);
  return match ? { file: match[1]!, key: match[2]! } : { file: path };
}
export const keyOf = (time: number) => new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
export function timeOf(value: unknown): number | null {
  const raw = value && typeof value === "object" ? (value as { timestamp?: unknown }).timestamp : undefined;
  const time = typeof raw === "string" ? Date.parse(raw) : NaN;
  return Number.isFinite(time) ? time : null;
}
const object = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
export const isMessage = (value: unknown) => { const line = object(value); return line.isSidechain !== true && (line.type === "user" || line.type === "assistant"); };

// The sessions of an ordered list. A session ends at its last timed item. An untimed item joins the session of the next
// timed item: Claude Code writes untimed metadata at a resume, before its first message. Untimed items after the last
// timed item belong to no session yet: Claude Code appends them at exit, so they must not change a captured session.
// A gap counts from the newest time so far, because a few lines arrive out of time order.
// end: the count of items of a span at its close, from a close mark, counted from the first item of the span. The span
// ends at that item when it is a timed item of the span, and it is closed: the next timed item starts a new span, also
// within 30 minutes. Else the mark cuts nothing.
export type Span = { from: number; to: number; first: number; newest: number; closed?: boolean };
export function spans<T>(items: T[], time: (item: T) => number | null, end?: (span: Span) => number | undefined): Span[] {
  const found: Span[] = [];
  let current: Span | undefined;
  let last: number | undefined;
  items.forEach((item, index) => {
    const at = time(item);
    if (at === null) return;
    if (current && (current.closed || at - current.newest > QUIET_MS)) { found.push(current); current = undefined; }
    if (!current) {
      current = { from: found.length ? found.at(-1)!.to + 1 : 0, to: index, first: at, newest: at };
      const count = end?.(current);
      last = count === undefined ? undefined : current.from + count - 1;
    } else { current.to = index; current.newest = Math.max(current.newest, at); }
    if (index === last) current.closed = true;
  });
  if (current) found.push(current);
  return found;
}

// A close mark: the user closed an open session by hand, so it can be captured at once (the action close of the
// viewer). One file for each mark in <state folder>/closed-sessions/, never in the transcript. The session with this
// key ends after its first `lines` lines, as it was at the close, and it is done. The count starts at the first line of
// the session, so it also fits a copy of the session bytes (record-snapshots/, session/ of a capture), which has the
// same file name and the same first key. The transcript is append only, so the lines do not move.
export const CloseMark = z.object({
  transcript: z.string().min(1), key: z.string().regex(/^\d{8}T\d{6}Z$/), lines: z.number().int().min(1),
  newest: z.string(), closedAt: z.string(),
});
export type CloseMark = z.infer<typeof CloseMark>;
const closedFolder = (instance: string) => resolve(existingInstance(instance).root, "closed-sessions");
// The close marks of a handbook. A mark file that does not read is skipped: it cuts nothing.
export async function closeMarks(instance: string): Promise<CloseMark[]> {
  const folder = closedFolder(instance);
  if (!existsSync(folder)) return [];
  const marks: CloseMark[] = [];
  for (const name of (await readdir(folder)).filter(name => name.endsWith(".json")).sort()) {
    try { marks.push(CloseMark.parse(JSON.parse(await readFile(resolve(folder, name), "utf8")))); }
    catch { /* A mark that does not read cuts nothing. */ }
  }
  return marks;
}
// Writes the close mark of one open session: <transcript id>-<key>.json. The exclusive write refuses a second mark.
export async function writeCloseMark(instance: string, cut: ClaudeCut): Promise<string> {
  const folder = closedFolder(instance);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const transcript = basename(cut.file);
  const file = resolve(folder, `${basename(transcript, ".jsonl").replace(/[^A-Za-z0-9._-]/g, "_")}-${cut.key}.json`);
  const mark: CloseMark = { transcript, key: cut.key, lines: cut.lines, newest: new Date(cut.newest).toISOString(), closedAt: new Date().toISOString() };
  try { await writeFile(file, `${JSON.stringify(mark, null, 2)}\n`, { flag: "wx", mode: 0o600 }); }
  catch (error) { throw (error as NodeJS.ErrnoException).code === "EEXIST" ? new Error("This session is already closed.") : error; }
  return file;
}

// lines: the count of lines of the session, from its first line. closed: a close mark ended the session.
export type ClaudeCut = {
  file: string; key: string; path: string; record: AdapterInput; bytes: Buffer; revision: string;
  newest: number; lines: number; closed: boolean; folders: string[]; branches: string[];
};
// The cut of a record, from the read that made the record. The final-session check then compares the same bytes.
const known = new WeakMap<AdapterInput, ClaudeCut>();

type Line = { index: number; start: number; end: number; value?: unknown };
// The strict read of a transcript: stable bytes, a final newline, UTF-8, and JSON on each line that is not empty.
export async function readTranscript(file: string) {
  const bytes = await readFile(file);
  if (!bytes.equals(await readFile(file))) throw new Error("The transcript changed while reading. Refresh its preview.");
  if (!bytes.length || bytes[bytes.length - 1] !== 10) throw new Error("The transcript has no complete final line. Wait for Claude to finish writing it.");
  new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const lines: Line[] = [];
  for (let start = 0, index = 0; start < bytes.length; index += 1) {
    const end = bytes.indexOf(10, start) + 1;
    const raw = bytes.subarray(start, end).toString("utf8");
    let value: unknown;
    if (raw.trim()) try { value = JSON.parse(raw); } catch { throw new Error(`${basename(file)} line ${index + 1} is not JSON.`); }
    lines.push({ index, start, end, value });
    start = end;
  }
  return { bytes, lines };
}

// Every session of one transcript, in file order. A session needs a main message: a stretch of metadata only is no
// session. A file error stops the whole file. A session error, such as another working folder, stays with that session.
// The record of a session holds only its lines, numbered from 1, as in a copy of its bytes.
// closes: the close marks of the handbook. A mark counts for the transcript of its file name and the session of its key.
export async function readClaudeCuts(path: string, project?: string, closes: CloseMark[] = []): Promise<Array<{ key: string; path: string; cut?: ClaudeCut; error?: unknown }>> {
  const file = await realpath(path);
  const { bytes, lines } = await readTranscript(file);
  const name = basename(file);
  const ends = new Map(closes.filter(mark => mark.transcript === name).map(mark => [mark.key, mark.lines]));
  const found = spans(lines, line => line.value === undefined ? null : timeOf(line.value), span => ends.get(keyOf(span.first)))
    .filter(span => lines.slice(span.from, span.to + 1).some(line => isMessage(line.value)));
  if (!found.length && lines.some(line => isMessage(line.value))) throw new Error("The transcript has no valid time.");
  return found.map(span => {
    const key = keyOf(span.first);
    try {
      const own = lines.slice(span.from, span.to + 1);
      const records: RecordLine[] = own.flatMap(line => line.value === undefined ? [] : [{ origin: `${name}#${line.index - span.from + 1}`, value: line.value }]);
      const messages = records.filter(({ value }) => isMessage(value)).map(({ value }) => object(value));
      const folders = [...new Set(messages.flatMap(value => typeof value.cwd === "string" ? [value.cwd] : []))];
      if (project) {
        if (!folders.length) throw new Error("This session has no messages. It can only be discarded.");
        // A session can move between machines with the repository: a folder with a part named as the project is the same project.
        const named = basename(resolve(project));
        const outside = folders.find(folder => !insideProject(folder, project) && !folder.split("/").includes(named));
        if (outside) throw new Error(`This session ran in another folder (${outside}). It can only be discarded.`);
      }
      const part = Buffer.from(bytes.subarray(own[0]!.start, own.at(-1)!.end));
      const record: AdapterInput = { id: basename(file, ".jsonl"), file, records, assets: [] };
      const cut: ClaudeCut = { file, key, path: cutPath(file, key), record, bytes: part, revision: recordRevision(part), newest: span.newest,
        lines: own.length, closed: !!span.closed, folders,
        branches: [...new Set(messages.flatMap(value => typeof value.gitBranch === "string" ? [value.gitBranch] : []))] };
      known.set(record, cut);
      return { key, path: cut.path, cut };
    } catch (error) { return { key, path: cutPath(file, key), error }; }
  });
}

// One session by its path. A transcript path with no key works when the file holds exactly one session.
export async function readClaudeCut(path: string, project?: string, closes?: CloseMark[]): Promise<ClaudeCut> {
  const { file, key } = splitCutPath(path);
  const cuts = await readClaudeCuts(file, project, closes);
  const chosen = key ? cuts.find(item => item.key === key) : cuts.length === 1 ? cuts[0] : undefined;
  if (!chosen) {
    if (key) throw new Error("This session is not in the transcript. Refresh the sessions.");
    throw new Error(cuts.length ? `This transcript holds ${cuts.length} sessions. Select one: ${cuts.map(item => item.path).join(", ")}.` : "This transcript holds no session yet.");
  }
  if (chosen.error) throw chosen.error;
  return chosen.cut!;
}

// The cut of a record: from its own read, else from the file again by the key of its first timed line. The file is the
// transcript, or a copy of the bytes of one session in a snapshot or a capture trace. closes: reads the close marks of
// the handbook, only when the file is read again. A copy of a closed session finds its mark by its file name and key.
export async function cutOfRecord(input: AdapterInput, closes?: () => Promise<CloseMark[]>): Promise<ClaudeCut> {
  const cached = known.get(input);
  if (cached) return cached;
  const first = input.records.map(record => timeOf(record.value)).find(time => time !== null);
  if (first === undefined || first === null) throw new Error("The session has no valid time.");
  return readClaudeCut(cutPath(input.file, keyOf(first)), undefined, await closes?.());
}
