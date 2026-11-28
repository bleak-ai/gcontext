import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { existingInstance } from "../../src/gateway/state/paths.js";
import type { DisplayList, SavedDisplay } from "./contract.js";

// The displays that a person adds to the Handbook page. Each one
// is a file <state folder>/displays/<id>.json. They live in the state folder, not in the handbook: a display is for the
// person, and everything in a handbook has a meaning for the agent. The server makes the id. No model call.
export const DISPLAY_ID = /^my-[a-z0-9]{6,40}$/;
const Display = z.object({ id: z.string().regex(DISPLAY_ID), name: z.string().trim().min(1).max(40), code: z.string().min(1).max(200_000), created: z.string().min(1) });
export const DisplaySave = z.object({ instance: z.string().min(1), name: z.string().trim().min(1, "Give the display a name.").max(40, "Keep the name under 40 characters."), code: z.string().max(200_000, "The code is too long.").refine((code) => !!code.trim(), "Paste the code of the display.") });
export const DisplayRemove = z.object({ instance: z.string().min(1), id: z.string().regex(DISPLAY_ID, "This is not the id of a display.") });

// A request of a display action, or the message of its first problem, so the dialog can show it as it is.
export function requestOf<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "The request is not valid.");
  return parsed.data;
}

const folderOf = (instance: string) => resolve(existingInstance(instance).root, "displays");

// The displays of the handbook, oldest first. A file that does not read as a display is left out.
export async function listDisplays(instance: string): Promise<DisplayList> {
  const folder = folderOf(instance);
  if (!existsSync(folder)) return { displays: [] };
  const displays: SavedDisplay[] = [];
  for (const name of await readdir(folder)) {
    if (!name.endsWith(".json")) continue;
    try {
      const display = Display.parse(JSON.parse(await readFile(resolve(folder, name), "utf8")));
      if (`${display.id}.json` === name) displays.push(display);
    } catch { /* Not a display. */ }
  }
  return { displays: displays.sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id)) };
}

// A new display. The file is written next to its place and then moved in, so a reader never sees half a file.
export async function saveDisplay(request: z.infer<typeof DisplaySave>): Promise<DisplayList> {
  const folder = folderOf(request.instance);
  await mkdir(folder, { recursive: true });
  const display: SavedDisplay = { id: `my-${Date.now().toString(36)}${randomBytes(3).toString("hex")}`, name: request.name, code: request.code, created: new Date().toISOString() };
  const file = resolve(folder, `${display.id}.json`);
  await writeFile(`${file}.tmp`, JSON.stringify(display, null, 2) + "\n");
  await rename(`${file}.tmp`, file);
  return { ...await listDisplays(request.instance), saved: display };
}

// Remove a display of the handbook. An id with no display is refused.
export async function removeDisplay(request: z.infer<typeof DisplayRemove>): Promise<DisplayList> {
  const file = resolve(folderOf(request.instance), `${request.id}.json`);
  if (!existsSync(file)) throw new Error("This handbook has no display with this id.");
  await unlink(file);
  return listDisplays(request.instance);
}
