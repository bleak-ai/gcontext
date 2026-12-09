#!/usr/bin/env node
// A fake `claude` binary for the E2E tests. It makes no model call.
// It reads stdin, takes the session id and the task from the first line
// (`context-health <task> <promptVersion> session <sessionId>`), and prints the answer in
// fixtures/fake-claude/<sessionId>.<task>.json.
// Answer file: { "result": <text or object>, "total_cost_usd": <number> } or { "exit": <code>, "stderr": <text> }.
// It prints the events of `claude -p --output-format stream-json --verbose --include-partial-messages`, as agent-trace
// reads them: system init, the model (only when the answer names one model), one text delta, then the result event.
// With CONTEXT_HEALTH_FAKE_ANSWERS set (a folder that a test writes), the answer comes first from
// <folder>/<sessionId>.<task>.json, then from <folder>/<task>.json (one answer for any run), then from fixtures/fake-claude.
// With CONTEXT_HEALTH_FAKE_LOG set, it appends one JSON line per call: { argv, cwd, stdin }.
// A JSON task (stdin starts with {) answers from its fixed plans below, or from an answer file: see fileAnswer.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const answers = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'fake-claude');
let stdin = '';
for await (const chunk of process.stdin) stdin += chunk;
if (process.env.CONTEXT_HEALTH_FAKE_LOG) {
  appendFileSync(process.env.CONTEXT_HEALTH_FAKE_LOG, `${JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), stdin })}\n`);
}
// Print one answer as a stream and exit. envelope has the fields of the result event (result, total_cost_usd,
// structured_output, modelUsage, is_error, subtype, errors). The CLI always gives the result as text.
function emit(envelope, code = 0) {
  const models = Object.keys(envelope.modelUsage ?? {});
  let result = envelope.result;
  if (result !== undefined && typeof result !== 'string') result = JSON.stringify(result);
  if (result === undefined && envelope.structured_output !== undefined) result = JSON.stringify(envelope.structured_output);
  const events = [{ type: 'system', subtype: 'init', tools: [], mcp_servers: [] }];
  if (models.length === 1) events.push({ type: 'stream_event', event: { type: 'message_start', message: { model: models[0] } } });
  if (result && !envelope.is_error) events.push({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: result } } });
  events.push({ type: 'result', subtype: 'success', is_error: false, ...envelope, ...(result !== undefined && { result }) });
  // A synchronous write: process.exit right after an async write to a pipe cuts a long answer at 64 KB.
  const data = Buffer.from(events.map(event => JSON.stringify(event)).join('\n') + '\n');
  for (let at = 0; at < data.length;) {
    try { at += writeSync(1, data, at); } catch (error) { if (error.code !== 'EAGAIN') throw error; }
  }
  process.exit(code);
}
const controlFile = process.env.CONTEXT_HEALTH_FAKE_CONTROL;
const control = controlFile && existsSync(controlFile) ? JSON.parse(readFileSync(controlFile, 'utf8')) : {};
// A JSON task can take its answer from <CONTEXT_HEALTH_FAKE_ANSWERS>/<task>.json, which wins over the fixed plans below.
// That file maps a question text, or "*" for any question, to one answer, or to a list of answers that the calls of
// that key use in order (the last one repeats; the count lives in <task>.json.used). One answer:
//   { result, total_cost_usd, num_turns, duration_ms, usage, modelUsage, steps, edits } or { exit, stderr }
// steps: tool calls, printed as stream events, so a find result has steps:
//   { tool: "Read", path, text? } (text: the file in the folder of the call), { tool: "Grep", query, text? }, { tool, input, text }
// edits (only for context-health-test-fix-v1): { path, text } writes the whole file, { path, old, new } replaces old once.
// Each edit is written to the folder of the call, and printed as a Write or Edit step.
function fileAnswer(task) {
  const folder = process.env.CONTEXT_HEALTH_FAKE_ANSWERS;
  const file = folder && typeof task.task === 'string' && path.join(folder, `${task.task}.json`);
  if (!file || !existsSync(file)) return null;
  const table = JSON.parse(readFileSync(file, 'utf8'));
  const key = typeof task.question === 'string' && Object.hasOwn(table, task.question) ? task.question : '*';
  if (!Object.hasOwn(table, key)) return null;
  if (!Array.isArray(table[key])) return table[key];
  const usedFile = `${file}.used`;
  const used = existsSync(usedFile) ? JSON.parse(readFileSync(usedFile, 'utf8')) : {};
  const n = used[key] ?? 0;
  writeFileSync(usedFile, JSON.stringify({ ...used, [key]: n + 1 }));
  return table[key][Math.min(n, table[key].length - 1)];
}
const inFolder = file => {
  const full = path.resolve(process.cwd(), file);
  if (path.relative(process.cwd(), full).startsWith('..')) throw new Error(`fake claude: ${file} is outside the folder of the call`);
  return full;
};
function emitWithSteps(answer, task) {
  if (answer.exit) {
    process.stderr.write(`${answer.stderr || 'fake claude: error'}\n`);
    process.exit(answer.exit);
  }
  const calls = (answer.steps ?? []).map(step => {
    if (step.input) return { error:step.error, name: step.tool, input: step.input, text: step.text ?? '' };
    if (step.tool === 'Read') {
      const full = inFolder(step.path);
      return { name: 'Read', input: { file_path: full }, text: step.text ?? (existsSync(full) ? readFileSync(full, 'utf8') : 'File does not exist.') };
    }
    return { name: step.tool, input: { pattern: step.query ?? '', path: step.path ? inFolder(step.path) : process.cwd() }, text: step.text ?? 'No files found' };
  });
  if (['context-health-test-fix-v1','context-health-test-fix-v2'].includes(task.task)) {
    for (const edit of answer.edits ?? []) {
      const full = inFolder(edit.path);
      if (typeof edit.text === 'string') {
        mkdirSync(path.dirname(full), { recursive: true });
        writeFileSync(full, edit.text);
        calls.push({ name: 'Write', input: { file_path: full, content: edit.text }, text: `File created successfully at: ${full}` });
      } else {
        const before = readFileSync(full, 'utf8');
        if (!before.includes(edit.old)) throw new Error(`fake claude: the text to replace is not in ${edit.path}`);
        writeFileSync(full, before.replace(edit.old, () => edit.new));
        calls.push({ name: 'Edit', input: { file_path: full, old_string: edit.old, new_string: edit.new }, text: `The file ${full} has been updated.` });
      }
    }
  }
  const events = [{ type: 'system', subtype: 'init', cwd: process.cwd(), tools: [...new Set(calls.map(call => call.name))] }];
  calls.forEach((call, n) => {
    const id = 'toolu_fake_' + String(n).padStart(4, '0');
    events.push({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: call.name, input: call.input }] } });
    events.push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error:call.error === true, content: call.text }] } });
  });
  const { steps, edits, ...envelope } = answer;
  let result = envelope.result;
  if (result !== undefined && typeof result !== 'string') result = JSON.stringify(result);
  const models = Object.keys(envelope.modelUsage ?? {});
  if (models.length === 1) events.push({ type: 'stream_event', event: { type: 'message_start', message: { model: models[0] } } });
  if (result) events.push({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: result } } });
  events.push({ type: 'result', subtype: 'success', is_error: false, num_turns: calls.length + 1, total_cost_usd: 0,
    ...envelope, ...(result !== undefined && { result }) });
  const data = Buffer.from(events.map(event => JSON.stringify(event)).join('\n') + '\n');
  for (let at = 0; at < data.length;) {
    try { at += writeSync(1, data, at); } catch (error) { if (error.code !== 'EAGAIN') throw error; }
  }
  process.exit(0);
}
if (stdin.startsWith('{')) {
  const task = JSON.parse(stdin);
  const fromFile = fileAnswer(task);
  if (fromFile) emitWithSteps(fromFile, task);
  // The two tasks of a test page answer only from a file: with no file there is no answer.
  if (['context-health-test-answer-v2', 'context-health-test-points-v2', 'context-health-expected-rewrite-v1', 'context-health-test-fix-v1'].includes(task.task)) {
    process.stderr.write(`fake claude: no answer file for ${task.task}\n`);
    process.exit(2);
  }
  if (task.task === 'context-health-map-questions-v1') {
    if (task.intents.some(intent => intent.id === control.pauseIntent)) await new Promise(resolve => setTimeout(resolve, 15000));
    const intent = task.intents.find(item => item.label === 'Ship a release') ?? task.intents[0];
    const common = { intentId: intent.id, question: 'Which branch do we publish from?', source: 'docs/publishing.md' };
    const questions = [
      { ...common, expected: 'imaginary branch' },
      { ...common, intentId: 'g2', expected: 'stable branch' },
      { ...common, source: 'docs/unknown.md', expected: 'stable branch' },
      { ...common, expected: 'stable branch' },
      { ...common, question: 'What branch do releases use?', expected: 'stable branch' }
    ];
    emit({ result: JSON.stringify({ questions }) });
  }
  // The AI question generator: a read-only agent run in a folder of saved files. The first run misses the
  // system question and invents one quote, so the set checks must start exactly one repair run.
  if (task.task === 'context-health-map-questions-v3') {
    const base = { part: 'Releases', work: 'Ship a release', otherSources: [], outdated: '', inContext: true, need: 'A wrong branch ships broken code.', searched: [], conflict: '' };
    const corrections = task.sessions.corrections.map((c, n) => ({ n, outcome: 'question', question: 2 }));
    const reply = task.problems ? {
      drop: [0],
      add: [{ ...base, kind:'overview', question:'What does the team publish from?',answer:'The stable branch.',points:['stable branch'],
        quote:'Publish from the stable branch.',source:'docs/publishing.md' },{ ...base, kind: 'system', question: 'What does the release pipeline hold?', answer: 'A stable branch.', points: ['stable branch'],
        quote: 'Publish from the stable branch.', source: 'docs/publishing.md' },
        { ...base, kind: 'system', question: 'Which branches exist for releases?', answer: 'A stable branch.', points: ['stable branch'],
          quote: 'Publish from the stable branch.', source: 'docs/publishing.md' }],
      corrections
    } : {
      parts: ['Releases'],
      questions: [
        { ...base, kind: 'overview', question: 'What are the main parts of the docs?', answer: 'Publishing and old notes.', points: ['publishing'],
          quote: 'The handbook has a publishing guide', source: 'docs/index.md' },
        { ...base, kind: 'how', question: 'How do we ship a release?', answer: 'From the stable branch.', points: ['stable branch'],
          quote: 'Publish from the stable branch.', source: 'docs/publishing.md' },
        { ...base, kind: 'rule', question: 'How should prototypes be shared?', answer: 'As a file path.', points: ['file path'],
          quote: 'give me the full path', source: '', inContext: false },
        { ...base, kind: 'why', question: 'Why do we publish on Fridays?', answer: 'Invented.', points: ['Friday'],
          quote: 'We publish on Fridays.', source: 'docs/publishing.md' }
      ],
      corrections: []
    };
    for (const q of reply.questions ?? reply.add) {
      if (q.inContext) q.evidence = [{point:0,path:q.source,quote:q.quote}];
    }
    emit({ result: `Here is the set.\n${JSON.stringify(reply)}`, total_cost_usd: 0.5, num_turns: 3, modelUsage: { 'fixture-opus': {} } });
  }
  // The judged benchmark. The question text picks the behaviour of the agent.
  if (task.task === 'context-health-map-benchmark-v2') {
    const seen = [...task.startFiles, ...task.history.map(step => step.observation)];
    const read = file => seen.find(part => part.path === file && part.text);
    const plan = {
      'Fixture judged: complete': ['docs/publishing.md', 'From the stable branch.', 'Publish from the stable branch.'],
      'Fixture judged: other file': ['docs/history/old.md', 'From the stable branch.', 'We also published from the stable branch.'],
      'Fixture judged: outdated': ['docs/history/old.md', 'OUTDATED: from the main branch.', 'Long ago we published from main.'],
      'Fixture judged: bad judge': ['docs/publishing.md', 'BADJUDGE', 'Publish from the stable branch.'],
      'Fixture judged: unread quote': [null, 'From the stable branch.', 'Publish from the stable branch.'],
      'Fixture judged: gap': [null, '', '']
    }[task.question];
    const [file, answer, quote] = plan;
    let action;
    if (!file) action = { action: 'answer', answer, quote, source: answer ? 'docs/publishing.md' : '' };
    else if (read(file)) action = { action: 'answer', answer, quote, source: file };
    else if (file === 'docs/publishing.md' && !read('docs/index.md')) action = { action: 'read', path: 'docs/index.md' };
    else action = { action: 'read', path: file };
    emit({ result: JSON.stringify(action), modelUsage: { 'fixture-sonnet': {} } });
  }
  // Find, don't answer: the question text picks what the agent returns.
  if (task.task === 'context-health-map-find-v1') {
    if (task.question === 'Fixture find: login failure') {
      process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init' }) + '\n');
      process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true,
        errors: ['Not logged in \u00b7 Please run /login', 'fixture private error detail'] }) + '\n');
      process.exit(1);
    }
    // The file structure check gives its own agent scripts. Its fake agent follows the saved files.
    const { fakeAgentKnows, runFakeAgent } = await import('./fake-structure-agent.mjs');
    if (fakeAgentKnows(task.question)) {
      await runFakeAgent(task);
      process.exit(0);
    }
    const finding = {
      'Fixture find: right file': { source: 'docs/publishing.md', quote: 'Publish from the stable branch.' },
      'Fixture find: joined lines': { source: 'docs/history/old.md', quote: 'Long ago we published from main. We also published from the stable branch.' },
      'Fixture find: invented': { source: 'docs/publishing.md', quote: 'Publish on Fridays only.' },
      'Fixture find: gap': { source: '', quote: '' }
    }[task.question];
    emit({ result: JSON.stringify(finding), total_cost_usd: 0.01, num_turns: 3, modelUsage: { 'fixture-sonnet': {} } });
  }
  if (task.task === 'context-health-map-judge-v1') {
    const n = task.reference.points.length;
    // Strict mode (the file structure check): a point is there only when its words are in the given text.
    // The markers count only in the cited quote, as the text holds every file the agent read:
    // BADJUDGE gives a verdict that cannot be used, OUTDATED the old value, CONTRADICTS a contradiction.
    const given = task.given.answer;
    const quote = task.given.quote ?? '';
    const strict = process.env.CONTEXT_HEALTH_FAKE_JUDGE_STRICT === '1' && (quote.includes('BADJUDGE') ? { points: [] } : {
      points: task.reference.points.map(point => given.includes(point)), outdated: quote.includes('OUTDATED'),
      contradicts: quote.includes('CONTRADICTS') || quote.includes('OUTDATED'), supported: true, reason: 'fixture strict' });
    const verdict = strict ? strict : given.includes('BADJUDGE') ? { points: [] }
      : { points: Array(n).fill(!task.given.answer.includes('OUTDATED')), contradicts: false,
        outdated: task.given.answer.includes('OUTDATED'), supported: true, reason: 'fixture' };
    emit({ result: JSON.stringify(verdict), modelUsage: { 'fixture-sonnet': {} } });
  }
  if (task.task === 'context-health-map-benchmark-v1') {
    // pauseBenchmark: true waits 15 seconds, a number waits that many milliseconds.
    if (control.pauseBenchmark) await new Promise(resolve => setTimeout(resolve, typeof control.pauseBenchmark === 'number' ? control.pauseBenchmark : 15000));
    if ([true, 'login', 'login-success-exit', 'generic'].includes(control.failBenchmark)) {
      emit({ subtype: 'success', is_error: ['login', 'login-success-exit'].includes(control.failBenchmark),
        result: 'Please run /login \u00b7 API Error: 401 fixture private error detail' }, control.failBenchmark === 'login-success-exit' ? 0 : 1);
    }
    const file = 'docs/publishing.md';
    const seen = [...task.startFiles, ...task.history.map(step => step.observation)];
    const doc = seen.find(part => part.path === file && part.text);
    let action;
    if (task.question === 'Fixture: cite an unread source') action = { action: 'answer', source: file, answer: 'stable branch' };
    else if (doc) action = { action: 'answer', source: file, answer: doc.text.trim() };
    else if (seen.some(part => part.text?.includes(file) || (part.path === 'docs/overview.md' && part.text?.includes('(publishing.md')) ||
      part.matches?.some(hit => hit.path === file))) {
      action = { action: 'read', path: file };
    } else if (seen.some(part => part.text?.includes('docs/overview.md'))) {
      action = { action: 'read', path: 'docs/overview.md' };
    } else action = { action: 'search', query: 'publishing' };
    const envelope = { type: 'result', subtype: 'success', is_error: false, modelUsage: { 'fixture-sonnet': {} } };
    if (task.history.length && control.failBenchmark === 'ambiguous') {
      emit({ ...envelope, result: JSON.stringify(action), structured_output: [action, action] });
    }
    if (task.history.length && control.failBenchmark === 'malformed') {
      emit({ ...envelope, result: 'fixture private response: ' + JSON.stringify(action) });
    }
    if (task.question === 'Fixture: mixed reply formats') {
      const reply = task.history.length === 0 ? { structured_output: { action: 'search', query: 'publishing' } }
        : task.history.length === 1 ? { result: action }
          : { result: '\x60\x60\x60json\n' + JSON.stringify(action) + '\n\x60\x60\x60' };
      emit({ ...envelope, ...reply });
    }
    emit({ result: JSON.stringify(action), modelUsage: { 'fixture-sonnet': {} } });
  }
}
// The rule check (src/rule-check.mjs) has no head line: its input starts with RULES and names the session in a line
// SESSION <id>. Its answer file is <sessionId>.rule-check.json; with none, it fails as before.
const ruleSession = stdin.startsWith('RULES\n') ? stdin.match(/^SESSION (\S+)$/m)?.[1] : null;
const head = stdin.split('\n', 1)[0].match(/^context-health (\S+) \S+ session (\S+)$/) ?? (ruleSession ? [null, 'rule-check', ruleSession] : null);
if (head?.[1] === 'intents' && control.pauseAnalysis) await new Promise(resolve => setTimeout(resolve, 15000));
if (head?.[1] === 'intents' && control.failAnalysisSession === head[2]) process.exit(1);
const extra = process.env.CONTEXT_HEALTH_FAKE_ANSWERS;
const file = head && [
  ...(extra ? [path.join(extra, `${head[2]}.${head[1]}.json`), path.join(extra, `${head[1]}.json`)] : []),
  path.join(answers, `${head[2]}.${head[1]}.json`)
].find(item => existsSync(item));
// The recurring intents step runs in every analysis with calls. A test that does not look at it gets an empty list.
if ((!file || !existsSync(file)) && head?.[1] === 'recurring-intents') emit({ result: JSON.stringify({ project: null, intents: [] }), total_cost_usd: 0 });
if (!file || !existsSync(file)) {
  process.stderr.write(`fake claude: no answer for "${stdin.split('\n', 1)[0]}"\n`);
  process.exit(2);
}
const answer = JSON.parse(readFileSync(file, 'utf8'));
if (answer.exit) {
  process.stderr.write(`${answer.stderr || 'fake claude: error'}\n`);
  process.exit(answer.exit);
}
const result = typeof answer.result === 'string' ? answer.result : JSON.stringify(answer.result);
emit({ result, total_cost_usd: answer.total_cost_usd ?? 0 });
