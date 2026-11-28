// The Claude Code settings of a project, as gcontext load --on and gcontext connect merge them: they read the settings,
// remove only the hooks that they own, and keep the hooks and the settings of the user.
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

export type Json = Record<string, unknown>;
export const same = isDeepStrictEqual;
// The form of a value in a JSON file: a key with the value undefined is not there.
export const plain = (value: unknown) => value === undefined ? undefined : JSON.parse(JSON.stringify(value)) as unknown;
export const object = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
// A value as one shell word.
export const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export function settingsAt(file: string, writable = true): Json {
  if (!existsSync(file)) return {};
  if (writable && lstatSync(file).isSymbolicLink()) throw new Error(`Refuse to replace the linked settings file: ${file}`);
  const value: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!object(value) || (value.hooks !== undefined && !object(value.hooks))) throw new Error(`Invalid Claude Code settings: ${file}`);
  if (object(value.hooks) && Object.values(value.hooks).some(group => !Array.isArray(group)
    || group.some(entry => !object(entry) || !Array.isArray(entry.hooks) || entry.hooks.some(handler => !object(handler))))) {
    throw new Error(`Invalid hook settings: ${file}`);
  }
  return value;
}

// The settings without the hooks of these commands. The hooks of the user stay. An event with no hook left goes.
export function withoutCommands(settings: Json, commands: Set<string>): Json {
  const next = structuredClone(settings);
  if (object(next.hooks)) for (const [event, groups] of Object.entries(next.hooks)) {
    const kept = (groups as Json[]).flatMap(group => {
      const hooks = (group.hooks as Json[]).filter(handler => !commands.has(handler.command as string));
      return hooks.length ? [{ ...group, hooks }] : [];
    });
    if (kept.length) next.hooks[event] = kept;
    else delete next.hooks[event];
  }
  return next;
}

export const disabledHooks = (project: string, local: Json) =>
  (local.disableAllHooks ?? settingsAt(join(project, ".claude/settings.json"), false).disableAllHooks) === true;
