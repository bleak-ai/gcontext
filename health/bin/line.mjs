#!/usr/bin/env node
// The health hint for any status line: one short line with the score, the number of things to fix, the sample, and a
// link to the view. It reads only small files and never makes a model call.
// Input: the status line JSON of Claude Code on stdin (cwd or workspace.current_dir), else the current folder.
// --plain: no colors and no link, at most 50 characters (for claude-hud --extra-cmd, which strips both).
// No report for the folder or a folder above it: it prints nothing, so the status line stays clean.
// The link opens the project screen of gcontext through its door (127.0.0.1:47800/p/<key>, GCONTEXT_DOOR_PORT), which
// starts the viewer when it is not running. With no door, it opens the dashboard of the health tool: when that is not
// running, or does not know the project yet, the hint starts `context-health ui <root> --no-open` in the background (at
// most once every 30 seconds).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProjectScore } from '../src/project-score.mjs';
import { dataRootOf, projectKey, readJson } from '../src/data-folder.mjs';

const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plain = process.argv.includes('--plain');

const readStdin = () => new Promise(resolve => {
  if (process.stdin.isTTY) return resolve('');
  let text = '';
  const done = () => { process.stdin.pause(); resolve(text); };
  setTimeout(done, 150).unref();
  process.stdin.on('data', chunk => { text += chunk; });
  process.stdin.on('end', done);
  process.stdin.on('error', done);
});

const portOpen = port => new Promise(resolve => {
  const socket = net.connect({ host: '127.0.0.1', port });
  const end = value => { socket.destroy(); resolve(value); };
  socket.setTimeout(150, () => end(false));
  socket.once('connect', () => end(true));
  socket.once('error', () => end(false));
});

async function dashboardPort(dataRoot) {
  const file = path.join(dataRoot, '.dashboard', 'address.sqlite');
  if (!existsSync(file)) return null;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare('SELECT port FROM address WHERE id = 1').get()?.port ?? null; } finally { db.close(); }
  } catch { return null; }
}

// Start the dashboard, or tell the running one about this project (the ui command registers it and exits).
// The marker says for which port the project is known, and keeps starts to one in 30 seconds.
// It answers whether the link can be shown now.
function openDashboard(dataRoot, root, key, port) {
  const folder = path.join(dataRoot, '.dashboard');
  const marker = path.join(folder, `line-${key}.json`);
  const seen = readJson(marker, null);
  if (port && seen?.port === port) return true;
  if (!port && seen && Date.now() - (seen.at ?? 0) < 30_000) return false;
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(marker, JSON.stringify({ at: Date.now(), port }));
    spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'ui', root, '--no-open'],
      { detached: true, stdio: 'ignore', cwd: root }).unref();
  } catch { return false; }
  return !!port;
}

function findReport(dataRoot, start) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    const key = projectKey(dir);
    const summary = readJson(path.join(dataRoot, key, 'summary.json'), null);
    if (summary) return { root: dir, key, summary };
    if (path.dirname(dir) === dir) return null;
  }
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function main() {
  let input = {};
  try { input = JSON.parse((await readStdin()) || '{}'); } catch { input = {}; }
  const cwd = input.workspace?.current_dir || input.cwd || process.cwd();
  const dataRoot = dataRootOf(toolRoot, os.homedir());
  const found = findReport(dataRoot, cwd);
  if (!found) return;
  const { root, key, summary } = found;

  // The score and the problems of the Problems view (screen-summary.json, written by each check and each open of the
  // project screen), the same numbers as the score chip and the list. A project with no summary of that kind yet keeps
  // the older goal score of the report.
  const screenSummary = readJson(path.join(dataRoot, key, 'screen-summary.json'), null);
  const fromProblems = screenSummary?.problemMethod ? screenSummary : null;
  const { score, label } = fromProblems ? { score: Number.isFinite(fromProblems.problemScore) ? fromProblems.problemScore : null, label: null }
    : readProjectScore(path.join(dataRoot, key), summary);
  const analysed = fromProblems && Number.isFinite(fromProblems.problemSessions) ? fromProblems.problemSessions : summary.analysed ?? 0;
  const toFix = summary.fixes ?? 0;
  // A small sample never hides the score: it says how small the sample is.
  const sample = summary.shown === 'score' ? `${count(analysed, 'session')}` : `early, ${count(analysed, 'session')}`;
  const parts = [score == null ? 'No score yet' : `context ${score}${label ? ` (${label})` : ''}`, count(toFix, 'problem'), sample];

  // A summary of the project screen counts the same problems as the screen (rules, stale pointers, the report).
  const screenCount = fromProblems ? fromProblems.problemsOpen : screenSummary?.toFix;
  if (Number.isFinite(screenCount)) parts[1] = count(screenCount, 'problem');
  if (plain) { process.stdout.write(parts.join(' · ').slice(0, 50) + '\n'); return; }

  const color = { good: '32', mixed: '33', poor: '31' }[label] ?? '0';
  const dim = text => `\x1b[2m${text}\x1b[0m`;
  let text = `\x1b[${color}m${parts[0]}\x1b[0m ${dim('·')} ${(Number.isFinite(screenCount) ? screenCount : toFix) ? `\x1b[33m${parts[1]}\x1b[0m` : dim(parts[1])} ${dim('· ' + parts[2])}`;

  const door = Number(process.env.GCONTEXT_DOOR_PORT || 47800);
  if (await portOpen(door)) {
    const url = `http://127.0.0.1:${door}/p/${encodeURIComponent(key)}`;
    process.stdout.write(`${text} ${dim('·')} \x1b]8;;${url}\x1b\\\x1b[4mview and fix\x1b[24m\x1b]8;;\x1b\\\n`);
    return;
  }
  const port = await dashboardPort(dataRoot);
  const up = port ? await portOpen(port) : false;
  if (openDashboard(dataRoot, root, key, up ? port : null)) {
    const url = `http://127.0.0.1:${port}/#/p/${encodeURIComponent(key)}`;
    text += ` ${dim('·')} \x1b]8;;${url}\x1b\\\x1b[4mview and fix\x1b[24m\x1b]8;;\x1b\\`;
  }
  process.stdout.write(text + '\n');
}

main().catch(() => {}).finally(() => process.exit(0));
