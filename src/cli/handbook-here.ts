// The handbook of a folder, for a command with no handbook name: the Claude Code handbook whose project is the folder or
// a parent of it. The real paths decide. The nearest project wins; two handbooks of one project stop the command.
import {projectRoot,registered} from "../local/registry.js";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { within } from "../gateway/load/files.js";
import { dataDirectory, NAME, rawSettings } from "../gateway/state/paths.js";

const real = (path: string) => { try { return realpathSync(path); } catch { return undefined; } };

// The handbooks of the nearest project: none, one, or more.
export function handbooksHere(folder = process.cwd()): string[] {
  const here = realpathSync(folder), root = dataDirectory();
  let project:string|undefined;try{project=projectRoot(here);}catch{}
  const local=project&&registered(project);if(local)return [local.name];
  const found = (existsSync(root) ? readdirSync(root).filter((name) => NAME.test(name)).sort() : []).flatMap((name) => {
    const reader = rawSettings(join(root, name))?.reader as { name?: unknown; project?: unknown } | undefined;
    const project = reader?.name === "claude-code" && typeof reader.project === "string" ? real(reader.project) : undefined;
    return project && within(project, here) ? [{ name, project }] : [];
  });
  const depth = Math.max(...found.map((item) => item.project.length));
  return found.filter((item) => item.project.length === depth).map((item) => item.name);
}

export function handbookHere(folder = process.cwd()): string {
  const near = handbooksHere(folder);
  if (!near.length) throw new Error(`No handbook for this folder (${realpathSync(folder)}). Run gcontext init in the folder of the project. gcontext list shows the handbooks: their commands take the name.`);
  if (near.length > 1) throw new Error(`This folder has ${near.length} handbooks: ${near.join(" and ")}. Give the name, for example: gcontext log ${near[0]}`);
  return near[0]!;
}
