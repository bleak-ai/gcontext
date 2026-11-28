// The agent of a project folder, over all the handbooks of the data folder.
// The Claude Code plugin knows only the server and the project folder: the server finds the handbook and
// the agent. An agent with a reader of Claude Code records names its project folder (reader.project). A folder belongs
// to the agent whose project is that folder or contains it; the longest project wins, so a folder inside another
// connected folder goes to its own agent. The register refuses a second handbook for one folder (routes.ts), so two
// agents of two handbooks with the same project do not happen; if they do, the first handbook by name wins. Read only.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { dataDirectory, NAME } from "../state/paths.js";
import { handbookAgents, hasClaudeCodeReader, sendsClaudeCodeRecords, type ClaudeCodeAgent } from "./presets.js";

// The handbooks of the data folder: the folders with a settings.json, by name.
export function handbookNames(): string[] {
  const root = dataDirectory();
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((name) => {
    if (!NAME.test(name)) return false;
    try { return statSync(join(root, name)).isDirectory() && existsSync(join(root, name, "settings.json")); } catch { return false; }
  }).sort();
}

// The agents of the session type Claude Code record of every handbook, with their handbook. A file that does not read is
// left out, as in the Connection view.
export function projectAgents(): Array<{ name: string; agent: ClaudeCodeAgent }> {
  return handbookNames().flatMap((name) => {
    try { return handbookAgents(name).agents.filter(sendsClaudeCodeRecords).filter(hasClaudeCodeReader).map((agent) => ({ name, agent })); }
    catch { return []; }
  });
}

// A project folder as the server compares it: an absolute path with no "/" at its end.
export const projectPath = (value: unknown): string | undefined => {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 4096 || value.includes("\0")) return undefined;
  return value.length > 1 ? value.replace(/\/+$/, "") || "/" : value;
};
const inside = (folder: string, project: string) => folder === project || project === "/" || folder.startsWith(`${project}/`);

// The agent of a folder: the agent whose project is the folder or contains it, the longest project first. which: the
// agents to look at, for example the agents of one client.
export function agentOfProject(folder: string, which: (agent: ClaudeCodeAgent) => boolean = () => true): { name: string; agent: ClaudeCodeAgent } | undefined {
  const path = projectPath(folder);
  if (!path) return undefined;
  let best: { name: string; agent: ClaudeCodeAgent } | undefined;
  for (const item of projectAgents()) {
    const project = projectPath(item.agent.reader.project);
    if (!project || !which(item.agent) || !inside(path, project)) continue;
    if (!best || project.length > projectPath(best.agent.reader.project)!.length) best = item;
  }
  return best;
}

// The agent of another handbook with exactly this project folder, or undefined: the register refuses it (routes.ts).
export function projectElsewhere(name: string, folder: string): { name: string; agent: ClaudeCodeAgent } | undefined {
  const path = projectPath(folder);
  return path ? projectAgents().find((item) => item.name !== name && projectPath(item.agent.reader.project) === path) : undefined;
}
