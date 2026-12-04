// E2E for a project that has a handbook of gcontext. gcontext loads the start page of the handbook at the start of each
// session, with its start hook. So the start page is part of the start load, and the map starts there too.
// It runs the real command with --no-calls on a small project in a temporary folder, with a temporary data folder of
// gcontext that holds the registration of the project. No model call.
//
// The ways it can fail (written before the code):
// H1 A project with an active handbook: the start page of the handbook is not in the start load.
// H2 The start tokens do not count the start page.
// H3 A page that the start page links is not 1 link from the start, or a page 2 links away is not 2.
// H4 A project that is not registered gets a handbook start that it does not have.
// H5 A registration that is off counts.
// H6 The registration of another folder counts for this project.
// H7 A start page that does not exist, or a handbook outside the project, adds an item.
// H8 The report says nothing of why the start page loads.
// H9 The run makes a model call.
// H10 The folder of the handbook comes from the settings of gcontext, but the start hook always reads
//     <project>/handbook/index.md: a handbook folder named elsewhere adds that page, or hides the real one.
// H11 The tokens count only the page, not the rules text that the hook puts before it.
// H12 The rules text is taken from a place that the hook does not run, or its {{handbook}} mark is counted as it is.
// H13 With no start hook of gcontext in the settings of Claude Code, or with `disableAllHooks`, the page still counts,
//     although nothing loads it.
// H14 The via text does not say what is counted and what is not (the list of new captures changes with each session).
// H15 The registration is matched by the plain path, but the hook matches the real path of the git top folder: a
//     symbolic link to the project, or a run on a subfolder of it, gets no handbook item.
// H16 The start page is also an instruction file (an import of CLAUDE.md): the whole item goes, rules text included,
//     although the hook still loads it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-gcontext-')));
const project = path.join(work, 'tides');
const data = path.join(work, 'gcontext-data');
const calls = path.join(work, 'claude-calls.txt');
const write = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };

write(path.join(project, 'AGENTS.md'), '# Tides\n\nThe code is in `src/`.\n');
write(path.join(project, 'handbook', 'index.md'), '# Handbook of tides\n\n- [product/index.md](product/index.md): what the product is\n- [rules.md](rules.md): what a session keeps\n');
write(path.join(project, 'handbook', 'product', 'index.md'), '# Product\n\n- [overview.md](overview.md): the purpose\n');
write(path.join(project, 'handbook', 'product', 'overview.md'), '# Overview\n\nTides shows the tide times of a harbour.\n');
write(path.join(project, 'handbook', 'rules.md'), '# Rules\n\n## Keep\n\n- decision: A decision with its reason.\n');
// The installed package of gcontext, with the rules text of its start hook, and the hook in the settings of Claude Code.
const claudeHome = path.join(work, 'claude-home');
const pkg = path.join(work, 'gcontext-pkg');
const RULES = 'This project keeps its knowledge in {{handbook}}. Read {{handbook}}/index.md now and follow its folder guides.\n';
write(path.join(pkg, 'dist', 'src', 'local', 'start.md'), RULES);
write(path.join(pkg, 'bin', 'gcontext.js'), '// A stand-in for the command of gcontext. The test never runs it.\n');
// A rules text in the place of a checkout: the installed package has no src/cli/gcontext.ts, so the hook never reads it.
write(path.join(pkg, 'src', 'local', 'start.md'), 'A much longer text that the hook of an installed package never loads. '.repeat(20));
const hookSettings = command => write(path.join(claudeHome, 'settings.json'), JSON.stringify({ hooks: { SessionStart: command ? [{ hooks: [{ type: 'command', command }] }] : [] } }));
const HOOK = `'${process.execPath}' '${path.join(pkg, 'bin', 'gcontext.js')}' 'local-event' 'claude' 'SessionStart'`;
// A fake claude command: it records each call. A run with --no-calls must never start it.
write(path.join(work, 'bin', 'claude'), `#!/bin/sh\necho called >> "${calls}"\nexit 1\n`);
spawnSync('chmod', ['+x', path.join(work, 'bin', 'claude')]);
// The hook finds the project by its `.git` entry, like gcontext does.
spawnSync('git', ['init', '-q', project]);
hookSettings(HOOK);

const key = folder => createHash('sha256').update(folder).digest('hex').slice(0, 24);
const register = (folder, phase, handbook = path.join(project, 'handbook')) => {
  write(path.join(data, '.local', 'projects', key(folder), 'project.json'), JSON.stringify({ project: folder, name: 'local-tides', phase }));
  write(path.join(data, 'local-tides', 'settings.json'), JSON.stringify({ handbook }));
};
let turn = 0;
function report(folder = project) {
  const out = path.join(work, `out-${turn += 1}`);
  const run = spawnSync(process.execPath, [path.join(repo, 'bin', 'context-health.mjs'), folder, '--no-calls', '--no-open', '--no-save', '--out', out, '--cache', path.join(work, 'cache'), '--claude-settings-home', claudeHome], {
    encoding: 'utf8',
    env: { ...process.env, HOME: path.join(work, 'home'), GCONTEXT_DATA_DIR: data, CONTEXT_HEALTH_HOME: path.join(work, 'health'), PATH: `${path.join(work, 'bin')}:${process.env.PATH}` },
  });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(readFileSync(path.join(out, 'report.json'), 'utf8'));
}
const startItem = data => data.startLoad.find(item => item.path === 'handbook/index.md');
const stepsOf = (data, file) => data.map.files.find(item => item.path === file)?.steps;

test('a project with no registration has no handbook start (H4)', () => {
  const plain = report();
  assert.equal(startItem(plain), undefined);
  assert.equal(stepsOf(plain, 'handbook/index.md') ?? null, null);
});

test('an active handbook: its start page loads at the start, and the map starts there (H1, H2, H3, H8)', () => {
  const before = report().totals.startLoadTokens;
  register(project, 'active');
  const withBook = report();
  const item = startItem(withBook);
  assert.ok(item, 'the start page is in the start load');
  assert.equal(item.scope, 'project');
  assert.equal(item.what, 'instructions');
  assert.match(item.via, /gcontext/);
  assert.ok(item.tokens > 0);
  assert.equal(withBook.totals.startLoadTokens, before + item.tokens);
  assert.equal(stepsOf(withBook, 'handbook/index.md'), 0);
  assert.equal(stepsOf(withBook, 'handbook/product/index.md'), 1);
  assert.equal(stepsOf(withBook, 'handbook/product/overview.md'), 2);
});

test('a registration that is off, or of another folder, does not count (H5, H6)', () => {
  register(project, 'off');
  assert.equal(startItem(report()), undefined);
  write(path.join(data, '.local', 'projects', key(project), 'project.json'), JSON.stringify({ project: path.join(work, 'other'), name: 'local-tides', phase: 'active' }));
  assert.equal(startItem(report()), undefined);
});

test('a project with no start page adds nothing (H7)', () => {
  const bare = path.join(work, 'bare');
  write(path.join(bare, 'AGENTS.md'), '# Bare\n');
  spawnSync('git', ['init', '-q', bare]);
  write(path.join(data, '.local', 'projects', key(bare), 'project.json'), JSON.stringify({ project: bare, name: 'local-bare', phase: 'active' }));
  assert.equal(report(bare).startLoad.some(item => /gcontext/.test(item.via ?? '')), false);
});

test('the hook reads <project>/handbook/index.md, whatever folder the settings of gcontext name (H10)', () => {
  write(path.join(work, 'elsewhere', 'index.md'), '# Elsewhere\n');
  register(project, 'active', path.join(work, 'elsewhere'));
  assert.ok(startItem(report()), 'a folder outside the project in the settings does not hide the real start page');
  write(path.join(project, 'docs', 'book', 'index.md'), '# Another book\n');
  register(project, 'active', path.join(project, 'docs', 'book'));
  const data = report();
  assert.ok(startItem(data));
  assert.equal(data.startLoad.some(item => item.path === 'docs/book/index.md'), false, 'the folder of the settings is not loaded');
});

test('the item counts the rules text of the hook and the page, and says so (H11, H12, H13, H14)', () => {
  register(project, 'active');
  const page = readFileSync(path.join(project, 'handbook', 'index.md'), 'utf8');
  hookSettings(null);
  assert.equal(startItem(report()), undefined, 'with no start hook of gcontext, nothing loads the page');
  write(path.join(claudeHome, 'settings.json'), JSON.stringify({ disableAllHooks: true, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: HOOK }] }] } }));
  assert.equal(startItem(report()), undefined, 'with disableAllHooks, nothing loads the page');
  hookSettings(HOOK);
  const withHook = startItem(report());
  const rules = RULES.replaceAll('{{handbook}}', path.join(project, 'handbook'));
  assert.equal(withHook.tokens, Math.ceil(`${rules}\n\n${page}`.length / 4), 'the rules text with the real folder, a blank line, and the page');
  assert.equal(withHook.path, 'handbook/index.md', 'the map still starts at the start page');
  assert.match(withHook.via, /gcontext start hook/);
  assert.match(withHook.via, /rules text/);
  assert.match(withHook.via, /captures/, 'it says that the list of new captures is not counted');
});

test('a symbolic link to the project and a subfolder of it find the same registration (H15)', () => {
  register(project, 'active');
  const link = path.join(work, 'tides-link');
  symlinkSync(project, link);
  const linked = startItem(report(link));
  assert.ok(linked, 'the symbolic link finds the registration of the real path');
  assert.equal(linked.path, 'handbook/index.md');
  const sub = report(path.join(project, 'handbook'));
  const item = sub.startLoad.find(entry => entry.hook === 'gcontext');
  assert.ok(item, 'a subfolder finds the registration of the git top folder');
  assert.equal(item.tokens, startItem(report()).tokens, 'the same text loads');
});

test('a start page that is also an instruction file keeps the text of the hook (H16)', () => {
  register(project, 'active');
  const page = readFileSync(path.join(project, 'handbook', 'index.md'), 'utf8');
  const hookTokens = startItem(report()).tokens;
  // The last case of the file: the project gets a CLAUDE.md that imports the start page.
  write(path.join(project, 'CLAUDE.md'), '# Tides\n\n@handbook/index.md\n');
  const data = report();
  const items = data.startLoad.filter(item => item.path === 'handbook/index.md');
  assert.equal(items.length, 1, 'one item for the page');
  assert.equal(items[0].tokens, Math.ceil(page.length / 4) + hookTokens, 'the import and the text of the hook both count');
  assert.equal(items[0].what, 'import');
  assert.match(items[0].via, /gcontext start hook/);
});

test('no model call (H9)', () => {
  assert.throws(() => readFileSync(calls, 'utf8'), /ENOENT/);
});
