// Native CLI and hook proof. Failure cases precede code in the read-history decision.
import './on-path.js';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const repo = resolve('.'), run = realpathSync(mkdtempSync(join(tmpdir(), 'gcontext-load-history-')));
const project = join(run, 'project'), handbook = join(run, 'handbook'), data = join(run, 'data');
const config = join(data, 'history/load/config.json'), session = 'history-proof';
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, 'claude-config'), GCONTEXT_DATA_DIR: data, NO_COLOR: '1' };
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
mkdirSync(project, { recursive: true });
write(join(data, 'history/settings.json'), JSON.stringify({ handbook, reader: { name: 'claude-code', project } }));
write(join(handbook, 'index.md'), '# Handbook\nUse the folder guides.');
write(join(handbook, 'never-read.md'), 'This file must stay out of the read history.');
write(join(handbook, 'connections/cloudflare.md'), '# Cloudflare\nNetwork requests.\nCheck the event log.');
write(join(handbook, 'connections/sentry.md'), '# Sentry\nServer errors.\nCheck the project settings.');
const checks: string[] = [], events: { input: object; stdout: string }[] = [];
const snapshots: { label: string; text: string }[] = [];
const check = (label: string, ok: unknown) => { if (!ok) throw new Error(label); checks.push(label); };
function command(script: string, args: string[], input?: object, overrides: NodeJS.ProcessEnv = {}): string {
  const result = spawnSync(process.execPath, [join(repo, script), ...args], { cwd: project, env: { ...env, ...overrides },
    input: input ? JSON.stringify(input) : undefined, encoding: 'utf8', timeout: 20000 });
  if (result.error || result.status !== 0) throw new Error(result.stderr || String(result.error));
  if (input) events.push({ input, stdout: result.stdout });
  return result.stdout.trimEnd();
}
const cli = (...args: string[]) => command('bin/gcontext.js', ['load', 'history', ...args]);
const hook = (kind: string, extra: object = {}) => command('bin/gcontext-load.js', ['--config', config], { session_id: session, cwd: project, hook_event_name: kind, ...extra });
const status = (overrides: NodeJS.ProcessEnv = {}, columns = 80, id = session) => command('bin/gcontext-load.js', ['--config', config, '--status'], { session_id: id, cwd: project, terminal_width: columns }, overrides);
const details = () => cli('--details', '--session', session);
const show = () => cli('--show', '--session', session);
let turn = 0;
const prompt = () => hook('UserPromptSubmit', { prompt: 'Show the context', prompt_id: `turn-${++turn}` });
function read(path: string, startLine = 1, count?: number): void {
  const filePath = join(handbook, path), lines = readFileSync(filePath, 'utf8').split('\n');
  const content = lines.slice(startLine - 1, count === undefined ? undefined : startLine - 1 + count).join('\n');
  hook('PostToolUse', { prompt_id: `turn-${turn}`, tool_name: 'Read', tool_input: { file_path: filePath },
    tool_response: { type: 'text', file: { filePath, content, startLine, numLines: content.split('\n').length, totalLines: lines.length } } });
}
const occurrences = (text: string, value: string) => text.split(value).length - 1;
const strip = (text: string) => text.replace(/\u001b\[[0-9;]*m/g, '');
let failure: string | undefined;
try {
  cli('--mode', 'focus'); hook('SessionStart', { source: 'startup' });
  prompt(); read('connections/cloudflare.md');
  prompt(); read('connections/sentry.md');
  snapshots.push({ label: 'Current and earlier reads', text: status() });
  check('A new turn keeps the previous file under Earlier', status().includes('This turn\n    connections/sentry.md\n  Earlier\n    connections/cloudflare.md'));
  const styled = status({ TERM: 'xterm-256color', NO_COLOR: undefined });
  write(join(run, 'status.ansi'), styled + '\n');
  check('Current files are bold and earlier files are dim', styled.includes('\u001b[1m    connections/sentry.md')
    && styled.includes('\u001b[2m    connections/cloudflare.md') && strip(styled) === status());
  prompt();
  check('An empty turn keeps read history in recent-first order', status().includes('This turn: no reads\n  Earlier\n    connections/sentry.md\n    connections/cloudflare.md'));
  read('connections/cloudflare.md', 2, 1);
  snapshots.push({ label: 'A repeated file moves to This turn', text: status() });
  check('A repeated file appears once and uses only current read coverage', occurrences(status(), 'cloudflare.md') === 1
    && status().includes('This turn\n    connections/cloudflare.md (partial)') && status().includes('Earlier\n    connections/sentry.md'));
  const repeated = details();
  check('Details keep the earlier ranges of a file that moved to This turn', occurrences(repeated, 'connections/cloudflare.md') === 1
    && repeated.includes('connections/cloudflare.md: read 2-2 (partial)\n      Earlier: read 1-3'));
  read('connections/cloudflare.md');
  check('A full current Read completes the file without duplicate rows', !status().includes('partial') && occurrences(status(), 'cloudflare.md') === 1);
  hook('PreCompact', { trigger: 'manual' }); hook('SessionStart', { source: 'compact' });
  snapshots.push({ label: 'Reads before compaction', text: status() });
  check('Compaction marks earlier reads without claiming retained context', status().includes('This turn: no reads\n  Before compaction')
    && !status().includes('\n  Earlier') && status().includes('sentry.md'));
  prompt(); read('connections/cloudflare.md', 1, 1);
  check('Reading after compaction moves one file out of the old group', occurrences(status(), 'cloudflare.md') === 1
    && status().includes('cloudflare.md (partial)') && status().includes('Before compaction\n    connections/sentry.md'));
  check('Details keep pre-compaction ranges separate from new reads', details().includes('connections/cloudflare.md: read 1-1 (partial)\n      Before compaction: read 1-3'));
  for (let i = 0; i < 4; i++) { const path = `earlier/file-${i}.md`; write(join(handbook, path), 'Read evidence.'); read(path); }
  prompt();
  for (let i = 0; i < 8; i++) { const path = i === 0 ? 'current/漢字-long-name.md' : `current/file-${i}.md`; write(join(handbook, path), 'Read evidence.'); read(path); }
  const bounded = status();
  snapshots.push({ label: 'Long history with space for each group', text: bounded });
  check('Large groups keep current, earlier, and pre-compaction files visible', bounded.split('\n').length <= 10
    && bounded.includes('current/漢字-long-name.md') && bounded.includes('earlier/file-3.md') && bounded.includes('connections/sentry.md'));
  check('Each group reports its exact omitted file count', bounded.includes('+6 more files') && bounded.includes('+4 more files'));
  const narrow = strip(status({ TERM: 'xterm', NO_COLOR: undefined }, 28));
  check('Color and wide names stay within the terminal width', narrow.split('\n').every(line => line.replace(/[漢字]/g, 'xx').length <= 28));
  const full = show();
  snapshots.push({ label: 'Full read tree', text: full });
  check('The full folder tree includes every read file exactly once', occurrences(full, '.md') === 14
    && full.includes('current/') && full.includes('file-7.md') && occurrences(full, 'cloudflare.md') === 1
    && !full.includes('never-read.md') && !full.includes('index.md') && !full.includes('more files'));
  check('The detail report includes ranges omitted from the status', details().includes('current/file-7.md: read 1-1')
    && details().includes('earlier/file-0.md: read 1-1') && !bounded.includes('current/file-7.md'));
  hook('SessionStart', { source: 'resume' });
  check('A resumed session uses Before resume for earlier reads', status().includes('This turn: no reads\n  Before resume')
    && !status().includes('Before compaction') && show().includes('sentry.md'));
  check('Another session cannot inherit read history', status({}, 80, 'other') === 'history: no handbook reads this turn');
  check('Showing history supplies handbook text only in the start text', events.filter(event => 'hook_event_name' in event.input && (event.input as { hook_event_name: string }).hook_event_name !== 'SessionStart').every(event => event.stdout.trim() === '{}'));
} catch (error) { failure = String(error); process.exitCode = 1; }
write(join(run, 'native-events.json'), JSON.stringify(events, null, 2));
const artifact = ['# Focus read history proof', '', 'Repeat: `node --import tsx tests/e2e/load-history.ts`.', '',
  'The real CLI and native hook processes use temporary projects and state. No live model call or browser check ran.', '',
  ...checks.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), '',
  ...snapshots.flatMap(({ label, text }) => [`## ${label}`, '', '```text', text, '```', '']),
  `Run files: ${run}`, '', 'The run keeps native-events.json, status.ansi, the project, the handbook, and saved records.', ''].join('\n');
write(join(repo, 'tests/e2e/artifacts/load-history.md'), artifact);
console.log(artifact);
