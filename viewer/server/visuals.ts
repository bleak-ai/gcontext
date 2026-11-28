// The folder visuals of the Branches display. A person clicks Generate on one folder. The server reads the folder
// text (folder-text.ts) and asks Jev one question: the base for a top folder, the first addition for a subfolder, the
// second addition for a sub-subfolder. It saves the own part of that folder only, in <state folder>/folder-visuals.json:
// outside the handbook, as a display (displays.ts), since a visual is for the person. The composition of a visual comes
// from the saved parts of the parents when the viewer draws it.
//
// The ways it can fail, written before the code:
//  1. A path of the request leads out of the handbook ("..", an absolute path, a link), or into a folder that
//     settings.json excludes or whose name starts with ".". Refused before any read.
//  2. The path is the top of the handbook, a file, or no folder. Refused.
//  3. A folder deeper than the third level asks for a visual. Refused: it shows the plain folder sign.
//  4. A subfolder whose parent (or a higher folder) has no saved visual. Refused with "Generate the visual of <parent>
//     first.", so the button never makes a visual for a folder that the person did not select.
//  5. An empty folder, or a folder with no file that gives text. Refused, with no call.
//  6. The Jev key is missing. A plain error, never a part picked with no call.
//  7. A proof with the stub or replay model runner and a key in the environment reaches the network. jevState of
//     src/models/jev.ts refuses it unless GCONTEXT_JEV_PROVIDER names a provider.
//  8. The call fails, times out, or gives a malformed answer. The error goes to the panel, and the last saved visual
//     stays: the file is written only after a good answer.
//  9. Two generates of one handbook at the same time lose a write. The generates of a handbook run one after the other,
//     and the file is written next to its place and then moved in.
// 10. The file of the visuals does not read as JSON. The read answers the error, and a generate refuses to write over
//     it, so the other visuals are not lost.
// 11. Opening the handbook makes a call, or a generate of a parent makes the visuals of its children. Only the generate
//     action calls Jev, for the one folder of the request.
// 12. Jev gets a part that the viewer cannot draw. The options come only from the catalogue, which lists only drawn
//     parts; box (the fallback) and the selection rules are code.
// 13. The key shows in an error. The errors of jev.ts never name it, and this module adds none.
// 14. A write reaches the handbook folder. The only write is <state folder>/folder-visuals.json.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { z } from "zod";
import { promptFile } from "../../src/gateway/prompt.js";
import { existingInstance } from "../../src/gateway/state/paths.js";
import { excluded, readSetup } from "../../src/gateway/state/handbook.js";
import { JEV_MISSING, jevDecide, jevState, type ChoiceQuestion } from "../../src/models/jev.js";
import type { FolderVisual, FolderVisuals } from "./contract.js";
import { folderText } from "./folder-text.js";
import { ADDITIONS, ADDITION_MIN, BASES, BASE_MIN, CATALOGUE_VERSION, FALLBACK_BASE, NEXT_MIN, NO_ADDITION, VISUAL_DEPTH } from "./visual-catalogue.js";

const BASE_QUESTION = promptFile(new URL("./visual-base.md", import.meta.url));
const ADDITION_QUESTION = promptFile(new URL("./visual-addition.md", import.meta.url));
const FILE = "folder-visuals.json";
const TIMEOUT_MS = 30_000;

export const VisualsRead = z.object({ instance: z.string().min(1) });
export const VisualGenerate = z.object({ instance: z.string().min(1), path: z.string().min(1, "Select a folder.").max(1000) });

const Saved = z.object({
  path: z.string(), depth: z.number().int(), slot: z.enum(["base", "a1", "a2"]), part: z.string(), options: z.array(z.object({ id: z.string(), p: z.number() })), note: z.string(),
  time: z.string(), milliseconds: z.number(), usage: z.unknown(), textHash: z.string(), textChars: z.number(), catalogue: z.number(),
});
const SavedFile = z.object({ visuals: z.record(z.string(), z.unknown()) });

const fileOf = (instance: string) => resolve(existingInstance(instance).root, FILE);

// Failure 10: a file that is not JSON throws. An entry that does not read as a visual is left out.
async function readVisuals(instance: string): Promise<Record<string, FolderVisual>> {
  const file = fileOf(instance);
  if (!existsSync(file)) return {};
  let data: z.infer<typeof SavedFile>;
  try { data = SavedFile.parse(JSON.parse(await readFile(file, "utf8"))); }
  catch { throw new Error(`The file of the folder visuals does not read: ${file}. Fix it or move it away, then try again.`); }
  const visuals: Record<string, FolderVisual> = {};
  for (const [path, value] of Object.entries(data.visuals)) {
    const parsed = Saved.safeParse(value);
    if (parsed.success && parsed.data.path === path) visuals[path] = parsed.data;
  }
  return visuals;
}

export async function listVisuals(instance: string): Promise<FolderVisuals> {
  return { visuals: await readVisuals(instance) };
}

// Failures 1 and 2: the folder path, checked and cleaned, with its depth. Throws the reason.
function folderOf(handbook: string, setup: Parameters<typeof excluded>[0], raw: string): { path: string; depth: number } {
  const path = raw.trim().replace(/\/+$/, "");
  const parts = path.split("/");
  if (!path || path.startsWith("/") || path.includes("\\") || parts.some((part) => !part || part === "." || part === ".." || part.startsWith(".")))
    throw new Error("This is not a folder of the handbook.");
  for (let index = 1; index <= parts.length; index++) if (excluded(setup, parts.slice(0, index).join("/"), true)) throw new Error("settings.json excludes this folder, so gcontext does not read it.");
  const full = resolve(handbook, path);
  if (!existsSync(full) || !lstatSync(full).isDirectory()) throw new Error("This is not a folder of the handbook.");
  const root = realpathSync(handbook);
  if (!realpathSync(full).startsWith(root + sep)) throw new Error("This folder is outside the handbook.");
  return { path, depth: parts.length };
}

// Failures 6 and 7: the provider of Jev, or a plain error.
function jevReady() {
  const state = jevState();
  if (state.ok) return;
  if (state.reason === JEV_MISSING) throw new Error("The Jev key is missing. Set JEV_API_KEY (or TYPESAFE_API_KEY) in the environment of the viewer server, then try again.");
  throw new Error(`Jev makes no call here: ${process.env.GCONTEXT_MODEL_PROVIDER || "the test"} model runner is set, and GCONTEXT_JEV_PROVIDER is not.`);
}

// The selection rules of the catalogue. ranked: the options, highest first.
export function select(slot: FolderVisual["slot"], ranked: Array<{ id: string; p: number }>, parentAddition?: string): { part: string; note: string } {
  const top = ranked[0]!;
  const p = (value: number) => value.toFixed(2);
  if (slot === "base") return top.p < BASE_MIN ? { part: FALLBACK_BASE.id, note: `${top.id} at ${p(top.p)} is below ${BASE_MIN}, so the base is ${FALLBACK_BASE.id}.` } : { part: top.id, note: "" };
  if (top.id === NO_ADDITION.id) return { part: NO_ADDITION.id, note: "" };
  if (slot === "a2" && parentAddition && top.id === parentAddition) {
    const next = ranked.find((option) => option.id !== parentAddition && option.id !== NO_ADDITION.id);
    if (next && next.p >= NEXT_MIN) return { part: next.id, note: `${top.id} is on the parent, so the next one: ${next.id} at ${p(next.p)}.` };
    return { part: NO_ADDITION.id, note: `${top.id} is on the parent, and no next one reaches ${NEXT_MIN}.` };
  }
  if (top.p < ADDITION_MIN) return { part: NO_ADDITION.id, note: `${top.id} at ${p(top.p)} is below ${ADDITION_MIN}, so no addition.` };
  return { part: top.id, note: "" };
}

// Failure 9: one generate at a time for each handbook.
const chains = new Map<string, Promise<unknown>>();
function oneAtATime<T>(instance: string, work: () => Promise<T>): Promise<T> {
  const before = chains.get(instance) ?? Promise.resolve();
  const next = before.catch(() => undefined).then(work);
  chains.set(instance, next);
  return next;
}

export function generateVisual(request: z.infer<typeof VisualGenerate>): Promise<FolderVisuals> {
  return oneAtATime(request.instance, async () => {
    const setup = readSetup(request.instance);
    const { path, depth } = folderOf(setup.handbook, setup, request.path);
    if (depth > VISUAL_DEPTH) throw new Error(`A folder deeper than level ${VISUAL_DEPTH} takes the visual of its parent. It has no visual of its own.`);
    const visuals = await readVisuals(request.instance);
    // Failure 4: every folder above needs its saved visual. The highest missing one is named.
    const parts = path.split("/");
    for (let index = 1; index < parts.length; index++) {
      const above = parts.slice(0, index).join("/");
      if (!visuals[above]) throw new Error(`Generate the visual of ${parts[index - 1]} first. A subfolder builds on the visual of its parent.`);
    }
    const text = folderText(setup, path);
    if (!text.read) throw new Error(text.files ? "No file of this folder has text to read, so there is nothing to make a visual from." : "This folder is empty, so there is nothing to make a visual from.");
    jevReady();
    const slot: FolderVisual["slot"] = depth === 1 ? "base" : depth === 2 ? "a1" : "a2";
    const list = slot === "base" ? BASES : [NO_ADDITION, ...ADDITIONS];
    const question: ChoiceQuestion = {
      id: slot === "base" ? "base" : "addition", question: slot === "base" ? BASE_QUESTION() : ADDITION_QUESTION(),
      options: list.map((part) => part.id), descriptions: Object.fromEntries(list.map((part) => [part.id, part.description])),
    };
    const result = await jevDecide({ state: text.text, questions: [question] }, { timeoutMs: TIMEOUT_MS });
    const answer = result.answers[0];
    if (!answer?.probabilities) throw new Error("Jev gave no probabilities, so no visual was saved.");
    const ranked = question.options.map((id, index) => ({ id, p: answer.probabilities![index]! })).sort((a, b) => b.p - a.p);
    const parentAddition = slot === "a2" ? visuals[parts.slice(0, -1).join("/")]?.part : undefined;
    const picked = select(slot, ranked, parentAddition);
    const visual: FolderVisual = {
      path, depth, slot, part: picked.part, note: picked.note, options: ranked.slice(0, 3).map((option) => ({ id: option.id, p: Math.round(option.p * 1000) / 1000 })),
      time: new Date().toISOString(), milliseconds: Math.round(result.milliseconds), usage: result.usage ?? null,
      textHash: createHash("sha256").update(text.text).digest("hex").slice(0, 16), textChars: text.text.length, catalogue: CATALOGUE_VERSION,
    };
    // Failure 8: the write comes after the good answer. Failure 14: the one file of the state folder.
    const next = { ...visuals, [path]: visual };
    const file = fileOf(request.instance);
    await mkdir(resolve(file, ".."), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify({ visuals: next }, null, 2) + "\n");
    await rename(`${file}.tmp`, file);
    return { visuals: next, saved: path };
  });
}
