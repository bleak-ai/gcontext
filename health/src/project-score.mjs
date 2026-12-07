// The same goal score in the summary, the project list and the status line.
import { join } from 'node:path';
import { readJson } from './data-folder.mjs';

export const goalMethod = 'goal-files-v1';

export function goalFields(project) {
  const goalScore = Number.isFinite(project?.score) ? project.score : null;
  return { goalScore, goalLabel: goalScore == null ? null : project.label, goalMethod,
    scoredGoals: project?.scoredIntents ?? 0, scoredSessions: project?.scoredSessions ?? 0 };
}

export function readProjectScore(dir, summary) {
  const fields = summary && Object.hasOwn(summary, 'goalScore') ? summary :
    goalFields(readJson(join(dir, 'report.json'), null)?.score?.project);
  return Number.isFinite(fields.goalScore) ? { score: fields.goalScore, label: fields.goalLabel ?? null } : { score: null, label: null };
}
