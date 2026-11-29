import { legacyProject } from "./setup-fixture.js";
// Real setup and installed hook flow. Failure cases precede code in read-status-product.
import './on-path.js';
import { hookLine } from './hook-line.js';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

const repo = resolve('.'), run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-read-status-'$-")));
const project = join(run, 'project'), handbook = join(run, 'handbook'), data = join(run, 'data'), bin = join(run, 'bin');
const settingsFile = join(project, '.claude/settings.local.json'), configFile = join(data, 'demo/load/config.json');
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
mkdirSync(bin, { recursive: true }); mkdirSync(project, { recursive: true });
symlinkSync(join(repo, 'bin/gcontext.js'), join(bin, 'gcontext'));
symlinkSync(process.execPath, join(bin, 'node'));
// Doctor gets local test commands. These accept version and auth checks only.
for (const name of ['uv', 'claude', 'codex']) writeFileSync(join(bin, name), `#!${process.execPath}\nif (process.argv.includes('--version')) console.log('${name} test fixture'); else if (process.argv.slice(2).join(' ') === 'login status') console.log('Logged in'); else if (process.argv.slice(2).join(' ') === 'auth status') console.log('{"loggedIn":true}'); else process.exit(90);\n`, { mode: 0o755 });
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, 'claude-config'), PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`, GCONTEXT_DATA_DIR: data, NO_COLOR: '1', GCONTEXT_MODEL_PROVIDER: 'replay', GCONTEXT_ANSWERS: join(run, 'no-answers') };
mkdirSync(env.GCONTEXT_ANSWERS, { recursive: true });
const original = { permissions: { allow: ['Read'] }, statusLine: { type: 'command', command: 'echo previous' },
  hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo keep' }] }] } };
write(settingsFile, JSON.stringify(original));
const checks: string[] = [];
const events: { command: string[] | string; input?: object; code: number | null; stdout: string; stderr: string }[] = [];
const check = (label: string, ok: unknown) => { if (!ok) throw new Error(label); checks.push(label); };
function cli(...args: string[]) {
  const result = spawnSync('gcontext', args, { cwd: project, env, encoding: 'utf8', timeout: 30000 });
  if (result.error) throw result.error;
  events.push({ command: ['gcontext', ...args], code: result.status, stdout: result.stdout, stderr: result.stderr });
  return result;
}
const load = (...args: string[]) => cli('load', 'demo', ...args);
function installed(command: string, input: object) {
  // gcontext and Node are on the PATH, and the data folder comes from GCONTEXT_DATA_DIR. The command holds no path.
  const childEnv: NodeJS.ProcessEnv = { ...env, PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin` };
  for (const key of Object.keys(childEnv)) if (key.startsWith('GCONTEXT_') && key !== 'GCONTEXT_DATA_DIR') delete childEnv[key];
  const result = spawnSync(command, { shell: '/bin/sh', cwd: project, env: childEnv, input: JSON.stringify(input), encoding: 'utf8', timeout: 20000 });
  if (result.error || result.status !== 0) throw new Error(result.stderr || String(result.error));
  events.push({ command, input, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return result.stdout.trimEnd();
}
const base = { session_id: 'setup-proof', cwd: project };
const commandOf = (event: string, name = 'demo') => hookLine(event, name);
const hook = (kind: string, extra: object = {}) => installed(commandOf(kind), { ...base, hook_event_name: kind, ...extra });
const status = () => installed(json(configFile).installedStatusLine.command, base);
const guards = () => (json(settingsFile).hooks?.PreToolUse ?? []).flatMap((group: any) => group.hooks).filter((handler: any) => handler.command === commandOf('PreToolUse'));
const ownedHooks = () => Object.entries(json(settingsFile).hooks).filter(([event]) => ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'PreCompact'].includes(event))
  .flatMap(([event, groups]: any) => groups.flatMap((group: any) => group.hooks).filter((handler: any) => handler.command === commandOf(event)));
let failure: string | undefined;
let display = '';
try {
  legacyProject(project, env, { name: 'demo', handbook, load: false });
  check('An existing handbook can start without hooks', !existsSync(configFile) && json(settingsFile).statusLine.command === 'echo previous' && !existsSync(join(project, 'CLAUDE.md')));
  const rules = readFileSync(join(handbook, 'rules.md'), 'utf8');
  const page = '# Sentry\n\nServer error reports.\n';
  write(join(handbook, 'connections/sentry.md'), page);
  const before = readFileSync(settingsFile, 'utf8');
  const off = load('--check');
  check('Inspection reports an optional display as off without writing', off.status === 0 && off.stdout.includes('read status: off') && !existsSync(configFile));
  const plain = load('--on');
  check('Enable installs the hooks and leaves the status line of the project', plain.status === 0 && json(settingsFile).statusLine.command === 'echo previous'
    && json(configFile).installedStatusLine === undefined && ownedHooks().length === 4 && load('--check').status === 0 && load('--off').status === 0);
  const beforeLine = readFileSync(settingsFile, 'utf8');
  const preview = load('--on', '--status-line', '--preview');
  check('Public preview explains the change without writing', preview.status === 0 && preview.stdout.includes('replaces the project status command')
    && readFileSync(settingsFile, 'utf8') === beforeLine && json(configFile).enabled === false && JSON.stringify(json(settingsFile)) === before);
  const enabled = load('--on', '--status-line');
  check('Public enable selects observed reads from outside the checkout', enabled.status === 0 && enabled.stdout.includes('Enabled read status')
    && json(configFile).mode === 'focus' && json(settingsFile).statusLine.refreshInterval === 1);
  check('Installation preserves unrelated hooks and permissions', json(settingsFile).permissions.allow[0] === 'Read'
    && json(settingsFile).hooks.SessionStart[0].hooks[0].command === 'echo keep');
  const start = hook('SessionStart', { source: 'startup' });
  const prompt = hook('UserPromptSubmit', { prompt: 'what does sentry', prompt_id: 'first' });
  // The prior project status command, echo previous, prints its line above the reads.
  check('Installed hooks work with gcontext on PATH, and hold no path', JSON.parse(start).hookSpecificOutput.additionalContext.includes('Do not write or change files in the handbook folder.') && prompt === ''
    && status() === 'previous\ndemo: no handbook reads this turn');
  const filePath = join(handbook, 'connections/sentry.md');
  hook('PostToolUse', { prompt_id: 'first', tool_name: 'Read', tool_input: { file_path: filePath },
    tool_response: { type: 'text', file: { filePath, content: page, startLine: 1, numLines: 4, totalLines: 4 } } });
  display = status();
  check('The installed status command shows a successful native Read', display.includes('This turn\n    connections/sentry.md') && load('--details').stdout.includes('read 1-4'));
  hook('UserPromptSubmit', { prompt: 'Say OK', prompt_id: 'second' });
  check('The installed display moves prior reads to Earlier', status().includes('This turn: no reads\n  Earlier\n    connections/sentry.md'));
  const healthy = load('--check'), doctor = cli('doctor');
  check('The setup check and doctor both report the installed display', healthy.status === 0 && healthy.stdout.includes('read status: installed')
    && doctor.stdout.includes('ok    read status: installed'));
  check('Enabling again keeps one hook per event, one guard, and the original status command', load('--on').status === 0 && ownedHooks().length === 4 && guards().length === 1
    && json(configFile).previousStatusLine.command === 'echo previous');
  const missing = json(settingsFile); missing.hooks.PostToolUse = [];
  write(settingsFile, JSON.stringify(missing));
  check('A missing Read hook fails the check and re-enable repairs it', load('--check').status !== 0
    && cli('doctor').stdout.includes('FAIL  read status: the PostToolUse hook') && load('--on').status === 0 && load('--check').status === 0);
  const oldConfig = json(configFile), oldSettings = json(settingsFile);
  oldConfig.installedHookCommand = "'/old/node' '/old/gcontext-load.js' --config '/old/config.json'";
  for (const groups of Object.values(oldSettings.hooks) as any[]) for (const group of groups) for (const handler of group.hooks) {
    if (handler.command.startsWith('gcontext hook ')) handler.command = oldConfig.installedHookCommand + (handler.command.includes('PreToolUse') ? ' --guard' : '');
  }
  oldConfig.installedStatusLine.command = `${oldConfig.installedHookCommand} --status`;
  oldSettings.statusLine = oldConfig.installedStatusLine;
  write(configFile, JSON.stringify(oldConfig)); write(settingsFile, JSON.stringify(oldSettings));
  check('A moved installation is detected and re-enable replaces its old commands', load('--check').stderr.includes('installation path has changed')
    && load('--on').status === 0 && ownedHooks().length === 4 && !readFileSync(settingsFile, 'utf8').includes('/old/') && json(settingsFile).statusLine.command === 'gcontext hook status demo' && load('--check').status === 0);
  const disabled = json(settingsFile); disabled.disableAllHooks = true;
  write(settingsFile, JSON.stringify(disabled));
  const disabledText = readFileSync(settingsFile, 'utf8'), savedConfig = readFileSync(configFile, 'utf8');
  check('Disabled project hooks fail inspection and enable makes no change', load('--check').stderr.includes('project hooks are disabled')
    && load('--on').status !== 0 && readFileSync(settingsFile, 'utf8') === disabledText && readFileSync(configFile, 'utf8') === savedConfig);
  disabled.disableAllHooks = false; write(settingsFile, JSON.stringify(disabled));
  const secondHandbook = join(run, 'other-handbook');
  legacyProject(project, env, { name: 'other', handbook: secondHandbook, load: false });
  const second = cli('load', 'other', '--on');
  const otherConfig = join(data, 'other/load/config.json');
  check('A second handbook adds its own hooks and guard and does not replace the status line of the first', second.status === 0
    && json(otherConfig).enabled === true && json(otherConfig).installedStatusLine === undefined && json(settingsFile).statusLine.command === json(configFile).installedStatusLine.command
    && load('--check').status === 0 && cli('load', 'other', '--check').stdout.includes('without the status line of the project') && ownedHooks().length === 4 && guards().length === 1);
  check('The second handbook switches off alone', cli('load', 'other', '--off').status === 0 && load('--check').status === 0 && ownedHooks().length === 4 && guards().length === 1
    && !/gcontext hook \w+ other\b/.test(readFileSync(settingsFile, 'utf8')));
  check('Display setup and use leave handbook text and rules unchanged, and write no CLAUDE.md', readFileSync(filePath, 'utf8') === page
    && !existsSync(join(project, 'CLAUDE.md')) && readFileSync(join(handbook, 'rules.md'), 'utf8') === rules);
  check('Disable restores the previous status command and keeps read history', load('--off').status === 0 && json(settingsFile).statusLine.command === 'echo previous'
    && load('--check').stdout.includes('read status: off') && load('--show').stdout.includes('sentry.md') && hook('SessionStart') === '');
  load('--on', '--status-line');
  const changed = json(settingsFile); changed.statusLine = { type: 'command', command: 'echo user-change' };
  write(settingsFile, JSON.stringify(changed));
  check('A changed status command is detected and preserved on disable', load('--check').stderr.includes('status command has changed')
    && load('--off').status === 0 && json(settingsFile).statusLine.command === 'echo user-change');
  const packageProject = join(run, 'package-project'); mkdirSync(packageProject);
  legacyProject(packageProject, env, { name: 'package', reader: 'package', handbook: join(run, 'package-handbook'), load: false });
  check('Package handbooks get no Claude Code setup', cli('load', 'package', '--on').stderr.includes('does not support the read display') && !existsSync(join(packageProject, '.claude')));
  check('Public help describes the display without requiring a trial mode', cli('--help').stdout.includes('Stop capture and loading for Claude Code and Codex')
    && cli('load', '--help').stdout.includes('--on') && !cli('load', '--help').stdout.includes('--mode'));
} catch (error) { failure = String(error); process.exitCode = 1; }
write(join(run, 'commands.json'), JSON.stringify(events, null, 2));
const artifact = ['# Product read status setup proof', '', 'Repeat: `node --import tsx tests/e2e/read-status-setup.ts`.', '',
  'The CLI runs through a temporary command link from the project folder. Native hooks run with gcontext and Node on PATH and with GCONTEXT_DATA_DIR.',
  'Doctor uses local version and login fixtures. No live model call or browser check ran.', '',
  ...checks.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), '', '## Installed display', '', '```text', display, '```', '',
  `Run files: ${run}`, '', 'The run keeps commands.json, the project settings, handbook, read records, and setup backups.', ''].join('\n');
write(join(repo, 'tests/e2e/artifacts/read-status-setup.md'), artifact);
console.log(artifact);
