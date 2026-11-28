import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, realpath, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { handbookAgents, hasClaudeCodeReader, sends } from "../gateway/agents/presets.js";
import { existingInstance, instancePaths } from "../gateway/state/paths.js";
import { READERS, readSettings } from "../gateway/state/settings.js";
import { claudeProjectRecords } from "./claude-code/records.js";
import { inboxFolder } from "./package/inbox.js";

// The session sources of a handbook. They come from the reader of settings.json or the agent files, and the text folder,
// at each read: a change shows at the next listing. A Claude Code project is the Claude record folder of the project as
// its location, and the working folder as project.
// The marks are state of gcontext, in <state folder>/capture-inputs.json: for each source, by its ID, the discarded
// and the deleted session paths, relative to the location. The user does not edit the file. A discard mark hides a
// session; a delete mark lists it in no filter (plans/sessions-any-rows.md, D27). The session records never change.
// text: true for the text folder of the handbook (POST /text, src/gateway/server/text.ts).
export const SavedInput = z.object({
  id: z.string(), adapter: z.string().min(1), location: z.string().min(1), layout: z.enum(["record", "folder"]),
  project: z.string().optional(), text: z.literal(true).optional(), discarded: z.array(z.string()).optional(), deleted: z.array(z.string()).optional(),
});
export type SavedInput = z.infer<typeof SavedInput>;
type Source = Omit<SavedInput, "id" | "discarded" | "deleted">;

// One entry of capture-inputs.json. An older file with the location of each source still reads: the other fields go.
const Marks = z.object({ id: z.string(), discarded: z.array(z.string()).optional(), deleted: z.array(z.string()).optional() });
export type Marks = z.infer<typeof Marks>;

export const inputsFile = (instance: string) => resolve(existingInstance(instance).root, "capture-inputs.json");
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// The ID of a source. The viewer used the same rule before, so the marks of a known source keep their ID.
export const inputId = (adapter: string, location: string, layout: SavedInput["layout"]) => hash([adapter === "claude-code/3" ? "claude-code/2" : adapter, location, layout]).slice(0, 16);

// The session sources of a handbook, in this order: the sources of its readers, then its text folder. The real path of a
// folder that exists; a Claude Code record folder can be missing until the first session of the project.
// A handbook with a Claude Code agent file (gcontext connect) reads with the readers of its agents: the records that each
// agent that sends gives to this server, one source for each records folder. Their project folders are names only. An
// agent file that does not read is left out (gcontext doctor says why); it may be a Claude Code agent, so it also takes
// the place of the reader of settings.json. A handbook with no such file keeps the reader of settings.json: an agent of
// another client (curl, a script) sends text only.
// The text folder (POST /text) is a source once the first text arrives: a handbook with no text keeps its sources.
export async function settingsInputs(instance: string): Promise<Source[]> {
  const sources = await readerInputs(instance);
  const text = instancePaths(instance).text;
  if (existsSync(text)) sources.push({ adapter: READERS.package, location: await realpath(text), layout: "folder", text: true });
  return sources;
}

async function readerInputs(instance: string): Promise<Source[]> {
  const settings = readSettings(instance);
  const { agents, broken } = handbookAgents(instance);
  const claude = agents.filter(hasClaudeCodeReader);
  if (claude.length || broken.length) {
    const sources: Source[] = [];
    for (const agent of claude.filter(sends)) {
      const found = await claudeProjectRecords(agent.reader.project, agent.reader.records);
      if (!sources.some((source) => source.location === found.location)) sources.push({ adapter: READERS["claude-code"], location: found.location, layout: "folder", project: found.project });
    }
    return sources;
  }
  const reader = settings.reader;
  if (reader.name === "claude-code") {
    if (!existsSync(reader.project)) throw new Error(`The project folder ${reader.project} does not exist. Fix reader.project in settings.json.`);
    const found = await claudeProjectRecords(reader.project);
    return [{ adapter: READERS["claude-code"], location: found.location, layout: "folder", project: found.project }];
  }
  const location = inboxFolder(instance);
  return [{ adapter: READERS.package, location: existsSync(location) ? await realpath(location) : location, layout: "folder" }];
}

// The marks of capture-inputs.json, by input ID, also of the inputs that settings.json no longer gives.
export async function readMarks(instance: string): Promise<Marks[]> {
  const file = inputsFile(instance);
  if (!existsSync(file)) return [];
  return z.array(Marks).parse(JSON.parse(await readFile(file, "utf8")));
}

// The sources of settings.json, each with its marks.
export async function readInputs(instance: string): Promise<SavedInput[]> {
  const marks = await readMarks(instance);
  return (await settingsInputs(instance)).map((source) => {
    const id = inputId(source.adapter, source.location, source.layout);
    const known = marks.find((item) => item.id === id);
    return { id, ...source, ...(known?.discarded && { discarded: known.discarded }), ...(known?.deleted && { deleted: known.deleted }) };
  });
}

// Saves the marks of these sources. The marks of another source (an earlier reader of settings.json) stay.
export async function writeInputs(instance: string, values: SavedInput[]) {
  const file = inputsFile(instance);
  const ids = new Set(values.map((value) => value.id));
  const next: Marks[] = [
    ...(await readMarks(instance)).filter((item) => !ids.has(item.id)),
    ...values.map(({ id, discarded, deleted }) => ({ id, ...(discarded && { discarded }), ...(deleted && { deleted }) })),
  ];
  await writeFile(file + ".next", `${JSON.stringify(next, null, 2)}\n`);
  await rename(file + ".next", file);
}
