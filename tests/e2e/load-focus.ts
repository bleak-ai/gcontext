// Native CLI and hook proof. Failure cases precede code in the observed-reads decision.
import './on-path.js';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { LoadRecord } from '../../src/gateway/load/contract.js';

const repo = resolve('.');
const run = realpathSync(mkdtempSync(join(tmpdir(), 'gcontext-load-focus-')));
const project = join(run, 'project'), handbook = join(run, 'handbook'), data = join(run, 'data');
const state = join(data, 'trial', 'load'), config = join(state, 'config.json');
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, 'claude-config'), NO_COLOR: '1', GCONTEXT_DATA_DIR: data };
const session = 'focus-proof';
const checks: string[] = [];
const events: { input: object; stdout: string }[] = [];
const snapshots: { label: string; text: string }[] = [];
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const check = (label: string, ok: unknown) => { if (!ok) throw new Error(label); checks.push(label); };
function command(script: string, args: string[], input?: object): string {
  const result = spawnSync(process.execPath, [join(repo, script), ...args], {
    cwd: project, env, input: input ? JSON.stringify(input) : undefined, encoding: 'utf8', timeout: 30000,
  });
  if (result.error || result.status !== 0) throw new Error(result.stderr || String(result.error));
  if (input) events.push({ input, stdout: result.stdout });
  return result.stdout.trimEnd();
}
const cli = (...args: string[]) => command('bin/gcontext.js', ['load', 'trial', ...args]);
const hook = (kind: string, extra: object = {}, id = session) => command('bin/gcontext-load.js', ['--config', config], {
  hook_event_name: kind, session_id: id, cwd: project, ...extra,
});
const status = (id = session) => command('bin/gcontext-load.js', ['--config', config, '--status'], { session_id: id, cwd: project });
const details = (id = session) => cli('--details', '--session', id);
const records = (id = session): LoadRecord[] => {
  const folder = join(state, 'sessions', id);
  return existsSync(folder) ? readdirSync(folder).filter(path => path.endsWith('.json')).sort()
    .flatMap(path => JSON.parse(readFileSync(join(folder, path), 'utf8')).records) : [];
};
const reads = (id = session) => records(id).filter(record => record.kind === 'read');
const rules = ['Read the guide of a folder before you open its files.', 'Do not write or change files in the handbook folder.',
  'gcontext reads this session when it ends and proposes the changes to the handbook.'];
const startText = (output: string) => (JSON.parse(output).hookSpecificOutput?.additionalContext ?? '') as string;
const sentry = '# Sentry\n\nServer error reports.\nCheck the project settings.\nReview the error log.';
const filePath = join(handbook, 'connections/sentry.md');
function read(content = sentry, startLine = 1, id = session): void {
  hook('PostToolUse', { tool_name: 'Read', tool_input: { file_path: filePath },
    tool_response: { type: 'text', file: { filePath, content, startLine, numLines: content.split('\n').length, totalLines: 5 } } }, id);
}
write(join(project, 'CLAUDE.md'), '# Project\nUse the handbook index.\n');
const instructions = readFileSync(join(project, 'CLAUDE.md'), 'utf8');
write(join(handbook, 'index.md'), '# Handbook\nRead connections/index.md for integrations.\n');
write(join(handbook, 'connections/index.md'), '# Connections\nSentry records server errors.\n');
write(filePath, sentry);
write(join(data, 'trial', 'settings.json'), JSON.stringify({ handbook, reader: { name: 'claude-code', project } }));
let failure: string | undefined;
try {
  cli('--mode', 'focus');
  check('The CLI enables focus in a temporary project', JSON.parse(readFileSync(config, 'utf8')).mode === 'focus');
  const startup = hook('SessionStart', { source: 'startup' });
  check('Startup gives the start text: the three rules of use and the root guide, and the display shows no file', rules.every(rule => startText(startup).includes(rule))
    && startText(startup).includes('# Handbook') && records().length === 1 && records()[0]?.kind === 'injected' && records()[0]?.path === 'index.md'
    && reads().length === 0 && !status().includes('index.md'));
  const prompt = hook('UserPromptSubmit', { prompt: 'what does sentry', prompt_id: 'sentry-question' });
  snapshots.push({ label: 'Sentry prompt before any Read', text: status() });
  check('The reported Sentry prompt supplies and displays no file', prompt === '{}' && reads().length === 0
    && status() === 'trial: no handbook reads this turn' && !details().includes('sentry.md'));
  read();
  snapshots.push({ label: 'After Claude returns a Sentry Read', text: status() });
  check('A successful native Read adds Sentry with its exact returned text', reads().length === 1 && reads()[0]?.kind === 'read'
    && reads()[0]?.text === sentry && status().includes('connections/sentry.md') && details().includes('connections/sentry.md: read 1-5'));
  const count = reads().length;
  const response = { type: 'text', file: { filePath, content: sentry, startLine: 1, numLines: 5, totalLines: 5 } };
  hook('PostToolUse', { tool_name: 'Read', tool_input: { file_path: filePath }, tool_response: { is_error: true } });
  hook('PostToolUse', { tool_name: 'Grep', tool_input: { file_path: filePath }, tool_response: response });
  const outside = join(run, 'outside.md'); write(outside, sentry);
  symlinkSync(outside, join(handbook, 'connections/outside.md'));
  for (const target of [outside, join(handbook, 'connections/outside.md')]) {
    hook('PostToolUse', { tool_name: 'Read', tool_input: { file_path: target },
      tool_response: { ...response, file: { ...response.file, filePath: target } } });
  }
  check('Failed, unsupported, and outside results add no read evidence', reads().length === count);
  hook('UserPromptSubmit', { prompt: 'what does sentry', prompt_id: 'sentry-again' });
  check('The same prompt moves Sentry to Earlier without supplying text', status().includes('This turn: no reads') && status().includes('Earlier') && status().includes('sentry.md') && reads().length === count);
  read();
  check('A later native Read of the same file appears again', reads().length === count + 1 && status().includes('sentry.md'));
  const legacy = 'legacy-focus';
  write(join(state, 'sessions', legacy, 'old.json'), JSON.stringify({ session: legacy, at: '2026-11-07T00:16:31.473Z',
    event: { kind: 'prompt', changed: true, turn: 'prompt:old' }, records: [
      { path: 'connections/sentry.md', text: sentry, startLine: 1, endLine: 5, totalLines: 5,
        hash: createHash('sha256').update(sentry).digest('hex'), kind: 'injected' },
    ] }));
  check('Old automatic loads stay hidden in the status and detail report', status(legacy) === 'trial: no handbook reads this turn'
    && !details(legacy).includes('sentry.md') && records(legacy).length === 1);
  read('# Sentry', 1, legacy);
  snapshots.push({ label: 'Partial Read after an old full automatic load', text: status(legacy) });
  check('An old automatic load cannot complete a partial native Read', status(legacy).includes('sentry.md (partial)')
    && details(legacy).includes('connections/sentry.md: read 1-1') && !details(legacy).includes('loaded'));
  read(sentry.split('\n').slice(1).join('\n'), 2, legacy);
  check('Only native reads can complete the file', !status(legacy).includes('partial') && details(legacy).includes('read 1-5'));
  const compact = hook('PreCompact', { trigger: 'manual' });
  const compactStart = hook('SessionStart', { source: 'compact' });
  const resume = hook('SessionStart', { source: 'resume' });
  check('Compaction and resume give the start text again and label earlier reads', compact === '{}'
    && [compactStart, resume].every(output => rules.every(rule => startText(output).includes(rule)) && startText(output).includes('# Handbook'))
    && status().includes('This turn: no reads') && status().includes('Before resume'));
  check('Another session has no inherited read evidence', status('other') === 'trial: no handbook reads this turn');
  check('Session history still retains earlier reads', cli('--show', '--session', session).includes('sentry.md') && reads().length === count + 1);
  check('Focus emits handbook text only in the start text', events.filter(event => 'hook_event_name' in event.input && (event.input as { hook_event_name: string }).hook_event_name !== 'SessionStart')
    .every(event => event.stdout.trim() === '{}'));
  cli('--off');
  check('Project handbook instructions remain unchanged', readFileSync(join(project, 'CLAUDE.md'), 'utf8') === instructions);
} catch (error) { failure = String(error); process.exitCode = 1; }
write(join(run, 'native-events.json'), JSON.stringify(events, null, 2));
const artifact = ['# Focus observed Read proof', '', 'Repeat: `node --import tsx tests/e2e/load-focus.ts`.', '',
  'The real CLI and native hook processes use temporary projects and state. No live model call or browser check ran.', '',
  ...checks.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), '',
  ...snapshots.flatMap(({ label, text }) => [`## ${label}`, '', '```text', text, '```', '']),
  `Run files: ${run}`, '', 'The run keeps native-events.json, the project, the handbook, and all load records.', ''].join('\n');
write(join(repo, 'tests/e2e/artifacts/load-focus.md'), artifact);
console.log(artifact);
