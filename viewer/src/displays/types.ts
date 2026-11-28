import type { ComponentType, ReactNode } from "react";
import type { HandbookFile } from "../../server/contract.js";

// What every display gets: the files of the handbook after the
// "Find a file" filter, and openFile, which opens a file in the file panel of the page. A display only shows the
// handbook. It does not change it. The displays of a person get only these props (guide.md).
export type DisplayProps = { files: HandbookFile[]; openFile(path: string): void };

// A built-in display also gets the frame of the page: every file, the filter and its reset, and the file that is open.
// The Tree uses them for its focus and its Back to all files. name: the name of the handbook, the top of the Branches.
// The first screen (home.tsx) also gives Branches: marks, what the newest change made and changed, by path (a folder ends
// with "/", the top is "/"), and calm: the settings row is behind one button, the panel of the visuals does not open, and
// a refresh keeps the order of the folders and files.
export type BuiltInProps = DisplayProps & { all: HandbookFile[]; filter: string; clearFilter(): void; shown: string | null; name?: string; marks?: Record<string, "new" | "changed">; calm?: boolean };

// One display of the menu: its id (the display key of the address), its name, the short line of its tile, the about line
// above it, its small preview picture, and its component.
export type BuiltInDisplay = { id: string; name: string; short: string; about: string; preview: ReactNode; Component: ComponentType<BuiltInProps> };
