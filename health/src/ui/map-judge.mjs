// The judge of open answers (why, how, process). The model only says which reference points the answer has;
// code decides pass or fail, so the rule stays the same for every question.
import { readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { MODEL_REQUEST_LOCATION } from '../request-inspection.mjs';
import { requestMapModel } from './map-benchmark.mjs';

export const JUDGE_METHOD = 'context-health-map-judge-v1';

export const JUDGE_INSTRUCTIONS = readFileSync(new URL('../prompts/map-judge-v1.md', import.meta.url), 'utf8').trimEnd();

// The pass rule. A verdict that does not have one boolean per point is not trusted.
export function judgedPass(verdict, pointCount) {
  const points = Array.isArray(verdict?.points) ? verdict.points : [];
  const valid = points.length === pointCount && points.every(p => typeof p === 'boolean')
    && ['contradicts', 'outdated', 'supported'].every(key => typeof verdict[key] === 'boolean');
  if (!valid) return { valid: false, pass: false };
  return { valid: true, pass: points.every(Boolean) && !verdict.contradicts && !verdict.outdated && verdict.supported };
}

const judgeLabel = 'Compare the cited text with the reference answer';

export function previewJudge(note) {
  return { label: judgeLabel, prompt: JUDGE_INSTRUCTIONS, input: null, cwd: realpathSync(tmpdir()),
    location: MODEL_REQUEST_LOCATION, tools: [], note };
}

export async function judgeAnswer({ question, given, model = 'sonnet', signal, onModel }) {
  const reference = { answer: question.answer ?? '', points: question.points ?? [], quote: question.quote ?? '', outdated: question.outdated ?? '' };
  const reply = await requestMapModel({ model, signal, onModel, instructions: JUDGE_INSTRUCTIONS,
    input: { task: JUDGE_METHOD, question: question.question, reference, given }, label: judgeLabel });
  const verdict = reply.action;
  return { verdict, ...judgedPass(verdict, reference.points.length), resolvedModel: reply.resolvedModel };
}
