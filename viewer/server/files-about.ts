// The Files page (phase 4 of the plain redesign, handbook/viewer/pages/handbook.md): what the page knows of each file of
// the handbook from the project, in one read when the page opens.
//
// - problems: the saved problems of the project (problemsNow of the health tool, as review-problems reads them) whose
//   handbook file (where.file, else fix.file) is a file of this handbook. paths: the handbook files of the row. mark:
//   the file and the line of the paragraph that the problem points to, only when the row has a line.
// - steps: for each handbook file on the map of the last report of context-health, the links from the start file. 0 is a
//   file of the start load, null a file that no link reaches.
//
// A problem and the report name a file by its path in the project folder. A handbook in the project folder has its files
// under that folder ("handbook/index.md"); a handbook outside it has no file of the project, so it gets nothing.
// No model call, no check starts, and no write. gcontext serve has no projects, so it has none.
import { isAbsolute, join, relative, sep } from "node:path";
import { z } from "zod";
import { healthKey, healthToolRoot } from "../../src/local/health-tool.js";
import { projects } from "../../src/local/registry.js";
import { included } from "../../src/gateway/state/handbook.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import { dataRoot, reportOf } from "./health.js";
import { hasHome } from "./home.js";
import { savedProblems } from "./session-problems.js";
import type { ProblemRow } from "../src/screen/types.js";

export type FilesProblem = ProblemRow & { paths: string[]; mark: { path: string; line: number } | null };
export type FilesAbout = { project: string | null; problems: FilesProblem[]; steps: Record<string, number | null>; problemError?: string };

type MapReport = {
  startLoad?: Array<{ path: string }> | { items?: Array<{ path: string }> };
  map?: { files?: Array<{ path: string; steps: number | null }> };
};

export async function filesAbout(body: unknown): Promise<FilesAbout> {
  if (!hasHome(z.object({ instance: z.string().min(1) }).passthrough().parse(body).instance)) throw new Error("This handbook has no such page.");
  const { instance } = z.object({ instance: z.string().min(1) }).strict().parse(body);
  const project = projects().find(p => p.name === instance);
  if (!project) return { project: null, problems: [], steps: {} };
  const key = healthKey(project.project);
  const settings = readSettings(instance), files = new Set(included(settings));
  // The path of a file of the project in the handbook, or null when it is not a file of this handbook now.
  const inside = relative(project.project, settings.handbook);
  const handbookPath = (file: string | null | undefined): string | null => {
    if (!file) return null;
    let path: string | null = null;
    if (isAbsolute(file)) path = file.startsWith(settings.handbook + sep) ? relative(settings.handbook, file) : null;
    else if (inside === "") path = file;
    else if (!inside.startsWith("..") && !isAbsolute(inside) && file.startsWith(inside + "/")) path = file.slice(inside.length + 1);
    return path && files.has(path) ? path : null;
  };

  const steps: FilesAbout["steps"] = {};
  const data = healthToolRoot() ? dataRoot() : null;
  const report = data ? reportOf(join(data, key)) as unknown as MapReport | undefined : undefined;
  if (report) {
    for (const file of report.map?.files ?? []) { const path = handbookPath(file.path); if (path) steps[path] = file.steps ?? null; }
    const start = Array.isArray(report.startLoad) ? report.startLoad : report.startLoad?.items ?? [];
    for (const item of start) { const path = handbookPath(item.path); if (path) steps[path] = 0; }
  }

  try {
    const saved = await savedProblems(project.project);
    if (!saved) return { project: key, problems: [], steps };
    const problems: FilesProblem[] = [];
    for (const row of [...saved.part.list, ...saved.part.dismissed]) {
      const where = handbookPath(row.where.file), fix = handbookPath(row.fix?.file);
      const paths = [...new Set([where, fix].filter((path): path is string => !!path))];
      if (!paths.length) continue;
      const line = row.where.line ?? row.where.excerpt?.first ?? null;
      problems.push({ ...row, paths, mark: where && line ? { path: where, line } : null });
    }
    return { project: key, problems, steps };
  } catch {
    return { project: key, problems: [], steps, problemError: "The saved problem checks could not be read." };
  }
}
