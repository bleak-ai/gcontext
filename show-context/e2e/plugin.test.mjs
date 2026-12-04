import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { access, chmod, copyFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, stat, symlink, writeFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const repo = path.resolve(import.meta.dirname, '..');
const fakeApi = path.join(import.meta.dirname, 'fixtures/fake-api.mjs');
const packageJson = JSON.parse(await readFile(path.join(repo, 'package.json'), 'utf8'));
const extraBins = (process.env.SHOW_CONTEXT_E2E_CLAUDE_BINS || '').split(':').filter(Boolean);
const started = new Set();
const report = { claudeVersion: '', nodeVersion: process.version, cases: [], lines: [] };
let claude = '';
let tmux = '';
let chromium = '';
let prerequisite = '';

async function command(name) {
  try { return (await exec('/usr/bin/which', [name])).stdout.trim(); } catch { return ''; }
}

async function run(file, args, options = {}) {
  try {
    const value = await exec(file, args, { cwd: options.cwd || repo, env: options.env || process.env,
      maxBuffer: 8 * 1024 * 1024, timeout: options.timeout || 30000 });
    return { code: 0, stdout: value.stdout, stderr: value.stderr };
  } catch (error) {
    return { code: error.code ?? 1, stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}

async function waitFor(check, description, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last = '';
  while (Date.now() < deadline) {
    last = await check();
    if (last) return last;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out waiting for ${description}. Last value:\n${String(last)}`);
}

async function fixtures(folder) {
  const work = path.join(folder, 'work');
  await mkdir(work);
  const files = Object.fromEntries(['one.txt', 'schema.sql', 'routes.mjs', 'config.json', 'long.txt']
    .map(name => [name.split('.')[0], path.join(work, name)]));
  await writeFile(files.one, 'one source\n'.repeat(400));
  await writeFile(files.schema, 'create table context_source (id integer);\n'.repeat(900));
  await writeFile(files.routes, 'export const route = "/context";\n'.repeat(620));
  await writeFile(files.config, '{"line":true}\n'.repeat(100));
  await writeFile(files.long, 'long source text\n'.repeat(5000));
  return { work, files };
}

async function stagePlugin(folder) {
  const plugin = path.join(folder, 'plugin');
  await mkdir(plugin);
  for (const name of ['bin', 'src', 'hooks']) await cp(path.join(repo, name), path.join(plugin, name), { recursive: true });
  await mkdir(path.join(plugin, '.claude-plugin'));
  for (const name of ['icon.png', 'marketplace.json', 'plugin.json']) {
    await copyFile(path.join(repo, '.claude-plugin', name), path.join(plugin, '.claude-plugin', name));
  }
  await copyFile(path.join(repo, 'package.json'), path.join(plugin, 'package.json'));
  return plugin;
}

async function startApi(folder, files) {
  const log = path.join(folder, 'api.jsonl');
  await writeFile(log, '');
  const child = spawn(process.execPath, [fakeApi], { env: {
    PATH: path.dirname(process.execPath), SHOW_CONTEXT_FAKE_API_LOG: log,
    SHOW_CONTEXT_FAKE_ONE: files.one, SHOW_CONTEXT_FAKE_SCHEMA: files.schema,
    SHOW_CONTEXT_FAKE_ROUTES: files.routes, SHOW_CONTEXT_FAKE_CONFIG: files.config,
    SHOW_CONTEXT_FAKE_LONG: files.long
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  started.add(child);
  let stdout = ''; let stderr = '';
  child.stdout.on('data', value => { stdout += value; });
  child.stderr.on('data', value => { stderr += value; });
  const address = await waitFor(() => {
    const first = stdout.split('\n').find(Boolean);
    if (first) return JSON.parse(first);
    if (child.exitCode != null) throw new Error(`Fake API exited: ${stderr}`);
  }, 'the fake API');
  return { child, log, url: `http://127.0.0.1:${address.port}` };
}

async function openers(folder) {
  const bin = path.join(folder, 'bin'); const log = path.join(folder, 'open.log');
  await mkdir(bin); await writeFile(log, '');
  const file = path.join(bin, 'fake-open.mjs');
  await writeFile(file, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.SHOW_CONTEXT_OPEN_LOG, process.argv.at(-1) + '\\n');
process.exit(Number(process.env.SHOW_CONTEXT_OPEN_EXIT || 0));
`);
  await chmod(file, 0o700);
  await symlink(file, path.join(bin, 'open'));
  await symlink(file, path.join(bin, 'xdg-open'));
  return { bin, log };
}

function state(work) {
  return { numStartups: 1, hasCompletedOnboarding: true,
    customApiKeyResponses: { approved: ['ake-key-000000000000'], rejected: [] },
    projects: { [work]: { hasTrustDialogAccepted: true } }, firstStartTime: new Date(0).toISOString(),
    firstStartVersion: '2.1.287' };
}

async function harness(options = {}) {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'sc-plugin-'));
  const home = path.join(folder, 'home'); const config = path.join(folder, 'config');
  await mkdir(home); await mkdir(config);
  const { work, files } = await fixtures(folder);
  const plugin = await stagePlugin(folder); const api = await startApi(folder, files); const opener = await openers(folder);
  let nodeLog = '';
  if (options.hang) {
    nodeLog = path.join(folder, 'node.log'); await writeFile(nodeLog, '');
    const fakeNode = path.join(opener.bin, 'node');
    await writeFile(fakeNode, `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
const log = ${JSON.stringify(nodeLog)}; const count = readFileSync(log, 'utf8').trim().split('\\n').filter(Boolean).length + 1;
appendFileSync(log, count + '\\n');
if (count === 1) { const r = spawnSync(${JSON.stringify(process.execPath)}, process.argv.slice(2), { input: readFileSync(0), encoding: 'utf8' }); process.stdout.write(r.stdout || ''); process.exit(r.status ?? 1); }
setTimeout(() => process.exit(0), 10000);
`);
    await chmod(fakeNode, 0o700);
  }
  await writeFile(path.join(config, '.claude.json'), JSON.stringify(state(await realpath(work))));
  await writeFile(path.join(config, 'settings.json'), JSON.stringify({ skipDangerousModePermissionPrompt: true,
    env: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' } }));
  if (options.userCommand) {
    await mkdir(path.join(config, 'commands'));
    await writeFile(path.join(config, 'commands/show-context.md'), options.userCommand);
  }
  const socket = `show-context-${process.pid}-${Math.random().toString(16).slice(2)}`; const session = 'claude';
  const env = { HOME: home, CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: api.url,
    ANTHROPIC_API_KEY: 'sk-ant-fake-key-000000000000', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1', TERM: 'xterm-256color', LANG: 'en_US.UTF-8',
    PATH: options.path || `${opener.bin}:${path.dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
    SHOW_CONTEXT_OPEN_LOG: opener.log, SHOW_CONTEXT_OPEN_EXIT: options.openExit || '0', SHOW_CONTEXT_IDLE_MS: '500' };
  const selected = options.claude || claude;
  const args = options.noPlugin ? ['--dangerously-skip-permissions'] : ['--plugin-dir', plugin, '--dangerously-skip-permissions'];
  const envArgs = Object.entries(env).flatMap(([key, value]) => [`${key}=${value}`]);
  const commandArgs = ['/usr/bin/env', '-i', ...envArgs, selected, ...args];
  const launch = await run(tmux, ['-L', socket, 'new-session', '-d', '-x', '100', '-y', '32', '-s', session,
    '-c', work, ...commandArgs], { timeout: 10000 });
  assert.equal(launch.code, 0, launch.stderr);
  const capture = async (bottom = false, ansi = false) => (await run(tmux, ['-L', socket, 'capture-pane', '-p',
    ...(ansi ? ['-e'] : []), ...(bottom ? ['-S', '-8'] : ['-S', '-200']), '-t', session])).stdout;
  const first = await waitFor(() => capture().then(screen => /Accessing workspace|bypass permissions|What can I help|Welcome back|Try "\/help"/.test(screen) && screen), 'Claude startup');
  if (/Accessing workspace/.test(first)) {
    await run(tmux, ['-L', socket, 'send-keys', '-t', session, 'Down']);
    await waitFor(() => capture().then(screen => /Yes, I trust this folder/.test(screen)), 'the trust choice');
    await run(tmux, ['-L', socket, 'send-keys', '-t', session, 'Enter']);
  }
  await waitFor(() => capture().then(screen => /bypass permissions|What can I help|Welcome back|Try "\/help"/.test(screen)), 'Claude prompt');
  const visible = async () => (await run(tmux, ['-L', socket, 'capture-pane', '-p', '-J', '-t', session])).stdout;
  const send = async value => {
    await run(tmux, ['-L', socket, 'send-keys', '-t', session, '-l', value]);
    const head = value.slice(0, 40);
    await waitFor(() => visible().then(text => text.slice(text.lastIndexOf('\n❯')).includes(head)), `typed text: ${head}`);
    await run(tmux, ['-L', socket, 'send-keys', '-t', session, 'Enter']);
  };
  // The status area is below the second rule of the prompt box.
  const status = async () => (await visible()).split('\n').reduce((rows, row) => /^─{20}/.test(row) ? [] : [...rows, row], [])
    .map(row => row.trim()).find(row => row.startsWith('⚠ show-context: '))?.slice('⚠ show-context: '.length) || '';
  const keys = async (...values) => run(tmux, ['-L', socket, 'send-keys', '-t', session, ...values]);
  const restart = async extra => {
    const command = ['/usr/bin/env', '-i', ...envArgs, selected, ...extra, ...args];
    return run(tmux, ['-L', socket, 'respawn-pane', '-k', '-t', session, ...command]);
  };
  const close = async () => {
    await run(tmux, ['-L', socket, 'kill-server']); api.child.kill('SIGTERM'); started.delete(api.child);
  };
  return { folder, config, work, plugin, api, opener, nodeLog, socket, session, capture, visible, status, send, keys, restart, close };
}

async function screen(h, pattern, description = String(pattern), timeout = 20000) {
  let latest = '';
  try { return await waitFor(async () => { latest = await h.capture(); return pattern.test(latest) && latest; }, description, timeout); }
  catch { throw new Error(`Timed out waiting for ${description}. Screen:\n${latest}`); }
}

async function bodies(h) {
  const source = await readFile(h.api.log, 'utf8');
  return source.trim() ? source.trim().split('\n').map(JSON.parse) : [];
}


async function line(h, expected, timeout = 20000) {
  let last = '';
  const same = value => expected instanceof RegExp ? expected.test(value) : value === expected;
  try { await waitFor(async () => { last = await h.status(); return same(last); }, 'line', timeout); }
  catch { throw new Error(`Expected line ${expected}, found "${last}". Screen:\n${await h.capture()}`); }
  await new Promise(resolve => setTimeout(resolve, 600));
  last = await h.status();
  assert.ok(same(last), `The line changed to "${last}"`);
}
let mark = 0;
// The fake API repeats the #number, so each answer is unique on the screen.
async function ask(h, prompt) {
  mark += 1;
  await h.send(`${prompt} #${mark}`);
  await screen(h, new RegExp(`answer ${mark}\\.`), `answer ${mark}`, 30000);
}

async function screenshot(h) {
  if (!chromium) return;
  const local = path.join(import.meta.dirname, '.local');
  const folder = await mkdtemp(path.join(os.tmpdir(), 'sc-shot-'));
  await mkdir(local, { recursive: true });
  const html = path.join(folder, 'line.html'); const png = path.join(local, 'plugin-line.png');
  const pane = await h.visible();
  const text = pane.slice(pane.lastIndexOf('❯ READ SEVERAL')).trimEnd()
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  await writeFile(html, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#171717;color:#eee;font:15px/1.35 ui-monospace,monospace}pre{margin:0;padding:24px}</style><pre>${text}</pre>`);
  const shot = await run(chromium, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=2',
    `--user-data-dir=${path.join(folder, 'profile')}`, '--window-size=980,300', `--screenshot=${png}`, `file://${html}`], { timeout: 60000 });
  assert.equal(shot.code, 0, shot.stdout + shot.stderr);
  if (process.env.UPDATE_SCREENSHOTS === '1') await copyFile(png, path.join(repo, 'docs/screenshot-line.png'));
}

before(async () => {
  claude = await command('claude'); tmux = await command('tmux');
  chromium = await command('google-chrome') || await command('chromium') || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  try { await access(chromium); } catch { chromium = ''; }
  if (!claude) prerequisite = 'claude is not on PATH'; else if (!tmux) prerequisite = 'tmux is not on PATH';
  if (claude) report.claudeVersion = (await run(claude, ['--version'])).stdout.trim();
});

after(async () => {
  for (const child of started) child.kill('SIGTERM');
  const local = path.join(import.meta.dirname, '.local'); await mkdir(local, { recursive: true });
  await writeFile(path.join(local, 'plugin-report.json'), `${JSON.stringify(report, null, 2)}\n`);
});

test('validation, versions, and marketplace installation form one package flow', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const validation = await run(claude, ['plugin', 'validate', '--strict', '--profile', 'directory', repo]);
  assert.equal(validation.code, 0, validation.stdout + validation.stderr);
  const manifest = JSON.parse(await readFile(path.join(repo, '.claude-plugin/plugin.json'), 'utf8'));
  assert.equal(manifest.version, packageJson.version);
  const folder = await mkdtemp(path.join(os.tmpdir(), 'show-context-marketplace-'));
  const source = path.join(folder, 'source'); const home = path.join(folder, 'home'); const config = path.join(folder, 'config');
  await mkdir(source); await mkdir(home); await mkdir(config);
  const listed = (await run('git', ['ls-files', '--cached', '--others', '--exclude-standard'])).stdout.trim().split('\n').filter(Boolean);
  for (const name of listed) {
    await mkdir(path.dirname(path.join(source, name)), { recursive: true });
    await cp(path.join(repo, name), path.join(source, name), { recursive: true });
  }
  await run('git', ['init', '-q'], { cwd: source }); await run('git', ['add', '.'], { cwd: source });
  assert.equal((await run('git', ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.test', 'commit', '-qm', 'fixture'], { cwd: source })).code, 0);
  const clone = path.join(folder, 'clone'); assert.equal((await run('git', ['clone', '-q', `file://${source}`, clone])).code, 0);
  const env = { HOME: home, CLAUDE_CONFIG_DIR: config, PATH: process.env.PATH, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  assert.equal((await run(claude, ['plugin', 'marketplace', 'add', clone], { env, timeout: 60000 })).code, 0);
  assert.equal((await run(claude, ['plugin', 'install', 'show-context@bernatsampera', '--scope', 'user', '--json'], { env, timeout: 60000 })).code, 0);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(config, 'settings.json'), 'utf8'))).sort(), ['enabledPlugins', 'extraKnownMarketplaces']);
  report.cases.push('package');
});

const none = 'Read nothing new · view in /show-context';
const one = 'Read 1 source, ~5.1k tokens · view in /show-context';
const several = 'Read 3 sources, ~8.2k tokens · view in /show-context';
const pageUrl = /http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{64}\//;

test('interactive install leaves the line off without a Configure screen or restart', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const h = await harness({ noPlugin: true });
  try {
    await h.send(`/plugin install show-context --marketplace ${h.plugin}`);
    await screen(h, /Press y to add or n to cancel/, 'marketplace question');
    await new Promise(resolve => setTimeout(resolve, 1000));
    await h.keys('-l', 'y');
    await screen(h, /❯ Install for you \(user scope\)/, 'install scope', 60000);
    await new Promise(resolve => setTimeout(resolve, 1000));
    await h.keys('Enter');
    const installed = await screen(h, /Installed show-context\. Plugin is now active\.|Configure show-context/, 'installed plugin', 60000);
    assert.doesNotMatch(installed, /Configure show-context/);
    await ask(h, 'PLAIN');
    await line(h, '');
  } finally { await h.close(); }
  report.cases.push('interactive-install');
});

test('line follows completed, queued, failed, cleared, resumed, and compatible turns', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const h = await harness();
  try {
    await h.send('/show-context line on'); await screen(h, /Line on\./);
    await ask(h, 'PLAIN'); await line(h, none);
    await ask(h, 'READ ONE'); await line(h, one);
    await ask(h, 'READ SEVERAL'); await line(h, several);
    await screenshot(h);
    await run(tmux, ['-L', h.socket, 'resize-window', '-t', h.session, '-x', '60', '-y', '32']);
    await line(h, /^Read 3 sources, ~8\.2k tokens/);
    await run(tmux, ['-L', h.socket, 'resize-window', '-t', h.session, '-x', '100', '-y', '32']);
    await h.send('AGENT'); await screen(h, /Agent "[^"]*" (?:finished|completed)/, 'the finished agent', 30000);
    await line(h, 'Sources not counted · view in /show-context');
    mark += 1; await h.send(`SLOW STREAM #${mark}`); await screen(h, /Started\./, 'slow answer start');
    await ask(h, 'READ ONE'); await line(h, one);
    await h.send('SLOW STREAM abort'); await screen(h, /abort[\s\S]*Started\./, 'aborted answer start');
    await h.keys('Escape'); await line(h, '');
    await ask(h, 'READ ONE'); await line(h, one);
    await h.send('API ERROR'); await screen(h, /fake API error/i, 'API error'); await line(h, '');
    await ask(h, 'READ ONE'); await line(h, one);
    await h.send('SLOW STREAM clear'); await screen(h, /SLOW STREAM clear[\s\S]*Started\./, 'answer start before clear');
    await h.send('/clear'); await waitFor(async () => !(await h.visible()).includes('SLOW STREAM clear'), 'clear', 30000);
    await line(h, '');
    await ask(h, 'READ ONE'); await line(h, one);
    const names = (await readdir(h.config, { recursive: true })).filter(name => /projects\/[^/]+\/[^/]+\.jsonl$/.test(name));
    const dated = await Promise.all(names.map(async name => ({ name, at: (await stat(path.join(h.config, name))).mtimeMs })));
    const latest = dated.sort((a, b) => b.at - a.at)[0].name;
    assert.equal((await h.restart(['--resume', path.basename(latest, '.jsonl')])).code, 0);
    await screen(h, /Claude Code v[\s\S]*❯/, 'resumed session');
    await ask(h, 'PLAIN'); await line(h, none);
  } finally { await h.close(); }
  for (const binary of extraBins) {
    const version = (await run(binary, ['--version'])).stdout.match(/\d+\.\d+\.(\d+)/);
    if (!version || Number(version[1]) < 287) continue;
    const other = await harness({ claude: binary });
    try {
      await other.send('/show-context line on'); await screen(other, /Line on\./);
      await ask(other, 'READ SEVERAL'); await line(other, several); report.cases.push(`version-${version[0]}`);
    }
    finally { await other.close(); }
  }
  report.lines.push(none, one, several);
  report.cases.push('line');
});

test('show-context opens the current session and respects command ownership and line state', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const opened = async (h, count) => waitFor(async () => {
    const urls = (await readFile(h.opener.log, 'utf8')).trim().split('\n').filter(Boolean);
    return urls.length >= count && urls.at(-1);
  }, `opened page ${count}`);
  const h = await harness();
  try {
    await ask(h, 'READ ONE'); await line(h, '');
    await h.send('/show-context');
    const openedUrl = new URL(await opened(h, 1));
    assert.equal(openedUrl.hash, '#latest');
    const response = await fetch(openedUrl);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /READ ONE #/);
    await h.send('SLOW STREAM page'); await screen(h, /STREAM page[\s\S]*Started\./, 'slow answer');
    await h.send('/show-context'); await opened(h, 2);
    await h.keys('Escape'); await line(h, '');
    await h.send('/show-context line off'); await screen(h, /Line off\./);
    await ask(h, 'READ ONE'); await line(h, '');
    await h.send('/show-context'); await opened(h, 3);
    await h.restart([]); await screen(h, /Claude Code v[\s\S]*❯/, 'restart');
    await ask(h, 'READ ONE'); await line(h, '');
    await h.send('/show-context line on'); await screen(h, /Line on\./);
    await ask(h, 'READ ONE'); await line(h, one);
    await h.send('/show-context line unknown');
    await screen(h, /Use \/show-context, \/show-context line on\|off\|file\./);
  } finally { await h.close(); }
  const conflict = await harness({ userCommand: 'USER COMMAND BODY' });
  try {
    await conflict.send('/show-context'); await screen(conflict, /Plain answer/);
    assert.equal(await readFile(conflict.opener.log, 'utf8'), '');
    assert.match(JSON.stringify(await bodies(conflict)), /USER COMMAND BODY/);
  } finally { await conflict.close(); }
  report.cases.push('command');
});

test('plugin UI text and URLs never enter model context or add model requests', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const h = await harness({ openExit: '1' });
  try {
    await h.send('/show-context'); await screen(h, /There is no conversation to show yet\./);
    await ask(h, 'READ ONE'); await line(h, '');
    await h.send('/show-context');
    const shown = await screen(h, /No browser opened\. Open this:\s+http:\/\/127\.0\.0\.1:/);
    const url = shown.match(pageUrl)?.[0] || shown.replaceAll(/\n\s+/g, '').match(pageUrl)?.[0];
    assert.ok(url, shown);
    await h.send('/show-context line off'); await screen(h, /Line off\./);
    await ask(h, 'PLAIN'); await line(h, '');
    await h.send('/show-context line on'); await screen(h, /Line on\./);
    await ask(h, 'READ SEVERAL'); await line(h, several);
    const requests = await bodies(h);
    const main = requests.filter(body => body.tools?.length > 1);
    assert.equal(main.length, 5);
    assert.equal(requests.length, main.length);
    const raw = JSON.stringify(requests);
    for (const text of ['Read 1 source', 'Read 3 sources', 'view in /show-context', '/show-context', 'Line off', 'Line on', 'No browser opened', 'no conversation to show', url.split('/')[3]]) {
      assert.ok(!raw.includes(text), `model context holds "${text}"`);
    }
  } finally { await h.close(); }
  const folder = await mkdtemp(path.join(os.tmpdir(), 'sc-print-'));
  const { work, files } = await fixtures(folder);
  const plugin = await stagePlugin(folder);
  const api = await startApi(folder, files);
  const config = path.join(folder, 'config'); const home = path.join(folder, 'home'); const bin = path.join(folder, 'bin');
  await mkdir(config); await mkdir(home); await mkdir(bin);
  await writeFile(path.join(config, '.claude.json'), JSON.stringify(state(await realpath(work))));
  const nodeLog = path.join(folder, 'node.log');
  await writeFile(path.join(bin, 'node'), `#!/bin/sh\necho called >> ${nodeLog}\n`); await chmod(path.join(bin, 'node'), 0o700);
  const printed = await run(claude, ['-p', 'PLAIN', '--plugin-dir', plugin, '--dangerously-skip-permissions'], { cwd: work, env: {
    HOME: home, CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: api.url, ANTHROPIC_API_KEY: 'sk-ant-fake-key-000000000000',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', PATH: `${bin}:/usr/bin:/bin`
  } });
  api.child.kill('SIGTERM'); started.delete(api.child);
  assert.equal(printed.code, 0, printed.stdout + printed.stderr);
  await assert.rejects(access(nodeLog));
  report.cases.push('context-proof');
});

test('line file writes the session summary without a pinned line', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const h = await harness();
  try {
    await h.send('/show-context line file');
    await screen(h, /Line file\. After each answer it goes to ~\/\.cache\/show-context\/line\/<session\s+id>\.txt\./);
    await ask(h, 'READ ONE'); await line(h, '');
    const directory = path.join(h.folder, 'home', '.cache', 'show-context', 'line');
    const filename = await waitFor(async () => {
      try { return (await readdir(directory)).find(name => name.endsWith('.txt')) || ''; } catch { return ''; }
    }, 'line file');
    const sessionId = filename.slice(0, -4);
    const transcripts = (await readdir(h.config, { recursive: true }))
      .filter(name => name.endsWith(`/${sessionId}.jsonl`));
    assert.equal(transcripts.length, 1);
    assert.equal(await readFile(path.join(directory, filename), 'utf8'), one);
  } finally { await h.close(); }
  report.cases.push('line-file');
});

test('missing, old, and hanging Node leave the prompt usable without a line', async t => {
  if (prerequisite) return t.skip(prerequisite);
  const missing = await harness({ path: '/usr/bin:/bin' });
  try { await ask(missing, 'PLAIN'); await line(missing, ''); await missing.send('/show-context');
    await screen(missing, /show-context needs Node\.js 22 or later on PATH\./); }
  finally { await missing.close(); }
  const versions = path.join(os.homedir(), '.nvm/versions/node'); let entries = [];
  try { entries = await readdir(versions); } catch {}
  const name = entries.sort().find(entry => /^v18(?:\.|$)/.test(entry));
  if (name) {
    const old = await harness({ path: `${path.join(versions, name, 'bin')}:/usr/bin:/bin` });
    try { await ask(old, 'PLAIN'); await line(old, ''); await old.send('/show-context');
      await screen(old, /show-context needs Node\.js 22 or later on PATH\./); }
    finally { await old.close(); }
  } else t.diagnostic('Node 18 is not installed. The Node 18 check was skipped.');
  const hanging = await harness({ hang: true });
  try {
    await hanging.send('/show-context line on'); await screen(hanging, /Line on\./);
    await ask(hanging, 'PLAIN'); await line(hanging, none);
    const began = Date.now(); await ask(hanging, 'PLAIN');
    await hanging.keys('-l', 'accepted'); await waitFor(() => hanging.visible().then(value => value.includes('accepted')), 'prompt input', 2000);
    assert.ok(Date.now() - began < 2000, `the prompt took ${Date.now() - began} ms`);
    await line(hanging, '', 9000);
    assert.doesNotMatch(await hanging.capture(), /show-context needs|Could not open|timed out/i);
  } finally { await hanging.close(); }
  report.cases.push('node-errors');
});
