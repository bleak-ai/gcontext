import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, relative, resolve, sep } from "node:path";

export const recordRevision = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// The real path of a folder that may not exist yet: the real path of its nearest existing parent, then the rest.
// When the folder appears later, its real path is the same.
async function realOrPlanned(path: string): Promise<string> {
  try { return await realpath(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" || dirname(path) === path) throw error;
    return resolve(await realOrPlanned(dirname(path)), basename(path));
  }
}

// Only one explicitly selected project. No scan of sibling projects or subagents. The working folder must exist.
// Its Claude record folder can be missing: Claude Code makes it with the first session (plans/instance-page-2.md, F5).
// records: the folder of the records that a server received from the machine of the agent (the reader of an agent
// file). On a server, the project folder is on another machine: it is a name only, and it is never opened.
export async function claudeProjectRecords(project: string, records?: string) {
  const root = records ? project : await realpath(project);
  const config = records ?? (process.env.CLAUDE_CONFIG_DIR || resolve(homedir(), ".claude"));
  return { project: root, location: await realOrPlanned(resolve(config, "projects", root.replace(/[^a-zA-Z0-9]/g, "-"))) };
}

// A message folder is in the project when it is the project folder or inside it: a subfolder, or a worktree under it.
// The prefix ends with a separator, so a sibling such as <project>-copy is outside (backlog item 43, C1).
export const insideProject = (folder: string, project: string) => {
  const path = resolve(folder);
  return path === project || path.startsWith(project.endsWith(sep) ? project : project + sep);
};

// The second line of a session row: only what differs from the project folder (plans/session-title.md, D4 and D10).
// The message folders that are not the project folder, as paths relative to the project, then the branches, each in
// record order, joined with " | ". A folder outside the project, or any folder when no project is saved, stays absolute.
// A session in the project folder on main reads "main". No branch and no other folder gives "".
export function originOf(folders: string[], branches: string[], project?: string): string {
  const paths = folders.flatMap((folder) => {
    if (!project || !insideProject(folder, project)) return [folder];
    const path = relative(project, resolve(folder));
    return path ? [path] : [];
  });
  return [...paths, ...branches].join(" | ");
}
