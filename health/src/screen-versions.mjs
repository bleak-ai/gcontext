// The versions of the project screen (screen.mjs). A version is a saved copy of the context files in
// map-versions/versions.sqlite (ui/map-versions.mjs). This file adds what the screen needs:
//   versionViews:       each version with a label by date, its parent, its changes with line counts, its fixes, and
//                       its test (a draft of Propose changes). A discarded draft is left out
//   createDraftVersion: the files now plus the edits of the picked fixes, saved only in the store (a draft)
//   versionDiff:        the changed files between two versions, or a version and the files now
//   versionMap:         the map of one saved version
//   useVersion:         write the added and edited files of a version into the project. It never deletes a file.
//                       A proposal of a test (testWork) whose draft this is becomes used.
// None of them makes a model call.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJson } from './data-folder.mjs';
import { mapOf, uniqueName } from './screen-questions.mjs';
import { writeSnapshotFolder } from './ui/map-generator.mjs';
import { changedFiles, createEditedVersion, createVersion, mapState, mapWorkingState, patchVersionMetadata, projectContents, readSnapshot,
  readTestWork, saveTestWork } from './ui/map-versions.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const byTime = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
const LCS_LIMIT = 4000000;

// ---------- line counts ----------

const linesOf = text => (text == null || text === '' ? [] : text.replace(/\n$/, '').split('\n'));

// Added and removed lines between two texts, by the longest common subsequence of their lines. Lines that are the
// same at the start and the end are cut first. A very big pair counts the lines that are in one text only.
export function lineCounts(before, after) {
  const a = linesOf(before), b = linesOf(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; }
  const x = a.slice(start, endA), y = b.slice(start, endB);
  if (!x.length || !y.length) return { add: y.length, rm: x.length };
  if (x.length * y.length > LCS_LIMIT) {
    const setX = new Set(x), setY = new Set(y);
    return { add: y.filter(line => !setX.has(line)).length, rm: x.filter(line => !setY.has(line)).length };
  }
  let prev = new Array(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const row = new Array(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) row[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], row[j - 1]);
    prev = row;
  }
  const same = prev[y.length];
  return { add: y.length - same, rm: x.length - same };
}

// The changes from one set of files to another. A removed file and an added file with the same file name in one change
// is a move: one row, with movedFrom.
export function changesOf(before, after) {
  const raw = changedFiles(before, after);
  const removed = raw.filter(change => change.kind === 'removed');
  const usedRemoved = new Set();
  const rows = [];
  for (const change of raw) {
    if (change.kind === 'removed') continue;
    const counts = lineCounts(change.before, change.after);
    if (change.kind === 'added') {
      const from = removed.find(item => !usedRemoved.has(item.path) && path.posix.basename(item.path) === path.posix.basename(change.path));
      if (from) {
        usedRemoved.add(from.path);
        rows.push({ path: change.path, kind: 'added', movedFrom: from.path, ...lineCounts(from.before, change.after) });
        continue;
      }
    }
    rows.push({ path: change.path, kind: change.kind, ...counts });
  }
  for (const change of removed) if (!usedRemoved.has(change.path)) rows.push({ path: change.path, kind: 'removed', ...lineCounts(change.before, null) });
  return rows.sort((p, q) => (p.path < q.path ? -1 : p.path > q.path ? 1 : 0));
}

// ---------- the list ----------

// A name the tool gave: "Current files 2026-12-04 12:37:38", or "Original map" of the first saved map. It shows as
// "Version of 4 Dec". Day and time are local, as the viewer shows them beside it.
const isAutoName = name => /^Current files \d{4}-\d{2}-\d{2}/.test(name) || name === 'Original map';
const two = n => String(n).padStart(2, '0');
const dayKey = at => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const dayLabel = at => { const d = new Date(at); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const timeLabel = at => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

// Two versions of the same minute (a fix saves the files before and after it) would get the same name: the later
// ones get (2), (3), in the order they were saved.
function labels(versions) {
  const perDay = new Map();
  for (const version of versions) perDay.set(dayKey(version.createdAt), (perDay.get(dayKey(version.createdAt)) ?? 0) + 1);
  const base = new Map(versions.map(version => [version.id, isAutoName(version.name)
    ? `Version of ${dayLabel(version.createdAt)}${perDay.get(dayKey(version.createdAt)) > 1 ? `, ${timeLabel(version.createdAt)}` : ''}`
    : version.name]));
  const seen = new Map(), out = new Map();
  const order = versions.map((version, index) => ({ version, index }))
    .sort((a, b) => String(a.version.createdAt).localeCompare(String(b.version.createdAt)) || a.index - b.index);
  for (const { version } of order) {
    const name = base.get(version.id), count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    out.set(version.id, count > 1 ? `${name} (${count})` : name);
  }
  return out;
}

// Every saved version for the screen, newest first. inHandbook: the saved version closest to the files now. changed:
// the files now differ from every saved version.
export function versionViews({ dir, root }) {
  let saved = { versions: [] }, working = null;
  let comparisonUnavailable = false;
  try { ({ saved, working, comparisonUnavailable = false } = mapWorkingState({ dir, root, allowUnavailable: true })); }
  catch { /* The saved store could not be read. */ }
  // A discarded draft (Discard the draft of a fix from a test) leaves the list. Its row stays in the store.
  const versions = saved.versions.filter(version => version.discarded !== true).sort(byTime);
  const names = labels(versions);
  const snapshots = new Map();
  const snapshotOf = id => {
    if (!snapshots.has(id)) { try { snapshots.set(id, readSnapshot({ dir, versionId: id })); } catch { snapshots.set(id, null); } }
    return snapshots.get(id);
  };
  const list = versions.map((version, k) => {
    const parentId = version.parentId && versions.some(item => item.id === version.parentId) ? version.parentId : versions[k - 1]?.id ?? null;
    const mine = snapshotOf(version.id);
    const parent = parentId ? snapshotOf(parentId) : null;
    return { id: version.id, name: names.get(version.id), at: version.createdAt, parentId, draft: version.draft === true,
      changes: mine && parent ? changesOf(parent, mine) : [],
      fixes: Array.isArray(version.fixes) ? version.fixes.filter(fix => fix && typeof fix.id === 'string').map(fix => ({ id: fix.id, name: String(fix.name ?? '') })) : [],
      // test: the id of the test when the version is a draft of Propose changes (src/test-fix.mjs), else null.
      test: version.source === 'test-fix' && typeof version.testId === 'string' ? version.testId : null };
  }).reverse();
  return { list, inHandbook: working?.versionId ?? null, changed: !comparisonUnavailable && (!working || working.filesChanged), ...(comparisonUnavailable && { comparisonUnavailable }) };
}

// ---------- a draft ----------

// The edits of a rule fix (screen.mjs ruleFix), on the text of one file.
export function editText(text, edits, file) {
  const lines = text.split('\n');
  for (const edit of edits) {
    if (edit.kind === 'replace') {
      if (lines[edit.line - 1] !== edit.old) throw new Error(`${file} changed: line ${edit.line} is no longer the rule. Check again first.`);
      lines[edit.line - 1] = edit.new;
    } else {
      if (lines.at(-1) === '') lines.pop();
      lines.push(...edit.lines, '');
    }
  }
  return lines.join('\n');
}

// The files now plus the edits of the picked fixes, saved as a draft. The files of the project do not change.
// fixes: [{ id, name, fix }] where fix is { how: 'diff', file, edits } or { how: 'agent', patches: [{ path, patch }] }.
export function createDraftVersion({ dir, root, name, fixes }) {
  if (!Array.isArray(fixes) || !fixes.length) throw new Error('Pick at least one fix.');
  let { saved, working } = mapWorkingState({ dir, root });
  // The draft starts from a saved version, so the files now are saved first when they differ from all.
  if (!working || working.filesChanged) {
    const made = createVersion({ dir, root, name: uniqueName(saved.versions) });
    working = { versionId: made.createdVersionId };
  }
  const result = createEditedVersion({ dir, root, name, metadata: { parentId: working.versionId, draft: true,
    fixes: fixes.map(item => ({ id: item.id, name: item.name })) }, edit: contents => {
    const byPath = new Map(contents.files.map(file => [file.path, file]));
    const fileOf = rel => {
      if (!byPath.has(rel)) {
        const abs = path.resolve(root, rel);
        if (!abs.startsWith(path.resolve(root) + path.sep)) throw new Error(`${rel} is not a file of the project.`);
        const file = { path: rel, text: existsSync(abs) ? readFileSync(abs, 'utf8') : '' };
        contents.files.push(file);
        byPath.set(rel, file);
      }
      return byPath.get(rel);
    };
    for (const item of fixes) {
      if (item.fix.how === 'diff') {
        const file = fileOf(item.fix.file);
        file.text = editText(file.text, item.fix.edits, item.fix.file);
      } else if (item.fix.how === 'agent') {
        for (const [rel, text] of patchedTexts(contents, item.fix.patches)) {
          if (text !== null) { fileOf(rel).text = text; continue; }
          contents.files = contents.files.filter(file => file.path !== rel);
          contents.entries = contents.entries.filter(entry => entry !== rel);
          byPath.delete(rel);
        }
      } else throw new Error('This fix has no known change.');
    }
    return contents;
  } });
  return { versionId: result.createdVersionId };
}

// The texts after the patches of a prepared fix, by git apply in a temporary copy of the saved files.
function patchedTexts(contents, patches) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'context-health-draft-'));
  try {
    writeSnapshotFolder(contents, folder);
    for (const item of patches) {
      const target = path.resolve(folder, item.path);
      if (!target.startsWith(folder + path.sep)) throw new Error(`A patch leaves the folder: ${item.path}`);
      mkdirSync(path.dirname(target), { recursive: true });
    }
    execFileSync('git', ['apply', '--whitespace=nowarn', '-'], { cwd: folder, input: patches.map(item => item.patch).join(''), stdio: ['pipe', 'ignore', 'pipe'] });
    return patches.map(item => [item.path, existsSync(path.join(folder, item.path)) ? readFileSync(path.join(folder, item.path), 'utf8') : null]);
  } catch (error) {
    throw new Error(`The prepared change does not fit the files now: ${String(error.stderr ?? error.message).trim().split('\n')[0]}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// ---------- compare, map, use ----------

const contentsOf = ({ dir, root, id }) => (id === 'handbook' ? projectContents({ dir, root }) : readSnapshot({ dir, versionId: id }));

// The changes from a to b. stays: the files of a that b does not have.
export function versionDiff({ dir, root, a, b }) {
  const changes = changesOf(contentsOf({ dir, root, id: a }), contentsOf({ dir, root, id: b }));
  const moved = new Set(changes.map(change => change.movedFrom).filter(Boolean));
  return { changes, stays: [...moved, ...changes.filter(change => change.kind === 'removed').map(change => change.path)].sort() };
}

export function versionMap({ dir, versionId }) {
  return mapOf(readSnapshot({ dir, versionId }));
}

// Write the added and edited files of a version into the project. It never deletes a file: the files that the version
// does not have stay, and come back in `stays`. shown: the files the page showed in its confirm; any other list is
// refused. The files now are saved as a version first when they differ from every saved version, so nothing is lost.
export function useVersion({ dir, root, versionId, shown }) {
  // A discarded draft left the list: its files are not written.
  if (mapState({ dir }).versions.find(version => version.id === versionId)?.discarded === true)
    throw new Error('This draft was discarded. Choose a version of the list.');
  const target = readSnapshot({ dir, versionId });
  const { changes, stays } = versionDiff({ dir, root, a: 'handbook', b: versionId });
  const write = changes.filter(change => change.kind !== 'removed').map(change => change.path).sort();
  const asked = [...new Set(Array.isArray(shown) ? shown : [])].sort();
  if (JSON.stringify(asked) !== JSON.stringify(write)) throw new Error('The files changed since the page showed them. Look at the change again.');
  let savedAs = null;
  const { saved, working } = mapWorkingState({ dir, root });
  if (!working || working.filesChanged) savedAs = createVersion({ dir, root, name: uniqueName(saved.versions) }).createdVersionId;
  const base = path.resolve(root);
  const texts = new Map(target.files.map(file => [file.path, file.text]));
  for (const rel of write) {
    const abs = path.resolve(base, rel);
    if (!abs.startsWith(base + path.sep)) throw new Error(`${rel} is not inside the project.`);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, texts.get(rel));
  }
  patchVersionMetadata({ dir, versionId, patch: { draft: false } });
  // A draft of Propose changes (src/test-fix.mjs): its proposal is now used, so it is no longer open on the test.
  for (const work of readTestWork({ dir, kind: 'fix', open: true })) if (work.draftId === versionId) saveTestWork({ dir, id: work.id, status: 'used' });
  return { written: write, stays, savedAs };
}

// The prepared change of a report problem (fix.json), when it is ready and made for this problem. null else.
export function preparedPatches(outDir, reportId) {
  const fix = readJson(path.join(outDir, 'fix.json'), null);
  if (fix?.status !== 'ready' || !(fix.findings ?? []).some(item => (item?.id ?? item) === reportId)) return null;
  return (fix.files ?? []).map(file => ({ path: file.path, patch: file.patch }));
}
