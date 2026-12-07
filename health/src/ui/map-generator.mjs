// AI-made benchmark questions. One read-only agent run explores a folder with the saved files of a version,
// plus a summary of past sessions, and writes questions that an agent must answer to continue the project.
// Code then checks that every quote is real. Nothing here grades answers.
import { createHash } from 'node:crypto';
import { factualQuote } from './test-evidence.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { jsonOf } from '../intents.mjs';
import { MODEL_REQUEST_LOCATION } from '../request-inspection.mjs';
import { normalized, requestMapModel } from './map-benchmark.mjs';

export const GENERATOR_METHOD = 'context-health-map-questions-v3';
const TIME_LIMIT_MS = 30 * 60 * 1000;
export const KINDS = ['overview', 'system', 'why', 'how', 'process', 'rule', 'state'];
const EXPLAINS = new Set(['overview', 'system', 'process', 'how']);
const PERMISSION = /\b(can i|can we|should i|should we|may i|is it (fine|ok|okay)|is that (fine|ok)|do i need)\b/i;

const prompt = name => readFileSync(new URL('../prompts/' + name, import.meta.url), 'utf8').trimEnd();
export const GENERATOR_INSTRUCTIONS = prompt('test-generator-v3.md').replaceAll('{{minQuestions}}','15')
  .replaceAll('{{maxQuestions}}','25').replaceAll('{{maxPoints}}','4');
export const REPAIR_INSTRUCTIONS = prompt('test-generator-repair-v3.md').replace('{{instructions}}', () => GENERATOR_INSTRUCTIONS);

export const generationKey = report => createHash('sha256').update(JSON.stringify([GENERATOR_METHOD,sessionSummary(report)])).digest('hex');

// The read-only agent run. --restricted keeps the file tools inside cwd and removes the tools that run code,
// --permission-prompts none denies anything that would ask, and --safe-mode keeps the saved CLAUDE.md from
// being loaded as instructions.
export const AGENT_ARGS = ['--restricted', '--permission-prompts', 'none'];

// The effort that Claude Code reports for one agent run. result: the AgentResult of agent-trace. result.final is the
// result event of the CLI, with its usage and modelUsage in the form of Claude Code.
export function runEffort(result) {
  const final = result.final ?? {};
  return { costUsd: result.costUsd ?? null, turns: result.turns ?? null, durationMs: result.cliMs ?? null,
    usage: final.usage ?? null, modelUsage: final.modelUsage ?? null };
}

// The model of the run: the one model of modelUsage, else the model that agent-trace saw in the stream.
export function resolvedModelOf(result) {
  const models = Object.keys(result.final?.modelUsage ?? {});
  return models.length === 1 ? models[0] : models.length ? null : result.model ?? null;
}

function generatorReply(result) {
  return { action: jsonOf(result.text), resolvedModel: resolvedModelOf(result), run: runEffort(result) };
}

// Write every saved file under dir. A path that would land outside dir is refused.
export function writeSnapshotFolder(snapshot, dir) {
  const root = path.resolve(dir);
  for (const file of snapshot.files) {
    const target = path.resolve(root, file.path);
    if (!target.startsWith(root + path.sep)) throw new Error(`A saved path leaves the folder: ${file.path}`);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.text);
  }
  return root;
}

export function folderList(snapshot) {
  const folders = new Map();
  for (const file of snapshot.files) {
    const folder = path.posix.dirname(file.path);
    const row = folders.get(folder) ?? { folder, files: 0, chars: 0 };
    row.files += 1;
    row.chars += file.text.length;
    folders.set(folder, row);
  }
  return [...folders.values()].sort((a, b) => a.folder.localeCompare(b.folder));
}

// The work groups of the report with what their sessions hold, in the order of the report. sessionSummary and
// correctionSources both read this one walk, so the corrections come in the same order in both.
function groupWalk(report) {
  const intentsOf = new Map((report?.intents?.sessions ?? []).filter(s => s.status === 'ok')
    .map(s => [s.sessionId, new Map((s.intents ?? []).map(i => [i.id, i]))]));
  const needsOf = new Map((report?.needs?.sessions ?? []).map(s => [s.sessionId, new Map((s.intents ?? []).map(i => [i.intentId, i.needs ?? []]))]));
  const startOf = new Map((report?.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt ?? null]));
  const groups = [];
  const corrections = [];
  for (const group of report?.groups?.list ?? []) {
    const goals = [];
    const files = new Map();
    for (const member of group.members ?? []) {
      const intent = intentsOf.get(member.sessionId)?.get(member.intentId);
      if (intent?.goal && !goals.includes(intent.goal)) goals.push(intent.goal);
      for (const c of intent?.corrections ?? []) {
        corrections.push({ work: group.label, said: c.quote ?? '', meaning: c.text ?? '', cause: c.cause ?? null,
          sessionId: member.sessionId ?? null, message: Number.isInteger(c.message) ? c.message : null, at: startOf.get(member.sessionId) ?? null });
      }
      for (const need of needsOf.get(member.sessionId)?.get(member.intentId) ?? []) {
        if (need.kind === 'file' && need.scope === 'project' && !need.ignored && need.path) files.set(need.path, (files.get(need.path) ?? 0) + 1);
      }
    }
    groups.push({ work: group.label, times: group.count ?? (group.members ?? []).length, goals: goals.slice(0, 6),
      files: [...files].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p) });
  }
  const titles = [...new Set((report?.sessions?.list ?? []).map(s => s.title).filter(Boolean))];
  return { groups, corrections, titles };
}

// What the owner worked on and corrected, built by code from the report. No grades of navigation. The model gets
// these four fields of a correction and nothing more, so the input and the report key stay the same.
export function sessionSummary(report) {
  const { groups, corrections, titles } = groupWalk(report);
  return { groups, corrections: corrections.map(({ work, said, meaning, cause }) => ({ work, said, meaning, cause })), titles };
}

// Where each correction of sessionSummary was said, in the same order: the session, the number of the message in
// that session, and the start of the session.
export function correctionSources(report) {
  return groupWalk(report).corrections.map(({ sessionId, message, at }) => ({ sessionId, message, at }));
}

// The correction link: for each correction of the summary, its outcome and the final position of its question in
// the saved candidates (after the drops and the adds of the repair run), with where the owner said it. outcomes carry
// that position, or null for a dropped or unknown question.
function linksOf(summary, sources, outcomes) {
  return summary.corrections.map((c, n) => {
    const found = outcomes.findLast(o => o?.n === n);
    const outcome = ['question', 'covered', 'not-lasting'].includes(found?.outcome) ? found.outcome : null;
    const question = outcome === 'question' || outcome === 'covered' ? found.position ?? null : null;
    return { n, said: c.said, meaning: c.meaning, outcome, question, ...(sources[n] ?? { sessionId: null, message: null, at: null }) };
  });
}

// Markdown marks often get dropped when a model copies a quote. Compare with and without them.
const plain = text => normalized(text.replace(/[*_`]/g, ''));

export function checkQuestions(candidates, snapshot, summary) {
  const files = new Map(snapshot.files.map(f => [f.path, f.text]));
  const entries = new Set(snapshot.entries);
  const owner = summary.corrections.map(c => plain(`${c.said} ${c.meaning}`));
  const seen = new Set();
  return candidates.map(value => {
    const q = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const problems = [];
    if (!q.answer?.trim?.()) problems.push('no expected answer');
    const original = Array.isArray(q.points) ? q.points : [];
    if (original.length > 4 || original.some(p => typeof p !== 'string' || !p.trim()) ||
        new Set(original.map(p => plain(String(p)))).size !== original.length) problems.push('use one to four different points');
    const evidence = [];
    const points = [];
    original.forEach((point,i) => {
      if (q.inContext === false) { points.push(point); return; }
      const matches = (Array.isArray(q.evidence) ? q.evidence : []).filter(e => e?.point === i && factualQuote(files.get(e.path),e.quote));
      if (!matches.length) return;
      evidence.push(...matches.map(e => ({point:points.length,path:e.path,quote:e.quote})));
      points.push(point);
    });
    const key = normalized(String(q.question ?? '')).replace(/[?.!]+$/u, '');
    if (!key) problems.push('no question');
    else if (seen.has(key)) problems.push('duplicate question');
    seen.add(key);
    if (!KINDS.includes(q.kind)) problems.push(`unknown kind "${q.kind}"`);
    if (!points.length) problems.push('no points');
    const quote = String(q.quote ?? '').trim();
    let quoteMatch = null;
    if (!quote) problems.push('no quote');
    else if (q.inContext === false) {
      quoteMatch = owner.some(text => text.includes(plain(quote))) ? 'owner' : null;
      if (!quoteMatch) problems.push('the quote is not in the owner\'s corrections');
    } else {
      const text = files.get(q.source);
      if (text == null) problems.push(`source not in the snapshot: ${q.source}`);
      else {
        quoteMatch = normalized(text).includes(normalized(quote)) ? 'exact' : plain(text).includes(plain(quote)) ? 'without marks' : null;
        if (!quoteMatch) problems.push('the quote is not in the source');
        else if (!factualQuote(text,quote)) problems.push('the quote is a navigation line');
      }
      if (entries.has(q.source)) problems.push('answered in an entry file');
    }
    return { ...q, points, evidence, check: { kept: problems.length === 0, quoteMatch, problems } };
  });
}

// The documents that give the upper level of a part. An overview is named like one (index, README, overview),
// is reachable from the entry files in at most 2 links, and links to at least 2 files of its own folder.
// History and archive folders never count. With too few links in a project, the name alone decides.
export function overviewFiles(snapshot) {
  const named = snapshot.files.map(f => f.path)
    .filter(p => /(^|\/)(index|readme|overview)[^/]*\.md$/i.test(p) && !/(^|\/)(history|archive)\//i.test(p))
    .filter(p => !snapshot.entries.includes(p));
  const out = new Map();
  for (const link of snapshot.links ?? []) {
    if (!out.has(link.from)) out.set(link.from, new Set());
    out.get(link.from).add(link.to);
  }
  const depth = new Map(snapshot.entries.map(entry => [entry, 0]));
  let frontier = [...snapshot.entries];
  for (let level = 1; level <= 2; level++) {
    const next = [];
    for (const from of frontier) for (const to of out.get(from) ?? []) if (!depth.has(to)) { depth.set(to, level); next.push(to); }
    frontier = next;
  }
  const linked = named.filter(p => {
    if (!depth.has(p)) return false;
    const dir = path.posix.dirname(p);
    return [...(out.get(p) ?? [])].filter(to => to !== p && (dir === '.' || to.startsWith(`${dir}/`))).length >= 2;
  });
  return (linked.length >= 3 ? linked : named).sort();
}

// The rules of the whole set, checked by code. Each problem is a sentence the repair run can act on.
export function checkSet(questions, summary, declaredParts, outcomes = []) {
  const kept = questions.filter(q => q.check.kept);
  const problems = [];
  const parts = [...new Set([...declaredParts,...kept.map(q => q.part).filter(Boolean)])];
  for (const part of parts) {
    if (!kept.some(q => q.part === part && q.kind === 'overview')) {
      problems.push(`The part "${part}" has no overview question.`);
    }
  }
  const groups = summary.groups.filter(g => g.times >= 2);
  for (const g of groups) {
    if (!kept.some(q => q.work === g.work)) problems.push(`The work "${g.work}" (${g.times} times) has no question.`);
  }
  for (const g of [...groups].sort((a, b) => b.times - a.times).slice(0, 3)) {
    if (!kept.some(q => q.work === g.work && EXPLAINS.has(q.kind) && q.inContext !== false)) {
      problems.push(`The work "${g.work}" (${g.times} times, one of the top 3) has no overview, process or how question that explains how it is done.`);
    }
  }
  const systems = kept.filter(q => q.kind === 'system');
  if (systems.length < 2) problems.push(`Only ${systems.length} system questions. Write at least 2.`);
  const top = [...groups].sort((a, b) => b.times - a.times)[0];
  if (top && !systems.some(q => q.work === top.work)) problems.push(`The work "${top.work}" has no system question about the data or the system it works on.`);
  const decided = new Set(outcomes.filter(o => ['question', 'covered', 'not-lasting'].includes(o?.outcome)).map(o => o.n));
  const open = summary.corrections.map((c, n) => n).filter(n => !decided.has(n));
  if (open.length) problems.push(`No outcome for corrections ${open.join(', ')}. Decide each one: question, covered or not-lasting.`);
  const asking = kept.filter(q => PERMISSION.test(q.question ?? '')).length;
  if (asking * 2 >= kept.length) problems.push(`${asking} of ${kept.length} questions ask permission ("Can I...?"). It must be fewer than half.`);
  return problems;
}

const generatorTools = ['Read', 'Grep', 'Glob'];
// The agent run streams every tool call and its output, as in find mode (map-find.mjs). The default limit of
// requestMapModel (256 KB) stops it after a few reads.
const MAX_STREAM_BYTES = 16 * 1024 * 1024;
const initialLabel = 'Explore the saved project and draft questions';
const repairLabel = 'Repair gaps in question coverage';
const snapshotNote = 'The runner prepares a temporary copy of the saved version. It sends entry and overview paths, a folder summary and a session summary. The agent can read the saved files as needed.';
const generatorInput = (snapshot, report) => ({
  task: GENERATOR_METHOD, entryFiles: snapshot.entries, overviews: overviewFiles(snapshot),
  folders: folderList(snapshot), sessions: sessionSummary(report)
});

export function previewGeneration({ snapshot, report }) {
  const files = snapshot?.files.map(file => file.path);
  const step = { cwd: null, location: MODEL_REQUEST_LOCATION, tools: generatorTools, files };
  return [
    { ...step, label: initialLabel, prompt: GENERATOR_INSTRUCTIONS,
      input: snapshot && report ? JSON.stringify(generatorInput(snapshot, report)) : null, note: snapshotNote },
    { ...step, label: repairLabel, prompt: REPAIR_INSTRUCTIONS, input: null,
      note: 'This request runs only if the set checks flag gaps. Its input also includes the draft questions and the problems found by those checks.' }
  ];
}

export async function generateAgentQuestions({ snapshot, report, model, folder, budgetUsd = 15, signal, onModel }) {
  const cwd = writeSnapshotFolder(snapshot, folder);
  const input = generatorInput(snapshot, report);
  const { sessions: summary, overviews } = input;
  const deadline = AbortSignal.timeout(TIME_LIMIT_MS);
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const call = (instructions, callInput, label) => requestMapModel({ model, input: callInput, signal: stop, onModel, instructions,
    tools: generatorTools, cwd, extraArgs: [...AGENT_ARGS, '--max-budget-usd', String(budgetUsd)], parse: generatorReply, label, maxOutputBytes: MAX_STREAM_BYTES });
  const first = await call(GENERATOR_INSTRUCTIONS, input, initialLabel);
  const firstQuestions = checkQuestions(Array.isArray(first.action.questions) ? first.action.questions : [], snapshot, summary);
  // place: from the number of a question in its own run to its position in the final list. In the first run they are the same.
  const placed = place => o => ({ ...o, position: Number.isInteger(o?.question) ? place(o.question) : null });
  const inFirst = i => (i >= 0 && i < firstQuestions.length ? i : null);
  let outcomes = (Array.isArray(first.action.corrections) ? first.action.corrections : []).map(placed(inFirst));
  const runs = [{ step: 'generate', ...first.run, setProblems: checkSet(firstQuestions, summary, first.action.parts ?? [], outcomes) }];
  let questions = firstQuestions;
  const rejected = firstQuestions.flatMap((q,i) => q.check.kept ? [] : [{index:i,problems:q.check.problems}]);
  if (runs[0].setProblems.length || rejected.length) {
    const shown = first.action.questions ?? [];
    const repair = await call(REPAIR_INSTRUCTIONS, { ...input, questions: shown, rejected, problems: runs[0].setProblems }, repairLabel);
    const drop = new Set((Array.isArray(repair.action.drop) ? repair.action.drop : []).filter(Number.isInteger));
    const added = Array.isArray(repair.action.add) ? repair.action.add.map(q => ({ ...q, addedBy: 'repair' })) : [];
    const merged = [...shown.map((q, i) => ({ q, i })).filter(({ i }) => !drop.has(i)).map(({ q }) => q), ...added];
    questions = checkQuestions(merged, snapshot, summary);
    // An old number moves down by the dropped questions before it. An added number comes after the kept old ones.
    const keptOld = shown.map((q, i) => i).filter(i => !drop.has(i));
    const fromOld = i => (keptOld.includes(i) ? keptOld.indexOf(i) : null);
    const inRepair = i => (i < shown.length ? fromOld(i) : i - shown.length < added.length ? keptOld.length + i - shown.length : null);
    outcomes = outcomes.map(o => ({ ...o, position: o.position == null ? null : fromOld(o.position) }));
    const fixed = (Array.isArray(repair.action.corrections) ? repair.action.corrections : []).map(placed(i => (i >= 0 ? inRepair(i) : null)));
    outcomes = [...outcomes.filter(o => !fixed.some(f => f?.n === o?.n)), ...fixed];
    runs.push({ step: 'repair', ...repair.run, dropped: [...drop].map(i => shown[i]?.question), added: added.length,
      setProblems: checkSet(questions, summary, first.action.parts ?? [], outcomes) });
  }
  const sum = key => runs.reduce((a, r) => a + (r[key] ?? 0), 0);
  const plainOutcomes = outcomes.map(({ position, ...o }) => o);
  return { input, parts: first.action.parts ?? [], questions, firstQuestions, corrections: plainOutcomes, setProblems: runs.at(-1).setProblems,
    correctionLinks: linksOf(summary, correctionSources(report), outcomes), groups: summary.groups.map(({ work, times }) => ({ work, times })),
    resolvedModel: first.resolvedModel, runs, run: { costUsd: sum('costUsd'), turns: sum('turns'), durationMs: sum('durationMs') } };
}
