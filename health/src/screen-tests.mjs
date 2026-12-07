// The commands of the Tests view of the project screen: each tests-* and test-* command goes to its module.
//   test-suggest.mjs: tests-suggest, tests-draft, tests-keep, test-retire, test-restore
//   test-edit.mjs:    test-quote-check, test-expected-set, test-expected-undo, test-accept-file, test-decide, test-rewrite
//   test-fix.mjs:     test-prompt, test-fix, test-work-close
// Each command prints one JSON object, or { error } with exit code 1. Only tests-suggest, test-rewrite and test-fix call
// the model, and only with --yes.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { dataRootOf, projectKey } from './data-folder.mjs';
import { testRestore, testRetire, testsDraft, testsKeep, testsSuggest } from './test-suggest.mjs';
import { testAcceptFile, testDecide, testExpectedSet, testExpectedUndo, testQuoteCheck, testRewrite } from './test-edit.mjs';
import { setTestSource } from './ui/map-versions.mjs';
import { testFix, testPrompt, testWorkClose } from './test-fix.mjs';

const HANDLERS = {
  'tests-suggest': testsSuggest, 'tests-draft': testsDraft, 'tests-keep': testsKeep, 'test-retire': testRetire, 'test-restore': testRestore,
  'test-quote-check': testQuoteCheck, 'test-expected-set': testExpectedSet, 'test-expected-undo': testExpectedUndo,
  'test-source': ({outDir,values}) => setTestSource({dir:outDir,questionId:values.id,versionId:values.version,rev:values.rev,
    logId:values.result,file:values.file,previous:values.previous ?? null,undoOf:values.undo}),
  'test-accept-file': testAcceptFile, 'test-decide': testDecide, 'test-rewrite': testRewrite,
  'test-prompt': testPrompt, 'test-fix': testFix, 'test-work-close': testWorkClose,
};
export const TEST_COMMANDS = Object.keys(HANDLERS);
// The commands that call the model: they refuse to start without --yes.
const PAID = { 'tests-suggest': 'Suggest tests makes 1 or 2 model calls (Opus). Add --yes.',
  'test-rewrite': 'Rewrite with AI makes 1 model call (Sonnet). Add --yes.', 'test-fix': 'Propose changes runs an agent (Opus). Add --yes.' };

const print = value => process.stdout.write(JSON.stringify(value) + '\n');

export async function testsCommand(command, argv, { toolRoot, home }) {
  try {
    const handler = HANDLERS[command];
    if (!handler) throw new Error(`Unknown command ${command}.`);
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      yes: { type: 'boolean', default: false }, id: { type: 'string' }, batch: { type: 'string' }, candidate: { type: 'string', multiple: true },
      why: { type: 'string' }, version: { type: 'string' }, file: { type: 'string' }, words: { type: 'string' },
      way: { type: 'string' }, rev: { type: 'string' }, json: { type: 'string' }, change: { type: 'string' },
      result: {type:'string'}, previous:{type:'string'}, undo:{type:'string'}, pick: { type: 'string' }, sentence: { type: 'string' }, work: { type: 'string' } } });
    if (PAID[command] && !values.yes) throw new Error(PAID[command]);
    const root = path.resolve(positionals[0] ?? '.');
    const outDir = path.join(dataRootOf(toolRoot, home), projectKey(root));
    print(await handler({ root, outDir, toolRoot, home, values, log: line => console.error(line) }));
    return 0;
  } catch (error) {
    print({ error: error.message });
    console.error(error.message);
    return 1;
  }
}
