import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sessionKey } from "../state/paths.js";
import type { LoadEvent, LoadModeId, LoadRecord, LoadSnippet, LoadView } from "./contract.js";

export interface LoadConfig {
  schema: 1;
  name: string;
  mode: LoadModeId;
  handbook: string;
  project: string;
  stateDir: string;
  enabled: boolean;
  previousStatusLine?: unknown;
  installedStatusLine?: unknown;
  installedHookCommand?: string;
}

interface SavedEvent {
  session: string;
  at: string;
  event: LoadEvent;
  records: (LoadSnippet & { kind: "injected" | "read" })[];
}

export function writeJson(path: string, value: unknown): void {
  const next = `${path}.${randomUUID()}.next`;
  writeFileSync(next, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(next, path);
}

const sessionDir = (config: LoadConfig, session: string) => join(config.stateDir, "sessions", sessionKey(session));

export function viewOf(config: LoadConfig, session: string, files: string[]): LoadView {
  const view: LoadView = { name: config.name, session, epoch: 0, turn: "start", files, records: [], uncertain: false };
  const folder = sessionDir(config, session);
  if (!existsSync(folder)) return view;
  const entries = readdirSync(folder).filter(name => name.endsWith(".json")).sort();
  for (const name of entries) {
    const saved = JSON.parse(readFileSync(join(folder, name), "utf8")) as SavedEvent;
    applyEvent(view, saved.event, saved.records, saved.at);
  }
  return view;
}

export function applyEvent(view: LoadView, event: LoadEvent, records: SavedEvent["records"], at = new Date().toISOString()): void {
  if (event.kind === "prompt" || (event.kind === "start" && event.source !== "compact")) {
    view.turn = event.turn ?? `legacy:${event.kind}:${at}`;
  }
  if (event.kind === "compact" || (event.kind === "start" && event.source !== "startup")) {
    view.epoch += 1;
    view.uncertain = view.records.length > 0;
    view.boundary = event.kind === "compact" || event.source === "compact" ? "compaction"
      : event.source === "resume" ? "resume" : "restart";
  }
  view.records.push(...records.map(record => ({ ...record, epoch: view.epoch, turn: event.turn ?? view.turn, at })));
}

export function saveEvent(config: LoadConfig, session: string, event: LoadEvent, records: SavedEvent["records"]): void {
  const folder = sessionDir(config, session);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const at = new Date().toISOString();
  // One immutable file per native event prevents parallel Read hooks from losing records.
  // Turn boundaries need no copy of the user's prompt text.
  const { prompt: _prompt, ...metadata } = event;
  writeJson(join(folder, `${at.replace(/:/g, "-")}-${process.hrtime.bigint()}-${randomUUID()}.json`), { session, at, event: metadata, records });
}

export function alreadySupplied(view: LoadView, snippet: LoadSnippet): boolean {
  return view.records.some(record => record.epoch === view.epoch && record.path === snippet.path && record.hash === snippet.hash
    && record.startLine <= snippet.startLine && record.endLine >= snippet.endLine && record.text.includes(snippet.text));
}

export function addSnippets(view: LoadView, snippets: LoadSnippet[]): LoadRecord[] {
  const at = new Date().toISOString();
  const records: LoadRecord[] = snippets.map(snippet => ({ ...snippet, kind: "injected", epoch: view.epoch, turn: view.turn, at }));
  view.records.push(...records);
  return records;
}
