// Index validity and snapshot checks. Reading these values makes no model call.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { allFiles, firstBuildDone, hash, load, isIndex, lineRows, type Ledger } from './ledger.js';
import { included, paths, readSetup, type Setup } from '../state/handbook.js';
import { embed, fillVectors } from './embeddings.js';
import { CODE_VERSION } from './lines.js';
import type { FactIndexMode } from '../state/settings.js';

export type IndexMetadata = { version: string; guides: Record<string, string>; vectors?: string; vectorFacts?: string };
// The version of an index names what built it: the two prompts of the Claude build, or the code rule of lines.ts. An
// index whose version is not the version of the mode of its handbook is built again as a whole: a switch of factIndex
// in either direction, a new prompt, or a new code rule. The Claude version is the same hash as before 2026-11-18, so an
// index that Claude built stays valid for a handbook with "factIndex": "claude".
const version = (mode: FactIndexMode) => mode === 'code' ? hash(`index/code\n${CODE_VERSION}`)
  : hash(['index/1', readFileSync(new URL('./build.md', import.meta.url), 'utf8'), readFileSync(new URL('./build-lines.md', import.meta.url), 'utf8')].join('\n'));
export const factIndexMode = (setup: Pick<Setup, 'factIndex'>): FactIndexMode => setup.factIndex ?? 'code';
// mode: the factIndex of the handbook. A caller passes it, else an index of a Claude handbook reads as old.
export function indexMetadata(handbook: string, files = allFiles(handbook), mode: FactIndexMode = 'code'): IndexMetadata {
  const guides: Record<string, string> = {};
  const indexes = files.filter(isIndex).map(path => ({ path, folder: dirname(path) === '.' ? '' : dirname(path), fingerprint: hash(path + '\n' + readFileSync(join(handbook, path), 'utf8')) })).sort((a,b) => b.folder.length - a.folder.length);
  for (const file of files.filter(file => !isIndex(file))) {
    const owner = indexes.find(index => !index.folder || file.startsWith(index.folder + '/'));
    if (owner) guides[file] = owner.fingerprint;
  }
  return { version: version(mode), guides };
}
export const vectorSignature = (cache: string) => {
  const file = join(cache, 'vectors.npz');
  if (!existsSync(file)) return '';
  const stat = statSync(file); return `${stat.size}:${stat.mtimeMs}`;
};
// Verify the required entries before publishing an index. The local cache reuses existing vectors.
export function prepareVectors(ledger: Ledger, cache: string): number {
  const need = vectorsNeeded(ledger, cache);
  if (!need) return 0;
  const embedded = embed(need.current, [], true, cache).embedded;
  markVectors(ledger, cache, need.facts);
  return embedded;
}
// The same in the open process of embed.py --serve, for a proposal: its selection opened that process already, so no
// second process starts and loads the model again (2026-11-15: about 4 s after the call on the server).
export async function prepareVectorsOpen(ledger: Ledger, cache: string): Promise<number> {
  const need = vectorsNeeded(ledger, cache);
  if (!need) return 0;
  const embedded = await fillVectors(need.current, cache);
  markVectors(ledger, cache, need.facts);
  return embedded;
}
function vectorsNeeded(ledger: Ledger, cache: string) {
  const current = ledger.entries.filter(entry => entry.status === 'current');
  if (!current.length) { if (ledger.preparation) ledger.preparation.vectors = ''; return undefined; }
  const signature = vectorSignature(cache);
  const facts = hash(JSON.stringify(current.map(entry => [entry.file, entry.section, entry.fact])));
  if (signature && ledger.preparation?.vectors === signature && ledger.preparation.vectorFacts === facts) return undefined;
  return { current, facts };
}
function markVectors(ledger: Ledger, cache: string, facts: string) {
  if (ledger.preparation) { ledger.preparation.vectors = vectorSignature(cache); ledger.preparation.vectorFacts = facts; }
}
export const manifest = (handbook: string, files = allFiles(handbook)): Record<string, string> => Object.fromEntries(files.map(file => [file, hash(readFileSync(join(handbook, file), 'utf8'))]));
export function assertSnapshot(setup: Setup, expected: Record<string, string>) {
  const current = manifest(setup.handbook, included(setup));
  const keys = [...new Set([...Object.keys(current), ...Object.keys(expected)])];
  const changed = keys.filter(file => current[file] !== expected[file]);
  if (changed.length) throw new Error(`The handbook changed during review: ${changed.join(', ')}. Make a new proposal before accepting.`);
}
// A cost hint only: true when the next capture updates the fact index with model calls. Preparation repeats these
// checks under the handbook lock. A handbook with code entries never needs a model call for its index.
export function needsIndexUpdate(instance: string): boolean {
  const setup = readSetup(instance), where = paths(instance);
  if (factIndexMode(setup) === 'code') return false;
  const ledger = load(where.ledger);
  if (!ledger) return true;
  const all = included(setup), files = all.filter(file => !isIndex(file));
  const metadata = indexMetadata(setup.handbook, all, 'claude');
  return ledger.preparation?.version !== metadata.version || Object.keys(ledger.files).some(file => !files.includes(file))
    || files.some(file => ledger.files[file]?.hash !== hash(readFileSync(join(setup.handbook, file), 'utf8')) || ledger.preparation?.guides[file] !== metadata.guides[file]);
}

// The first fact index is a step that the person starts: a capture
// never builds it. A content file has information when it has a line that is not blank, not a heading, not a code fence,
// and not a table separator (lineRows of ledger.ts). A handbook with no such file gets its empty index with no call.
export const hasInformation = (handbook: string, files: string[]) =>
  files.some(file => !isIndex(file) && lineRows(readFileSync(join(handbook, file), 'utf8')).some(row => row.information));
export const firstIndexMessage = (instance: string, ledger?: Ledger) => ledger
  ? `The first build of the fact index of this handbook did not finish. Open the fact index for ${instance} in the viewer and click Build. The build sends only the calls of the files that are missing. Then capture again.`
  : `This handbook has no fact index yet. Open the fact index for ${instance} in the viewer and click Build. Then capture again.`;
// The refusal of a capture before any model call, or undefined when a capture can go on. It reads files only.
export function firstIndexBlock(instance: string): string | undefined {
  const setup = readSetup(instance), ledger = load(paths(instance).ledger);
  if (firstBuildDone(ledger) || !hasInformation(setup.handbook, included(setup))) return undefined;
  return firstIndexMessage(instance, ledger);
}
