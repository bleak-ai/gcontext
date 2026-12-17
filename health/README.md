# context-health

Go into a project and see in a moment how its agent context is placed and how it works.

## Install

You need Node.js 22.13 or later and the [Claude Code](https://claude.com/claude-code) CLI (`claude`). The tool reads the Claude Code sessions of a project in `~/.claude/projects/`. The intent analysis uses `claude -p`, so it uses your Claude account. The library agent-trace, vendored in `vendor/agent-trace/`, starts these calls and records them.

```
npm install -g context-health
```

Then `context-health` works in any folder. The reports go to `~/.context-health/<project name>-<hash>/` (the hash comes from the path, so two projects with one name do not share a report; a folder with the old name is renamed at its next use). Set `CONTEXT_HEALTH_HOME` to use another folder.

## Run it

### Demo

Clone this repo, then run from it:

```
npm run demo
```

With counts and fixes, from the fixed answers of the fake model (no real model call):

```
CONTEXT_HEALTH_CLAUDE_BIN=test/fake-claude.mjs npm run demo -- --intents --cache /tmp/context-health-cache
```

Or by hand:

```
cd fixtures/indoeuromap
node ../../bin/context-health.mjs --claude-settings-home ../claude-settings-home
```

### In a real project

Install it one time (see "Install"). In a clone of this repo, `npm link` also works.

The loop:

1. `cd ~/some-project` and run `context-health`.
   - The terminal shows a minimum call estimate and the data Claude will receive. Type `y` to continue or press Enter for a cache-only report.
   - The first report lists the context files found and offers **Explore files**. If sessions are ready, it also offers analysis. For a moved project, add its previous folder to find the old sessions.
2. Choose **Fix in terminal** on a suggested fix, or run `context-health fix` for the full list.
   - It starts `claude` in the project with the improvement prompt. Read each edit before you accept it.
   - When the agent is done, type `/exit`. The command then writes the report again.
   - The fix session does not count as a session of the project.
3. Read **After the fix** to compare the same recorded sessions against the files before and after the edit. The report names changed routes and checks the exact wording of suggested rules.
4. Use the project again, then analyse new sessions to see whether Claude followed a link to an affected file or searched for it. The tool reuses successful checks. New or changed inputs and retries can use more calls.

The options of a run are saved in `<out>/settings.json`. For example, give `--old-path /the/old/folder` one time, and the next runs use it. An option on the command line replaces the saved value.

Each run with a new result adds one line to `<out>/history.json`.

### The dashboard

```
context-health ui
```

Choose a project to see its context score, saved versions, shared benchmarks and current map. Use `context-health ui /path/to/project` to open a project directly. The local gcontext viewer shows the same Dashboard inside its project navigation. Use its **Context map** tab for the map and **View in session** on a finding to open the matching read or message. Both commands reuse the running dashboard for the selected data folder. Opening a project for the first time saves its settings, and you can choose when to read its sessions.

Choose a **Map version** to see its context files grouped by folder. **Opened files** shows files the agent read. **Explored folders** shows folders it listed or searched directly. Use either filter or both across the version's recorded sessions, or select one session to narrow the view. Select a file to inspect its lookup path and references. **View full report** opens the score details, findings, sessions and intents for that same version. Changing versions updates both views. Saved reports use the files and session evidence captured for that version, so you can revisit them after editing the project folder or refreshing its report.

- **Add project** lets you pick a folder that has Claude Code sessions or browse local folders. The first report reads files locally.
- **Update project report** offers a local refresh of the project folder or an analysis of what agents needed and where they struggled.
- The **activity button** at the top stays visible across projects. Open it to see the task, map or question, available progress, and whether you can stop it.
- **Inspect requests** shows the prompt, exact input, and where the request runs when available. Open it beside analysis, benchmark checks, question generation, or draft edits. Review recorded runs from **Activity**, **Update project report**, or **Shared benchmarks**: a recorded run opens in the viewer of agent-trace, with the text of each call as it comes in while the run works. Opening it does not start the action.
- **Refactor context** lets you reorganize the project's guidance with your own agent and review the edited files before saving a new version.
- **Review struggles** opens the evidence for the selected version. You can request proposed edits and save the ones you choose as a new version.
- **Project settings** lets you change the model, session limit, previous folders, and which personal instructions or skills to exclude from the score. A paid analysis can still send text from these files to Claude. For projects connected to gcontext, you can turn the automatic session check on or off. The dashboard shows a check started by the hook in **Activity**.

The server listens on `127.0.0.1` only, checks the Host, and needs the token of its page for each request. `--port <n>` sets the port. `--no-open` does not open the page.

### Improve a context map, step by step

1. Open your project. The map, sessions and intents show where agents looked for information. If this is your first comparison, save the current context files as a named version.
   A saved map version with no recorded sessions shows **0/100** for context health. Running benchmark questions updates the benchmark results separately.
2. Under **Shared benchmarks**, add a question and its expected answer, choose **Generate from intents** to select the work you want to test, or choose **Generate from project**. The project generator reads the saved context files and a summary of your tasks and corrections from analyzed sessions. Select **Start** when you are ready, then review the checked quotes and save the questions you want to use. **Copy prompt** gives you the project intents and existing questions to discuss with your own agent.
3. Run the questions on the starting version. Open a verdict to see the answer and the file the agent cited.
4. Select your starting version and choose **Refactor context** beside its score. If the project folder already differs from that version, review those files before continuing. Use **Copy refactor prompt** and paste it into your agent at the project root. The agent shows its plan: the few short guides it would write, the text it would move into them and why. Ask for changes or approve the plan in that chat. After approval, the agent writes the guides, gives each one a line in the entry files without making them longer, and lists the facts that no file holds. Benchmark questions and expected answers stay in Context Health.
5. Come back to **Review file changes** when the agent finishes. You can close and reopen the dashboard in between. Open a file to see what changed in it. Once the changes are ready, give the new version a name and choose **Save new version**.
6. The shared benchmarks now show the starting version and its child side by side. Run the pending checks to compare answers, sources and times. The original keeps its saved files and results.

Questions belong to the project. Each version keeps its own results. A correct answer must contain the expected phrase and quote text the agent read in its cited file. Time includes waiting for Claude. Editing a question clears its previous results. Updating a version from changed project files clears the results for that version. The store still keeps each result in its log (`resultLog`, store version 7). The project screen changes a test only by adding: a new expected answer is a new change row (`questionChanges`), so the older results stay in the history and count again after an undo, and a removed test only gets `retired` in its metadata (also Remove on the old versions page of `context-health ui`). The first write of this code to an older store copies it to `versions.v<old version>.sqlite` in the same folder, once.

Saving versions and reviewing proposed links run locally. Generating questions sends the selected intents and excerpts of saved project guides to the configured Claude model. Running a benchmark sends the question and excerpts from the selected version to Claude Sonnet. A benchmark can use up to seven calls per question per version. Completed results stay saved until you choose to run them again or their inputs change.

### Benchmarks from another tool

`context-health bench <folder> ...` gives the saved versions and the shared questions of a project as JSON, for another tool such as the gcontext viewer. It uses the same saved data as the dashboard and never opens a page. Each call prints one JSON object. On an error it prints `{"error": "..."}` and exits with 1.

- `--state` returns `{ versions, current, working, questions }`. It is free and writes nothing. `current` is the newest saved version. `working` is the saved version with the fewest added, edited or removed context file paths compared with the project files. Ties go to the newest version. Both fields use `{ versionId, name, filesChanged, changed: { added, edited, removed } }` and are null before the first save.
- `--save-version "<name>"` saves the project context files as a child of `working` and returns `{ version }`. If the files match any saved version, the command refuses to save a duplicate.
- `--add-question --question "<q>" --expected "<e>"` adds a question.
- `--estimate --version <id>` counts the questions with no result on that version and the least model calls to run them.
- `--run --version <id> --yes` runs only those questions, with Claude Sonnet on your account. Without `--yes` it refuses. It prints `started` with the process ID and PID file, one line per question, and a final `done` line. When there is no work, it prints only `done`. One CLI run can work on a project at a time. While it runs, its process ID and the id of its recorded run (`traceRunId`, for the live viewer) are in `map-versions/bench-run.json` in the data folder of the project.
- `--run --version <id> --question-id <id> --yes` runs only that question, also when it has a result on that version. The latest attempt for the same files, expectation and method counts. The log keeps every attempt in order, including failed runs.
- `--information` selects the answer check for find tests in a run, estimate, state or request preview. One agent answers the question. One judge checks the points against saved passages. Code records the grade and the reason.
- `--run ... --points` also checks the expected points: one more call (the judge) for each answer that cites real text. An answer with no citation makes no call, and every point is "not found". The project screen sends `--information` and keeps the file check in History.
- `--generate-estimate --version <id>` checks whether the working version and its project report are ready for **Generate from project**. It returns the saved revision, report key and any completed batch for those inputs.
- `--generate --version <id> --revision <rev> --report-key <key> --yes` asks Claude Opus to read the saved guides and use the recorded session evidence to propose questions. It uses one agent pass, plus one repair pass if the set checks find problems. Each pass has a $15 configured budget and can make multiple model requests. Generation saves a draft for review. Asking for the same completed draft makes no model calls. While it runs, the id of its recorded run is in `map-versions/suggest-run.json`.
- `--generated --batch <id>` opens a saved draft for review. `--save-generated --batch <id> --version <id> --revision <rev> --candidate <id>` adds the selected questions to the shared library, skipping duplicates. Repeat `--candidate` to select more than one. Both commands are free.
- `--inspect-requests --operation <generate|benchmark|analysis|rewrite|test-fix> [--version <id>] [--run-id <id>]` previews requests and lists recorded runs. Pass a run ID to get the run as agent-trace recorded it: for each call the exact system prompt, sent input, arguments, working folder, the answer, the cost and the time. For `rewrite` (Rewrite with AI) and `test-fix` (Propose changes) it lists only the recorded runs, with no preview, because they start from the page of one test. This command makes no model requests.

The runs are saved by agent-trace in `traces/` in the project data folder, readable only by the owner (folder mode 0700, file mode 0600). They can contain project excerpts and session messages because those may be part of the actual input, and they keep the answers of the model. They do not save process environment variables. The automatic check and Retry record the finished session analysis, the rule check and the told check as one run with operation `check`, and keep its id in `map-versions/check-run.json` while it runs. Sessions that are still growing are held for a later trigger. `--inspect-requests --operation analysis` does not list that run. A rule or told check run alone (`rules`, `told`) records no call. The dashboard reads them through `/api/projects/<key>/agent-trace/`, with the same token as the other API routes. The old request history (`request-history/` in the project data folder, written before agent-trace) is not moved and not read any more. It stays on disk: remove it by hand if you do not need it.

The standalone dashboard also lets you inspect session analysis, benchmark checks, questions from selected intents, and draft edits for a finding. Open the inspector from the action to preview its requests, or from Activity to inspect what a previous run sent.

Each version's `results` has `total`, `answered`, `found`, `missed`, `waiting` and `notRun` counts. `answered` includes questions waiting for a verdict. Each question's `results` is keyed by version ID and gives `{ verdict, answer, citedFile, seconds }`. A failed attempt or a result from older files counts as `not-run` and can be retried.

`node --test test/e2e-bench.test.mjs` checks the command with a fixture in place of Claude and saves the command transcripts to `out/e2e-bench/transcript.json` and `out/e2e-bench/generation.json`.

### Verify the dashboard

Run `npm ci` and then `npm test` from the repository. The dashboard tests start local servers with temporary projects, SQLite databases and a fixture that answers in place of Claude. Run `node --test test/e2e-context-refactor.test.mjs` to repeat the external refactor, including a dashboard restart and an edit made after review. It saves the two reports and `comparison.json` with the reviewed files, version history, recorded exploration and both benchmark answers under `out/e2e-context-refactor/`. The interface check writes its results to `out/e2e-dashboard-workflow/activity-and-verdict.json`. Other checks save proposed edits to `out/e2e-version-proposals/comparison.json` and grading evidence to `out/e2e-benchmark-questions/evidence.json`.

### Options

- `[folder]`: the project to read. Default: the current folder.
- `fix [folder]`: start `claude` in the folder with the improvement prompt of the last report, then write the report again.
- `--yes`, `-y` (or `--intents`): make the model calls with no question.
- `--no-calls` runs with cached results. Combining it with `--yes` or `--intents` stops the command.
- `--verbose` shows the individual analysis stages on a cache-only run.
- `fix --finding <id>` passes one finding from the current report to Claude. The command in the report checks that the finding still matches.
- `--old-path <path>`: an earlier place of the project. Its sessions count too. It can repeat. The demo passes `--old-path /Users/example/projects/indoeuromap`.
- `--sessions <n>`: how many of the newest sessions with 2 or more user messages to analyse. Default: 20.
- `--config <file>`: a JSON file that adds context files or takes them out, for example `{ "include": ["notes/**"], "exclude": ["docs/old/**"] }`. It must be outside the project. See "What counts as a context file".
- `--ignore <user,skills|none>`: leave a part of the context out, as if the files were not there. Default: `user,skills`. `none` counts each file. `user`: each file outside the project (`~/.claude/CLAUDE.md`, `~/AGENTS.md`, the memory, the user skills, commands, agents and rules; a `CLAUDE.md` above the project in the same git repository stays). `skills`: the skills, commands and agents of the project and of the user. The model answers stay, so it costs no call. A file that only an ignored file links counts as missed, and a rule that only an ignored file holds counts as not saved. A score compares only with runs that ignore the same files.
- `--intents-model <name>`: the model for the calls. Default: `sonnet`.
- `--claude-settings-home <dir>`: the folder to read instead of `~/.claude` (your global CLAUDE.md, `settings.json`, skills, commands, agents, and in `projects/` the sessions and the auto memory of the project). You need it only for the demo and the test.
- `--out <dir>`: where to write the report, the saved options and the history. Default: `<data>/<project name>-<hash>/`. `<data>` is `out/` in a git checkout of this repo, else `~/.context-health/`. It must be outside the project.
- `--cache <dir>`: where the model answers are kept. Default: `<data>/.cache/<project name>-<hash>/`. It must be outside the project. The folder also keeps the parsed sessions (`sessions/`) and the last answer of `--estimate` (`estimate.json`). See "Saved work".
- `--estimate`: print one JSON line with the sessions that wait for an analysis and the model calls that a run with calls makes at least, for example `{"sessions": 4, "total": 10, "model": "sonnet", ...}`. It makes no call and writes no report. The dashboard of gcontext asks for it each time a project page opens.
  The line also says which sessions those are, and why the others are left out:
  - `ids`: the sessions that an analysis reads now, in the order it reads them (newest first). `sessions` is always the length of `ids`.
  - `skipped`: the sessions that an analysis leaves out, newest first, each as `{"id": "...", "reason": "..."}`. The reasons: `one-message` (fewer than 2 messages from the person), `over-limit` (older than the newest sessions of the session limit), `too-long` (the model input is over its size limit), `not-a-person` (a session of a command, such as the analysis itself: each record has entrypoint `sdk-cli`), `no-message` (no message from the person at all), `fix-session` (a session of `context-health fix`). A session whose saved answer is used again is analysed already and is in neither list.
  - `skippedTotal`: the full count of the left out sessions. `skipped` keeps at most the 30 newest, so when `skippedTotal` is bigger than the length of `skipped`, the list is cut.

  For example: `{"sessions":2,"total":3,"model":"sonnet","limit":20,"ignore":["user","skills"],"ids":["3333...","2222..."],"skipped":[{"id":"6666...","reason":"no-message"},{"id":"5555...","reason":"not-a-person"}],"skippedTotal":2}`.
- `--no-open`: do not open the page.
- `--no-save`: do not read or write the saved options and the history. The tests use it, so that two runs give the same page.
- `--read-only --out <dir>`: a fresh report from the saved model answers and the files of today. It is free and it changes nothing of your data. See "The read-only report".

### The read-only report

The saved report gets old when the files of the project change: a suggested change can name a file that is gone. `--read-only` makes a fresh report with no model call and no write outside `--out`:

`context-health <folder> --read-only --no-open --out <dir>`

- It makes no model call, so `--no-calls` is implied. It refuses `--yes`, `--intents`, `--estimate`, `fix` and `ui`.
- It needs `--out`, and `--out` must be outside the data folder and the cache folder (the check compares real paths, so a link does not pass). Only `report.json` and `report.html` stay there.
- It reads the saved options of the project (`settings.json`), the saved model answers and the saved session parses from the normal cache. It writes nothing in the data folder (no settings, history, summary or report, no renamed folder) and nothing in the cache (no session parse, no prune of old parses, no estimate). A session with no saved parse is parsed in memory. A commit that the proof needs and that the cache does not have goes into a temporary folder inside `--out`, which is removed at the end. A run that is stopped (Ctrl-C, a timeout) can leave that folder inside `--out`: remove `--out` after the run. `test/e2e-read-only.test.mjs` proves it: each file of the data folder and the cache keeps its bytes, size and times, and no file is added.
- It analyses the same sessions as the saved report: only a session with a saved answer counts for the session limit. A newer session is `not-selected`, with the reason "no saved answer". A session of the saved report that went on after it has a longer text now, so no saved answer fits it exactly: it takes its intents from the saved report, else the newest saved answer of the session (a saved chat only grows, so the message numbers hold), and the messages after the earlier text are in no intent. Its note says so.
- Each suggested change in `fixes.list` and `fixes.smaller` gets `since` (`same`, `changed` or `new`), `savedId` (its id in the saved report, or null) and `missing` (the files that the change is about and that are gone today; not its target or the files it asks to edit, because a change can ask to create them, like the new start file). The ids (`x1`, `x2`, ...) are places in the list, so they differ between reports; the match uses the fingerprint first, then the kind and the target. `readOnly.gone` lists the saved changes that are not there any more, each with its missing files (here the target and the files to edit count too, but only when the saved report knew them as existing files, and never the target of a `root` change), and `readOnly.savedReport` has the time and the number of changes of the saved report. `readOnly.droppedSessions` names the sessions of the saved report that the run could not analyse, and each item of `readOnly.gone` has `unchecked: true` when it rests on one of them (its `sessionIds`, or always when the saved report has no `sessionIds`): such a change is not done for sure. The second match takes the pairs with the most files in common first; a `one-source` change matches only a change with the same quoted fact.
- What you can trust: the changes and the map totals (`map.totals`, `totals`), because they come from the files of today. What you cannot trust: the score. The duplicate check depends on the texts of the files, so it has no saved answer after a change. A correction check whose input changed takes the verdict of the saved report for that correction (by its id, message and text), else the newest saved check of the session, and a saved place of the fact counts only when its quote is still in that file; a correction with no verdict gives no need (`needs.unchecked` counts them) and so no new typed rule. `readOnly.savedVerdicts` says so. A need of an old session for a file that is gone counts as missed. So the score is lower than a real new analysis would give.

The model calls find the intents of the sessions, check the missing-context corrections (did the agent have the fact, is the fact in a context file today, and is it a lasting rule or a request for one task), group the intents, and find the facts that are in two files with other words or values (one call per run). They cost tokens. Without a terminal (for example in a script), the command makes no call unless you give `--yes`.

Without calls, the command writes `report.json` and `report.html`, then opens the page (`open` on macOS, `xdg-open` elsewhere). The report command never writes into the project. Only a fix changes the project files: `fix` through `claude`, where you accept each edit, or Apply in the dashboard, where you pick each file.

Our code never writes into `~/.claude`. One exception comes from the `claude` binary itself: each `claude -p` call runs in a new temporary folder with no session file (`--no-session-persistence`), but the binary still updates `~/.claude.json` (and keeps a backup in `~/.claude/backups/`) and writes a lock file in `~/.claude/sessions/`. No session text goes there. The `fix` session is a normal Claude Code session in `~/.claude/projects/`.

## The page

The standalone `report.html` includes the map, score and session evidence. It opens without a network connection.

- **Score.** A confirmed result shows a score out of 100. With fewer than 20 needs (files or lasting rules required for a task), the headline shows early findings. If the historical check is inconclusive, it says “Score not proven.” Open **How this score is made** to see the provisional estimate and evidence.
- **4 questions**, each with a short answer. A click on a question opens its list, and closes the others.
  - "Can the agent find what it needs?": the needed files with no route, and the rules that you typed and that no file with a route holds.
  - "Are the needed files close to the start?": the needed files with a route of 2 or more steps, or with only a folder link. Each has the file and the line to change.
  - "Did you have to tell the agent?": the lasting rules that you typed, with "already saved in <file>" when a file with a route holds the rule now. A request for one task only is not in this list.
  - "Is the start load lean?": the tokens of the start load, the penalty, and the start items that no intent used, biggest first.
- **Suggested changes** show what to improve and why it matters. The first suggestion is visible. Open its suggested edit for the details or expand the list to choose another. Findings with session evidence let you open the corresponding sessions.
- **Prompt:** "Copy improvement prompt" copies a prompt for an agent: what was explored (with the health score line and the 5 counts), what the agent needs most, the routes to the hot files, the problems, the same fixes as on the page (10 at most), and what to do then. "Show prompt" shows it, with "What to improve" marked.
- **Folder map.** Search by path or use the keyboard to select a file or folder. Select a session to highlight recorded activity in the project folders. A match shows that the search returned a path. An open shows that the agent read the file. Select an item to see its lookup connections and file references. Zoom and full screen are available.
- **Sessions and intents.** The session list starts with the newest session. Open a session to see what you asked, the start of the agent's answers, and which files changed. If it has no analysed intents, the overview uses your messages. Select a step for what you wrote and to see similar intents. The Intents tab groups similar work across sessions. Choose a group to highlight the files it used and see the sessions where it occurred.

The groups come from one model call per run with `--intents` (prompt `src/prompts/intent-groups-v1.md`), with the same cache as the intents.

The recurring intents of the project come from one more model call per run with `--intents`, after the groups (prompt `src/prompts/recurring-intents-v1.md`). An intent here is a piece of project understanding that the agent had to learn again and again. The old per-session intent is the goal. Code makes the moments: each correction that the user had to explain (cause `missing-context`), each goal that starts with "Know", and each project file that 3 or more sessions read, also the sessions that an agent started. The model groups the moments. Code checks the answer and gives the ids (`r1`, `r2`, ...). The ids stay from run to run in `<cache>/recurring/state.json`, with a history of the intents that changed or went. A run with the same moments as the last one makes no call. The result is `recurring` in `report.json`.

A session that an agent started (`claude -p`) is still not in the list of sessions, so it does not count for the score. Its first message and the project files that it read are in `sessions.agents`.

## The health score

The method has a version: a later change of the tool that moves a real score by more than 5 points must be a new version, with a note.

- v1: each context file counts.
- v2: the same formula, without the user settings, the skills, or both (`--ignore`). Note: a project that leans on your own files gets a much lower score than with v1. The page says what it left out, and a score does not compare with a score that counts other files.
- v3 (now): the grade Searched. Note: a needed file with no route that the agent found by search has half of a point, not 0. So a project whose files the agent finds by search gets a higher score.

- Each need gets a grade on the map of today. A need is a context file that an intent read, or a lasting rule that you had to type. It counts one time for each intent.
  - Served: a link that names the file, 0 or 1 step from the start load. An `@` import is 0 steps.
  - Slow: a route of 2 or more steps, or a route through a link that names only a folder.
  - Searched: no route, and the agent found the file by a search in its session (grep, `ls`, find, glob), or through a file that it found by a search.
  - Missed: no route and no search. Also a rule that you typed and that no file with a route holds.
- Score = 100 x (Served + 0.5 x Slow + 0.5 x Searched) / all needs, minus the start load penalty, from 0 to 100.
- The start load penalty: 1 point for each full 1,000 tokens of start load text that no intent used, after the first 3,000 tokens. 15 points at most. An instruction file (`CLAUDE.md`, `AGENTS.md`, a rule) is used when 1 or more intents ran. An `@` import of another file and the memory index are used when an intent needed the file or a file that it links. A skill, command or agent description is used when a session loaded its body.
- The grade comes from the map. Only Searched also looks at the session. A link makes a Searched file Served or Slow. So a fix of the context changes the score on the same recorded sessions.

The proof, before the page shows a number: for each analysed session, the tool finds the commit of the project at the start time of the session (read-only git commands), builds the map of that commit, and gives each file need its grade on that map. Then it compares what the agent did. The proof passes when the agent got a Served file with no link (a search, a path from you, nothing that named the file) less often than a Missed file, and when you typed no more rules in the intents with Served needs than in the intents with Missed needs. Each group must have 10 or more needs. The proof grades by the map only: there is no Searched, so a search does not prove itself. The memory files and the files of `~/.claude` are not in git, so the proof uses their state of today. A session with no commit before it, or a project with no git, is left out with the reason. The files of each old commit are kept in `<cache>/history/`.

## What counts as a context file

Only these files count. A read of each other file is not a need, and `report.json` says how many reads were dropped and why (`needs.dropped`).

- `CLAUDE.md`, `AGENTS.md` and `CLAUDE.local.md` in any folder.
- The skills, commands, agents and rules of `.claude/`, and `.agents/skills/`.
- The auto memory of the project (`MEMORY.md` and its files).
- `README.md` and `CONTRIBUTING.md` at the root.
- Each file in a folder `docs/`, `doc/` or `dev/`, each `index.md`, and each `llms.txt`.
- Each Markdown file that one of these files names, and each file that such a file names (the rule repeats). In a code folder (`src`, `lib`, `libs`, `app`, `bin`, `cmd`, `pkg`, `internal`, `scripts`, `source`) only a Markdown link or an `@` import counts. In each other folder, a path in plain text counts too. A link to a folder brings no file in.
- Each file that Claude Code loads by itself (the start load, the body of a project skill), also when git ignores it.

Always out, also with a link: a file in a test or output folder (`test`, `tests`, `__tests__`, `e2e`, `fixtures`, `fixture`, `__fixtures__`, `testdata`, `__snapshots__`, `artifacts`, `node_modules`, `dist`, `build`, `out`, `coverage`, `tmp`, `temp`), and a file that git ignores (`.gitignore` and `.git/info/exclude`).

A project that keeps its documents in another folder can add them with `--config <file>`. The file is a JSON object with the keys `include` and `exclude`, each a list of globs from the project root (`*` and `?` stay in one folder, `**` crosses folders). `exclude` wins over `include`, and `include` wins over each rule above. The file must be outside the project.

A file from the first 5 points, or from `include`, is a named file. The tool tells the agent to edit only named files.

## What counts as the start load

- Your `~/.claude/CLAUDE.md`, each CLAUDE.md (also `.claude/CLAUDE.md` and `CLAUDE.local.md`) of the project folder and of the folders above it, their `@` imports, and the rules.
- AGENTS.md, as Claude Code 2.1.277 or later reads it: only when no CLAUDE.md is in the project folder or above it. Then each `AGENTS.md` of the project folder and of the folders above it loads. The setting `instructionFiles` in `settings.json` of the settings home changes this (`claude-md-and-agents-md`, `claude-md`).
- The auto memory index: the first 200 lines (or 25 KB) of `~/.claude/projects/<project folder>/memory/MEMORY.md`. The memory files that it links are 1 step away on the map.
- The descriptions of the skills, commands and agents, and the MCP servers.
- The start of a gcontext handbook, when the project has an active registration in gcontext. The tool finds the registration the way the hook does: the real path of the project folder, then up to the first folder with a `.git` entry, so a symbolic link or a subfolder of the project finds it too. The start hook of gcontext always reads `<project>/handbook/index.md` (a handbook folder named in the settings of gcontext does not count) and gives Claude Code its rules text, a blank line, and that page. The item is `handbook/index.md`, so the map starts there, and its tokens count the rules text too. The rules text comes from the gcontext package that the SessionStart hook in the settings of Claude Code runs (`src/local/start.md` in a checkout, `dist/src/local/start.md` in an installed package). With no such hook, or with `disableAllHooks` in a settings file, nothing loads and there is no item. When the page is also an instruction file (an `@` import), it loads twice, so its item also counts the text of the hook. The list of new captures that the hook adds in some sessions changes with each session, so it is not counted. See `src/gcontext.mjs`.
  - In the sessions, the text that the hook really gave is in the record (a `hook_additional_context` record of SessionStart). The first one is a start source of the session, with its real tokens: a read that a link of the page gave comes from the start. The item counts only for a session that has that record. A session from before the registration, or in a worktree where the hook did not run, did not get it.
  - In the proof (the old commits), the item is the page of that commit, and it counts only for a commit after the time of the registration (`since`).

A file in a worktree (`.claude/worktrees/<name>/` or `.worktrees/<name>/`) is the same file as in the main folder: the tool maps each session path to the main path.

## Saved work

A real project can have 1 GB of session files. Reading and parsing them took about 7 seconds for each run, also for `--estimate`. Now the tool keeps its work in the cache folder and uses it again only while nothing that it depended on changed. A stale answer is worse than a slow one, so each saved piece of work keeps what it looked at, and it is checked each time.

- `sessions/`: one file for each parsed session (`src/session-cache.mjs`). It keeps the files that the parse read (size, mtime, change time and inode, so a file that is written again with the same size and its old mtime is seen), the folders that it listed, the paths that it checked, and the project paths that it looked up in the list of project files. A new or changed session file, a new subagent file, a changed project file that the parse read, or a new project file that the session named gives a new parse of that session. A change of the code of the parse gives a new parse of each session (from `src/collect.mjs` only the token count counts). The files hold the full messages and the texts of the files that the session read, so only you can read them (mode 0600, like the session files), and the saved parse of a session file that is gone is removed at the next run. They are about as big as 3% of the session files. The command and the dashboard read the sessions with the same arguments, so they use the same saved parses.
- The first run, or the run after a change of the tool, parses the sessions with no saved parse in at most 4 worker threads, the biggest files first (`src/session-workers.mjs`). Each worker keeps one session at a time. When the cache folder cannot be written, no worker starts. A worker that cannot start or that fails says so on stderr, and the sessions are parsed in the main thread. On bjjgym (1 GB of session files) a first run took 5 seconds and 1.4 GB of memory, against 8 seconds and 0.9 GB with no worker.
- `estimate.json`: the last answer of `--estimate` (`src/estimate-memo.mjs`). While the estimate runs, the tool watches each file, folder and git command that it uses, and saves them with the answer. The next estimate checks them and gives the saved answer only when each one is the same and the settings, the environment and the code of the tool are the same. So a new or changed session, another session limit, model or ignore option, a new model answer (a new report) or a changed context file each give a new answer at once. A read that the tool cannot watch (`fs.promises`, a stream, another child process) means that nothing is saved. The file is data, never a command: the check runs git again only for 3 read-only forms (`ls-files` and two `rev-parse`), with options that are fixed in the code. A saved file with odd content counts as no saved file.

On a project with 62 sessions (bjjgym), `--estimate` took 7 to 9 seconds. Now it takes about 0.15 seconds when nothing changed, about 1.2 seconds when a setting or a context file changed, and about 3 seconds on a first run with no saved work. The answers are the same as before; `test/e2e-estimate.test.mjs` compares each answer with the answer of a run with an empty cache.

## Structure

- `bin/context-health.mjs`: the command. It runs the steps in order and writes the report.
- `src/context-files.mjs`: step 11. The rule that says which files are context files, the config file, and the reasons for the files that are out.
- `src/collect.mjs`: step 1. Reads the project and `~/.claude`, and builds the start load (with the AGENTS.md rule and the memory index), what loads behind a trigger, and the context files.
- `src/memory.mjs`: step 10. Reads the auto memory folder of the project. It only reads.
- `src/map.mjs`: step 2. How the agent reaches each file from the start load, and in how many steps. The memory files and the context files that a session read are on the map too. For a project with no start file of its own, it runs a second time with a virtual CLAUDE.md to see what that file would bring in.
- `src/sessions.mjs`: step 3. Reads the Claude Code sessions of the project (also the sessions of its worktrees): messages, reads, searches, and where the agent knew each path from. A session that an agent started is skipped, but its first message and its reads go to `sessions.agents`. `src/session-cache.mjs` keeps each parsed session, and `src/session-workers.mjs` parses the new ones in worker threads.
- `src/gcontext.mjs`: step 1. What the start hook of a gcontext handbook loads: its rules text and the start page of the handbook.
- `src/estimate-memo.mjs`: the saved answer of `--estimate`, with each file, folder and git answer that it depended on.
- `src/intents.mjs`: step 4. Cuts each session into intents and finds the corrections, with one model call per session (`--intents`) and a cache. Prompt: `src/prompts/intents-v2.md` (`intents-v1.md` is the old version, kept for the record).
- `src/needs.mjs`: step 5. The context files each intent needed, how the agent got them, and the context the user had to give. Prompt of the check: `src/prompts/needs-check-v3.md` (`needs-check-v1.md` and `needs-check-v2.md` are the old versions). The check also says where a told fact is today, and if the fact is a lasting rule or a request for one task. Only a lasting rule is a need.
- `src/score.mjs`: step 6. The scores. It only calculates. The page does not show them now, but `report.json` keeps them.
- `src/groups.mjs`: step 8. Groups similar intents of all sessions, with one model call per run (`--intents`) and a cache. Prompt: `src/prompts/intent-groups-v1.md`.
- `src/recurring.mjs`: the recurring intents of the project, with one model call per run (`--intents`), a cache and stable ids. Prompt: `src/prompts/recurring-intents-v1.md`. Check: `test/e2e-recurring.test.mjs` (the 12 ways it can fail).
- `src/screen.mjs`, `src/screen-data.mjs`, `src/screen-questions.mjs`, `src/screen-versions.mjs`: the data of the project screen of the gcontext viewer (`context-health screen <folder>`, the type is `viewer/src/screen/types.ts`) and its actions. Free commands: `screen`, `apply` (when the files differ from every saved version, it saves them first, so the version from before the fix exists), `dismiss`, `question-add`, `question-remove` (it now retires the test: the row and its results stay), `version-new` (a draft: the files now plus picked fixes, saved only as a version), `version-diff`, `version-map`, `version-use` (writes the added and edited files of a version, never deletes one). Paid: `check --yes` (the report, the rule check and the told check), `rules --yes`, `told --yes`, `questions-run --yes` (run due tests on one version: `--version <id>`, else the files now, saved first as a version when they changed; `--by-map` is the old run of the Questions view, on the files now and on the map from before the fixes; every run, also by the map, sends `--information` to the bench. Each complete generated test uses two Sonnet calls; `questions-run` itself takes no `--points`). The commands of the Tests view go through `src/screen-tests.mjs` to `src/test-suggest.mjs` (`tests-suggest`, `tests-draft`, `tests-keep`, `test-retire`, `test-restore`), `src/test-edit.mjs` (`test-quote-check`, `test-expected-set`, `test-expected-undo`, `test-accept-file`, `test-decide`, `test-rewrite`) and `src/test-fix.mjs` (`test-prompt`, `test-fix`, `test-work-close`). Only `tests-suggest` (1 or 2 calls, Opus), `test-rewrite` (1 agent run, Sonnet, read-only, on a copy of the saved files) and `test-fix` (1 agent run, Opus, in a copy of the saved files; it saves a draft version and changes no file of the project) call the model, and only with `--yes`. `test-accept-file` grades the kept findings again by code and saves them with `regradedAt`. The result of before stays in the log. The rule check prompt is `src/prompts/rule-check-v5.md`. Check: `test/e2e-screen.test.mjs`.
- `src/problem-facts.mjs`, `src/notes-at.mjs`: the facts of one session for the Problems view (the later messages of the user with their kind, typed, queued or an answer, their time and the reply of the agent before; the start load lines; the files read before each message) and the Markdown notes of the project at one minute (git, then the Write, Edit, MultiEdit, plain `cat >` heredocs and full Reads of every session of the folder, replayed in time order; other Bash writes are not replayed). No model call. Debug command: `context-health problem-facts <folder> --session=<id>`, or `--at=<time> --file=<path>` for one file at that minute.
- `src/told-check.mjs`: the told check of the Problems view. For each later message of the user: should the notes have told the agent this before? (one call per 40 messages, prompt `src/prompts/told-tells-v1.md`). Code merges the facts and finds candidate lines in the notes at that minute and in the start load; one more call says same, different or nothing for each fact (`src/prompts/told-notes-v1.md`); code rejects a cite outside the own list of the fact or a quote not on the line, and gives the kind (Ignored, Out of date, You explained, Not found). Saved in `<data>/<key>/told-check/<session>.json`, used again while the input is the same.
- `src/problems.mjs`: the problems of the Problems view and the score on top, from the saved rule checks and told checks of the newest 10 checked sessions. Pure code. A need is a rule line judged in a session or a time the user told a fact; a told problem costs a full need, a rule break 3/4; "Not a problem" takes a problem out of the loss and the count; score = round(100 - points lost). An applied fix waits (its points still count) until a later checked session meets the fixed line: a rule fix holds when the rule check judges the fixed text in the same file, also after its line moves, and a told fix holds when the session loaded or read the file and nobody had to tell it again; the problem comes back when it happens again. When the original problem leaves the newest-session window, the applied fix stays as one need with an honest note until a later session confirms it. `context-health screen` gives it as `problems` (the old list is `oldProblems` until it is removed), and `screen-summary.json` keeps it as `problemScore` with `problemMethod: problems-v1`, beside the old `score`.
- `src/problem-fix.mjs`: the fix of one problem. Free: `problem-apply --id --new=<line>` (writes the typed line, saves a version before and a version with the fix, refuses when the line of Now changed), `problem-undo --id` (only when the file still holds the line the fix wrote), `problem-propose --id --new=<line>` (a draft version, no file of the project changes). Paid: `problem-rewrite --yes --id --ask=<words>` (1 call, the model of the setting `intentsModel`, default Sonnet, prompt `src/prompts/problem-rewrite-v1.md`; code checks the answer and saves it in `problem-fixes/<key>.json`).
- `src/routes.mjs`: step 8. The route the agent took to each needed file, the problems and the heat of the map. It only calculates.
- `src/duplicates.mjs`: step 9. The facts that are in two or more context files: the exact copies on every run, and one model call per run (`--intents`) with a cache for the others. Each model quote is checked against the file. Two places disagree only when the model says so and the code finds a different number, literal or name. The files that the intents needed go into the model input first. Prompt: `src/prompts/duplicates-v2.md` (`duplicates-v1.md` is the old version).
- `src/health.mjs`: steps 9 and 11. The 5 counts (`health.counts`, in `report.json` and in the prompt; the page does not show the 5 rows now), the why and the place of the link of each lost file, and how much data there is. The health score of step 9 and its 3 parts stay in `report.json` for comparison. The page does not show them. It only calculates.
- `src/score-v1.mjs`: step 12. The health score, method v3 (`health.v1`): the grade of each need, the start load penalty, the 4 questions and their items. It only calculates.
- `src/history.mjs`: step 12. The proof of the score: the commit of each session, the map of that commit (read-only git commands, the files go to `<cache>/history/`), and the rates for each grade.
- `src/found.mjs`: step 11. How the sessions found each needed file (by links, by a search, from the user, with nothing that named it). The counts and the fixes use it. It only calculates.
- `src/fixes.mjs`: step 11. One fix for each root cause, 10 at most (`fixes`). The page and the prompt use the same list. It only calculates.
- `src/prompt.mjs`: step 8. The improvement prompt. It only calculates.
- `src/render.mjs`: the page. It calculates nothing: it embeds the data as one JSON object. `src/page/page.js` draws the map and the list and handles the clicks, `src/page/page.css` is the style, `src/page/copy-markdown.html` is the Copy markdown button. the ui v4 sketch is the approved sketch of the page.
- `src/data-folder.mjs`: the report folder of each project, and the rename of the old names.
- [src/fix-outcome.mjs](src/fix-outcome.mjs) measures file routes around an edit and checks usage in later sessions.
- `src/fix-worktree.mjs`: the fix of the dashboard: the temporary worktree, the patches in `<out>/fix.json`, Apply and Discard.
- `src/request-inspection.mjs`: the recorded runs of a project (`traceRun` and `listTraceRuns` on the agent-trace store in `<data folder>/traces`) and the helpers of the request preview. Each run has the label of its operation, for example `rewrite` is "Rewrite the expected answer" and `test-fix` is "Propose changes for a test".
- `src/ignore.mjs`: the options that ignore the user settings or the skills (`--ignore`).
- `src/ui/`: the dashboard. `server.mjs` is the API and the pages, `projects.mjs` reads the projects and the suggestions, `runs.mjs` starts the command line tool for each run, `page/` is the page. Each run also writes `<out>/summary.json` for the cards.
- `vendor/show-context/`: a copy of one file of show-context (shell command kinds).
- `fixtures/indoeuromap/`: the demo project, a smaller copy of diversity-map. `fixtures/claude-settings-home/`: a fake `~/.claude` with fixed content and fake sessions, so the demo and the test do not depend on your real settings. `fixtures/fake-claude/`: the fixed answers of the fake model. `fixtures/README.md` lists the deliberate cases.
- `test/`: one E2E file for each step (`e2e.test.mjs`, `e2e-map`, `e2e-sessions`, `e2e-intents`, `e2e-needs`, `e2e-score`, `e2e-routes`, `e2e-page`, `e2e-context-ab`, `e2e-step-10-a` to `e2e-step-10-d` for step 10, `e2e-step-11-a` to `e2e-step-11-c` for step 11, `e2e-step-12-a` to `e2e-step-12-c` for step 12, and `e2e-ui` for the dashboard). Each runs the command on a git copy of the fixture. `test/step-10-real-trial.mjs` and `test/step-11-real-trial.mjs` are not tests: each builds a before and after table from 2 report folders of a real project (`out/e2e-step-10/before-after.md`, `out/e2e-step-11/before-after.md`). `test/step-12-real-trial.mjs` builds the validation table of the score from the step 12 reports (`out/e2e-step-12/validation.md`). `test/fake-claude.mjs` is a fake `claude` binary, so no test calls a model. Run `npm test`. The artifacts are in `out/e2e-*/`.
- `archive/`: the first investigation (2026-11-18). Not used by the code.

## License

MIT. See `LICENSE`.

The project screen uses `test-source` to update or undo the source of a passing information check. Its source history keeps the original result and expected revision.
