// settings.json of a handbook: one of the two files that the user edits (the other is rules.md). It names the handbook
// folder, the reader of the sessions, the start time, the model of every call, and the options of the proposal.
// gcontext init writes it. The command and the viewer read it here, at each run, so a change needs no restart.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
import { z } from "zod";
import { NAME, instancePaths, rulesInside } from "./paths.js";

// The idle wait before a Claude Code conversation can be captured. It is not a setting.
export const GAP_MINUTES = 30;
export const DEFAULT_MODEL = "sonnet";

// The readers of settings.json, by the name that the user writes, and the name of the reader in the reader list.
export const READERS = { "claude-code": "claude-code/3", package: "package/1" } as const;
export type ReaderName = keyof typeof READERS;
// The name that the user sees for a reader of the reader list: claude-code/2 gives claude-code.
export const readerName = (id: string): string => id === "claude-code/2" ? "claude-code" : (Object.keys(READERS) as ReaderName[]).find((name) => READERS[name] === id) ?? id;

const ClaudeCodeReader = z.object({
  name: z.literal("claude-code"),
  // The working folder of the project. Its Claude Code transcripts are in ~/.claude/projects/<the folder, encoded>.
  project: z.string().min(1),
}).strict();
const PackageReader = z.object({
  name: z.literal("package"),
  // The folder of the session packages. Absent: <state folder>/inbox.
  location: z.string().min(1).optional(),
}).strict();

export const SettingsFile = z.object({
  handbook: z.string().min(1),
  reader: z.discriminatedUnion("name", [ClaudeCodeReader, PackageReader]),
  // Claude Code messages before this time supply context only. Packages use their start time.
  since: z.string().min(1).optional(),
  // The rules file of the handbook, an absolute path (rulesFile of paths.ts). Absent: rules.md of the state folder.
  rules: z.string().min(1).optional(),
  // true: a capture waits for Accept. Absent: Accept by itself for a handbook with the key rules, else review
  // (reviews of local.ts). With this key or the key rules, the hooks of the project capture each session by themselves.
  review: z.boolean().optional(),
  // Times while automatic capture was off. Messages in a closed window count like messages before since.
  offWindows: z.array(z.object({ from: z.string().min(1), to: z.string().min(1).optional() }).strict()).optional(),
  model: z.string().min(1).optional(),
  grouped: z.boolean().optional(),
  exclude: z.array(z.string()).optional(),
  protect: z.array(z.string()).optional(),
  // Advanced, not written by init: the kinds of source part that a keep line needs (extraction/evidence.ts), and the
  // effort level of the proposal calls (claude -p --effort), or false for the default of claude.
  evidence: z.record(z.string(), z.array(z.string())).optional(),
  effort: z.union([z.string().min(1), z.literal(false)]).optional(),
  // The capture of a session: "steps" (Select,
  // Compare, and Place by Jev, and Write by one Claude call), "two-calls" (the default since 2026-11-18: the extraction
  // call and the proposal call),
  // "filter" (a Jev filter of the session, then the two calls), or
  // "shortlist" (the folder shortlist, then Compare and Write).
  capture: z.enum(["steps", "two-calls", "filter", "shortlist"]).optional(),
  // How the fact index gets its entries: "code" (the default:
  // one entry for each line of information, no model call, facts/lines.ts) or "claude" (one Claude call for each changed
  // part, facts/build.md, the off switch). A change of it makes the next build or capture build the whole index again.
  factIndex: z.enum(["code", "claude"]).optional(),
  // The clients that the person picked at New handbook of the viewer (clients/ of the repo), by ID. The Connection tab
  // shows each one as waiting until an agent of that client registers. init does not write it, and keeps it.
  clients: z.array(z.string().regex(NAME).max(64)).optional(),
  // "empty": the handbook was made by Start a handbook of the viewer, with no rules.
  // The Agents tab shows the Start box while a check of the
  // start is open, and a Claude Code agent gets the kickoff text at the start until the first accepted capture.
  start: z.literal("empty").optional(),
}).strict();
export type SettingsFile = z.infer<typeof SettingsFile>;

// The settings with their defaults: model sonnet, grouped true, no exclude, no protect, capture two-calls, fact index code.
export type FactIndexMode = "code" | "claude";
export type Settings = Omit<SettingsFile, "model" | "grouped" | "exclude" | "protect" | "capture" | "factIndex"> & {
  model: string; grouped: boolean; exclude: string[]; protect: string[]; capture: "steps" | "two-calls" | "filter" | "shortlist"; factIndex: FactIndexMode;
};

export const settingsFile = (name: string) => instancePaths(name).settings;

// gcontext capture --before-since, gcontext inbox --before-since, and gcontext seed-input: for this process, since is as
// absent, so the list, the progress, and the capture of a session agree. settings.json does not change.
let sinceIgnored = false;
export const ignoreSince = (): void => { sinceIgnored = true; };

// The settings of one handbook. A missing file, a file that is not JSON, or a value that does not fit throws, and the
// error names the file and the field.
export function readSettings(name: string): Settings {
  const file = settingsFile(name);
  if (!existsSync(file)) throw new Error(`The handbook ${name} has no settings.json (${file}). Run gcontext init ${name} in the folder of the project.`);
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, "utf8")); }
  catch (error) { throw new Error(`${file} is not JSON: ${(error as Error).message}`); }
  const settings = checkSettings(raw, file);
  if (sinceIgnored) { delete settings.since; delete settings.offWindows; }
  return settings;
}

// An earlier settings.json can have reader.gapMinutes. The reader cuts at GAP_MINUTES only, so the key is not in the
// schema: a value of GAP_MINUTES reads and goes, another value is refused.
function withoutGap(raw: unknown): { value: unknown; gap?: unknown } {
  const reader = raw && typeof raw === "object" ? (raw as { reader?: unknown }).reader : undefined;
  if (!reader || typeof reader !== "object" || !("gapMinutes" in reader)) return { value: raw };
  const { gapMinutes, ...rest } = reader as Record<string, unknown>;
  return { value: { ...(raw as object), reader: rest }, gap: gapMinutes };
}

export function checkSettings(raw: unknown, file: string): Settings {
  const { value: current, gap } = withoutGap(raw);
  const parsed = SettingsFile.safeParse(current);
  if (!parsed.success) {
    throw new Error(`${file}: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "the root"}: ${issue.message}`).join("; ")}`);
  }
  const value = parsed.data;
  const problems: string[] = [];
  if (!isAbsolute(value.handbook)) problems.push("handbook must be an absolute path");
  if (value.rules !== undefined && !isAbsolute(value.rules)) problems.push("rules must be an absolute path");
  if (value.reader.name === "claude-code") {
    if (!isAbsolute(value.reader.project)) problems.push("reader.project must be an absolute path");
  }
  if (gap !== undefined && gap !== GAP_MINUTES) problems.push(`reader.gapMinutes: capture uses an idle wait of ${GAP_MINUTES} minutes. Remove gapMinutes from settings.json`);
  if (value.reader.name === "package" && value.reader.location && !isAbsolute(value.reader.location)) problems.push("reader.location must be an absolute path");
  if (value.since !== undefined && !Number.isFinite(Date.parse(value.since))) problems.push(`since is not a time: ${value.since}`);
  for (const window of value.offWindows ?? []) {
    if (!Number.isFinite(Date.parse(window.from))) problems.push(`offWindows.from is not a time: ${window.from}`);
    if (window.to !== undefined && !Number.isFinite(Date.parse(window.to))) problems.push(`offWindows.to is not a time: ${window.to}`);
  }
  for (const rule of value.protect ?? []) {
    try { new RegExp(rule); } catch { problems.push(`protect: ${rule} is not a regular expression`); }
  }
  if (problems.length) throw new Error(`${file}: ${problems.join("; ")}`);
  // The rules file in the handbook folder is always excluded, also when a person took its exclude line out.
  const rules = rulesInside(value.handbook, value.rules), exclude = value.exclude ?? [];
  return {
    ...value,
    model: value.model ?? DEFAULT_MODEL,
    grouped: value.grouped ?? true,
    exclude: rules && !exclude.includes(rules) ? [...exclude, rules] : exclude,
    protect: value.protect ?? [],
    capture: value.capture ?? "two-calls",
    factIndex: value.factIndex ?? "code",
  };
}

// Writes settings.json through a temporary file, so a reader never sees half a file.
export function writeSettings(name: string, value: SettingsFile): string {
  const file = settingsFile(name);
  checkSettings(value, file);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}.next`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.${process.pid}.next`, file);
  return file;
}

// The start-time filter: true for a session that starts before since. A session with no start time shows.
export function startsBefore(settings: Pick<Settings, "since" | "offWindows">): (startedAt?: string) => boolean {
  const since = settings.since ? Date.parse(settings.since) : NaN;
  const off = inOffWindow(settings);
  return (startedAt) => {
    if (!startedAt) return false;
    const time = Date.parse(startedAt);
    return Number.isFinite(since) && time < since || off(startedAt);
  };
}

// Off windows apply to messages. Session and record visibility still uses since alone.
export function sessionsBefore(settings: Pick<Settings, "since">): (startedAt?: string) => boolean {
  const since = settings.since ? Date.parse(settings.since) : NaN;
  return (startedAt) => !!startedAt && Number.isFinite(since) && Date.parse(startedAt) < since;
}
export function inOffWindow(settings: Pick<Settings, "offWindows">): (time?: string) => boolean {
  const windows = settings.offWindows ?? [], now = Date.now();
  return (value) => {
    if (!value) return false;
    const time = Date.parse(value);
    return windows.some((window) => time >= Date.parse(window.from) && time <= (window.to ? Date.parse(window.to) : now));
  };
}
