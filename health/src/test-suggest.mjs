// Suggest tests and the list of saved tests: the commands tests-suggest, tests-draft, tests-keep, test-retire and
// test-restore (dispatched by screen-tests.mjs). Each handler gets { root, outDir, toolRoot, home, values, log } and
// returns the JSON object that the command prints.
const notBuilt = () => { throw new Error('Not built yet.'); };

// Saves the files as a version when no version holds them, then returns the draft of this version and report, or runs
// the generator (1 or 2 model calls, Opus) and saves a draft.
export const testsSuggest = notBuilt;
// The newest draft: each candidate with all its fields and its state.
export const testsDraft = notBuilt;
// Saves the picked candidates (--batch, --candidate ...) as tests.
export const testsKeep = notBuilt;
// Takes a test out of the list and the runs (--id, --why). Its row and its results stay.
export const testRetire = notBuilt;
// Puts a retired test back (--id).
export const testRestore = notBuilt;
