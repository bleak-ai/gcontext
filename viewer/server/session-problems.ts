import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { healthData, healthKey, healthToolRoot } from "../../src/local/health-tool.js";
import { projects } from "../../src/local/registry.js";
import { starts } from "../../src/local/open-sessions.js";
import { queued, savedReceipts } from "../../src/local/recent.js";
import type { ProblemRow, ProblemsPart } from "../src/screen/types.js";

export type SessionProblems = {
  problems: Array<{ id: string; title: string; reviewFix: boolean }>;
  problemError?: string;
};

// The saved checks of a project, read with problemsNow of the health tool: no check starts, no model call, no write.
// null when the project has no saved check, or the health tool is not on this machine.
export type Saved = { part: ProblemsPart; outDir: string; tool: string };
export async function savedProblems(root: string): Promise<Saved | null> {
  const data = healthData(), tool = healthToolRoot();
  if (!data || !tool) return null;
  const outDir = join(data, healthKey(root));
  if (!existsSync(join(outDir, "rule-check")) && !existsSync(join(outDir, "told-check")) && !existsSync(join(outDir, "screen-state.json"))) return null;
  const { problemsNow } = await import(pathToFileURL(join(tool, "src/screen.mjs")).href);
  return { part: problemsNow({ root, home: homedir(), outDir }), outDir, tool };
}

// Read the same saved checks as Problems, without starting a check or rebuilding the project screen.
export async function sessionProblems(root: string, session: string): Promise<SessionProblems> {
  try {
    const saved = await savedProblems(root);
    if (!saved) return { problems: [] };
    return { problems: saved.part.list.filter(row => row.happened.some(event => event.session === session))
      .map(row => ({ id: row.id, title: row.title, reviewFix: row.status === "open" && !!row.fix && !row.proposed })) };
  } catch { return { problems: [], problemError: "The saved problem checks could not be read." }; }
}

// The Problems tab of Review (phase 3 of the plain redesign). One read for the whole list: the problem rows of the
// project, and for each session row of Review (its gcontext id, RecordItem.name) the ids of the rows that happened in
// it. The Claude Code session of a row is the session of its receipt, its end, or its start, with host claude, as
// homeChange of home.ts reads it. checked: the rows whose session has a saved answer of both checks, so a row with no
// check shows "Not checked yet" and no count. No model call and no write.
export type ReviewProblems = { project: string | null; problems: ProblemRow[]; sessions: Record<string, string[]>; checked: string[]; problemError?: string };
export async function reviewProblems(body: unknown): Promise<ReviewProblems> {
  const { instance } = z.object({ instance: z.string().min(1) }).strict().parse(body);
  const project = projects().find(p => p.name === instance);
  if (!project) return { project: null, problems: [], sessions: {}, checked: [] };
  const key = healthKey(project.project);
  try {
    const saved = await savedProblems(project.project);
    if (!saved) return { project: key, problems: [], sessions: {}, checked: [] };
    const claude = new Map<string, string>();
    for (const item of [...starts(project), ...queued(project), ...savedReceipts(project)]) {
      if (item.host === "claude" && item.session && !claude.has(item.id)) claude.set(item.id, item.session);
    }
    const ok = async (file: string, reader: string) => {
      const module = await import(pathToFileURL(join(saved.tool, "src", file)).href);
      return new Set((module[reader](saved.outDir) as Array<{ ok?: boolean; sessionId?: string }>).filter(answer => answer?.ok).map(answer => answer.sessionId));
    };
    const [told, rules] = await Promise.all([ok("told-check.mjs", "savedToldChecks"), ok("rule-check.mjs", "savedRuleChecks")]);
    const all = [...saved.part.list, ...saved.part.dismissed];
    const sessions: Record<string, string[]> = {}, checked: string[] = [];
    for (const [id, session] of claude) {
      if (told.has(session) && rules.has(session)) checked.push(id);
      const rows = all.filter(row => row.happened.some(event => event.session === session)).map(row => row.id);
      if (rows.length) sessions[id] = rows;
    }
    const shown = new Set(Object.values(sessions).flat());
    return { project: key, problems: all.filter(row => shown.has(row.id)), sessions, checked };
  } catch {
    return { project: key, problems: [], sessions: {}, checked: [], problemError: "The saved problem checks could not be read." };
  }
}
