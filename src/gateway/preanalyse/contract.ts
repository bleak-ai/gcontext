import { z } from "zod";
import type { ModelRecord } from "../../models/records.js";
import type { Source } from "../contracts/source.js";
import type { SessionSignals } from "../../readers/claude-code/signals.js";

// The preanalysis of one record (Preanalyse, "Session map becomes Preanalyse"): what
// happened in the session, its topic (a broad category in one or two words, such as a product area or a kind of
// work), and short lists of changes and research. It gives no end state.
// It only analyses the session. It does not know the handbook (the maintainer, 2026-10-31: "It just analyses what happened in
// the session, it doesn't compare w the handbook"). It gives a person a quick idea of a session. It decides nothing.
// What the preanalysis knows: the about of the reader and the source as Preview shows it, with its saved edit. No
// handbook file, no folder, and no line of rules.md goes into the call.
export type MapInput = { about: string; source: Source };

// The version of the answer shape. It names the folder of the saved preanalyses (<state folder>/maps/v2/) and enters
// the schema revision. The files of map/1 stay in maps/v1/, and nothing reads them now.
export const MAP_VERSION = "map/2" as const;
// The limit of one call: the characters of the system text and the prompt together. An input over it is refused
// before the call. Nothing is cut, and nothing is split into more calls. 400,000 characters are about 100,000 tokens.
export const MAP_LIMIT = 400_000;
// At most three items for each list, in the schema of the prompt. The code does not cut a longer list.
export const LIST_ITEMS = 3;

export const CHANGE_KINDS = ["decision", "work change"] as const;

// The entries of an item: the numbers of the session entries that it cites, as the prompt gives them.
const Entries = z.array(z.number().int().min(0)).max(20);
const Item = z.object({ text: z.string(), entries: Entries });
// The shape that the prompt asks for, as a JSON schema. The code does not hold an answer to it: looseAnswer reads any
// JSON object (the maintainer, 2026-10-31: "THE GOAL IS TO do poc of the mapping, not to have so many error handling and
// validations, we are exploring!").
export const MapAnswer = z.object({
  whatHappened: z.string(),
  topic: z.string(),
  changes: z.array(Item.extend({ kind: z.enum(CHANGE_KINDS), status: z.enum(["planned", "complete"]) })).max(LIST_ITEMS),
  research: z.array(Item).max(LIST_ITEMS),
});
// The answer as the preanalysis keeps it: the shape of the prompt, with any text in place of the named values, so a
// kind or a status that the prompt does not name shows as the model wrote it.
type LooseItem = { text: string; entries: number[] };
export type MapAnswer = {
  whatHappened: string; topic: string;
  changes: Array<LooseItem & { kind: string; status: string }>; research: LooseItem[];
};

// The answer of the model in the preanalysis shape, with no check: a missing text or list is empty, an entry that is
// not a number goes, and every other value is kept as the model wrote it. A field that the shape does not name goes,
// so the endState of an older saved answer goes too.
export function looseAnswer(value: unknown): MapAnswer {
  const object = (item: unknown) => (item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : {});
  const text = (item: unknown) => (typeof item === "string" ? item : item == null ? "" : typeof item === "object" ? JSON.stringify(item) : String(item));
  const entries = (item: unknown) => (Array.isArray(item) ? item.map(Number).filter((entry) => Number.isInteger(entry)) : []);
  const list = (item: unknown) => (Array.isArray(item) ? item.map(object) : []);
  const base = (item: Record<string, unknown>) => ({ text: text(item.text), entries: entries(item.entries) });
  const answer = object(value);
  return {
    whatHappened: text(answer.whatHappened),
    topic: text(answer.topic),
    changes: list(answer.changes).map((item) => ({ ...base(item), kind: text(item.kind), status: text(item.status) })),
    research: list(answer.research).map(base),
  };
}

// The entries that an answer cites: the changes and the research.
export const citedEntries = (answer: MapAnswer): number[] =>
  [...new Set([...answer.changes, ...answer.research].flatMap((item) => item.entries))];

// The notes of one answer: the cited entries that are not in the session. A note never fails the preanalysis. The
// saved file keeps the notes. The row does not show them.
export function mapNotes(answer: MapAnswer, input: MapInput): string[] {
  const known = new Set(input.source.paragraphs.map((part) => part.index));
  const missing = citedEntries(answer).filter((entry) => !known.has(entry));
  return missing.length ? [`Cited entries not in the session: ${missing.join(", ")}.`] : [];
}

// The revisions of the inputs of one preanalysis. A preanalysis is current only when every revision matches the
// inputs of now. session: the source of the reader. edits: the saved source edit, null with none. adapter: the about
// of the reader. prompt: prompt.md. schema: the shape. There is no handbook revision: a handbook change or an accept
// never makes a preanalysis older.
export type MapRevisions = { session: string; edits: string | null; adapter: string; prompt: string; schema: string };
export type MapState = "pending" | "done" | "failed";
// One saved preanalysis, as <state folder>/maps/v2/<input id>/<record key>/<started>.json holds it. Each Preanalyse
// request writes a new file, so a saved answer is never replaced. calls: the model calls of this preanalysis: 0 for a
// refusal, else 1. size: the characters of the call and the limit. evidence: the first 200 characters of each cited
// entry, from the source that the call read. notes: the cited entries that are not in the session (mapNotes). errors:
// the errors of a failed answer, now only an answer that is not JSON. error: a refusal or a model runner error.
// signals: the free work signals of the session when the preanalysis started, with their detector and source revision.
export type SavedMap = {
  attempts?: ModelRecord[];
  version: typeof MAP_VERSION; state: MapState; input: string; path: string; session: string; started: string; time: string;
  revisions: MapRevisions; calls: number; size: { characters: number; limit: number };
  provider?: string; model?: string; usage?: Record<string, unknown>;
  answer?: MapAnswer; evidence?: Record<string, string>; notes?: string[]; errors?: string[]; error?: string; refused?: boolean; text?: string;
  signals: SessionSignals;
};
// A saved preanalysis as the list reads it. current: ready (done, every revision matches), older (done, a revision
// changed after it), failed, or pending (it started and did not end). changed: the revisions that changed, for an
// older one.
export type RecordMap = SavedMap & { current: "ready" | "older" | "failed" | "pending"; changed?: Array<keyof MapRevisions> };
// The result of one call. ok false: the answer is not JSON; errors says so.
export type MapResult = { ok: true; answer: MapAnswer; notes: string[]; provider: string; model: string; usage?: Record<string, unknown>; text: string }
  | { ok: false; errors: string[]; provider: string; model: string; usage?: Record<string, unknown>; text: string };
// The refusal of an input over the limit. Nothing was sent to the model.
export class MapRefusal extends Error {
  constructor(readonly characters: number, readonly limit: number) {
    super(`The input has ${characters.toLocaleString("en-US")} characters, over the limit of ${limit.toLocaleString("en-US")}. Nothing was sent to the model. Nothing was cut.`);
    this.name = "MapRefusal";
  }
}
