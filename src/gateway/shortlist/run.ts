// The shortlist capture. This ports the final folder shortlist bench into the capture path.
//
// The ways it can fail, written before the code:
//  1. An automated session reaches a call: the generic source flag stops before passages, embedding, or Jev.
//  2. A folder with many facts wins by size: topic uses the mean of its best three fact scores.
//  3. Repeated source text changes the result: exact repeats keep only their last occurrence.
//  4. A Jev answer is partial or malformed: askEach checks coverage and choices, and this file checks probabilities.
//  5. A pass fails after the path starts: the error goes to the capture. It never falls back to two calls.
//  6. A repeat group has no adds-fact item: code keeps its last item, so the fact is not lost.
//  7. A new file goes outside the chosen folder: select.json records chosenFolder, and the proposal constrains Place. A
//     Compare correction of a file outside the folder still passes (steps/proposal.ts, failure 9).
//  8. A stopped session reaches Claude: the caller receives a stop reason and does not start the proposal.
//  9. A signal that cannot apply counts as 0, so a folder with no facts, or a session that read nothing, never passes the
//     threshold. A scale for one kind of folder only makes that kind always win (trial context-health, run 3).
// 10. A Claude Code command text (/clear, its output) or an interrupt line becomes a candidate, or the task of pass 1.
// 11. confirm does not separate passages: a confirm word anywhere in the next user messages gave 1 to about 95% of the
//     passages, an agent passage before "ok, wait, why ...?" got 1, and a user decision with no confirm word after it
//     lost points (trial context-health, run 4). A user passage gets 1, and an agent passage gets 1 only in the last agent
//     message before a user message that accepts. So every user passage gets role 1 and confirm 1, and an unrelated
//     user message passes the threshold: the threshold guards only agent text. Jev pass 1 is the guard of an unrelated
//     user message: it drops everything, at the cost of 1 Jev call and no Claude call.
// 12. A bare user message ("go", "ok", an image mark) becomes a candidate. It stays a passage, so the IDs and the
//     accepting message do not move, but it is filtered where the candidates are chosen.
// 13. One folder for the whole session: a long session with content for several folders meets one folder in pass 1, so
//     most of its passages are dropped (trial context-health: 17 of 21 key prompts met the wrong folder). With ## Folders,
//     pass 1 has two questions: A, is the passage lasting (keep or drop against every rule together), and B, only for
//     the kept passages, which folder of ## Folders (or none). Pass 2, Compare, Place, and Write run once for each folder
//     with kept passages. A handbook with no ## Folders keeps the one folder.
// 15. One question for lasting and folder together keeps too much: a folder option pulls the answer to "which folder"
//     (old bench week: a nothing session went from 0.15 keep to 0.80 for a folder). So question A asks only keep or drop.
// 14. Two folders select the same later result: the first folder keeps it, the next one records why it does not.
// 16. A later-evidence item joins a folder run by its words, not by its folder (trial context-health, run 6: the One
//     source rule went to design/). SHORTLIST_TUNING.routeEvidence asks question B for each later-evidence item too.
// 17. A user answer has no subject alone ("1. yes, just the chain of files the agent reads", trial run 6): question A
//     kept it at 0.55, question B gave none, and Compare asked for context. SHORTLIST_TUNING.userContext shows the agent
//     message before it in questions A and B and in pass 2, and puts it before the passage text for Compare and Write.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import type { Source } from "../contracts/source.js";
import type { ExtractionOutput, Lines } from "../contracts/unit.js";
import { semanticScores } from "../facts/embeddings.js";
import type { Entry, Ledger } from "../facts/ledger.js";
import { promptFile } from "../prompt.js";
import type { FolderRule, Rules as ParsedRules } from "../state/rules-text.js";
import { askEach, jevLog, jevTotals, shown, type JevLog, type Passage as StepPassage } from "../steps/decisions.js";
import type { ChoiceQuestion, DecisionAnswer, DecisionRequest } from "../../models/jev.js";
import { step, stepAttributes } from "../timings.js";
import { splitAgent } from "./agent-passages.js";
import { bareLink, buildContext, repeatOverlap, sessionTask, type Passage } from "./context.js";

const ROLE_USER = 1;
const ROLE_AGENT_MIDDLE = 0.25;
const ROLE_AGENT_LAST = 0.85;
const LAST_PART = 0.8;
const CONFIRMATIONS = ["works", "it works", "perfect", "great", "yes", "done", "fixed", "booked", "go", "ok", "good"] as const;
// A user message accepts when it starts with a confirm word, or has one of these phrases in its first ACCEPT_WINDOW
// characters. It does not accept when it is a question, or starts with a pause word (also after a confirm word: "ok, wait").
const ACCEPT_PHRASES = ["yes", "i agree", "sounds good", "i like", "agree", "proceed", "go ahead"] as const;
const ACCEPT_WINDOW = 80;
const PAUSE_WORDS = ["wait", "but", "hold on", "hmm", "stop", "no"] as const;
// A bare user message: at most BARE_WORDS words, or only image marks. It is not a candidate.
const BARE_WORDS = 3;
const IMAGE_MARK = /\[Image #\d+\]/g;
const WEIGHT_ROLE = 0.16;
const WEIGHT_CONFIRM = 0.18;
const WEIGHT_READ = 0.16;
const WEIGHT_TOPIC = 0.30;
const WEIGHT_KEEP = 0.24;
const WEIGHT_DROP = 0.18;
export const SHORTLIST_THRESHOLD = 0.54;
// One rule for every folder: the score is the weighted sum of the signals that can apply, scaled up to the full plus
// sum. topic applies only when the folder has facts, and read only when the session read a file of the handbook. role,
// confirm, and keep always apply. With every signal applicable the scale is 1 (trial context-health, 2026-11-22).
const PLUS_ALL = WEIGHT_ROLE + WEIGHT_CONFIRM + WEIGHT_READ + WEIGHT_TOPIC + WEIGHT_KEEP;
// The texts that Claude Code adds for a command (/clear and its output) and for an interrupt. The reader already drops
// the caveat line (isMeta) but not these.
const COMMAND_TEXT = /^\s*(?:<(?:command-name|command-message|command-args|local-command-stdout|local-command-stderr)>|\[Request interrupted by user[^\]]*\]\s*$)/;
const FIRST_LIMIT = 25;
const FIRST_KEEP = 0.7;
// The numbers and switches of pass 1. A bench sets them; the values here are
// the values of every capture, and false is the off switch.
// userKeep: the keep line of question A for a user passage (an agent passage keeps FIRST_KEEP). 0.5 did not help the
// trial evaluation, so it stays 0.7. folderMin: question B gives a passage its top folder only from this probability,
// and never none (0.4 did not help). routeEvidence: failure 16. userContext: failure 17.
export const SHORTLIST_TUNING = { userKeep: FIRST_KEEP, folderMin: 0.5, routeEvidence: true, userContext: true };
const MAX_ITEMS = 31;
const MIN_ADDS_FACT = 0.5;
const OPTIONS = ["adds-fact", "supports", "replaced", "idea-not-done", "repeat", "out-of-scope"] as const;

export const STOP_REASONS = ["automated run", "no prompt of the person", "nothing scored over the threshold", "Jev kept nothing", "no folder fits"] as const;
export type ShortlistStop = typeof STOP_REASONS[number];
type FolderProfile = { folder: string; rule?: FolderRule; factIds: string[]; keepId?: string; dropId?: string };
type Scored = { passage: Passage; folder: string; score: number; signals: { role: number; confirm: number; read: number; topic: number; keep: number; drop: number } };

const FIRST = promptFile(new URL("./jev-question.md", import.meta.url));
const LASTING_QUESTION = promptFile(new URL("./lasting-question.md", import.meta.url));
const FOLDER_QUESTION = promptFile(new URL("./folder-question.md", import.meta.url));
const AGENT_CONTEXT = promptFile(new URL("./agent-context.md", import.meta.url));
const AGENT_CONTEXT_LIMIT = 800;
const SECOND_TEXT = readFileSync(new URL("./second-question.md", import.meta.url), "utf8");
const round = (value: number) => Number(value.toFixed(4));
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const normalizeFolder = (value: string) => value.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "") + "/";
const save = (dir: string, name: string, value: unknown) => writeFileSync(posix.join(dir, "shortlist", name), `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
const baseOrigin = (origin: string) => origin.split(".message.content")[0]!;
const phraseText = (phrase: string) => phrase.replaceAll(" ", "\\s+");
const startsWith = (text: string, phrases: readonly string[]) => phrases.some(phrase => new RegExp(`^${phraseText(phrase)}(?:$|[^a-z])`).test(text));
const contains = (text: string, phrases: readonly string[]) => phrases.some(phrase => new RegExp(`(?:^|[^a-z])${phraseText(phrase)}(?:$|[^a-z])`).test(text));

function accepts(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text || text.endsWith("?")) return false;
  const afterConfirm = text.replace(new RegExp(`^(?:${CONFIRMATIONS.map(phraseText).join("|")})(?![a-z])[\\s,.!:;-]*`), "");
  if (startsWith(text, PAUSE_WORDS) || afterConfirm !== text && startsWith(afterConfirm, PAUSE_WORDS)) return false;
  return startsWith(text, CONFIRMATIONS) || contains(text.slice(0, ACCEPT_WINDOW), ACCEPT_PHRASES);
}

function bareMessage(message: string): boolean {
  const text = message.replace(IMAGE_MARK, " ").trim();
  return text.split(/\s+/).filter(word => /[a-z0-9]/i.test(word)).length <= BARE_WORDS;
}

// The parts of the source that become passages: no tool part, no command text.
const textParts = (source: Source) => source.paragraphs.filter(part => part.kind !== "tool" && !(part.kind === "user" && COMMAND_TEXT.test(part.text)));

// The origins of the agent parts that are the last agent message before a user message that accepts.
function acceptedOrigins(source: Source): Set<string> {
  const parts = textParts(source), found = new Set<string>();
  for (let at = 0; at < parts.length; at++) {
    const part = parts[at]!;
    if (part.kind === "user" || parts[at + 1]?.kind !== "user") continue;
    const base = baseOrigin(parts[at + 1]!.origin), texts: string[] = [];
    for (let next = at + 1; next < parts.length && parts[next]!.kind === "user" && baseOrigin(parts[next]!.origin) === base; next++) texts.push(parts[next]!.text);
    if (accepts(texts.join("\n"))) found.add(part.origin);
  }
  return found;
}

function passagesOf(source: Source): Passage[] {
  const raw: Array<Omit<Passage, "id" | "order">> = [];
  const parts = textParts(source);
  for (let at = 0; at < parts.length;) {
    const part = parts[at]!;
    if (part.kind === "user") {
      const base = baseOrigin(part.origin), texts: string[] = [], first = part;
      while (at < parts.length && parts[at]!.kind === "user" && baseOrigin(parts[at]!.origin) === base) texts.push(parts[at++]!.text);
      raw.push({ role: "user", text: texts.join("\n"), index: first.index, origin: first.origin, ...(first.at && { at: first.at }) });
    } else {
      for (const text of splitAgent(part.text)) raw.push({ role: "agent", text, index: part.index, origin: part.origin, ...(part.at && { at: part.at }) });
      at++;
    }
  }
  const last = new Map<string, number>();
  raw.forEach((passage, index) => last.set(passage.text.trim(), index));
  return raw.filter((passage, index) => passage.text.trim() && last.get(passage.text.trim()) === index)
    .map((passage, order) => ({ id: `p${order}`, order, ...passage }));
}

function candidateFolders(handbook: string, rules: FolderRule[]): string[] {
  const found: string[] = [];
  const walk = (folder: string, depth: number) => {
    if (depth > 2) return;
    for (const entry of readdirSync(posix.join(handbook, folder), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      found.push(normalizeFolder(path));
      walk(path, depth + 1);
    }
  };
  walk("", 1);
  return [...new Set([...found, ...rules.map(rule => normalizeFolder(rule.folder))])].sort();
}

function synthetic(folder: string, kind: "keep" | "drop", text: string): Entry {
  const id = `shortlist-${createHash("sha256").update(`${folder}\n${kind}\n${text}`).digest("hex").slice(0, 24)}`;
  return { id, file: folder, section: `${kind} rule`, fact: text, span: text, words: [], status: "current" };
}

function profilesOf(handbook: string, ledger: Ledger, rules: FolderRule[]) {
  const folders = candidateFolders(handbook, rules), byFolder = new Map(rules.map(rule => [normalizeFolder(rule.folder), rule]));
  const current = ledger.entries.filter(entry => entry.status === "current");
  const additions: Entry[] = [];
  const profiles: FolderProfile[] = folders.map(folder => {
    const rule = byFolder.get(folder), facts = current.filter(entry => entry.file.startsWith(folder));
    const keep = rule?.keep ? synthetic(folder, "keep", rule.keep) : undefined;
    const drop = rule?.drop ? synthetic(folder, "drop", rule.drop) : undefined;
    if (keep) additions.push(keep);
    if (drop) additions.push(drop);
    return { folder, rule, factIds: facts.map(entry => entry.id), ...(keep && { keepId: keep.id }), ...(drop && { dropId: drop.id }) };
  }).filter(profile => profile.factIds.length || profile.keepId);
  // Keep the root fallback of the frozen bench for a handbook with fewer than three useful folders.
  if (profiles.length < 3) {
    const facts = current.filter(entry => !entry.file.includes("/"));
    if (facts.length) profiles.push({ folder: "/", factIds: facts.map(entry => entry.id) });
  }
  return { profiles, entries: [...current, ...additions], configured: [...byFolder.keys()] };
}

function readFolders(reads: string[], candidates: string[]) {
  const found = new Set<string>();
  for (const value of reads) {
    const clean = value.replaceAll("\\", "/").replace(/^\/+/, "");
    const matches = candidates.filter(folder => clean === folder.slice(0, -1) || clean.startsWith(folder));
    matches.sort((a, b) => b.length - a.length);
    if (matches[0]) found.add(matches[0]);
  }
  return found;
}

function probability(answer: DecisionAnswer, option: string, options: readonly string[]): number {
  if (!answer.probabilities || answer.probabilities.length !== options.length || answer.probabilities.some(value => typeof value !== "number" || !Number.isFinite(value))) throw new Error(`Decision answer ${answer.id} has invalid probabilities.`);
  return answer.probabilities[options.indexOf(option)]!;
}

function secondPrompt() {
  const sections = new Map(SECOND_TEXT.trim().split(/^## /m).filter(Boolean).map(section => {
    const line = section.indexOf("\n"); return [section.slice(0, line), section.slice(line + 1).trim()];
  }));
  const get = (name: string) => { const value = sections.get(name); if (!value) throw new Error(`Missing shortlist prompt section ${name}.`); return value; };
  return { destination: get("Destination"), item: get("Item"), descriptions: Object.fromEntries(OPTIONS.map(option => [option, get(option)])) };
}

export function keepRepeatGroups(items: { text: string; answer: string; selected: boolean }[]): Set<number> {
  const parent = items.map((_, index) => index), root = (index: number): number => parent[index] === index ? index : root(parent[index]!);
  const linked = new Set<number>();
  for (const [index, item] of items.entries()) {
    if (item.answer !== "repeat") continue;
    let best = -1, overlap = 0.58;
    for (const [otherIndex, other] of items.entries()) {
      if (index === otherIndex) continue;
      const score = repeatOverlap(item.text, other.text);
      if (score < overlap) continue;
      best = otherIndex; overlap = score;
    }
    if (best < 0) continue;
    parent[root(index)] = root(best); linked.add(index); linked.add(best);
  }
  const covered = new Set(items.flatMap((item, index) => item.selected ? [root(index)] : [])), last = new Map<number, number>();
  for (const index of items.keys()) if (linked.has(index) && !covered.has(root(index))) last.set(root(index), index);
  return new Set(last.values());
}

const emptyUnits = (source: Source, lines: Lines): ExtractionOutput => ({ sourceId: source.id, pieces: [], discards: [], lines });

export async function shortlistUnits(input: {
  dir: string; source: Source; handbook: string; ledger: Ledger; vectors: string; rules: ParsedRules; lines: Lines; reads: string[]; signal?: AbortSignal;
}): Promise<{ units: ExtractionOutput; summary: string; stopped?: ShortlistStop }> {
  mkdirSync(posix.join(input.dir, "shortlist"), { recursive: true, mode: 0o700 });
  save(input.dir, "passages.json", []);
  save(input.dir, "scores.json", []);
  save(input.dir, "candidates.json", []);
  save(input.dir, "items.json", []);
  save(input.dir, "answers.json", { pass1: null, pass2: null, jev: { calls: 0, tokens: 0, milliseconds: 0 } });
  const stop = (reason: ShortlistStop) => {
    save(input.dir, "stop.json", { reason });
    return { units: emptyUnits(input.source, input.lines), summary: reason, stopped: reason };
  };
  if (input.source.automated) return stop("automated run");
  if (input.source.noPrompt) return stop("no prompt of the person");

  const passages = passagesOf(input.source);
  save(input.dir, "passages.json", passages);
  const { profiles, entries, configured } = profilesOf(input.handbook, input.ledger, input.rules.folders);
  save(input.dir, "profiles.json", profiles);
  const scored = await step("shortlist scores", async () => {
    const embedded = await semanticScores(entries, passages.map(passage => passage.text), input.vectors, true);
    const entryAt = new Map(entries.map((entry, index) => [entry.id, index]));
    const read = readFolders(input.reads, profiles.map(profile => profile.folder));
    const accepted = acceptedOrigins(input.source);
    const rows: Scored[] = [];
    for (const [position, passage] of passages.entries()) {
      const scores = embedded.scores[position] ?? [];
      const ratio = passages.length < 2 ? 1 : position / (passages.length - 1);
      const role = passage.role === "user" ? ROLE_USER : ratio >= LAST_PART ? ROLE_AGENT_LAST : ROLE_AGENT_MIDDLE;
      const confirm = passage.role === "user" || accepted.has(passage.origin) ? 1 : 0;
      for (const profile of profiles) {
        const top = profile.factIds.map(id => clamp(scores[entryAt.get(id)!] ?? 0)).sort((a, b) => b - a).slice(0, 3);
        const topic = average(top), keep = profile.keepId ? clamp(scores[entryAt.get(profile.keepId)!] ?? 0) : 0;
        const drop = profile.dropId ? clamp(scores[entryAt.get(profile.dropId)!] ?? 0) : 0, seen = read.has(profile.folder) ? 1 : 0;
        const hasTopic = profile.factIds.length > 0, hasRead = input.reads.length > 0;
        const weights = WEIGHT_ROLE + WEIGHT_CONFIRM + WEIGHT_KEEP + (hasTopic ? WEIGHT_TOPIC : 0) + (hasRead ? WEIGHT_READ : 0);
        const plus = (WEIGHT_ROLE * role + WEIGHT_CONFIRM * confirm + WEIGHT_KEEP * keep + (hasTopic ? WEIGHT_TOPIC * topic : 0) + (hasRead ? WEIGHT_READ * seen : 0)) * PLUS_ALL / weights;
        rows.push({ passage, folder: profile.folder, score: round(plus - WEIGHT_DROP * drop),
          signals: { role, confirm, read: seen, topic: round(topic), keep: round(keep), drop: round(drop) } });
      }
    }
    stepAttributes({ passages: passages.length, folders: profiles.length, embedded: embedded.embedded });
    return rows;
  });
  save(input.dir, "scores.json", scored);
  // A bare user message keeps its scores (and its passage ID) but is never a candidate.
  const bare = new Set(passages.filter(passage => passage.role === "user" && bareMessage(passage.text)).map(passage => passage.id));
  const eligible = scored.filter(row => !bare.has(row.passage.id));
  const best = passages.map(passage => eligible.filter(row => row.passage === passage && row.folder !== "/").sort((a, b) => b.score - a.score || a.folder.localeCompare(b.folder))[0])
    .filter((row): row is Scored => !!row).sort((a, b) => b.score - a.score || a.passage.order - b.passage.order);
  const shortlist = best.filter(row => row.score >= SHORTLIST_THRESHOLD).slice(0, FIRST_LIMIT);
  if (!shortlist.length) return stop("nothing scored over the threshold");
  const folderScores = [...new Set(profiles.map(profile => profile.folder))].map(name => ({ folder: name, score: Math.max(...eligible.filter(row => row.folder === name).map(row => row.score)) }))
    .sort((a, b) => b.score - a.score || a.folder.localeCompare(b.folder));
  const log = jevLog(input.dir, input.signal);
  const general = { keep: input.rules.keep.map(line => line.text).join("\n") || null, drop: input.rules.ban.map(line => line.text).join("\n") || null };
  const pass = { input, log, scored, general };
  if (configured.length) return perFolder({ ...pass, best, topFolder: shortlist[0]!.folder, folderScores, bare, configured, stop });

  // A handbook with no ## Folders: one folder for the session.
  const folder = shortlist[0]!.folder;
  const candidates = eligible.filter(row => row.folder === folder).sort((a, b) => b.score - a.score || a.passage.order - b.passage.order).slice(0, FIRST_LIMIT);
  save(input.dir, "candidates.json", { folder, folderScores, bare: [...bare], passages: candidates });

  const rule = input.rules.folders.find(item => normalizeFolder(item.folder) === folder);
  const firstQuestions: ChoiceQuestion[] = candidates.map(({ passage }) => ({ id: passage.id,
    question: FIRST({ folder, passage: shortText(passage.text) }),
    options: ["keep", "drop"], descriptions: { keep: "The passage contains lasting information for the folder.", drop: "The passage contains no lasting information for the folder." } }));
  const firstRequest: DecisionRequest = { state: { folder, rules: rule ? { keep: rule.keep ?? null, drop: rule.drop ?? null } : general, task: sessionTask(input.source) }, questions: firstQuestions };
  const firstAnswers = await step("shortlist pass 1", () => askEach(log, "shortlist pass 1", [firstRequest]), { questions: firstQuestions.length });
  const kept = candidates.filter(({ passage }) => probability(firstAnswers.get(passage.id)!, "keep", ["keep", "drop"]) >= FIRST_KEEP).map(row => row.passage);
  const firstRecord = { request: firstRequest, answers: Object.fromEntries(firstAnswers), kept: kept.map(item => item.id), jev: jevTotals(log) };
  save(input.dir, "pass-1.json", firstRecord);
  save(input.dir, "answers.json", { pass1: firstRecord, pass2: null, jev: jevTotals(log) });
  if (!kept.length) return stop("Jev kept nothing");

  const offered = [...new Set([folder, ...folderScores.map(row => row.folder).filter(name => name !== folder).slice(0, 2), ...configured])];
  const second = await secondPass(pass, { folder, kept, candidates: candidates.map(row => row.passage), offered, phase: "shortlist pass 2" });
  const { chosen, items } = second;
  save(input.dir, "items.json", { destination: second.ranked, chosen, skippedLinks: second.skippedLinks, items });
  save(input.dir, "answers.json", { pass1: firstRecord, pass2: { requests: second.requests, answers: second.answers }, jev: jevTotals(log) });
  if (chosen === "none") return stop("no folder fits");
  const selected = items.filter(item => item.selected);
  if (!selected.length) return stop("Jev kept nothing");
  const stepPassages = selected.map(toStepPassage);
  const jev = jevTotals(log);
  const chosenKeep = input.rules.folders.find(item => normalizeFolder(item.folder) === chosen)?.keep;
  const selection = { chosenFolder: chosen, ...(chosenKeep && { chosenFolderKeep: chosenKeep }), kept: stepPassages, questions: {}, pending: [], items, jev };
  saveSelection(input.dir, selection);
  return { units: unitsOf(input.source, input.lines, stepPassages, items), summary: `Shortlist (Jev): ${selected.length} selected for ${chosen}, ${jev.calls} Jev calls, ${jev.tokens} Jev tokens` };
}

type Pass = { input: ShortlistInput; log: JevLog; scored: Scored[]; general: { keep: string | null; drop: string | null } };
type ShortlistInput = Parameters<typeof shortlistUnits>[0];
type Item = ReturnType<typeof buildContext>["items"][number] & { answer: string; probability: number; selected: boolean; selection: string | null };

// The first 2400 characters of a passage, cut at a line end.
const shortText = (text: string) => text.length <= 2400 ? text : text.slice(0, Math.max(text.lastIndexOf("\n", 2400), 2400)).trimEnd();
const slug = (folder: string) => folder.replace(/\/+$/, "").replace(/[^A-Za-z0-9._-]+/g, "-") || "root";
const toStepPassage = (item: Item, index: number): StepPassage => ({ id: item.id, index: item.index ?? index, kind: item.speaker, text: item.text,
  ...(item.at && { at: item.at }), origin: item.origin || `shortlist:${item.id}` });
function saveSelection(dir: string, selection: unknown) {
  save(dir, "selection.json", selection);
  writeFileSync(posix.join(dir, "select.json"), `${JSON.stringify(selection, null, 2)}\n`, { mode: 0o600 });
}
const unitsOf = (source: Source, lines: Lines, passages: StepPassage[], items: Item[]): ExtractionOutput => ({ sourceId: source.id,
  pieces: passages.map(passage => ({ id: passage.id, sourceId: source.id, text: passage.text, line: null, from: [passage.text] })),
  discards: items.filter(item => !item.selected).map(item => ({ what: item.text.slice(0, 300), line: null, reason: `Shortlist: ${item.answer}`, from: [item.text] })), lines });

// Pass 2 for one folder: the destination among the offered folders (or none), and the contribution of each item.
// The agent message just before a user passage (failure 17), or "" when SHORTLIST_TUNING.userContext is off.
function agentBefore(pass: Pass, passage: Passage): string {
  if (!SHORTLIST_TUNING.userContext || passage.role !== "user") return "";
  const byOrder = new Map(pass.scored.map(row => [row.passage.order, row.passage]));
  const parts: string[] = [];
  for (let order = passage.order - 1; byOrder.get(order)?.role === "agent"; order--) parts.unshift(byOrder.get(order)!.text);
  return parts.join("\n").slice(-AGENT_CONTEXT_LIMIT).trim();
}

// The items of pass 2 for one folder: the kept passages and the later evidence (buildContext).
function folderContext(pass: Pass, run: { folder: string; kept: Passage[]; candidates: Passage[]; offered: string[] }) {
  const options = run.offered.map(name => ({ folder: name, rule: pass.input.rules.folders.find(item => normalizeFolder(item.folder) === name) ?? null }));
  const similarity = new Map(pass.scored.filter(row => row.folder === run.folder).map(row => [row.passage.id, Math.max(row.signals.topic, row.signals.keep)]));
  const tableRequested = /\b(?:list|shortlist|table)s?\b/i.test(options[0]?.rule?.keep ?? "");
  return { options, context: buildContext(pass.input.source, run.kept, run.candidates, tableRequested, similarity) };
}

async function secondPass(pass: Pass, run: { folder: string; kept: Passage[]; candidates: Passage[]; offered: string[]; phase: string }, made = folderContext(pass, run)) {
  const { log, general } = pass;
  const { options, context } = made;
  const prompts = secondPrompt();
  // With SHORTLIST_TUNING.userContext a user item also shows the agent message before it (failure 17), as "before".
  const byId = new Map(pass.scored.map(row => [row.passage.id, row.passage]));
  const stateItems = context.items.map(item => { const before = item.speaker === "user" && item.originalIds[0] && byId.has(item.originalIds[0]) ? agentBefore(pass, byId.get(item.originalIds[0])!) : ""; return before ? { ...item, before } : item; });
  const state = { folders: options, generalRules: general, task: context.task, items: stateItems };
  const requests: DecisionRequest[] = [];
  for (let start = 0, batch = 1; start < Math.max(context.items.length, 1); start += MAX_ITEMS, batch++) {
    requests.push({ state, questions: [
      { id: `destination-${batch}`, question: prompts.destination, options: [...run.offered, "none"] },
      ...context.items.slice(start, start + MAX_ITEMS).map(item => ({ id: item.id, question: prompts.item.replace("{{id}}", item.id), options: [...OPTIONS], descriptions: prompts.descriptions })),
    ] });
  }
  const answers = await step(run.phase, () => askEach(log, run.phase, requests), { requests: requests.length, items: context.items.length });
  const destinationAnswers = [...answers].filter(([id]) => id.startsWith("destination-")).map(([, answer]) => answer);
  const ranked = [...run.offered, "none"].map((name, index) => ({ folder: name, probability: average(destinationAnswers.map(answer => {
    probability(answer, name, [...run.offered, "none"]); return answer.probabilities![index]!;
  })) })).sort((a, b) => b.probability - a.probability);
  const chosen = ranked[0]!.folder;
  const classified = context.items.map(item => {
    const answer = answers.get(item.id)!;
    const p = probability(answer, answer.choice, OPTIONS);
    return { ...item, answer: answer.choice, probability: p, selected: answer.choice === "adds-fact" && p > MIN_ADDS_FACT && chosen !== "none" };
  });
  const rescued = chosen === "none" ? new Set<number>() : keepRepeatGroups(classified);
  const items: Item[] = classified.map((item, index) => ({ ...item, selected: item.selected || rescued.has(index), selection: rescued.has(index) ? "kept-from-repeats" : item.selected ? "jev" : null }));
  return { ranked, chosen, items, requests, answers: Object.fromEntries(answers), skippedLinks: context.skippedLinks };
}

// A handbook with ## Folders. Pass 1 asks, for each candidate, which folder of
// ## Folders keeps it, or drop. The kept passages go in groups by folder, and pass 2, Compare, Place, and Write run once
// for each folder that has kept passages. A folder with nothing kept makes no call.
async function perFolder(pass: Pass & { best: Scored[]; topFolder: string; folderScores: { folder: string; score: number }[]; bare: Set<string>; configured: string[];
  stop: (reason: ShortlistStop) => { units: ExtractionOutput; summary: string; stopped: ShortlistStop } }) {
  const { input, log, general, configured, stop } = pass;
  // The candidates: the passages with the best score for any folder, as the free score ranks them.
  const candidates = pass.best.slice(0, FIRST_LIMIT);
  save(input.dir, "candidates.json", { perFolder: true, topFolder: pass.topFolder, folderScores: pass.folderScores, bare: [...pass.bare], passages: candidates });

  // Failure 17: a user answer has no subject without the agent message before it ("1. yes, just the chain of files the
  // agent reads", trial run 6). With SHORTLIST_TUNING.userContext, questions A and B show that message, not judged.
  const contextOf = (passage: Passage) => { const text = agentBefore(pass, passage); return text ? AGENT_CONTEXT({ agent: text }) : ""; };
  const byId = new Map(pass.scored.map(row => [row.passage.id, row.passage]));
  const ruleOf = (name: string) => input.rules.folders.find(item => normalizeFolder(item.folder) === name);
  const folderRules = configured.map(name => ({ folder: name, keep: ruleOf(name)?.keep ?? null, drop: ruleOf(name)?.drop ?? null }));
  const task = sessionTask(input.source);
  // Question A: is the passage lasting? Keep or drop against the general rules and every folder rule together.
  const lastingQuestions: ChoiceQuestion[] = candidates.map(({ passage }) => ({ id: passage.id, question: LASTING_QUESTION({ context: contextOf(passage), passage: shortText(passage.text) }),
    options: ["keep", "drop"], descriptions: { keep: "The passage contains lasting information that the handbook keeps.", drop: "The passage contains no lasting information for the handbook." } }));
  const lastingRequest: DecisionRequest = { state: { rules: general, folders: folderRules, task }, questions: lastingQuestions };
  const lastingAnswers = await step("shortlist pass 1 lasting", () => askEach(log, "shortlist pass 1 lasting", [lastingRequest]), { questions: lastingQuestions.length });
  const lasting = candidates.filter(({ passage }) => probability(lastingAnswers.get(passage.id)!, "keep", ["keep", "drop"]) >= (passage.role === "user" ? SHORTLIST_TUNING.userKeep : FIRST_KEEP)).map(row => row.passage);

  // Question B: which folder? Only for the passages that question A kept.
  const folderOptions = [...configured, "none"];
  const descriptions: Record<string, string> = Object.fromEntries(configured.map(name => {
    const rule = ruleOf(name), text = [rule?.keep && `Keep: ${rule.keep}`, rule?.drop && `Drop: ${rule.drop}`].filter(Boolean).join("\n") || `The folder ${name}.`;
    return [name, text.slice(0, 1000)];
  }));
  descriptions.none = "No folder of the handbook keeps this information.";
  const folderRequest: DecisionRequest | null = lasting.length ? { state: { rules: general, folders: folderRules, task },
    questions: lasting.map(passage => ({ id: passage.id, question: FOLDER_QUESTION({ context: contextOf(passage), passage: shortText(passage.text) }), options: folderOptions, descriptions })) } : null;
  const folderAnswers = folderRequest ? await step("shortlist pass 1 folder", () => askEach(log, "shortlist pass 1 folder", [folderRequest]), { questions: folderRequest.questions.length }) : new Map<string, DecisionAnswer>();
  const choices = candidates.map(({ passage }) => {
    const keep = round(probability(lastingAnswers.get(passage.id)!, "keep", ["keep", "drop"])), answer = folderAnswers.get(passage.id);
    if (!answer) return { id: passage.id, keep, kept: false, folder: null, probability: null, reason: "question A: not lasting" };
    // The passage goes to its top folder when that folder is not none and has SHORTLIST_TUNING.folderMin or more. Else it is dropped.
    const p = round(probability(answer, answer.choice, folderOptions)), placed = answer.choice !== "none" && p >= SHORTLIST_TUNING.folderMin;
    return { id: passage.id, keep, kept: placed, folder: answer.choice, probability: p, reason: placed ? null : answer.choice === "none" ? "question B: none" : `question B: top folder under ${SHORTLIST_TUNING.folderMin}` };
  });
  const byFolder = configured.map(name => ({ folder: name, kept: candidates.filter(({ passage }) => choices.some(choice => choice.id === passage.id && choice.kept && choice.folder === name)).map(row => row.passage) }))
    .filter(group => group.kept.length);
  const firstRecord = { lasting: { request: lastingRequest, answers: Object.fromEntries(lastingAnswers) }, folder: folderRequest && { request: folderRequest, answers: Object.fromEntries(folderAnswers) },
    choices, folders: Object.fromEntries(byFolder.map(group => [group.folder, group.kept.map(item => item.id)])), kept: byFolder.flatMap(group => group.kept.map(item => item.id)), jev: jevTotals(log) };
  save(input.dir, "pass-1.json", firstRecord);
  save(input.dir, "answers.json", { pass1: firstRecord, pass2: null, jev: jevTotals(log) });
  if (!byFolder.length) return stop("Jev kept nothing");

  // Pass 2 for each folder with kept passages. The destination question keeps "none", so pass 2 can still stop a folder.
  const runs: { folder: string; destination: unknown; chosen: string; skippedLinks: unknown; items: Item[]; requests: DecisionRequest[]; answers: Record<string, DecisionAnswer> }[] = [];
  const plans = byFolder.map(group => {
    const run = { folder: group.folder, kept: group.kept, candidates: candidates.map(row => row.passage), offered: [group.folder], phase: `shortlist pass 2 ${group.folder}` };
    return { group, run, made: folderContext(pass, run) };
  });
  // Failure 16: a later result joins a folder run by its words, not by its folder (trial run 6: the One source rule
  // went to design/, a click rule of the page to scoring/). With SHORTLIST_TUNING.routeEvidence, question B also asks
  // the folder of each later-evidence item, and the item goes only to the run of that folder.
  let evidenceRecord: unknown = null;
  if (SHORTLIST_TUNING.routeEvidence) {
    const evidence = new Map(plans.flatMap(plan => plan.made.context.items.filter(item => item.fromEvidence).map(item => [item.id, item] as const)));
    if (evidence.size) {
      const request: DecisionRequest = { state: { rules: general, folders: folderRules, task }, questions: [...evidence.values()].map(item => ({ id: item.id, question: FOLDER_QUESTION({ context: "", passage: shortText(item.text) }), options: folderOptions, descriptions })) };
      const answers = await step("shortlist evidence folder", () => askEach(log, "shortlist evidence folder", [request]), { questions: request.questions.length });
      const routed = new Map([...evidence.keys()].map(id => {
        const answer = answers.get(id)!, p = probability(answer, answer.choice, folderOptions);
        return [id, answer.choice !== "none" && p >= SHORTLIST_TUNING.folderMin ? answer.choice : null] as const;
      }));
      for (const plan of plans) {
        plan.made.context.items = plan.made.context.items.filter(item => !item.fromEvidence || routed.get(item.id) === plan.group.folder);
        for (const [id, folder] of routed) if (folder === plan.group.folder && !plan.made.context.items.some(item => item.id === id)) plan.made.context.items.push(evidence.get(id)!);
      }
      evidenceRecord = { request, answers: Object.fromEntries(answers), routed: Object.fromEntries(routed) };
    }
  }
  for (const { group, run, made } of plans) {
    const second = await secondPass(pass, run, made);
    runs.push({ folder: group.folder, destination: second.ranked, chosen: second.chosen, skippedLinks: second.skippedLinks, items: second.items, requests: second.requests, answers: second.answers });
  }
  // An item that an earlier folder selected (a later result that two folders find) goes to that folder only.
  const taken = new Set<string>();
  for (const run of runs) for (const item of run.items) {
    if (!item.selected) continue;
    if (taken.has(item.id)) { item.selected = false; item.selection = "selected-by-an-earlier-folder"; } else taken.add(item.id);
  }
  save(input.dir, "items.json", { perFolder: true, evidence: evidenceRecord, folders: runs.map(run => ({ folder: run.folder, destination: run.destination, chosen: run.chosen, skippedLinks: run.skippedLinks, items: run.items })) });
  save(input.dir, "answers.json", { pass1: firstRecord, pass2: { folders: runs.map(run => ({ folder: run.folder, requests: run.requests, answers: run.answers })) }, jev: jevTotals(log) });
  if (runs.every(run => run.chosen === "none")) return stop("no folder fits");
  const written = runs.filter(run => run.chosen !== "none" && run.items.some(item => item.selected));
  if (!written.length) return stop("Jev kept nothing");

  const folders = written.map(run => {
    const keep = ruleOf(run.folder)?.keep;
    return { chosenFolder: run.folder, ...(keep && { chosenFolderKeep: keep }), run: `${String(byFolder.findIndex(group => group.folder === run.folder) + 1).padStart(2, "0")}-${slug(run.folder)}`,
      // Failure 17 again: Compare and Write read the passage alone, so a user answer goes with the agent message before it.
      kept: run.items.filter(item => item.selected).map(toStepPassage).map(passage => {
        const item = run.items.find(found => found.id === passage.id), source = item?.originalIds[0] ? byId.get(item.originalIds[0]) : undefined;
        const before = item?.speaker === "user" && source ? agentBefore(pass, source) : "";
        // Not in the text: Search uses the words of the person. Compare and Write read "before" with the passage.
        return before ? { ...passage, before } : passage;
      }) };
  });
  const stepPassages = folders.flatMap(folder => folder.kept), items = runs.flatMap(run => run.items.map(item => ({ ...item, folder: run.folder })));
  const jev = jevTotals(log);
  // One folder: chosenFolder as before, so a reader of select.json that knows only one folder still reads it.
  const one = folders.length === 1 ? { chosenFolder: folders[0]!.chosenFolder, ...(folders[0]!.chosenFolderKeep && { chosenFolderKeep: folders[0]!.chosenFolderKeep }) } : {};
  saveSelection(input.dir, { ...one, folders, kept: stepPassages, questions: {}, pending: [], items, jev });
  const counts = folders.map(folder => `${folder.chosenFolder} (${folder.kept.length})`).join(", ");
  return { units: unitsOf(input.source, input.lines, stepPassages, items), summary: `Shortlist (Jev): ${stepPassages.length} selected for ${counts}, ${jev.calls} Jev calls, ${jev.tokens} Jev tokens` };
}
