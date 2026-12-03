// The --read-only run: what happened to the fixes of the saved report. A pure function, it reads no file but
// `exists` (a check of a path of the project).
// The id of a fix (x1, x2, ...) is its place in the list, so it is not the same fix in two reports. The fingerprint
// (kind, target and text) is the same only when the text is the same, and the text holds counts. So a fresh fix is
// matched to a saved fix in two passes, each saved fix at most once:
//   1. the same fingerprint: `since: 'same'`.
//   2. the same kind and target, and the same rule (a `told` fix), the same quoted fact (a `one-source` fix), or at
//      least one file in common (or no files on both sides): `since: 'changed'`. The pairs with the most files in
//      common go first.
// Else `since: 'new'`. A saved fix with no match is in `gone`, with the files that it names and that no longer exist.
// Each fresh fix gets `missing` too: a need of an old session can name a file that is gone today, and then the fix
// says to link a file that does not exist. For a fresh fix it counts only `files` (the files the fix is about): the
// target and `editFiles` can be files that the fix asks to create (the new start file of a `root` fix, the start file
// of a project that has none, the index file of a folder fix).
// For a saved fix it counts the target and `editFiles` too, but only when the saved report knew them as files that
// existed (its map, its context files, its start load), and never the target of a `root` fix.
// A saved report of an older context-health has no `fingerprint` and no `rule` on its fixes. Its fingerprint is then
// made here by the rule of src/fixes.mjs (kind, target, text), and a `told` fix is matched by its text without the count
// of the last sentence ("The user typed it 2 times."), which holds the rule in quotes. With no such fallback, every
// `told` fix of an older saved report was `gone` while its fresh twin was in the list.
import { createHash } from 'node:crypto';
import path from 'node:path';

const keyOf = fix => `${fix.kind}\u0000${fix.target}`;
const printOf = fix => fix.fingerprint || createHash('sha256').update(JSON.stringify([fix.kind, fix.target, fix.text])).digest('hex');
const said = fix => String(fix.text || '').replace(/\s*The user typed it [^.]*\.\s*$/, '');
// A one-source fix names its places in editFiles. Its fact is the quoted text after "agree on": two one-source fixes
// of one target are the same fix only with the same fact (they have no files, so a test of files matched them all).
const filesOf = fix => (fix.kind === 'one-source' ? fix.editFiles : fix.files) || [];
const factOf = fix => /^Make the files agree on "([^"]*)"/.exec(String(fix.text || ''))?.[1] ?? null;
const near = (a, b) => (a.kind === 'told' ? (a.rule && b.rule ? a.rule === b.rule : said(a) === said(b))
  : a.kind === 'one-source' ? factOf(a) !== null && factOf(a) === factOf(b)
  : (!filesOf(a).length && !filesOf(b).length) || filesOf(a).some(file => filesOf(b).includes(file)));
// The saved fix that shares the most files with a fresh fix wins, so a fix with one file in common does not take the
// saved fix of another fresh fix that has all its files.
const common = (a, b) => filesOf(a).filter(file => filesOf(b).includes(file)).length;
const unique = list => [...new Set(list.filter(Boolean))];
// The files of the saved report that existed when it was made.
const knownOf = saved => new Set([...(saved?.map?.files || []), ...(saved?.contextFiles || []), ...(saved?.startLoad || [])]
  .map(item => item?.path).filter(Boolean));
const savedNamed = (fix, known) => unique([...(fix.files || []),
  ...[fix.kind === 'root' ? null : fix.target, ...(fix.editFiles || [])].filter(rel => known.has(rel))]);

// dropped: the sessions of the saved report that this run could not analyse. A saved fix that rests on one of them
// (its sessionIds, or each saved fix when the saved report has no sessionIds) is not done or moved for sure: it is in
// gone with unchecked: true.
export function sinceSaved({ saved, summary, fixes, root, home, exists, dropped = [] }) {
  const full = rel => (rel.startsWith('~/') ? path.join(home, rel.slice(2)) : path.resolve(root, rel));
  const gone = list => list.filter(rel => !exists(full(rel)));
  const fresh = [...fixes.list, ...fixes.smaller];
  for (const fix of fresh) Object.assign(fix, { since: 'new', savedId: null, missing: gone(unique(fix.files || [])) });
  if (!saved?.fixes) return { savedReport: null, droppedSessions: [...dropped], savedVerdicts: true, gone: [] };
  const known = knownOf(saved);
  const missing = fix => gone(savedNamed(fix, known));
  const old = [...(saved.fixes.list || []), ...(saved.fixes.smaller || [])];
  const left = new Set(old);
  const take = (fix, item, since) => { left.delete(item); Object.assign(fix, { since, savedId: item.id }); };
  for (const fix of fresh) {
    const item = [...left].find(other => printOf(other) === printOf(fix));
    if (item) take(fix, item, 'same');
  }
  // All pairs of the second pass, the most files in common first (then list order), taken greedily: a fresh fix early
  // in the list does not take the saved fix of a later fresh fix that has more files in common with it.
  const pairs = [];
  fresh.forEach((fix, i) => { if (fix.since !== 'new') return; old.forEach((other, j) => {
    if (left.has(other) && keyOf(other) === keyOf(fix) && near(other, fix)) pairs.push({ fix, other, i, j, common: common(other, fix) });
  }); });
  pairs.sort((a, b) => b.common - a.common || a.i - b.i || a.j - b.j);
  for (const { fix, other } of pairs) if (fix.since === 'new' && left.has(other)) take(fix, other, 'changed');
  const out = new Set(dropped);
  const restsOnDropped = fix => out.size > 0 && (Array.isArray(fix.sessionIds) ? fix.sessionIds.some(id => out.has(id)) : true);
  return {
    savedReport: { at: summary?.at ?? null, fixes: saved.fixes.list?.length ?? 0, smaller: saved.fixes.smaller?.length ?? 0,
      missingFiles: [...new Set(old.flatMap(missing))].sort() },
    // savedVerdicts: a correction keeps the verdict of the saved report, so a typed rule fix with no saved twin is new for
    // a reason of the files, not a fact that the saved check dismissed (a caller of an older context-health can not say so).
    droppedSessions: [...out], savedVerdicts: true,
    gone: [...left].map(fix => ({ id: fix.id, kind: fix.kind, target: fix.target, files: fix.files, text: fix.text, missing: missing(fix),
      ...(Array.isArray(fix.sessionIds) ? { sessionIds: fix.sessionIds } : {}), unchecked: restsOnDropped(fix) }))
  };
}
