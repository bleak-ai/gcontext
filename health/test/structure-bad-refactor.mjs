#!/usr/bin/env node
// The control of the file structure method: a refactor that is bad on purpose (docs/file-structure-trials.md).
// It moves every saved context file of a version, except the entry files, to one flat folder under a name
// without meaning (docs/f001.md, docs/f002.md, ...). The folder is docs/ because the tool takes every file there as a context file, also with no link to it. No text changes, so every reference quote stays and code
// can grade it, but every link and every path in the files now points to a file that is gone.
// Run it on a trial branch of the project only. It uses `git mv` and does not commit.
//
// Usage: node test/structure-bad-refactor.mjs --project <key> --version <name> --root <project folder> --map <file.json>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { project: { type: 'string' }, version: { type: 'string' }, root: { type: 'string' }, map: { type: 'string' } } });
const db = new DatabaseSync(path.join(repo, 'out', values.project, 'map-versions', 'versions.sqlite'), { readOnly: true });
const row = db.prepare('SELECT snapshot FROM versions WHERE name = ?').get(values.version);
db.close();
if (!row) throw new Error('No version named ' + values.version);
const snapshot = JSON.parse(row.snapshot);
const branch = execFileSync('git', ['branch', '--show-current'], { cwd: values.root, encoding: 'utf8' }).trim();
if (!branch.startsWith('trial/')) throw new Error('Run this on a trial/ branch only. The branch is ' + branch);
const entries = new Set(snapshot.entries);
const moves = [];
mkdirSync(path.join(values.root, 'docs'), { recursive: true });
for (const file of snapshot.files.map(f => f.path).sort()) {
  if (entries.has(file) || !existsSync(path.join(values.root, file))) continue;
  const to = 'docs/f' + String(moves.length + 1).padStart(3, '0') + path.extname(file);
  execFileSync('git', ['mv', file, to], { cwd: values.root });
  moves.push({ from: file, to });
}
writeFileSync(values.map, JSON.stringify(moves, null, 2));
console.log('moved ' + moves.length + ' files to docs/. The map is in ' + values.map);
