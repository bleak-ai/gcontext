# Context Health workspace

- [Score parts](../src/screen-score.mjs) explains the saved goal marks with counts and session evidence.
- [Project score](../src/project-score.mjs) reads the saved goal score from a summary or an older report.
- [Dashboard guide](../README.md#improve-a-context-map-step-by-step) explains how to refactor with a project agent, review the changes and compare versions using shared questions.
- [Saved versions](../src/ui/map-versions.mjs) stores each map, tracks an open refactor and saves reviewed files as a child of the starting version. Since store version 7 it also keeps every result (`resultLog`), each change of the expected answer of a test (`questionChanges`), and the work started from a test (`testWork`).
- [Version review](../src/ui/version-review.mjs) uses saved documents and recorded needs to score a version and propose edits.
- [Version reports](../src/ui/version-report.mjs) rebuilds the folder map and full report from a version's saved files and session evidence.
- [Benchmark questions](../src/ui/map-questions.mjs) generates questions from the selected intents and checks their expected answers against the saved guides.
- [Version workflow check](../test/e2e-version-proposals.test.mjs) starts with an older saved map and verifies that a selected fix creates an independent version.
- [External refactor check](../test/e2e-context-refactor.test.mjs) tests a server restart, checks the saved folder maps and recorded session activity, and compares benchmark results.
- [Benchmark workflow check](../test/e2e-benchmark-questions.test.mjs) exercises question generation and verifies the evidence behind a correct or incorrect answer.
- [File structure method](file-structure-method.md) tells how find mode, the evidence for the refactor prompt and the verdict find a better structure for the context files, and prove it.
- [File structure check](../test/e2e-file-structure.test.mjs) runs find mode on a project with known structure problems, and compares a good and a bad refactor.
- [Bench command](../src/bench.mjs) gives the gcontext Dashboard saved versions and questions, runs pending checks, and prepares question drafts for review ([check](../test/e2e-bench.test.mjs)).
- [Request inspector](../src/request-inspection.mjs) keeps a private project history of the exact prompts and inputs sent by new runs.
- [Benchmark questions made by AI](questions/index.md) tells what is built to make and test the questions that a context must answer, why, what the trials showed, and what is open.

- [Dashboard interface](../src/ui/page/app.js) presents projects, settings, report updates, activity, and request inspection.
- [Dashboard address](../src/ui/address.mjs) lets the standalone command and gcontext open one local dashboard for the same data folder.
- [Project findings and sessions](../src/ui/project-evidence.mjs) links saved findings to session evidence and resolves exact reads before opening show-context.
- [Findings and sessions interface](../src/ui/page/project-evidence.js) shows session evidence and copies a fix prompt with benchmark failures first.
- [Version and benchmark interface](../src/ui/page/map-versions.js) handles map selection, review of struggles, shared questions and grade evidence.
- [Workspace layout](../src/ui/page/workspace.css) sets the desktop and phone layouts for versions, questions and results.
- [Report fonts](../src/fonts.mjs) embeds the bundled Geist fonts so the report works offline.
- [Local map worker](../src/ui/map-worker.mjs) performs map reviews and version changes while the dashboard responds to activity requests.
- [Dashboard workflow check](../test/e2e-dashboard-workflow.test.mjs) drives the interface against a local server and saves the activity, verdict, and workspace navigation evidence.
- [Test dependency lock](../package-lock.json) pins the document simulator used by the dashboard workflow check.
- [Saved work](../README.md#saved-work) explains how the parsed sessions and the answer of `--estimate` are kept in the cache folder, and what makes them new again.
- [Session parser cache](../src/session-cache.mjs) saves parsed session data and checks when the underlying files change.
- [Session workers](../src/session-workers.mjs) process uncached session files in parallel.
- [Estimate cache](../src/estimate-memo.mjs) reuses the call estimate while its inputs are unchanged.
- [Estimate check](../test/e2e-estimate.test.mjs) changes sessions, settings, model answers and project files, and compares each estimate with the estimate of an empty cache.
- [Saved work check](../test/e2e-session-cache.test.mjs) covers the dashboard and the command on the same saved parses, files written again with their old mtime, removed sessions, failing workers, a cache that cannot be written, a damaged or crafted saved file, an edit of the code, subagent files and two runs at the same time.
- [Handbook sessions check](../test/e2e-gcontext-sessions.test.mjs) proves that the start page of a gcontext handbook counts only for the sessions that got the hook text, and that the proof uses the page of each commit after the registration.
- [Handbook hook](../src/gcontext.mjs) reads the start context supplied by gcontext.
- [Handbook hook check](../test/e2e-gcontext-handbook.test.mjs) uses a local fixture to verify when the handbook loads.
- [Analysis request inspection](../src/analysis-inspection.mjs) previews model requests without calling a model and shares the request setup with the analysis command.
- [Analysis request inspection check](../test/e2e-analysis-inspection.test.mjs) compares the preview and private run history with the requests received by a fake Claude.
- [Recurring intents](../src/recurring.mjs) finds what the agent had to learn again and again, in one cached call per run, with ids that stay. The [check](../test/e2e-recurring.test.mjs) covers its 12 ways to fail.
- [Project screen data](../src/screen-data.mjs) builds the data of the project screen of the viewer: intents, problems, tests with time and tokens, versions, map, score and sessions. [Versions of the screen](../src/screen-versions.mjs) makes drafts, compares versions and uses one. The [check](../test/e2e-screen.test.mjs) runs them on a small project.

## Design prototypes

- [Context exploration](context-exploration-prototype.html) shows where an agent looked and what it opened directly on a map of the project folders.
- [Intent benchmarks](prototype-a.html) lets you review struggles, apply selected fixes to a new map version, and compare versions using shared questions you write or generate from intents.
- [Version journal](prototype-b.html) pairs a score history with a shared question editor where you can review a batch before running it.
- [Side by side](prototype-c.html) compares both versions on each question and lets you generate missing questions directly from the intent cards.
- [Earlier workspace prototype](context-workspace-prototype.html) shows the first version of the workspace design.
