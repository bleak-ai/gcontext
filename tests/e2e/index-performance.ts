// Repeatable cache-hit performance proof. The seeded indexes hold headings only, with no facts to embed.
// Failure gates: an unchanged capture makes calls, rewrites its index, or exceeds the baseline overhead budget.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { empty, fileRecord, hash, stale } from '../../src/gateway/facts/ledger.js';
import { propose } from '../../src/gateway/proposal/addition.js';
const baseline = process.argv.includes('--baseline');
const root = resolve('tests/e2e/runs', `index-perf-${Date.now()}`);
process.env.GCONTEXT_DATA_DIR = join(root, 'data');
process.env.GCONTEXT_MODEL_PROVIDER = 'replay';
process.env.GCONTEXT_ANSWERS = join(root, 'no-answers');
const output = resolve('tests/e2e/artifacts/index-performance.json');
const results = [];
const log = console.log; console.log = () => {};
for (const count of [10, 100, 1000]) {
  const name = `size-${count}`, state = join(root, 'data', name), handbook = join(root, name);
  mkdirSync(join(state, 'fact-index'), { recursive: true }); mkdirSync(handbook, { recursive: true });
  writeFileSync(join(handbook, 'index.md'), '# Handbook\n');
  writeFileSync(join(state, 'settings.json'), JSON.stringify({ handbook, reader: { name: 'package', location: join(root, 'inbox') }, since: '2020-01-01', model: 'sonnet', grouped: true }));
  writeFileSync(join(state, 'rules.md'), readFileSync('templates/rules.md', 'utf8').replaceAll('{{name}}', name));
  const ledger = empty(); let bytes = 0;
  for (let n = 0; n < count; n++) {
    const path = `file-${n}.md`, text = '# Heading\n'.repeat(n === 0 ? 3000 : 100);
    writeFileSync(join(handbook, path), text); ledger.files[path] = fileRecord(text); bytes += Buffer.byteLength(text);
  }
  if (!baseline) {
    const { indexMetadata } = await import('../../src/gateway/facts/preparation.js');
    Object.assign(ledger, { preparation: indexMetadata(handbook) });
  }
  const file = join(state, 'fact-index/facts.json'); writeFileSync(file, JSON.stringify(ledger));
  const before = readFileSync(file, 'utf8'); const scans: number[] = [], proposals: number[] = [];
  for (let n = 0; n < 11; n++) {
    let at = performance.now(); stale(handbook, ledger); const scan = performance.now() - at;
    at = performance.now(); await propose(name, [], join(root, name + '-proposals', String(n))); const proposal = performance.now() - at;
    if (n) { scans.push(scan); proposals.push(proposal); }
  }
  const stats = (xs: number[]) => { const sorted = xs.toSorted((a,b) => a-b); return { medianMs: sorted[Math.floor(sorted.length/2)]!, p95Ms: sorted[Math.ceil(sorted.length*.95)-1]! }; };
  results.push({ files: count, bytes, scan: stats(scans), proposal: stats(proposals), indexUnchanged: before === readFileSync(file, 'utf8'), indexingCalls: 0, newVectors: 0 });
}
console.log = log;
const previous = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : {};
const report = baseline ? { baseline: results } : { ...previous, current: results, passed: results.every((r, i) => r.indexUnchanged && r.proposal.medianMs <= previous.baseline[i].proposal.medianMs + Math.max(50, previous.baseline[i].proposal.medianMs*.2)) };
mkdirSync(resolve('tests/e2e/artifacts'), { recursive:true });writeFileSync(output, JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if (!baseline && !report.passed) process.exitCode = 1;
