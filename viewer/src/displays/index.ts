import { branches } from "./branches.tsx";
import { columns } from "./columns.tsx";
import { folders } from "./folders.tsx";
import { map } from "./map.tsx";
import { recent } from "./recent.tsx";
import { tree } from "./tree.tsx";
import type { BuiltInDisplay } from "./types.ts";

// The built-in displays of the Handbook page, in the order of the menu. Branches is the default.
// A new display is one file in this folder and one line here.
export const BUILT_IN: BuiltInDisplay[] = [branches, map, tree, columns, recent, folders];
export const DEFAULT_DISPLAY = branches.id;
export const builtIn = (id: string | undefined) => BUILT_IN.find((display) => display.id === id);

export type { BuiltInDisplay, BuiltInProps, DisplayProps } from "./types.ts";
export { HandbookTree, matchFiles } from "./tree.tsx";
