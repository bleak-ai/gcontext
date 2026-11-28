// The gcontext of this checkout, first on the PATH, as npm link puts it there: the hooks call "gcontext hook", and init
// and gcontext load --on refuse to install them without it. A proof imports this file first, so the environment of each
// of its processes has it.
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

export const gcontextFolder = mkdtempSync(join(tmpdir(), "gcontext-on-path-"));
symlinkSync(resolve("bin/gcontext.js"), join(gcontextFolder, "gcontext"));
process.env.PATH = `${gcontextFolder}${delimiter}${process.env.PATH ?? ""}`;
