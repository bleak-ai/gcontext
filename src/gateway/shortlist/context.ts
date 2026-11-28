import type { Source } from "../contracts/source.js";
import { splitAgent } from "./agent-passages.js";

export type Passage = { id: string; text: string; role: "user" | "agent"; order: number; index: number; origin: string; at?: string };
type Row = { text: string; index: number };
type Group = { kind: "table" | "list"; id: string; heading: string; header?: string; rows: Row[] };
type Turn = { speaker: Passage["role"]; turn: number; part: number; text: string; lines: string[]; headings: string[]; groups: Group[] };
export type Evidence = { speaker: Passage["role"]; turn: number; kind: string; text: string };
type EvidenceSource = { entry: Evidence; turn: Turn; line: number };
export type Item = {
  id: string; originalIds: string[]; recovered: boolean; speaker: Passage["role"]; turn: number; heading: string;
  text: string; parent?: { kind: Group["kind"]; id: string; header?: string; row: number }; sources: string[]; later: Evidence[];
  fromEvidence?: true; index: number; origin: string; at?: string;
};
type Located = { passage: Passage; turn: Turn; line: number; group?: Group; row?: number };

const tableLine = /^\s*\|/;
const listLine = /^\s*(?:[-*+]|\d+[.)])\s+/;
const fence = /^\s*(```|~~~)/;
const headingLine = /^(?:#{1,6}\s+(.+)|\*\*([^*]+)\*\*:?\s*)$/;
const sourceLink = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function bareLink(text: string): boolean {
  let rest = text.replace(sourceLink, "").replace(/https?:\/\/\S+/g, "").trim();
  rest = rest.replace(listLine, "").replace(/^[\s,;|•-]+$/, "");
  return rest === "";
}

function structure(text: string, speaker: Turn["speaker"], turn: number, part: number, previousHeading: string): Turn {
  const lines = text.split("\n"), headings: string[] = [], groups: Group[] = [];
  let heading = previousHeading, group: Group | undefined, openFence: string | undefined;
  for (const [index, text] of lines.entries()) {
    const marker = fence.exec(text)?.[1];
    if (marker) openFence = openFence === marker ? undefined : openFence ?? marker;
    const title = !openFence && headingLine.exec(text.trim());
    if (title) heading = (title[1] ?? title[2])!.trim();
    headings.push(heading);
    const kind = !marker && !openFence && (tableLine.test(text) ? "table" : listLine.test(text) ? "list" : undefined);
    if (!kind) {
      if (group?.kind === "list" && /^\s+\S/.test(text) && !marker && !openFence) group.rows.at(-1)!.text += "\n" + text;
      else group = undefined;
      if (!title && !openFence && /:\s*$/.test(text)) heading = text.trim();
      continue;
    }
    if (group?.kind !== kind) {
      group = { kind, id: `t${turn}-p${part}-l${index}`, heading, rows: [], ...(kind === "table" ? { header: text } : {}) };
      groups.push(group);
      if (kind === "table") continue;
    }
    if (kind === "table" && /^\s*\|[\s:|-]+\|\s*$/.test(text)) continue;
    group.rows.push({ text, index });
  }
  return { speaker, turn, part, text, lines, headings, groups };
}

const baseOrigin = (origin: string) => origin.split(".message.content")[0]!;
function readTurns(source: Source): Turn[] {
  const parts = source.paragraphs.filter(part => part.kind === "user" || part.kind === "agent");
  const turns: Turn[] = [];
  let origin = "", turn = -1, heading = "";
  for (const part of parts) {
    const next = baseOrigin(part.origin);
    if (next !== origin) { turn++; origin = next; }
    const speaker = part.kind === "user" ? "user" : "agent";
    if (speaker === "user") heading = "";
    const parsed = structure(part.text, speaker, turn, part.index, heading);
    turns.push(parsed);
    if (speaker === "agent") heading = parsed.headings.at(-1) ?? heading;
  }
  return turns;
}

// The task of the session for both Jev passes: the first user turn of more than one word that is not a command text or an
// interrupt line.
const taskOf = (turns: Turn[]) => turns.find(turn => turn.speaker === "user" && !/^\s*(?:\/|<command-|<local-command|\[Request interrupted by user)/.test(turn.text)
  && turn.text.trim().split(/\s+/).length > 1)?.text.trim().slice(0, 1000) ?? "";
export const sessionTask = (source: Source) => taskOf(readTurns(source));

const fold = (text: string) => text.replace(/\s+/g, " ").trim();
const stop = new Set("the and for you your with when this that from into have has are was were can will now not its about then only all there they which also one use check works done added installed fixed".split(" "));
function words(text: string): Set<string> {
  const plain = text.replace(/https?:\/\/[^\s)]+/g, "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return new Set((plain.match(/[a-z0-9]{3,}/g) ?? []).filter(word => !stop.has(word)));
}

function locate(passage: Passage, turns: Turn[]): Located {
  const text = fold(passage.text), lines = passage.text.trim().split("\n");
  for (const turn of turns.toReversed()) {
    if (turn.speaker !== passage.role) continue;
    for (const group of turn.groups) {
      const row = group.rows.findIndex(item => fold(group.header ? group.header + "\n" + item.text : item.text) === text);
      if (row >= 0) return { passage, turn, line: group.rows[row]!.index, group, row };
    }
    const needle = lines[0]!;
    const line = turn.lines.findIndex((line, index) => fold(line) === fold(needle) && fold(turn.lines.slice(index).join("\n")).startsWith(text));
    if (line >= 0) return { passage, turn, line };
    const firstFence = lines.findIndex(line => fence.test(line));
    if (firstFence >= 0) {
      const command = fold(lines.slice(firstFence).join("\n"));
      const at = turn.lines.findIndex((line, index) => fence.test(line) && fold(turn.lines.slice(index).join("\n")).startsWith(command));
      if (at >= 0) return { passage, turn, line: at };
    }
  }
  throw new Error(`Cannot map passage ${passage.id} to the session.`);
}

function fromLocation(location: Located): Item {
  const { passage, turn, line, group, row } = location;
  return {
    id: passage.id, originalIds: [passage.id], recovered: false, speaker: turn.speaker, turn: turn.turn,
    heading: group?.heading || turn.headings[line] || "", text: passage.text, sources: [], later: [],
    index: passage.index, origin: passage.origin, ...(passage.at && { at: passage.at }),
    ...(group && row !== undefined ? { parent: { kind: group.kind, id: group.id, row: row + 1, ...(group.header === undefined ? {} : { header: group.header }) } } : {}),
  };
}

const relatedTerms = (a: Set<string>, b: Set<string>) => [...a].filter(word => b.has(word));
export function repeatOverlap(left: string, right: string): number {
  if (fold(left).toLowerCase() === fold(right).toLowerCase()) return 1;
  const a = words(left), b = words(right), shared = relatedTerms(a, b).length;
  return shared >= 4 ? 2 * shared / (a.size + b.size) : 0;
}

function linkRows(items: Item[], turns: Turn[]) {
  const rows = items.filter(item => item.parent?.kind === "table" || item.parent?.kind === "list");
  for (const turn of turns) for (const line of turn.lines.filter(bareLink)) for (const link of line.matchAll(sourceLink)) {
    const terms = words(link[1]!);
    const ranked = rows.filter(row => row.turn === turn.turn).map(row => ({ row, shared: relatedTerms(terms, words(row.text)).length })).sort((a, b) => b.shared - a.shared);
    const best = ranked[0];
    if (best?.shared && best.shared > (ranked[1]?.shared ?? 0) && !best.row.sources.includes(link[0])) best.row.sources.push(link[0]);
  }
}

const reject = /\b(?:prefer (?:to )?not|don['’]t|instead|not good|wrong|reject|rather)\b|\bno,/i;
const act = /(?:^|\b)(?:go|yes|u run it|run it|do it|approved)(?:\b|$)/i;
const accomplished = /\b(?:installed|added|now|works|done|fixed|checked|refuses|confirmed|has version|tested|put it|back)\b/i;
const proposed = /\b(?:could|would|propos\w+|if you want|when you say go|can also|should|will)\b/i;
const corrected = /\b(?:only at boot|use a reboot|not a |instead|replaced|correction|changed .* from .* to)\b/i;
const unverified = /\b(?:did not|have not|haven't) (?:press|test|check|verify)\w*/i;

function evidenceKind(speaker: Turn["speaker"], text: string): string {
  if (speaker === "user") {
    if (reject.test(text)) return "owner rejection or change";
    if (accomplished.test(text)) return "owner reports a result";
    if (act.test(text)) return "owner approval to act";
    return "";
  }
  if (unverified.test(text)) return "agent says it is unverified";
  if (corrected.test(text)) return "agent correction";
  if (/^(?:When you say go|If you want)\b/i.test(text)) return "agent proposal";
  if (accomplished.test(text)) return "agent reports a result";
  if (proposed.test(text)) return "agent proposal";
  return "";
}

function laterEvidence(item: Item, turns: Turn[], semantic: Map<string, number>) {
  const terms = words(item.text), choices: (EvidenceSource & { score: number })[] = [], seen = new Set<string>();
  for (const turn of turns) {
    if (turn.turn <= item.turn) continue;
    const excerpts = turn.speaker === "user" ? [turn.text] : turn.lines;
    for (const [line, excerpt] of excerpts.entries()) {
      const text = excerpt.trim();
      if (turn.speaker === "agent" && headingLine.test(text)) continue;
      if (!text || seen.has(text)) continue;
      const kind = evidenceKind(turn.speaker, text);
      if (!kind) continue;
      const shared = relatedTerms(terms, words(text)), nearApproval = kind === "owner approval to act" && turn.turn - item.turn <= 3;
      if (shared.length < 2 && !nearApproval && !shared.some(word => word.length >= 8)) continue;
      seen.add(text);
      const strength = shared.reduce((sum, word) => sum + (word.length >= 7 ? 1.5 : 1), 0) / Math.sqrt(Math.max(terms.size, 1));
      const marker = kind === "owner rejection or change" || kind === "agent correction" || kind === "agent says it is unverified" ? 0.7
        : kind === "agent reports a result" || kind === "owner reports a result" ? 0.35 : 0;
      choices.push({ score: strength + marker + (semantic.get(fold(text)) ?? 0) * 0.15 + 1 / (2 + turn.turn - item.turn), turn, line,
        entry: { speaker: turn.speaker, turn: turn.turn, kind, text: text.slice(0, 400) } });
    }
  }
  const picked: EvidenceSource[] = [];
  for (const choice of choices.sort((a, b) => b.score - a.score)) {
    const { entry } = choice;
    if (picked.some(({ entry: other }) => other.text === entry.text || (other.turn === entry.turn && other.kind === entry.kind &&
      relatedTerms(words(other.text), words(entry.text)).length >= 0.8 * Math.min(words(other.text).size, words(entry.text).size)))) continue;
    picked.push(choice);
    if (picked.length === 3) break;
  }
  return picked.sort((a, b) => a.turn.part - b.turn.part || a.line - b.line);
}

function evidencePassage({ turn, line }: EvidenceSource): Located | undefined {
  const excerpt = fold(turn.lines[line]!);
  const text = splitAgent(turn.text).find(block => fold(block) === excerpt) ?? splitAgent(turn.text).find(block => block.split("\n").some(text => fold(text) === excerpt));
  if (!text || bareLink(text)) return;
  return locate({ id: `evidence-p${turn.part}-l${line}`, text, role: turn.speaker, order: line, index: turn.part, origin: `evidence:${turn.part}:${line}` }, [turn]);
}

export function buildContext(source: Source, kept: Passage[], candidates: Passage[], tableRequested: boolean, similarity: Map<string, number>) {
  const turns = readTurns(source), keptLocations = kept.map(passage => locate(passage, turns));
  const items = keptLocations.filter(location => !bareLink(location.passage.text)).map(fromLocation);
  const locations = new Map(keptLocations.map(location => [location.passage.id, { part: location.turn.part, line: location.line }]));
  for (const item of [...items]) {
    const withCommand = items.find(other => other.turn === item.turn && other.id !== item.id && (other.text.startsWith(item.text + "\n```") || other.text.startsWith(item.text + "\n~~~")));
    if (!withCommand) continue;
    withCommand.originalIds.unshift(...item.originalIds);
    items.splice(items.indexOf(item), 1);
  }
  const added = new Set<string>();
  if (tableRequested) for (const { group, turn } of keptLocations) {
    if (group?.kind !== "table" || added.has(group.id)) continue;
    added.add(group.id);
    for (const [row, { text, index: line }] of group.rows.entries()) {
      if (items.some(item => item.parent?.id === group.id && item.parent.row === row + 1) || bareLink(text)) continue;
      const rowText = group.header + "\n" + text, original = candidates.find(passage => fold(passage.text) === fold(rowText));
      const id = `recovered-${group.id}-${row + 1}`;
      locations.set(id, { part: turn.part, line });
      items.push({ id, originalIds: original ? [original.id] : [], recovered: true, speaker: turn.speaker, turn: turn.turn,
        heading: group.heading, text: rowText, sources: [], later: [], index: turn.part, origin: `recovered:${group.id}:${row + 1}`,
        parent: { kind: "table", id: group.id, header: group.header, row: row + 1 } });
    }
  }
  const semantic = new Map(candidates.map(passage => [fold(passage.text), similarity.get(passage.id) ?? 0]));
  const present = new Set(items.map(item => fold(item.text))), originals = new Map(candidates.map(passage => [fold(passage.text), passage.id]));
  for (const item of [...items]) {
    const sources = laterEvidence(item, turns, semantic);
    item.later = sources.map(source => source.entry);
    for (const source of sources) {
      if (source.entry.kind !== "agent reports a result" && source.entry.kind !== "agent correction") continue;
      const location = evidencePassage(source);
      if (!location) continue;
      const text = fold(location.passage.text);
      if (present.has(text) || items.some(item => { const at = locations.get(item.id)!; return at.part === location.turn.part && at.line === location.line; })) continue;
      const made = fromLocation(location), original = originals.get(text);
      made.originalIds = original ? [original] : [];
      made.fromEvidence = true;
      made.later = laterEvidence(made, turns, semantic).map(found => found.entry);
      items.push(made); present.add(text); locations.set(made.id, { part: location.turn.part, line: location.line });
    }
  }
  linkRows(items, turns);
  items.sort((a, b) => { const left = locations.get(a.id)!, right = locations.get(b.id)!; return left.part - right.part || left.line - right.line; });
  return { task: taskOf(turns), items, skippedLinks: kept.length - keptLocations.filter(location => !bareLink(location.passage.text)).length };
}
