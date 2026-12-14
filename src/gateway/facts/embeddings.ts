import { readFileSync } from "node:fs";
import { projectRoot, registration } from "../../local/registry.js";
// The selection of the facts of the fact index that relate to a contribution, by meaning and by exact words, for a handbook
// too large to show in full.
// A small local model (embed.py, run with uv, no Claude call) gives one vector for each fact and each sentence of the
// contribution. Code takes, for each sentence, the TOP facts closest in meaning, and the facts that share a code span or a
// rare word with the contribution (select in ledger.ts). The best facts by meaning bring the other facts of their sections.
// Then one call with no tools sees the top index.md and the index.md of each folder on the path of these facts or of a
// file that the session read, one line for each other folder, and these facts as the real lines of the files (C8).
// It returns fact
// operations (proposal/operations.ts). The real lines keep the form of a table row or a code span when the model changes them.
// The vectors of the facts are made in the build (build.ts). A new or changed fact is embedded at the addition.
// The local model stays loaded for a whole process (embed.py --serve), so only the first addition pays its start.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CallFunction } from "../../models/types.js";
import { fullText } from "../proposal/full-text.js";
import { factsParts, joinParts, select, type Entry, type Ledger } from "./ledger.js";
import { applyOperations, askedView, operationsPrompt, parse, requestPrompt } from "../proposal/operations.js";
import { promptFile } from "../prompt.js";
import { step, stepAttributes } from "../timings.js";
import { killProcessTree, spawnSyncWithGroupTimeout } from "../../process-timeout.js";
import { agentSpawn } from "../../local/command-line.js";
import { binary } from "../../local/install.js";
// The uv that setup checked, by its path: on Windows it can be a .cmd file that a bare "uv" does not find.
const uvProgram = () => process.platform === "win32" ? binary("uv") ?? "uv" : "uv";

const HERE = dirname(fileURLToPath(import.meta.url));
const timeoutMs = () => Number(process.env.GCONTEXT_UV_TIMEOUT_MS ?? 15 * 60 * 1000);

// The facts closest to each sentence of the contribution. 20 for each sentence gives 40 to 120 facts for these contributions,
// before the other facts of their sections are added. It is a choice, not a measured value.
const TOP = 20;

// A word of the contribution counts for the word hits when it is in at most this part of the facts. The default of
// ledger.ts (10 %) took half of the facts of Taskpad XL; 1 % keeps 214 to 481 of 2,593 there, and all the right files
// of the 12 cases (free check of 2026-10-25).
const RARE = 0.01;

// A word picks a fact only when it is in at most this many facts (C8).
// At 1 % alone, plain words (good, best, cafe, backup) picked 585 facts in 74 of 76 files of the Leipzig capture.
const WORD_FACTS = 3;

// The facts with the highest meaning score of one contribution: the view shows their whole sections. The other selected
// facts show as their own lines.
export const ANCHORS = 5;

// The intro of the view of the selected facts, for the prompts of the addition (addition-intro.md).
export const INTRO = promptFile(new URL("./addition-intro.md", import.meta.url))();

// The summary of a request with no related fact. The Sessions row and the capture page say "Nothing to change".
export const NOTHING = "Nothing to change. No line of the handbook relates to the request, so no model call ran.";

// The text of a fact for its vector: the file and the section give the context that the sentence alone may not have.
export const factText = (entry: Entry) => `${entry.file} > ${entry.section}: ${entry.fact}`;

// Runs embed.py one time, for the build. save: true writes the vectors to the cache.
// cache: the folder of vectors.npz: fact-index/ of the state folder of the handbook.
export function embed(facts: Entry[], queries: string[], save: boolean, cache: string): { scores: number[][]; embedded: number } {
  return runEmbed(request(facts, queries, save, cache));
}

export function similarity(texts: string[], queries: string[], cache = registration(projectRoot())): number[][] {
  const fixture = process.env.GCONTEXT_SETUP_SCORES;
  if (fixture && process.env.GCONTEXT_PROOF_BIN_ROOT && queries.length) {
    const pairs = JSON.parse(readFileSync(fixture, "utf8")) as Record<string, Record<string, number>>;
    return queries.map((query) => texts.map((text) => pairs[query]?.[text] ?? 0.1));
  }
  return runEmbed(JSON.stringify({ cache, save: false, facts: texts.map((text, id) => ({ id: String(id), text })), queries })).scores;
}

function runEmbed(input: string): { scores: number[][]; embedded: number } {
  const run = spawnSyncWithGroupTimeout(uvProgram(), ["run", "--quiet", "--script", join(HERE, "embed.py")], { input, maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs() });
  if (run.status === 124 || (run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") throw new Error(`embed.py timed out after ${timeoutMs()} ms`);
  if (run.error) throw new Error(`embed.py did not start: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`embed.py failed: ${run.stderr.slice(-500)}`);
  return JSON.parse(run.stdout);
}

const request = (facts: Entry[], queries: string[], save: boolean, cache: string) =>
  JSON.stringify({ cache, save, facts: facts.map((entry) => ({ id: entry.id, text: factText(entry) })), queries });

// The process of embed.py --serve for this node process. The gateway runs one addition at a time on its own cache, so it
// saves the new vectors (save: true).
let server: { child: ChildProcessWithoutNullStreams; answers: AsyncIterator<string>; waiting: number } | undefined;
// The pipes of the process keep node open only while a request waits for its answer: an idle process does not stop the
// end of a run. Its stdin then ends, and the process ends with it.
const hold = (open: NonNullable<typeof server>, on: boolean) =>
  [open.child.stdin, open.child.stdout, open.child.stderr].forEach((pipe) => { const socket = pipe as unknown as { ref?: () => void; unref?: () => void }; if (on) socket.ref?.(); else socket.unref?.(); });
// startEmbed starts the process and its model load. A capture calls it before its extract calls, so the model loads while
// they run, not before the first selection (2026-11-15: 3.0 s of the first piece on the server).
export function startEmbed() {
  if (server) return server;
  const start = agentSpawn(uvProgram(), ["run", "--quiet", "--script", join(HERE, "embed.py"), "--serve"]);
  const child = spawn(start.command, start.args, { shell: start.shell, windowsHide: true });
  child.stdin.on("error", () => {});
  // stderr is not read: it must not fill its pipe and stop the process.
  child.stderr.resume();
  const open = { child, answers: createInterface({ input: child.stdout })[Symbol.asyncIterator](), waiting: 0 };
  // A process that stopped (for example on an invalid vector cache) is forgotten, so the next request starts a new one.
  child.on("exit", () => { if (server === open) server = undefined; });
  // A process that cannot start (for example no uv) fails its requests, not the node process.
  child.on("error", () => { if (server === open) server = undefined; });
  server = open;
  child.unref();
  hold(open, false);
  return server;
}

async function ask(facts: Entry[], queries: string[], cache: string, save: boolean): Promise<{ scores: number[][]; embedded: number }> {
  const open = startEmbed();
  if (open.waiting++ === 0) hold(open, true);
  try {
    // JSON.stringify writes no new line, so one request is one line.
    open.child.stdin.write(`${request(facts, queries, save, cache)}\n`);
    let timer: NodeJS.Timeout | undefined;
    const line = await Promise.race([
      open.answers.next(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { killProcessTree(open.child.pid); reject(new Error(`embed.py timed out after ${timeoutMs()} ms`)); }, timeoutMs()); timer.unref(); }),
    ]).finally(() => { if (timer) clearTimeout(timer); });
    if (line.done) {
      if (server === open) server = undefined;
      throw new Error("embed.py --serve stopped");
    }
    return JSON.parse(line.value);
  } finally {
    if (--open.waiting === 0) hold(open, false);
  }
}

// Scores arbitrary entry texts against arbitrary query texts. The cache reuses the vectors of fact index entries by
// ID. A caller can add stable synthetic entries, such as folder keep and drop lines. Only missing vectors are embedded.
export async function semanticScores(facts: Entry[], queries: string[], cache: string, save = true) {
  return ask(facts, queries, cache, save);
}

// The build embeds the facts of each group that passes while its other calls run (embed.py --serve, saved to the cache).
// The embed at the end of the build then finds them in the cache. The requests wait one for the other, in order.
let warming: Promise<unknown> = Promise.resolve();
export function warm(facts: Entry[], cache: string): void {
  if (facts.length) warming = warming.then(() => ask(facts, [], cache, true)).catch(() => { /* The embed at the end makes what is missing. */ });
}
export const warmed = () => warming;

// The sentences of the contribution, one query each. A line of a table or a list is one sentence too.
const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter((part) => part.length > 3);

// One addition on a handbook folder, with its ledger: the selection, the view, one call (and one more if the model asks
// for full files), and the operations applied to the folder. The proposal of one contribution (proposal/addition.ts).
export type Addition = {
  handbook: string;
  contribution: string;
  ledger: Ledger;
  call: CallFunction;
  cache: string; // the folder of the vectors
  save?: boolean; // write new vectors to the cache
  protect?: (line: string) => boolean; // a line that update and supersede must not change
  exclude?: (path: string) => boolean | "rules"; // a path that the settings exclude: remove_file refuses it
  writing?: string; // the writing rules of the handbook, for the prompt (## Writing of rules.md)
  reads?: string[]; // the handbook files that the session read: their index.md files show in full (selectionView)
  // A request of the owner: the prompt of a request, and no call
  // when no fact relates to it (related below).
  request?: boolean;
};

// A fact relates to a request when its meaning score for a sentence of the request is at least REQUEST_MEANING, or when
// it shares a word with the request that is in few facts (at most 2, or 10 % of a larger handbook). The top facts of the
// selection always exist, so the score is the gate. In tests/e2e/ask-request.ts, bge-small gave at most 0.55 to a request
// with no shared subject, and 0.67 and 0.84 to the two lines that a request named. A line wrongly taken costs one call
// that changes nothing; a line wrongly left out drops the request. So the value is low: a choice, not a measured optimum.
export const REQUEST_MEANING = 0.6;
export function related(ledger: Ledger, handbook: string, request: string, best: Map<string, number>): string[] {
  const current = ledger.entries.filter((entry) => entry.status === "current");
  const byWords = select(ledger, handbook, request, Math.max(0.1, 2 / Math.max(1, current.length))).entries.map((entry) => entry.id);
  const byMeaning = [...best].filter(([, score]) => score >= REQUEST_MEANING).map(([id]) => id);
  return [...new Set([...byMeaning, ...byWords])];
}
// The facts that one contribution selects: the TOP facts closest to each sentence, and the facts of the word hits.
// best: for each selected fact by meaning, its highest score over the sentences (the gateway groups pieces by it).
export async function selectFacts(ledger: Ledger, handbook: string, contribution: string, cache: string, save = false) {
  return (await selectMany(ledger, handbook, [contribution], cache, save))[0]!;
}

// The same selection for several texts, with one request to embed.py: the sentences of all texts go together, and each
// text gets the score rows of its own sentences. A request sends all facts, so one request for a group of pieces, not one
// for each piece (2026-11-15: 0.4 to 0.9 s for each piece on the server). embedded: the facts embedded now, on the first text.
export async function selectMany(ledger: Ledger, handbook: string, texts: string[], cache: string, save = false) {
  const current = ledger.entries.filter((entry) => entry.status === "current");
  const queries = texts.map(sentences);
  const { scores, embedded } = await ask(current, queries.flat(), cache, save);
  let row = 0;
  return texts.map((text, position) => {
    const top = new Set<string>();
    const best = new Map<string, number>();
    for (const scored of scores.slice(row, row + queries[position]!.length)) {
      scored.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score).slice(0, TOP)
        .forEach(({ score, index }) => {
          const id = current[index]!.id;
          top.add(id);
          best.set(id, Math.max(best.get(id) ?? -1, score));
        });
    }
    row += queries[position]!.length;
    // The facts that share a code span or a rare word with the text: a small model is weak on words like claim_code.
    const words = select(ledger, handbook, text, Math.min(RARE, WORD_FACTS / Math.max(1, current.length)));
    for (const entry of words.entries) top.add(entry.id);
    return { top, best, queries: queries[position]!.length, by_meaning: best.size, by_words: words.entries.length, embedded: position ? 0 : embedded };
  });
}

// The vectors of the current facts of a ledger, in the open process of embed.py: the async form of prepareVectors
// (preparation.ts) for the proposal, which has the process open already. It saves the new vectors to the cache.
export async function fillVectors(facts: Entry[], cache: string): Promise<number> {
  return (await ask(facts, [], cache, true)).embedded;
}

// The best ANCHORS facts of one selection, by their meaning score.
export const anchorsOf = (best: Map<string, number>) => [...best].sort((a, b) => b[1] - a[1]).slice(0, ANCHORS).map(([id]) => id);

// The view of a set of selected facts: the index.md files on the path, the other folders as lines, and the selected
// facts under their headings. anchors: the facts whose whole section shows, so the model sees the best hits in their
// place. The other selected facts show as their own lines. With no anchors, the section of each selected fact shows.
// reads: the handbook files that the session read (reads.json of the capture).
// An index.md shows in full when it is the top one, or when its folder holds a shown file or a read (the test of the
// extract, extraction/capture.ts). Each other index.md is one line of <folders> (factsParts).
// counts: the sizes of the parts of the view, for the timings and selection.json.
export type ViewOptions = { anchors?: Set<string>; reads?: string[] };
export function selectionView(handbook: string, ledger: Ledger, top: Set<string>, options: ViewOptions = {}) {
  const current = ledger.entries.filter((entry) => entry.status === "current");
  const anchors = options.anchors ?? top;
  const sections = new Set(current.filter((entry) => anchors.has(entry.id) && top.has(entry.id)).map((entry) => `${entry.file}#${entry.section}`));
  const show = (entry: Entry) => top.has(entry.id) || sections.has(`${entry.file}#${entry.section}`);
  // Try A (graz test): only the files of the best facts (the anchors) and the reads give full index.md files. The
  // other shown files keep their lines, and their folders stay one line of <folders>.
  const near = [...new Set([...current.filter((entry) => anchors.has(entry.id)).map((entry) => entry.file), ...(options.reads ?? [])])];
  const onPath = (path: string) => path === "index.md" || near.some((file) => file === path || file.startsWith(`${dirname(path)}/`));
  const parts = factsParts(handbook, ledger, show, (entry) => entry.span, onPath);
  const view = joinParts(parts);
  const length = (blocks: string[]) => blocks.reduce((sum, block) => sum + block.length, 0);
  return {
    view, facts: current.filter(show).length, of: current.length,
    counts: {
      view_characters: view.length, index_files: parts.indexes.length, index_characters: length(parts.indexes),
      folder_lines: parts.folders ? parts.folders.split("\n").length - 2 : 0, fact_files: parts.files.length, fact_characters: length(parts.files),
    },
  };
}

export async function addition(input: Addition) {
  const { handbook, contribution, ledger, call } = input;
  const started = Date.now();
  // The steps of the timings of the capture (gateway/timings.ts).
  const picked = await step("select facts", () => selectFacts(ledger, handbook, contribution, input.cache, input.save ?? false));
  const { view, facts, of, counts } = step("view", () => {
    const made = selectionView(handbook, ledger, picked.top, { anchors: new Set(anchorsOf(picked.best)), reads: input.reads });
    stepAttributes({ ...made.counts, facts: made.facts, of: made.of, by_meaning: picked.by_meaning, by_words: picked.by_words });
    return made;
  });
  // A request: the facts that relate to it, with the best meaning score of each top fact, so the record shows the gate.
  const gate = input.request ? related(ledger, handbook, contribution, picked.best) : undefined;
  const selection = {
    queries: picked.queries, by_meaning: picked.by_meaning, by_words: picked.by_words, top: picked.top.size, facts, of, ...counts,
    embedded_now: picked.embedded, embed_seconds: (Date.now() - started) / 1000,
    ...(gate && { related: gate, meaning: REQUEST_MEANING, best: Object.fromEntries([...picked.best].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, score]) => [id, Math.round(score * 1000) / 1000])) }),
  };
  // No related fact: the request ends with no call, and the proposal says "Nothing to change".
  if (gate && !gate.length) return { selection, view, nothing: true as const, operations: { need: [] as string[], summary: NOTHING, operations: [], errors: [] as string[], lost: [] } };

  const build = input.request ? requestPrompt : operationsPrompt;
  const label = input.request ? "request" : "operations";
  let answer = step(`${label} call`, () => parse(call(build(contribution, view, true, INTRO, input.writing), { label, tools: [] }).answer), { view_characters: view.length });
  const asked = answer.need?.length && !answer.operations ? answer.need : [];
  if (asked.length) {
    answer = step(`${label} need`, () => parse(call(build(contribution, askedView(view, fullText(handbook, asked)), false, INTRO, input.writing), { label: `${label} after need`, tools: [] }).answer), { reason: `the answer asked for the full files: ${asked.join(", ")}` });
  }

  // operations: each operation as it applied, with the file that code found for it and the reason of a refusal.
  const { errors, lost, operations } = step("apply", () => applyOperations(handbook, ledger, Array.isArray(answer.operations) ? answer.operations : [], input.protect, input.exclude));
  if (answer.error) errors.push(answer.error);
  return { selection, view, operations: { need: asked, ...answer, ...(answer.operations ? { operations } : {}), errors, lost } };
}

