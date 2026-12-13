import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { healthData, healthKey, healthToolRoot } from "../../src/local/health-tool.js";
import type { ProblemsPart } from "../src/screen/types.js";

export type SessionProblems = {
  problems: Array<{ id: string; title: string; reviewFix: boolean }>;
  problemError?: string;
};

// Read the same saved checks as Problems, without starting a check or rebuilding the project screen.
export async function sessionProblems(root: string, session: string): Promise<SessionProblems> {
  const data = healthData(), tool = healthToolRoot();
  if (!data || !tool) return { problems: [] };
  const outDir = join(data, healthKey(root));
  if (!existsSync(join(outDir, "rule-check")) && !existsSync(join(outDir, "told-check")) && !existsSync(join(outDir, "screen-state.json"))) return { problems: [] };
  try {
    const { problemsNow } = await import(pathToFileURL(join(tool, "src/screen.mjs")).href);
    const saved: ProblemsPart = problemsNow({ root, home: homedir(), outDir });
    return { problems: saved.list.filter(row => row.happened.some(event => event.session === session))
      .map(row => ({ id: row.id, title: row.title, reviewFix: row.status === "open" && !!row.fix && !row.proposed })) };
  } catch { return { problems: [], problemError: "The saved problem checks could not be read." }; }
}
