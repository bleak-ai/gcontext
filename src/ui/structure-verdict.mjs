// The file structure method (docs/file-structure-method.md): the evidence for the refactor prompt, and the
// verdict that compares a version with its parent. Both read the find results of the shared questions.
// The agent is not deterministic, so no code gives a question a cause. The refactor AI reads the evidence.
import { FIND_METHOD } from './map-find.mjs';

// found-judged: no file held the reference quote any more (a refactor rewrote it), and the judge passed the cited text.
const PASSED = new Set(['found', 'found-elsewhere', 'found-judged']);
const GRADED = new Set(['found', 'found-elsewhere', 'found-judged', 'missed']);
// A question that passed with more tool calls than this is slow, and its path is evidence too.
const SLOW_CALLS = 4;
// The noise of the agent, measured on bjjgym (docs/file-structure-trials.md, "Noise"): two runs of the same
// version with the same questions. No question changed between passed and not passed (0 of 107), and the
// token total of a set changed by up to 16%. A difference inside the noise is "not better".
// The count of problem questions (missed, or passed with more than SLOW_CALLS tool calls) changed by 1 to 4
// between two runs of the same version, on sets of 19 to 33 questions.
export const NOISE = { passed: 0, tokens: 0.16, problems: 4 };
// The same number of passed questions is better only with a token cut of more than two times the token noise,
// because the noise comes from only 3 pairs of runs. It is never less strict than the old rule (80%).
const CHEAPER = Math.min(0.8, 1 - 2 * NOISE.tokens);

export const PRINCIPLES = `The four principles. Each one comes from how an agent finds information. Use them as defaults. Change the structure in other ways when the evidence asks for it.
1. Link every file. The agent starts at the entry files and follows the links. It finds a file without a link only by a lucky search.
2. Name files after the task. The agent searches with the words of its task. It finds "deploy.md". It does not find "notes-nov.md".
3. Give each fact one home. With two homes, the agent can read the old value first and stop there.
4. Put the important text first. The agent reads the index of a folder and the start of a file. It can miss a fact far down in a long file.`;

export const CAUSES = `Possible causes, as a guide. Decide the cause of each question from its path.
- Unreachable: no link goes to the right file, and the agent did not open it.
- Wandered: the agent opened many files or searched many times before the right file.
- Split: the facts of the question are in two or more files.
- Conflicting: the agent read an old or different value first, or cited another file.
- Buried: the agent opened the right file, but the fact is far down in it.`;

// What the real trials showed about a refactor that comes out better (docs/file-structure-trials.md, "Why two
// refactors were better and two were not"). The two better refactors wrote short guides for tasks whose facts
// were in several files. The two others added routing text to entry files and long files, and paid for it.
export const LESSONS = `What the trials of this method showed. Follow it unless the evidence of this project says something else.
- The gain is in a few questions: the missed ones, and the ones with the most tool calls. They are first in the list below. Work on them first.
- Fix such a question with one short guide for its task. The guide holds the answer itself: the facts of the task that are now in several files, in the order that the work needs them. About 100 lines or fewer. Its file name has the words of the task. A list of links or one more index is not a guide.
- Give the guide one line in an entry file: the task in the words of a person who starts it, then the path. Do not point from an entry file at a long file with many topics. The agent reads that file and then searches as before.
- Do not make an entry file longer. Every session reads it in full, and its text is paid again on every later turn. For each line that you add, take out a line that the guide now covers.
- The questions that are not in the list were found with 4 tool calls or fewer. Their files work. Do not move, rename or rewrite a file only to tidy the tree. A question that was found in another file with few tool calls needs no new guide.
- Give a fact one home where the other file holds an old or different value. One home stops "found in another file". It does not make the search shorter.
- Move text with its own words. Keep the sentences, numbers, names and commands as they are written. A fact in new words can change its meaning.
- A question can need a fact that no file holds. That is missing content, not a structure problem. List it for the owner and do not write it from a guess.`;

const isFind = (result) => result?.method === FIND_METHOD;
const passed = (result) => PASSED.has(result?.status);
const slow = (result) => (result?.steps?.length ?? 0) > SLOW_CALLS;

export function tokensOf(result) {
  const usage = result?.run?.usage ?? {};
  return ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']
    .reduce((sum, key) => sum + (Number.isFinite(usage[key]) ? usage[key] : 0), 0);
}

const findQuestions = (state) => state.questions.filter((q) => q.grading === 'find' && q.inContext !== false);

function pathLine(result) {
  const steps = result.steps ?? [];
  if (!steps.length) return 'no tool calls';
  return steps.map((step) => (step.tool === 'Read' ? 'read ' + (step.path ?? '?') : step.tool.toLowerCase() + ' "' + (step.query ?? '') + '"' + (step.path && step.path !== '.' ? ' in ' + step.path : ''))).join(', then ');
}

// The text that Copy refactor prompt adds: the principles, the causes, what the trials showed, the size of the
// entry files, and the evidence of each failed or slow question that the refactor may see. The missed questions
// are first, then the questions with the most tool calls. Held-out questions stay out, so the verdict can check
// them apart. entries: the entry files of the version, each with its path and its size in characters.
export function refactorEvidence(state, versionId, entries = []) {
  const results = new Map(state.results.filter((r) => r.versionId === versionId && isFind(r)).map((r) => [r.questionId, r]));
  const rows = [];
  for (const q of findQuestions(state)) {
    const result = results.get(q.id);
    if (q.heldOut || !result || !GRADED.has(result.status)) continue;
    if (result.status === 'found' && !slow(result)) continue;
    rows.push({ missed: result.status === 'missed', calls: result.steps?.length ?? 0, text: [
      '- Question: ' + q.question,
      '  Result: ' + { found: 'found, but slow', 'found-elsewhere': 'found in another file', 'found-judged': 'found (the reference text was rewritten, a judge checked the cited text), but slow', missed: 'missed' }[result.status]
        + ', ' + (result.steps?.length ?? 0) + ' tool calls, ' + tokensOf(result) + ' tokens',
      '  The right files (they hold the reference text): ' + (result.right?.length ? result.right.join(', ') : 'none'),
      '  The agent cited: ' + (result.source || 'nothing'),
      '  The path of the agent: ' + pathLine(result)
    ].join('\n') });
  }
  rows.sort((a, b) => b.missed - a.missed || b.calls - a.calls);
  const sizes = entries.length
    ? 'The entry files of this version, which every session reads in full: ' + entries.map((e) => e.path + ' (' + e.chars + ' characters)').join(', ') + '. Keep each one at this size or smaller.'
    : null;
  const heading = rows.length
    ? 'Evidence from the benchmark of this version. Each question below failed, was found in another file, or took many tool calls. The missed questions are first, then the questions with the most tool calls. Fix the structure for these questions. Do not write the answers into the entry files. Work from this evidence and the project files only: do not look for the benchmark questions or their reference answers in another place.'
    : 'Evidence from the benchmark of this version: no question failed or was slow.';
  return [PRINCIPLES, CAUSES, LESSONS, sizes, heading, ...rows.map((row) => row.text)].filter(Boolean).join('\n\n');
}

// Compare each version that has a parent with that parent, on the find questions that have a graded result on
// both. A question with no reference text in one version (the refactor rewrote it) is graded by the judge. When
// the judge gave no usable verdict, the question cannot be compared, and shows on its own line.
export function compareVersions(state) {
  const byPair = new Map(state.results.filter(isFind).map((r) => [r.versionId + '\n' + r.questionId, r]));
  const questions = findQuestions(state);
  const comparisons = [];
  for (const to of state.versions) {
    if (!to.parentId || !state.versions.some((v) => v.id === to.parentId)) continue;
    const pairs = questions.map((q) => ({ q, a: byPair.get(to.parentId + '\n' + q.id), b: byPair.get(to.id + '\n' + q.id) }));
    if (!pairs.some(({ a, b }) => a && b)) continue;
    const graded = pairs.filter(({ a, b }) => GRADED.has(a?.status) && GRADED.has(b?.status));
    const main = graded.filter(({ q }) => !q.heldOut);
    const held = graded.filter(({ q }) => q.heldOut);
    const count = (list, side) => list.filter((pair) => passed(pair[side])).length;
    const tokens = (side) => main.reduce((sum, pair) => sum + tokensOf(pair[side]), 0);
    const passedFrom = count(main, 'a');
    const passedTo = count(main, 'b');
    // A problem question was missed, or passed with many tool calls. A real agent finds the text in almost any
    // structure, so the found count alone seldom shows a structure problem. This line is shown and decides nothing.
    const problem = (result) => !passed(result) || slow(result);
    const problems = (list) => ({
      from: list.filter(({ a }) => problem(a)).length, to: list.filter(({ b }) => problem(b)).length,
      fixed: list.filter(({ a, b }) => problem(a) && !problem(b)).length,
      added: list.filter(({ a, b }) => !problem(a) && problem(b)).length, total: list.length
    });
    const better = passedTo - passedFrom > NOISE.passed
      || (passedTo >= passedFrom && main.length > 0 && tokens('b') <= CHEAPER * tokens('a'));
    comparisons.push({
      fromId: to.parentId, toId: to.id, method: FIND_METHOD, verdict: better ? 'better' : 'not-better',
      passed: { from: passedFrom, to: passedTo, total: main.length },
      heldOut: { from: count(held, 'a'), to: count(held, 'b'), total: held.length },
      problems: problems(main), heldOutProblems: problems(held),
      tokens: { from: tokens('a'), to: tokens('b') },
      // What the rule used, so a reader can check it: the noise, and the share of the tokens that counts as cheaper.
      noise: NOISE, cheaperAt: CHEAPER,
      regressions: graded.filter(({ a, b }) => passed(a) && !passed(b)).map(({ q }) => q.id),
      ungraded: pairs.filter(({ a, b }) => a && b && !(GRADED.has(a.status) && GRADED.has(b.status))).map(({ q }) => q.id),
      // A judged answer that contradicts the reference: the answer or the reference is wrong, and a person decides.
      review: pairs.filter(({ a, b }) => a && b && [a.status, b.status].includes('needs-review')).map(({ q }) => q.id)
    });
  }
  return comparisons;
}
