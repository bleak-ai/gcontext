# Proof of the project screen

No model call. A small project with its own git repository, three sessions, and the fake claude binary with answers that the proof writes, all in a temporary folder.


## 1. Open the project screen

- ok: The analysis with the fake claude ran and saved its report (0 0, 5 moments in the input)
- ok: `context-health screen` gives every key of ScreenData
- ok: Its parts have their keys
- ok: The `screen` action through the real route answers the same data, with the edition and the job (200)
- ok: Review 1: a run before its first session renders a startup status
- ok: Review 9: the empty score explains the automatic check
- ok: Review 3: finished sessions waiting for a check have their own count
- ok: Review 4: Retry names the calls for both failed sessions
- ok: The Problems view draws the check status up to date
- ok: The check status up to date has no price or old check prompt
- ok: The Problems view draws the check status running
- ok: The check status running has no price or old check prompt
- ok: The Problems view draws the check status open
- ok: The check status open has no price or old check prompt
- ok: The Problems view draws the check status failed
- ok: The check status failed has no price or old check prompt
- ok: The Problems view draws the check status off
- ok: The check status off has no price or old check prompt
- ok: The Problems view draws the check status older
- ok: The check status older has no price or old check prompt
- ok: The Problems view draws the check status never
- ok: The check status never has no price or old check prompt

## 2. Open an intent

- ok: The cached recurring answer reaches the screen: status ok, one intent (ok How to run Python here)
- ok: Each moment of the person has its date and its session id (2026-11-20 000000a1, 2026-11-20 000000a1, 2026-11-22 000000a2)
- ok: The intent counts its sessions (2)
- ok: The intents view draws the name and "asked in 2 sessions"
- ok: The open intent draws the dated quotes of the person, each opening its session (20 Nov: always use uv run for Python, never pip | 20 Nov: How do I run the pipeline here? | 22 Nov: Use uv run, not python directly)

## 3. Write a fix

- ok: The broken rule is an open problem with a known diff (diff)
- ok: `screen-apply` writes the sharper rule in the file of the project, and only that line (200)
- ok: It saves a new version with the fix, and that version is in the handbook (0 to 2 versions)
- ok: The problem moves to "Fixed, waiting to see"
- ok: The Problems view draws the group "Fixed, waiting to see" with the fixed rule, and the address of the fixed problem opens it (Broke the rule "Open docs/index.md before any other file.", waiting)

## 4. Compare two versions

- ok: `screen-version-new` saves a draft and changes no file of the project (200)
- ok: `screen-version-diff` between the two saved versions gives only the changed file, with its line counts ([{"path":"CLAUDE.md","kind":"edited","add":1,"rm":1}])
- ok: A version against the files it holds has no change ([])
- ok: The Versions view lists the draft

## 5. Run one test

- ok: Two tests are added, with no result on the version in the handbook (200, 200)
- ok: The opened test draws the button "Run this test" with its calls, 1 to 7 model calls
- ok: A test id that is not valid, or not saved, runs nothing (Choose a saved test.; This test is not saved any more. Reload the page.)
- ok: Running one test with the fake model gives a result for that test only, and the other test stays without a result (done, missed and no result, 7 fake calls)
- ok: The result keeps its recorded run and call, and the route of the recorded runs answers that run with that call (87c584e8-a149-46ea-8e6e-a31092e646d6 99bf5c0d-b118-4877-9cb7-8fde3614c00e, 200, Answer the benchmark question from the entry documents)
- ok: The opened test draws one link "See the trace" to the page of agent-trace for that run and call, and no viewer inside the page (<a class="ps-text-btn tight" href="/workspace/trace/tides-5962f0/view/87c584e8-a149-46ea-8e6e-a31092e646d6?call=99bf5c0d-b118-4877-9cb7-8fde3614c00e" target="_blank" rel="noopener" data-trace-tab="">See the trace ↗</a>)
- ok: The page of that run answers through the viewer route: HTML with only the viewer of agent-trace (200 text/html; charset=utf-8)
- ok: The route of the recorded runs refuses a Host that is not this machine (403)
- ok: A test with no result, or a result saved with no recorded call, draws no link
- ok: With a result on the version, the button says "Run again"
- ok: While the test runs, the job carries the id of its recorded run, and the screen data too (running, b3b15e69-5b09-4d12-9862-3986de2adc30)
- ok: While the test runs, the Tests view draws "Watch it live" and "Open in a new tab" to the page of that run (<a class="ps-text-btn tight" href="/workspace/trace/tides-5962f0/view/b3b15e69-5b09-4d12-9862-3986de2adc30" target="_blank" rel="noopener" data-live-tab="">Open in a new tab</a>)
- ok: While the test runs, the page of that run answers 200, and the run is recorded and not ended yet (200, 200, ended no)
- ok: When the run ends, the job has no run id, the live links leave the page, and the new result keeps that same run (null, b3b15e69-5b09-4d12-9862-3986de2adc30)
- ok: Run again replaces the result of that test, and the other test still has no result (done, missed, 2026-12-11T18:23:23.079Z to 2026-12-11T18:23:41.334Z)

## 6. Test on two versions and compare

- ok: Run all on version A runs the test with no result there, so both tests have a result on A, and none on B (200, done)
- ok: Run all on version B gives a result for each test on B, and the results on A stay as they were (200, done)
- ok: Compare of A and B: the two versions of the address, no row when no result differs, and totals over the 2 tests (Version of 11 Dec, 19:23 with Draft with the uv rule: No real difference on the 2 tests run on both.)
- ok: Both differing tests show, and Better follows the rule: a pass beats a miss (B), 20 percent fewer tokens wins (A) (2 rows, B and A)
- ok: The totals count all the tests, and the verdict names the version with more passes (Draft with the uv rule is better : 2 of 2 pass instead of 1, 18 s faster, 206 more tokens.)
- ok: With as many passes, the verdict follows the cost of the tests that pass on both, not of the missed ones (Version of 11 Dec, 19:23 is better : 200 fewer tokens.)
- ok: Under 15 percent fewer tokens is no difference: that test leaves the rows (Fixture judged: complete)
- ok: Another pair in the address compares those two versions (Draft with the uv rule with Version of 11 Dec, 19:23)
- ok: Use this version refuses a list of files that the confirm did not show (The files changed since the page showed them. Look at the change again.)
- ok: Use this version writes only the files it showed, and deletes no file (200, wrote CLAUDE.md)
- ok: Version B is in the handbook now, and the problem of its fix waits in "Fixed, waiting to see" (in the handbook: Draft with the uv rule)

## 7. The words

- ok: No rendered text has an en dash or an em dash (15 pages)
- ok: The model calls of the analysis went to the fake claude, which wrote each one to its log (61 fake calls)

## The store only adds (schema 7)

- ok: bench --state reads the version 6 store
- ok: A read leaves the store at version 6, with no backup copy
- ok: The first write upgrades the store to version 7 (user_version 7)
- ok: The backup copy versions.v6.sqlite exists, at version 6, with the old results
- ok: resultLog has one row for each old result (3)
- ok: bench --state gives the same tests and results as before the upgrade ({"questions":[{"id":"01d61fa8-d64a-4506-9491-aa1185f88284","question":"How do we run the pipeline?","expected":"Run the pipeline with make run.","results":{"85595006-e38e-4c59-8e2b-5312adc764ff":{"verdict":"found","answer":"Run the pipeline with make run.","citedFile":"docs/run.md","seconds":0},"df8164bc-ba0b-465d-b4cc-5542cadeccda":{"verdict":"found","answer":"Run the pipeline with make run.","ci)
- ok: A later write does not copy the store again
- ok: The decision is saved with the number of the expected answer
- ok: A new expected answer: the test counts as not run on both versions (["not-run","not-run"])
- ok: No result row is deleted
- ok: The history keeps both old results, marked as graded on expected answer 1
- ok: One change row, from 1 to 2, with the old and the new quote, and it can be undone
- ok: A save with the number of before is refused (The expected answer changed since the page showed it. Reload the page.)
- ok: A new run replaces the row in results and adds a row to resultLog
- ok: The new run counts on Version B
- ok: Undo: the old results count again on both versions (["found","found"])
- ok: Undo: bench --state is the same as before the change
- ok: Undo adds a change row (way undo) and nothing can be undone after it
- ok: A next change gets a number above every number used before (3)
- ok: The result of expected answer 2 is not counted for expected answer 3
- ok: A retired test leaves bench --state
- ok: A retired test leaves a run (the find test still waits for expected answer 3) (before 2, after 1)
- ok: Its rows are still in the file
- ok: mapState lists it under retired
- ok: A retired test blocks a new test with the same question (This question is already in the project.)
- ok: A result of a retired test is refused (This test was removed. Put it back first.)
- ok: Restore puts it back with its result
- ok: createChildFromFiles saves a child of the parent
- ok: The links are counted again
- ok: createChildFromFiles changes no file of the project
- ok: A fix is saved as an open work row
- ok: Close: the work is discarded, its draft version is marked discarded, and both rows stay
- ok: The structure reader finds its earlier file result
- ok: Both methods keep their latest grade and call
- ok: A failed check follows the pass in history and stays visible (5 missed file-1, 6 found answer-1, 7 found file-2, 8 unchecked answer-2)

## Engine: the correction links, the point check

- ok: The session summary keeps its four fields for each correction, and the sources come in the same order (3 corrections, 000000a1 message 2 at 2026-11-20T10:00:01.000Z; 000000a3 message 2 at 2026-11-24T10:00:01.000Z; 000000a2 message 2 at 2026-11-22T10:00:01.000Z)
- ok: The tides project has a working version and a report, so the generator can run
- ok: While the generator runs, map-versions/suggest-run.json holds the id of its recorded run, and the file is gone at the end (0, 14 reads, 9ae00dff-80be-45bc-aab0-6cf5ed09c522, 1 recorded runs)
- ok: The draft has the final list: the dropped question is gone, the added one is last and marked as added by the repair run (1 available, 2 available, 3 available, 4 available)
- ok: Each candidate carries its corrections with the session and its date: both uv corrections on the uv question, the sources correction on the added question (uv 0 question 000000a1 2026-11-20T10:00:01.000Z / 2 covered 000000a2 2026-11-22T10:00:01.000Z; sources 0; added 1 000000a3 2026-11-24T10:00:01.000Z)
- ok: The draft keeps the work groups with how often they came up ([{"work":"Know how to run the pipeline","times":1},{"work":"Know which sources the pipeline uses","times":1},{"work":"Run the pipeline for Madrid","times":1}])
- ok: Three candidates are saved as tests ({"added":3,"skipped":0})
- ok: A run with --points saves one mark for each point: the found test has its one point, the system test has one point and misses the other (found [true], found [true,false])
- ok: The point check never changes the grade: the found test is still found (found, found)
- ok: A result with no citation makes no judge call, and marks every point as not found by code (not-in-context, 0 judge calls, [false])
- ok: The three tests made three find calls and two judge calls, one for each cited answer (3 find, 2 judge)
- ok: The judge reads the cited file only, not the other files the agent read
- ok: A run with no --points makes the same calls as before: one find call, no judge call, and no point marks (1 find, 0 judge, found)
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":1,"missed":0,"waiting":0,"failed":0,"stopped":false}})
- ok: The answer earns four points from the text read at lines 3, 19 and 33 ([{"point":0,"stated":true,"answerSpan":"Gather the measurements","support":[{"path":"guide.md","from":3,"to":3,"quote":"Collect the tide readings.","seen":true}]},{"point":1,"stated":true,"answerSpan":"verify the station","support":[{"path":"guide.md","from":3,"to":3,"quote":"Check the station name.","seen":true}]},{"point":2,"stated":true,"answerSpan":"in time order","support":[{"path":"guide.md","from":19,"to":19,"quote":"Sort readings by time.","seen":true}]},{"point":3,"stated":true,"answerSpan":"store them","support":[{"path":"guide.md","from":33,"to":33,"quote":"Save the ordered rows.","seen":true}]}])
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Leaving out a point the agent read gives answer-missed
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: An offset read, a failed read and a file name cannot support unseen lines
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":1,"missed":0,"waiting":0,"failed":0,"stopped":false}})
- ok: The point check accepts support across two read files
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Missing support gives missing-content even with partial coverage
- ok: One blind answer and one point check ({"done":{"versionId":"f2a73f22-16e9-455b-ba7b-3236460e0a64","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Missing support gives missing-content even with partial coverage
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":0,"missed":0,"waiting":1,"failed":0,"stopped":false}})
- ok: An empty answer still reaches the judge and can need a decision
- ok: One blind answer and one point check ({"done":{"versionId":"44310a40-7164-44b5-bb12-c9954976dd57","ran":1,"found":0,"missed":0,"waiting":1,"failed":0,"stopped":false}})
- ok: The latest invalid point check stays visible and retryable

## view-list. The list of tests

- ok: The failed check has a verdict and joins the bulk retry
- ok: The line says how many tests and how many have a result (tides Draft: Fix for test 26 Draft: Worker starts with uv run In the project: Version of 4 Dec Version of 2 Dec No score yet Intents 4 Problems 0 Tests 3 of 5 pass Versions 4 Map 9 files Sessions 7 Te)
- ok: The groups by status, in order, and only the ones with a test: decision, another file, found, not run (decide, two, found, none)
- ok: The group names show
- ok: The chips by kind and Your corrections, with their counts, and no chip for a kind with no test (All 5 | Overview 1 | How 1 | Rule 2 | Your corrections 2)
- ok: Only the cost of test 26 is orange: 16 steps, 133.6k tokens, 26 s (16 steps · 133.6k tokens · 26 s)
- ok: A row says its kind, its work and where it comes from
- ok: A test with no result says Not run
- ok: The short form of test 26 has the expected side with the owner's words (expected Implementation is done by Opus subagents. Fable is used only for planning and reviewing. Your words, 3 Dec: then implement with opus subagents, fable i)
- ok: The short form of test 26 has the actual side: nothing found, and the line that says the opposite (expected Implementation is done by Opus subagents. Fable is used only for planning and reviewing. Your words, 3 Dec: then implement with opus subagents, fable is just for planning and reviewing actual Nothing found. The agent read 7 files, searched 9 times, and answered: not in the context. handbook/index.md:16 says the opposite: Claude (Fable) writes and edits the code of faithmap directly, also )
- ok: The short form has the reason, Open the full test, Run again with its calls, and Not a good test? (bles.md Found 3 files · 2.9k tokens · 9 s Not run yet 1 No result on Version of 4 Dec. For a large coding task on faithmap, who should write the code: Codex workers or Claude? Rule · Orchestrate big multi-agent build tasks · you corrected this on 2 Dec Not run)
- ok: No text says a price, free or paid
- ok: "handbook" shows only with a handbook
- ok: No text of the list has an en dash or an em dash

## view-page: the page of one test, from the fixture

- ok: Different check methods show both cells with no winner
- ok: The page of a test draws, not the list
- ok: The head says the number and the kind (test 26 of 26 · rule )
- ok: The line of numbers has steps, session tokens, time, model, version and day
- ok: A heavy run is in orange with its factor
- ok: Each band of 26 has its two cells (answer:[{"side":"l","empty":false},{"side":"r","empty":false}] source:[{"side":"l","empty":false},{"side":"r","empty":false}] why:[{"side":"l","empty":false},{"side":"r","empty":false}])
- ok: Each band of 6 has its two cells
- ok: The bands are answer, points, source, why we ask it, in this order
- ok: 26: both points are marked not found, in red
- ok: 6: three points in the answer, one not
- ok: 26: the actual answer is nothing found, in a red cell
- ok: 26: the opposite line is on the actual side, in an orange cell
- ok: 26: the expected source is your words with the day
- ok: 26: why we ask it has your words, the day and the session
- ok: 6: the other file is in an orange cell with its line
- ok: 2: the status says This one is fine, and the cell says the line links to the file
- ok: No steps list on the page
- ok: The trace link shows only with a recorded call, and it is the one link: no viewer inside the page
- ok: Files not saved: the page shows the closest result, and Run this test saves the files first ("2cde4b4b-62ee-4859-a417-aa973a98de0d"> Run this test 1 or 2 model calls (Sonnet). Saves the files now as a new version.)
- ok: Run again with its call, and Not a good test?
- ok: History of 26: the result now, the older result with its mark, and the change
- ok: History of the old file test: both versions, Found and Missed
- ok: 20: Not run yet with Run this test in the Actual cell
- ok: 20: no other card, no history, no line of numbers
- ok: 20: the points and the source have an empty actual side
- ok: The old file test shows only the bands it has data for
- ok: The word checks read the labels of the page and no test data (Tests
See the trace ↗
Run again
1 or 2 model calls (Sonnet).
Not a good test?
Edit
expected answer changed
5 Dec · edited by hand Undo
Undo
before
now
answer
nothing found
points
0 of 2 in the answer
source
the opposite is written
why we ask it
from your words
Open the session
if the agent does not )
- ok: No price word on the page
- ok: No en dash or em dash on the page
- ok: No handbook word in a project with no handbook
- ok: With a handbook, History says in the handbook
- ok: A test that is not in the list says so

## Tests data: the list, Suggest tests, the run

- ok: Suggest tests through the real route runs the generator (1 or 2 model calls) and saves a draft with 3 open tests (done, 2 calls, {"ready":true,"reason":null,"draft":{"batchId":"004852d5-217b-478c-94d5-8ea9087f6743","at":"2026-12-11T18:23:46.771Z","open":3,"kept":0,"stale":false}})
- ok: The Tests view offers the review of the 3 suggested tests
- ok: A second click makes no model call: the draft for these files and this report waits (done, 0 calls)
- ok: tests-draft gives each candidate with its kind, work, state and corrections, each with its session and date ( 1 how available, 2 rule available, 3 overview rejected, 4 overview available; gap [{"said":"always use uv run for Python, never pip","at":"2026-11-20T10:00:01.000Z","sessionId":"000000a1-0000-0000-0000-000000000000","message":2,"outcome":"question"},{"said":"Use uv run, not python directly","at":"2026-11-22T10:00:01.000Z","sessionId":"000000a2-0000-0000-0000-000000000000","message":2,"outcome":"covered"}])
- ok: Keep refuses a navigation row sent directly to the route
- ok: Repair keeps the overview with its factual source
- ok: Keep saves the 3 tests with their kind, work and how often the work came up, and the draft counts them as kept (3, how Know how to run the pipeline 1)
- ok: The gap test keeps your correction with its session and date, and the expected answer is your words with no file ([{"said":"always use uv run for Python, never pip","at":"2026-11-20T10:00:01.000Z","sessionId":"000000a1-0000-0000-0000-000000000000","message":2},{"said":"Use uv run, not python directly","at":"2026-11-22T10:00:01.000Z","sessionId":"000000a2-0000-0000-0000-000000000000","message":2}])
- ok: Each test has its own number, in the order they were saved, after the tests saved before (6, 7, 8)
- ok: The reference of the find test has its line in the file of the version (3)
- ok: A found result: status found, its steps, reads and searches, the tokens of the whole session, the point marks and the cited line ({"verdict":"found","method":"context-health-test-answer-v2","revision":"571d7d5632db3ea9b3cd2a6b3cff8585ac5ee68a9e0479d4d321996832431d23","logId":10,"seconds":0.1,"tokens":21800,"citedFile":"docs/run.md","answer":"make run.","at":"2026-12-11T18:23:47.844Z","trace":{"runId":"8dffa535-f4c1-4511-ade8-0e1acc4e5ea7","callId":"d678bd70-c583-412c-9dba-26761b6540e8"},"status":null,"reason":"The agent answered every point. Nothing to do.","fine":false,"steps":3,"reads":2,"searches":1,"readTokens":28,"heavy":null,"model":"fixture-sonnet","citedLine":3,"points":[true],"rev":1,"grade":"pass","reasonCode":"complete","citations":[{"path":"docs/run.md","quote":"Run the pipeline with make run.","line":3}],"marks":[{"point":0,"stated":true,"answerSpan":"","support":[{"path":"docs/run.md","from":3,"to":3,"quote":"Run the pipeline with make run.","seen":true}]}],"flags":{"answerContradicts":false,"usesOldAnswer":false,"unsupportedClaim":null,"conflicts":[]},"checkedWrong":false,"reference":{"rev":1,"answer":"make run.","points":["make run"],"source":"docs/run.md","quote":"Run the pipeline with make run.","mine":false,"line":null,"accepted":[],"outdated":""},"coverage":{"complete":true,"omitted":[]},"judgeTrace":{"runId":"8dffa535-f4c1-4511-ade8-0e1acc4e5ea7","callId":"ffd1b017-6d15-4897-acd6-d18c52dc79fa"},"judgeModel":null,"sessionMs":26,"sourceTarget":"docs/run.md","duplicateFiles":["docs/run.md"],"previousSource":null,"effectiveReference":{"rev":1,"answer":"make run.","points":["make run"],"quote":"Run the pipeline with make run.","source":"docs/run.md","line":3,"mine":false,"accepted":[]},"chosenExpectation":null})
- ok: The repaired overview finds the factual line in the file (The agent answered every point. Nothing to do.)
- ok: A gap test that the agent cannot find has the verdict missed, with its reason in the words of a project with no handbook (null missed The check found no file that says this point.)
- ok: On the new version the agent cites the rule with every point: found now, verdict found (done, null found [true])
- ok: In Compare the version where the agent finds the gap test wins (row drawn)
- ok: The real screen and bench agree on answer-missed (miss, 1 passed, 2 missed, 0 waiting)
- ok: The real screen and bench agree on hard-to-find (miss, 1 passed, 2 missed, 0 waiting)
- ok: The real screen and bench agree on check-failed (unchecked, 1 passed, 1 missed, 1 waiting)
- ok: Remove takes the test out of the list, and Put back brings it back with its number and its results (200, 200)
- ok: An old store: both tests stay in the list with their results, the phrase test keeps its verdict, and the read leaves the store at version 6 (2 tests, version 6)
- ok: A test saved before 5 Dec gets its work times and corrections from the recorded run of its draft, with no model call (4 [{"said":"use make run, not the script","at":null,"sessionId":null,"message":null}])

## The expected answer: by hand, your words, Rewrite with AI, Undo, accept both files

- ok: A pass on the current pointer updates its source and keeps the original result ({"versionId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","revision":"91518d0ec9872a35512bfa8876daf8962098452906d2d0c3b3feb7ec8d053dc0","questionRevision":"e425499373c9c949e0fda5e201ca3aef066ef3a57910a3944809b07ab4cd0813","rev":1,"logId":4,"origin":"automatic","before":{"path":"docs/index.md","quote":"- [How to run](run.md)","line":null},"after":{"path":"docs/run.md","quote":"Run the pipeline with make run.","line":3},"id":"7855671f-1176-4294-80ae-17b21b40734e","questionId":"6cdf97d9-5ca6-4f13-a7b4-39047b900e3b","kind":"source","at":"2026-12-11T18:23:51.202Z","status":"saved"})
- ok: Undo, repeat and explicit source update keep the same answer, revision and log id ([200,200,400,200])
- ok: The part has its test: a find test that expects a line of docs/run.md, and another file with a real sentence (883d8ec5, ecf3ad02, "Run the pipeline with make run.", CLAUDE.md: "Run every Python command with uv run, never pip.")
- ok: A first run finds the expected line (found)
- ok: `screen-test-quote-check` finds the exact words and their line, and says no for words or a file that is not there (line 3 of 3; false; This file is not in the saved version.)
- ok: Words that start with "- " (a list line) are checked as words, not read as an option (CLAUDE.md: 200 {"versionId":"883d8ec5-2f51-4ca3-9521-1bb0d1a6d352","file":"CLAUDE.md","found":true,"line":3,"match":"exact"})
- ok: Save with the version of the page checks the quote in that version: an unknown version is refused, and the test does not change (400 Choose a saved version.)
- ok: A body that fails its check gives one plain sentence, not the list of issues ("Choose a saved test.")
- ok: Nine points are refused by the route with the limit of the store, 8, and the test does not change (400 Keep 8 points or fewer.)
- ok: A quote that is not in the file is refused, and the test does not change (These exact words are not in the file. The expected answer did not change.)
- ok: By hand with a file saves: the new number is 2, the old result goes to the history, and the test is not run on the new answer (200  rev 2; result now none; history found rev 1 old)
- ok: History stops counting the result of the old expected answer, as Tests says not run (before {"passed":2,"run":2,"waiting":0,"lookups":1,"seconds":0}, after {"passed":1,"run":1,"waiting":0,"lookups":1,"seconds":0})
- ok: A change from an old page (its number is behind) is refused, and the test keeps its answer (The expected answer changed since the page showed it. Reload the page.)
- ok: Undo puts the expected answer of before back, and the old result counts again (200 ; result found)
- ok: After Undo, History counts the old result again ({"passed":2,"run":2,"waiting":0,"lookups":1,"seconds":0})
- ok: "My words" makes a gap test: the quote is the owner's words, with no file, and the change is in the history with Undo (200 ; inContext false, source null; by-hand, undo, by-hand)
- ok: Undo of the gap test brings the file test and its result back (found)
- ok: Accept both files turns "found in another file" into found, with no model call (found-elsewhere then found; [{"versionId":"883d8ec5-2f51-4ca3-9521-1bb0d1a6d352","before":"found-elsewhere","after":"found"}]; 0 calls)
- ok: The result of before stays in the history, and the regraded one keeps the finding and the steps of the run (found old, found-elsewhere old, found current)
- ok: The same file cannot be accepted twice (This file is already a right place for this test.)
- ok: The decision is saved with the number of the expected answer, and a pick that is not known is refused ({"pick":"both","at":"2026-12-11T18:23:52.386Z","rev":4})
- ok: Rewrite with AI asks for a confirm first, and makes no call without it (Confirm before it makes a model call.)
- ok: A proposal with a quote that no file holds is saved as failed, with the reason, and the test does not change (done ; failed: These exact words are not in the file. (docs/run.md))
- ok: Rewrite with the fake makes one call, with the question, the kind, the expected answer of now and the sentence (done ; 1 calls)
- ok: The proposal is saved as ready, with the quote checked by code and its line, its recorded call, and the older proposal closed (ready line 3; trace 6817842c; older discarded)
- ok: The page gets the proposal with only its typed fields: no spending of the run (id,at,status,versionId,sentence,proposal,quoteCheck,reason,trace; row versionId,sentence,proposal,quoteCheck,reason,trace,model,run,id,questionId,kind,at,status)
- ok: The recorded run of Rewrite with AI has its label for the request inspection (Rewrite the expected answer)
- ok: Nothing changes on the test before Save (rev 4, answer With make run.)
- ok: A rewrite that fails after a ready one keeps the ready proposal, keeps the failed run closed with its reason, and says it failed (failed The new rewrite failed: These exact words are not in the file. (docs/run.md) The proposal of before stays.; discarded, ready, discarded)
- ok: Save as the expected answer writes the proposal, keeps the sentence and the call in the change, and marks the proposal as saved (200 ; ai; saved)

## The fix from a test: Copy a prompt and Propose changes

- ok: Copy a prompt answers with the text ({"prompt":"A test of the context of the project in /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-project-screen-63P4cn/v6-5/tides shows a problem. Fix the context files of the project: the files that an agent reads at the start (CLAUDE.md), and the files they link to. Do not chan)
- ok: The prompt names the question and the expected answer (the owner's words with their day)
- ok: The prompt says what the agent cited, in order, and its result
- ok: The prompt names the decision and the likely cause
- ok: The prompt names the other test that quotes the same file, with its words
- ok: The prompt names the folder of the project and ends with Run this test again
- ok: The prompt has no price, no dash, and says project (no handbook here)
- ok: Copy a prompt makes no model call
- ok: The prompt keeps the exact words of a quote, with their long dash ("Start it with uv run tides – never with make run.")
- ok: Propose changes without confirmed is refused ({"error":"Confirm before the agent runs."})
- ok: Propose changes runs as a job and ends ({"kind":"test-fix","id":"758b7533-c38c-4052-a2e1-95de44a4b932","state":"done","at":"2026-12-11T18:23:53.102Z","error":null,"traceRunId":null})
- ok: One agent run, with Opus, the edit tools, acceptEdits, and --restricted (opus Read,Grep,Glob,Edit,Write acceptEdits)
- ok: The agent ran in a temporary copy, not in the project, and the copy is gone (/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/context-health-test-fix-MNWyDt/files)
- ok: The agent got the brief: question, expected, actual, decision, cause, other tests, entry files ({"task":"context-health-test-fix-v1","question":"How do I start the tides pipeline?","kind":"rule","work":"Run the pipeline","need":"The agent starts the pipeline with make and skips uv.","expected":{"answer":"With uv run tides, never with make run.","points":["uv run tides"],"source":null,"ownerWords":"Start the pipeline with uv run tides, never with make run.","said":"20 Nov","accepted":[]},"act)
- ok: No file of the project changed (the snapshot before and after is the same)
- ok: A ready proposal is saved on the test ({"parentId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","draftId":"85838844-0bbf-44ea-9432-4ae58716cf1e","draftName":"Fix for test 3","files":[{"path":"docs/run.md","status":"edited","patch":"diff --git a/docs/run.md b/docs/run.md\nindex 33b06de..ec202d5 100644\n--- a/docs/run.md\n+++ b/docs/run.md\n@@ -1,3 +1,3 @@\n # Run\n \n-Run the pipeline with make run. Python runs with uv run.\n+Start the pipeli)
- ok: The recorded run of Propose changes has its label for the request inspection (Propose changes for a test)
- ok: It holds only the edit of the fake, with its patch and its line counts (diff --git a/docs/run.md b/docs/run.md
index 33b06de..ec202d5 100644
--- a/docs/run.md
+++ b/docs/run.md
@@ -1,3 +1,3 @@
 # Run
 
-Run the pipeline with make run. Python runs with uv run.
+Start the pipeline with uv run tides, never with make run. Python runs with uv run.
)
- ok: The other test whose words left every file is named (test 1) ([{"testId":"01d61fa8-d64a-4506-9491-aa1185f88284","n":1,"file":"docs/run.md"}])
- ok: The draft is a child of the version of the result, named after the test, with fixes test:<id> ({"id":"85838844-0bbf-44ea-9432-4ae58716cf1e","name":"Fix for test 3","createdAt":"2026-12-11T18:23:53.194Z","updatedAt":"2026-12-11T18:23:53.194Z","fileCount":3,"revision":"902ca61b0665c377e316c937e2f097e01728a47152f48ec64fa8500db307eb60","reportKey":"968bfa36d73ee719b062a5f8485c0214d52c7b4425e7ada4)
- ok: The draft differs from its parent only by that file
- ok: The versions list gives the test of the draft
- ok: The run file of the live link is gone after the run
- ok: A run of the test on the draft gives a result there (done  found)
- ok: The result on the parent stays
- ok: A second Propose changes while a proposal is open is refused, with no call (A proposal for this test is open. Use it or discard it first.)
- ok: Discard: the proposal is discarded, the version row stays and is marked discarded
- ok: Discard: the draft leaves the versions list
- ok: Discard: the draft leaves the History too (2 versions)
- ok: Use this version refuses a discarded draft, and writes nothing ({"error":"This draft was discarded. Choose a version of the list."})
- ok: An agent that changes nothing gives empty, and no draft ({"parentId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","draftId":null,"draftName":null,"files":[],"quotesGone":[],"decision":"owner","reason":"The agent proposed no change.","summary":"No change is needed.","trace":{"runId":"8b67674a-9fec-470e-8b0d-aaa90251657e","callId":"c6028368-7852-49c9-b767-3c0867c)
- ok: The project still has not changed
- ok: Propose changes on a version that is not saved fails, and the empty proposal stays open (failed This version is not saved any more. Reload the page.; empty)
- ok: A new run closes the empty proposal and saves a new draft with a free name
- ok: Use this version with another list of files is refused, and writes nothing ({"error":"The files changed since the page showed them. Look at the change again."})
- ok: Use this version writes only the shown files ({"written":["docs/run.md"],"stays":[],"savedAs":null} written ["docs/run.md"])
- ok: The used proposal is no longer open
- ok: A change that the store cannot save gives a failed proposal with its reason and its recorded call, and no draft (done ; failed: The changes of the agent could not be saved: Enter a file path relative to the project root.)
- ok: The copied fix brief contains the answer, reason and point evidence (missing-content)
- ok: The fix uses the same evidence and saves only the draft (missing-content)
- ok: The copied fix brief contains the answer, reason and point evidence (hard-to-find)
- ok: The fix uses the same evidence and saves only the draft (hard-to-find)
- ok: The copied fix brief contains the answer, reason and point evidence (duplicate)
- ok: The fix uses the same evidence and saves only the draft (duplicate)
- ok: A conflict needs its own decision before a fix
- ok: The owner chooses on this result
- ok: The copied fix brief contains the answer, reason and point evidence (conflict)
- ok: The fix uses the same evidence and saves only the draft (conflict)

## view-expected: the editor of the expected answer, from the fixture

- ok: An information answer keeps its paraphrase separate from the verified quote
- ok: The Edit button is in the head cell of Expected, the menu closed
- ok: 6: Use this as the expected answer is in the Actual source cell
- ok: 26 (not in the context): no Use this as the expected answer
- ok: The menu of 6 has Edit by hand, Use the agent's answer, Rewrite with AI (hand,agent,ai)
- ok: Each entry says what it does, Rewrite with AI says 1 model call (Sonnet)
- ok: The menu of 26 (a conflict, no citation) offers the line of the file instead of the agent's answer
- ok: The head says you are editing it, with no Edit button
- ok: The read-only bands answer, points and source leave while editing
- ok: The fields hold the expected answer now: the answer, 4 points, the file and the exact words
- ok: The Actual cells stay beside the fields: the agent's answer and its file
- ok: Save is off while the words are not checked in the file
- ok: 26 (your words): My words is picked, the gap note shows, Save is on
- ok: 26: the line of the file fills the editor, on that file, and is its one point, so Save waits only for the quote check (<input class="ps-xe-field" aria-label="Point 1" autoComplete="off" data-edit-point="0" value="Claude (Fable) writes and edits the code of faithmap directly, also for big tasks."/>)
- ok: The agent's answer: before and after in two cells
- ok: After holds the agent's answer, its file and line, and the 3 marked points
- ok: Save as the expected answer, Edit it by hand and Cancel
- ok: With no marked point, the page says so and offers Edit by hand or Rewrite with AI
- ok: 26: the band expected answer changed with the day, the way and Undo
- ok: 26: before in a muted cell and now beside it
- ok: After a change with no run, the Actual cell says Not run on this expected answer yet with Run this test (> expected Implementation is done by Opus subagents. Fable is used only for planning and reviewing. actual Not run on this expected answer yet. Run this test 1 or 2 model calls (Sonnet). <div class="ps-band")
- ok: A change that cannot be undone draws no band
- ok: 6: the AI proposal of the fixture row, before and after, with the quote line
- ok: 6: the rewrite says 1 model call (Sonnet), with Save as the expected answer
- ok: 26: Rewrite with AI asks for one sentence, Rewrite is off while it is empty
- ok: While the rewrite runs: the waiting line and Watch it live
- ok: A failed rewrite says why and saves nothing
- ok: The page uses the status word of the kit
- ok: No price word, no free or paid
- ok: No en dash or em dash
- ok: No handbook word in a project with no handbook

## view-fix: the action card of the page of one test, from the fixture

- ok: Passed, complete: no primary action (no primary action)
- ok: Passed, complete: no primary action (no primary action)
- ok: Passed, source-updated: no primary action (no primary action)
- ok: Passed, source-updated: no primary action (no primary action)
- ok: Passed, update-source: Update the test (Update the test)
- ok: Passed, update-source: Update the test (Update the test)
- ok: Passed, duplicate: Clean the duplicate (Clean the duplicate)
- ok: Passed, duplicate: Clean the duplicate (Clean the duplicate)
- ok: Missed, missing-content: Propose changes (Propose changes)
- ok: Missed, missing-content: Propose changes (Propose changes)
- ok: Missed, hard-to-find: Propose changes (Propose changes)
- ok: Missed, hard-to-find: Propose changes (Propose changes)
- ok: Missed, answer-missed: Edit the expected answer (Edit the expected answer)
- ok: Missed, answer-missed: Edit the expected answer (Edit the expected answer)
- ok: Missed, answer-missed: Run again (Run again)
- ok: Missed, answer-missed: Run again (Run again)
- ok: Needs your decision, conflict: Choose what is true (Choose what is true)
- ok: Needs your decision, conflict: Choose what is true (Choose what is true)
- ok: Could not check, check-failed: Run again (Run again)
- ok: Could not check, check-failed: Run again (Run again)
- ok: Could not check, incomplete-test: Edit the expected answer (Edit the expected answer)
- ok: Could not check, incomplete-test: Edit the expected answer (Edit the expected answer)
- ok: 26: the card asks Which one is true now? with two cells
- ok: 26: What you said has the words and the day, the other cell the file line (data-action-card="2cde4b4b-62ee-4859-a417-aa973a98de0d" data-case="conflict"> Which one is true now? What you said In a session, 3 Dec then implement with opus subagents, fable is just for planning and reviewing Then the project must change. What the project says handbook/index.md:16 Claude (Fable) writes and edits the code of faithmap directly, also for big tasks. Then this test must expect the p)
- ok: 26: the saved pick is What you said (["owner"])
- ok: 26: the line names test 20 and links to its page
- ok: 26: the band fix the context, with Copy a prompt and Propose changes
- ok: 26: Propose changes is off while the draft is open
- ok: 26: the proposed changes show the diff of the fix row with its file and line
- ok: 26: the note about test 20, whose quote changed
- ok: 26: Saved as the draft, and the project did not change (Saved as the draft Fix for test 26 . Your project did not change. th)
- ok: 26: before and after has the parent and the draft, with the result now and Not run on the draft yet
- ok: 26: Run this test on the draft (1 or 2 model calls), Discard the draft, Compare and Use this version
- ok: 26 on the draft: the band says found on the draft, the after side is green
- ok: 26 on the draft: Run the other 4 tests on the draft (the ones with no result there), no Run this test (Run the other 4 tests on the draft 4 to 8 model calls (Sonnet). Discard t)
- ok: 26 on the draft with more steps: the band says it in the warn color (ps-band-note">1 file)
- ok: 26 before a pick: two cells, none picked, no fix band
- ok: 26 after an empty proposal: the card says so, and Propose changes is on (<button type="button" class="ps-btn" data-propose="")
- ok: A second click on Propose changes opens the confirm after a finished job, and not while one runs
- ok: 26, the file is true: Use the line as the expected answer and Remove this test, no fix band
- ok: 26, the file is true, with a draft still open: no fix band and no draft
- ok: 6: the card asks Is it fine that this is in two files? with two cells
- ok: 6: no fix band before a pick
- ok: 6, both files are fine: Accept both files, no model call, no fix band
- ok: 6, a duplicate: the fix band shows
- ok: 2: the card asks Which file should this test expect? with two cells
- ok: 2: no fix band, also after a pick
- ok: A missed test with no conflict: no question to pick, Fix the context with its two ways
- ok: A found test and a test with no result have no action card
- ok: No price and no about N model calls
- ok: No en dash or em dash in the card
- ok: No handbook word in a project with no handbook
- ok: With a handbook the card says What the handbook says

## The whole flow: Suggest tests to found, on the real data

- ok: Suggest tests runs the generator and leaves a draft of 3 tests to review (1 done {"batchId":"74b9bdfa-937c-45fe-af9b-7848ca1a716d","at":"2026-12-11T18:23:56.228Z","open":3,"kept":0,"stale":false})
- ok: The Tests view offers the review
- ok: Keep saves the 3 tests; the gap test has the owner's words, the line that says the opposite, and the session of the correction (3 {"file":"docs/run.md","line":8,"text":"Any source can feed the pipeline.","readAtStep":null,"otherTest":null})
- ok: The list shows the new tests as Not run yet
- ok: The earlier file check shows its passage and offers an information check
- ok: Passed from the information read; the pointer changes and both checks stay in History (pass, point 1 at docs/run.md:3, source event automatic, action Undo source update)
- ok: Undo restores the pointer and the sole recommended action is Update the test (1 earlier file call, 2 information calls, 0 calls for Undo)
- ok: The 3 runs: found and found with their points marked, the gap test needs a decision with its point missing (null [true], null [true], null [false])
- ok: The point check made one judge call for each answer, including the gap test (3 judge calls)
- ok: The page asks Which one is true now?, with your words and the line of the project, and no fix band before a pick (data-action-card="2b55ae0b-ec4d-4ab5-9a3d-39c91c4efc63" data-case="conflict"> Two answers disagree. Which one is true now? What you said: sources are only public records docs/run.md:8: Any source can feed the pipeline. Choose what is true Review the evidence <section class="ps-rc ps-tp-history")
- ok: What you said is saved, and the band Fix the context offers Copy a prompt and Propose changes (1 agent run, Opus)
- ok: Propose changes saves a draft, child of the version of the result, and the project does not change (done ready  Fix for test 12)
- ok: The page shows the diff of the draft, Saved as the draft, and Run this test on the draft
- ok: On the draft the agent finds the rule with its point: found now, and the result on the parent stays (done null)
- ok: Before and after says found on the draft, with Compare and Use this version
- ok: Compare shows the decision and the pass without picking a winner (row drawn)
- ok: Use this version writes only docs/run.md, with the line of the draft (200, wrote docs/run.md)
- ok: The draft is in the project now, and the page offers Use this as the expected answer (5ac62863-ed3f-4d38-86e2-69dda2a9ca92 5ac62863-ed3f-4d38-86e2-69dda2a9ca92)
- ok: The page offers the agent's answer with its file and its marked point ({"kind":"propose","way":"agent-answer","label":"take the agent's answer as the expected answer","note":null,"after":{"answer":"The guide says: Sources are only public records.","points":["public recor)
- ok: The agent's answer is the expected answer now: a file and a line, and the page says it is not run on it yet (200 {"rev":2,"answer":"The guide says: Sources are only public records.","points":["public records"],"quote":"Sources are only public records.","source":"docs/run.md","line":8,"mine":false,"accepted":[]})
- ok: Run again: found, every point marked, one find call and one judge call (done null 2 calls)
- ok: The page says Found, with the answer in docs/run.md, and no question to decide
- ok: The owner flow runs only the named calls and keeps the saved parent files (14 calls: context-health-map-find-v1, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-fix-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2. Parent snapshot unchanged.)
- ok: No drawn view of the flow says handbook: the project has none
- ok: No price word in a drawn view of the flow
- ok: No dash in a drawn view of the flow (12 views)

## Problems: the facts of a session and the notes at that minute

- ok: Session B gives its 10 messages of the user in order, with the opening first (1 typed, 2 typed, 3 answer, 4 queued, 5 typed, 6 typed, 7 typed, 8 typed, 9 typed, 10 typed)
- ok: Each message has its kind: an answer to a question, a queued message, the others typed (1 typed, 2 typed, 3 answer, 4 queued, 5 typed, 6 typed, 7 typed, 8 typed, 9 typed, 10 typed)
- ok: Each message has its time, and the last reply of the agent before it (1: none | 2: I will run python pipeline.py madrid. | 3: I will run python pipeline.py madrid. | 4: Running it now. | 5: Running it now. | 6: Running it now. | 7: Running it now. | 8: Running it now. | 9: Running it now. | 10: Running it now.)
- ok: A file read before a message counts as seen, and not before the read (CLAUDE.md: start load, docs/run.md: read before)
- ok: The start load lines carry their source and their line number, and only the loaded file (["CLAUDE.md:1","CLAUDE.md:3","CLAUDE.md:4"])
- ok: The line of session A is not in the notes at 10:04, and is at 10:06 on line 4 (4 lines at 10:04, line 4 at 10:06: Run one city with make run-city CITY=<name>.)
- ok: The replay changes no other file
- ok: A session id by its first 8 letters works, and a tool result is no message of the user (1)
- ok: No model call (0 calls)

The facts of session B:

| Message | Kind | Time | The agent before | Seen before |
| --- | --- | --- | --- | --- |
| 1: Run the pipeline for Madrid. | typed | 10:10:01 | none | CLAUDE.md (start load) |
| 2: No, run one city with make run-city, it is in the docs. | typed | 10:12:00 | I will run python pipeline.py madrid. | CLAUDE.md (start load), docs/run.md (read before) |
| 3: Which output folder? out/ as always | answer | 10:12:40 | I will run python pipeline.py madrid. | CLAUDE.md (start load), docs/run.md (read before) |
| 4: Python always runs with uv run here. | queued | 10:14:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 5: The tests run with uv run pytest now, not npm test. | typed | 10:15:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 6: We never commit the data folder. | typed | 10:16:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 7: Sources must be public records only. | typed | 10:17:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 8: Thanks, that works. | typed | 10:18:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 9: City names come from the cities list. | typed | 10:19:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |
| 10: Each city has its own make target. | typed | 10:20:00 | Running it now. | CLAUDE.md (start load), docs/run.md (read before) |

## Problems: the told check

- ok: The first run checks B, C and D (A has one message), and saves B as ok with 7 facts ({"sessions":3,"checked":2,"waiting":0,"tokens":0})
- ok: nothing gives You explained, different gives Out of date ({"f1":"ignored","f2":"ignored","f3":"out-of-date","f4":"you-explained","f5":"not-found","f6":"you-explained","f7":"you-explained"})
- ok: same on a start load line gives Ignored (seen at the start), same on a file read before gives Ignored (read before) (f1 docs/run.md:4 read before, f2 CLAUDE.md:3 start load)
- ok: same on a line the agent never saw gives Not found
- ok: A cite of the line of another fact is rejected, and the need is You explained (the cite is not in the list of f6)
- ok: A quote that is not on the line at that minute is rejected, and the need is You explained (the quote is not on the cited line)
- ok: B made one tells call and one notes call; C, where every answer is no, made no notes call (B 2, C 1)
- ok: The tells input names the task and the session, keeps the opening apart, and gives each message its kind
- ok: The notes input labels each candidate line with its fact id, the line of session A included
- ok: The tells prompt asks if the notes should have told it BEFORE the user said it, and says no when unsure
- ok: A failed call saves ok: false for D (2 calls, ok false)
- ok: The next run tries D again, and makes no call for B and C (2 calls)
- ok: A run with no new session makes no call (0 calls)
- ok: `screen` makes no call (0 calls)
- ok: Check again runs the told check on the new session only (1 calls, {"sessions":4,"checked":4})
- ok: Check again records one run (operation check) with the session analysis, the rule check and the told check of the new session in it, and the run has ended (done , check, calls: Session analysis: ffffffff-0000-0000-0000-000000000000; Rule check ffffffff; Told check ffffffff; Told check notes ffffffff)
- ok: While it runs, map-versions/check-run.json holds the id of that run, and the file is gone at the end (cd217e96-9d71-4cf6-863e-ae7e28c6d1c3, gone true)
- ok: While it runs, the job view carries that run id, and after the job it is null (cd217e96-9d71-4cf6-863e-ae7e28c6d1c3, after null)
- ok: While it runs, the check status draws one link "Watch it live" that opens the page of that run in a new tab, and no viewer inside the page (<a class="ps-text-btn tight" href="/workspace/trace/tides-37896b/view/cd217e96-9d71-4cf6-863e-ae7e28c6d1c3" target="_blank" rel="noopener" data-check-trace="cd217e96-9d71-4cf6-863e-ae7e28c6d1c3">Watch it live</a>)
- ok: The told problem of F carries the run and the call of "Told check ffffffff", the rule problem the call of "Rule check ffffffff" for F (told:ffffffff:f1 [{"runId":"cd217e96-9d71-4cf6-863e-ae7e28c6d1c3","callId":"d1f8e6c0-b1a3-4958-a26f-513115615fe1"}]; rule:CLAUDE.md:3 [{"runId":"cd217e96-9d71-4cf6-863e-ae7e28c6d1c3","callId":"956474f6-d518-46ee-a470-328af5f92a4d"}])
- ok: The opened told row draws "See the trace" in Where it happened, to that run and call, in a new tab, and no viewer inside the page (<a class="pb-lnk" href="/workspace/trace/tides-37896b/view/cd217e96-9d71-4cf6-863e-ae7e28c6d1c3?call=d1f8e6c0-b1a3-4958-a26f-513115615fe1" target="_blank" rel="noopener" data-problem-trace="d1f8e6c0-b1a3-4958-a26f-513115615fe1">See the trace ↗</a>)
- ok: A problem of B, whose told check ran alone and left no recorded call, has no trace and draws no link (told:bbbbbbbb:f1 [null])

Told check calls per run:

| Run | Told check calls |
| --- | --- |
| told --yes, the first run | 5 |
| told --yes again, D answers now | 2 |
| told --yes with no new session | 0 |
| screen | 0 |
| check --yes (Check again) with the new session E | 1 |

The saved answers of the fixture sessions:

| Session | ok | Later messages | Fact | Kind | Line | Seen | Flags |
| --- | --- | --- | --- | --- | --- | --- | --- |
| bbbbbbbb | true | 9 | f1: One city runs with make run-city. | ignored | docs/run.md:4 | read before |  |
| bbbbbbbb | true | 9 | f2: Python runs with uv run. | ignored | CLAUDE.md:3 | start load |  |
| bbbbbbbb | true | 9 | f3: The tests run with uv run pytest. | out-of-date | docs/testing.md:3 |  |  |
| bbbbbbbb | true | 9 | f4: The data folder is never committed. | you-explained |  |  |  |
| bbbbbbbb | true | 9 | f5: The pipeline uses public records as sources only. | not-found | docs/sources.md:3 |  |  |
| bbbbbbbb | true | 9 | f6: City names come from a list of cities. | you-explained |  |  | the cite is not in the list of f6 |
| bbbbbbbb | true | 9 | f7: Each city has its own make target. | you-explained |  |  | the quote is not on the cited line |
| cccccccc | true | 1 | none | | | | |
| dddddddd | true | 1 | f1: Deploys happen on Fridays only. | you-explained |  |  |  |
| eeeeeeee | true | 1 | none | | | | |

## Problems: the list and the score

- ok: The told check of the fixture ran, and `screen` gives the new problems beside the old fields
- ok: The rule broken in 3 sessions is one Ignored row with 3 occurrences, and the obeyed rule is no row (Ran python instead of uv run, 4 times, 3 occurrences)
- ok: A rule break costs 3/4 of a need (it did the wrong thing), a told problem the full need (you stepped in) (rule 17.3, told 7.7)
- ok: The score equals the hand count: 13 needs in 6 sessions, 29 of 100 (29, 13 needs, 6 sessions, lost {"steppedIn":53.8,"wrong":17.3,"long":0})
- ok: The counts per kind: 3 Ignored, 1 Out of date, 3 You explained, 1 Not found ({"ignored":3,"out-of-date":1,"you-explained":3,"not-found":1})
- ok: Out of date replaces its line; You explained goes to the file whose lines matched best, else to the start file ({"file":"docs/testing.md","line":3,"now":"Run the tests with npm test.","new":"The tests run with uv run pytest.","how":"replace"} {"file":"CLAUDE.md","line":null,"now":null,"new":"- The data folder is never committed.","how":"append"} {"file":"docs/run.md","line":null,"now":null,"new":"- Each city has its own make target.","how":"append"})
- ok: Where it is written, and where it happened, with the words of the user
- ok: Only a problem that code corrected has the tag "not-sure"
- ok: screen-summary.json has the new score with its method, and the old score field keeps the old score ({"at":"2026-12-11T18:24:03.596Z","score":null,"label":null,"toFix":1,"sample":"early, 0 sessions","early":true,"problemMethod":"problems-v1","problemScore":29,"problemNeeds":13,"problemSessions":6,"problemsOpen":8})
- ok: "Not a problem" takes the problem out of the loss and of the count: 12 needs, 31 of 100 (31, 12 needs)
- ok: No en dash or em dash in a number or a text, and no model call (0 calls)

The problem list of the fixture, before "Not a problem":

| Problem | Kind | Cost | Occurrences | Points | Tags | Fix |
| --- | --- | --- | --- | --- | --- | --- |
| Ran python instead of uv run, 4 times | ignored | wrong | 3 | 17.3 |  | replace CLAUDE.md:3 |
| One city runs with make run-city | ignored | stepped-in | 1 | 7.7 |  | after docs/run.md:4 |
| Python runs with uv run | ignored | stepped-in | 1 | 7.7 |  | after CLAUDE.md:3 |
| The tests run with uv run pytest | out-of-date | stepped-in | 1 | 7.7 |  | replace docs/testing.md:3 |
| The data folder is never committed | you-explained | stepped-in | 1 | 7.7 |  | append CLAUDE.md |
| The pipeline uses public records as sources only | not-found | stepped-in | 1 | 7.7 |  | after docs/sources.md:3 |
| City names come from a list of cities | you-explained | stepped-in | 1 | 7.7 | not-sure | append CLAUDE.md |
| Each city has its own make target | you-explained | stepped-in | 1 | 7.7 | not-sure | append docs/run.md |

The sum: 13 needs in 6 sessions, each 7.7 points. Lost: it did the wrong thing 17.3, you stepped in 53.8. Score 29. After "Not a problem" on one told problem: 12 needs, score 31.

## Problems: the view, and Not a problem

- ok: The told check of the fixture ran, and the route gives the problems (200  score 29)
- ok: The score block: 29 of 100, the needs in their sessions, the worth of one time (Your score 29 of 100 Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you. You stepped in 7 × 7.7 = 53.9 points It did the wrong thing 3 × 5.)
- ok: The bar: one green piece and one piece per problem, in the colour of its kind (9 pieces)
- ok: The weights written out, with arithmetic that adds up: 7 x 7.7 and 3 x 5.8 (8 = 17.4 points 4 sessions are still open. They are checked when they end, or after 30 minutes with no new message. Check each session when it ends: on . Turn off Check now)
- ok: Four tabs, each with its name, its count and its sentence (Ignored 3 Your notes say it. The agent did something else. | Out of date 1 Your notes say it, but it is no longer true. | You explained 3 Your notes did not say it. You had to explain. | Not found 1 Your notes say it. The agent searched the code instead.)
- ok: The first kind with a problem is selected, and the list is its panel
- ok: A row: the title, why it matters, its points, Suggest a fix, Not a problem, and the proof toggle (Ran python instead of uv run, 4 times It did the wrong thing, in 3 sessions Where it is written and where it happened Not a problem −17.3 points Suggest a fix)
- ok: The tag Not sure shows only on a row that code corrected
- ok: The address of a row opens its tab and its proof
- ok: Where it is written: the file, the line, the exact text, and that it is no longer true (The tests run with uv run pytest You had to tell it Where it is written and where it happened Not a problem −7.7 points Suggest a fix Where it is written docs/testing.md · line 3 Open the file Run the tests with npm test. You said this is no longer true. Where it happened Run the pipeline for Madrid. Open the session 1 Dec, message 5 The agent said before: Running it now. You The tests run with uv run pytest now, not npm test.)
- ok: Where it happened: the session, the day and message, the user's own words, and the link to that message (href="#/project/tides-5962f0/session/bbbbbbbb-0000-0000-0000-000000000000?transcript=1&amp;message=5")
- ok: The file evidence opens its marked file in Map (<article class="pb-row" data-problem="told:bbbbbbbb:f3" data-status="open" data-open-id="told:bbbbbbbb:f3"><div class="pb-rh"><span class="pb-mark" data-kind="out-of-date"><svg class="ps-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg></span><div><h3 class="pb-rt">The tests run with uv run pytest</h3><p class="pb-rs">You had to tell it</p><div class="pb-tgs"><button type="button" class="pb-tg" aria-expanded="true" aria-controls="pb-ev-told:bbbbbbbb:f3" data-proof="told:bbbbbbbb:f3"><svg class="ps-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg><span>Where it is written and where it happened</span></button><button type="button" class="pb-tg pb-quiet" data-dismiss="told:bbbbbbbb:f3"><span>Not a problem</span></button></div></div><div class="pb-ra"><span class="pb-sc" title="Points this problem costs your score">−7.7 points</span><button type="button" class="ps-btn" aria-expanded="false" data-suggest="told:bbbbbbbb:f3">Suggest a fix</button></div></div><div class="pb-ev" id="pb-ev-told:bbbbbbbb:f3" data-ev="told:bbbbbbbb:f3"><div class="pb-cols"><section class="pb-col" data-col="written"><h4>Where it is written</h4><div class="pb-it"><div class="pb-hd"><span class="pb-file">docs/testing.md<i> · line 3</i></span><a class="pb-lnk" href="#/project/tides-5962f0/lanes?file=docs%2Ftesting.md" aria-label="Open the file docs/testing.md">Open the file</a></div><blockquote class="pb-qt">Run the tests with npm test.</blockquote><p class="pb-note">You said this is no longer true.</p></div></section><section class="pb-col" data-col="happened"><h4>Where it happened</h4><div class="pb-happen"><div class="pb-hd"><span class="pb-sn">Run the pipeline for Madrid.</span><a class="pb-lnk" href="#/project/tides-5962f0/session/bbbbbbbb-0000-0000-0000-000000000000?transcript=1&amp;message=5" aria-label="Open the session Run the pipeline for Madrid.">Open the session</a></div><div class="pb-mo"><div class="pb-when">1 Dec, message 5</div><p class="pb-what">The agent said before: <q>Running it now.</q></p><p class="pb-what pb-you"><b>You</b><q>The tests run with uv run pytest now, not npm test.</q></p></div></div></section></div></div></article>)
- ok: Opening evidence in another tab leaves the list address alone
- ok: Back from evidence restores the selected row and its category (#/project/tides-5962f0/problems/told%3Abbbbbbbb%3Af3)
- ok: A need written nowhere says "Not written anywhere on 1 Dec" (The data folder is never committed You had to tell it Where it is written and where it happened Not a problem −7.7 points Suggest a fix Where it is written Not written anywhere on 1 Dec. Where it happened Run the pipeline for Madrid. Open the session 1 Dec, message 6 The agent said before: Running i)
- ok: Not a problem takes the row out of the list and the score: 31 of 100, and the fold Not a problem has it (200, 31)
- ok: Undo brings it back: 29 of 100, and no fold (29)
- ok: /score opens Problems, with no part of the old Score tab ({"screen":"project","key":"tides-514ddb","tab":"problems"})
chip: <a class="ps-score-chip" data-level="poor" data-score="29" href="#/project/tides-5962f0/problems" title="Your score: what the problems of your sessions cost. It opens Problems.">Score <b>29</b></a>
- ok: The score chip shows the new score, Score 29, and opens Problems; the Problems card counts the open rows (Score 29 | Problems 8 | 8)
- ok: The check status names the open sessions, shows the switch, and offers quiet Check now (4 sessions are still open. They are checked when they end, or after 30 minutes with no new message. Check each session when it ends: on . Turn off Check now Ignored 3 Your notes say it. The agent did something else. Out of date 1 )
- ok: Check now appears once a session has enough user messages for the manual check
- ok: Open sessions stay visible with Check now when automatic checks are off
- ok: A project without a score or check history makes no promise of a first check
- ok: The last check stays visible and can be run again with automatic checks off
- ok: The phone layout: the row head in two columns with the actions under the text, the kinds in two columns, the proof in one, no fixed width (widths 1, 20, 96, 2, 16, 16, 16)
- ok: No en dash or em dash, no price, and no model call (0 calls)

The rendered texts of the Problems view (fixture, tab Ignored):

> Your score 29 of 100 Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you. You stepped in 7 × 7.7 = 53.9 points It did the wrong thing 3 × 5.8 = 17.4 points 4 sessions are still open. They are checked when they end, or after 30 minutes with no new message. Check each session when it ends: on . Turn off Check now

- Tab: Ignored 3 Your notes say it. The agent did something else.
- Tab: Out of date 1 Your notes say it, but it is no longer true.
- Tab: You explained 3 Your notes did not say it. You had to explain.
- Tab: Not found 1 Your notes say it. The agent searched the code instead.
- Row: Ran python instead of uv run, 4 times It did the wrong thing, in 3 sessions Where it is written and where it happened Not a problem −17.3 points Suggest a fix
- Row: One city runs with make run-city You had to tell it Where it is written and where it happened Not a problem −7.7 points Suggest a fix
- Row: Python runs with uv run You had to tell it Where it is written and where it happened Not a problem −7.7 points Suggest a fix

One opened row (Out of date):

> The tests run with uv run pytest You had to tell it Where it is written and where it happened Not a problem −7.7 points Suggest a fix Where it is written docs/testing.md · line 3 Open the file Run the tests with npm test. You said this is no longer true. Where it happened Run the pipeline for Madrid. Open the session 1 Dec, message 5 The agent said before: Running it now. You The tests run with uv run pytest now, not npm test.

## Problems: Apply and Undo

- ok: The fix panel: the file and line, Now, the editable New line, the hint, Ask the AI with its cost, Review the change (id="pb-fix-rule:CLAUDE.md:3" data-fix="rule:CLAUDE.md:3" data-step="edit"> The change Step 1 of 2 Change the line The agent broke this rule. Saying it more exactly makes it hard to miss. CLAUDE.md · line 3 Now - Run Python with uv run. New - Run every Python command with uv run, never python. Type in the green line to change it. What you see is exactly what gets written. Or ask the AI to change it)
- ok: Apply writes exactly the typed line on line 3 of CLAUDE.md, and nothing else (200, CLAUDE.md)
- ok: It saves the files from before as a version, and a new version with the fix by its title, in the project now (0 to 2 versions)
- ok: The row waits in Fixed, waiting to see, with +17.3 pending, and the score stays 29 (waiting, 17.3, score 29)
- ok: The page: the group Fixed, waiting to see, the row with +17.3 pending, Fix applied, and its strip with Undo (Fixed, waiting to see A later session will show if the fix worked. If the problem happens again, it comes back. <div class="pb-rows" > Ran python instead of uv run, 4 times It did the wrong thing, in 3 sessions Where it is written and where it happened +17.3 pending Fix applied Applied on 11 Dec. CL)
- ok: Undo gives back the file as it was, and the row is open again
- ok: Apply refuses when the line of Now changed since the check, and writes nothing (docs/testing.md changed: line 3 no longer says what the page shows. Check again first.)
- ok: Apply refuses an empty line and a line with a line break (Write the new line first. | Write the new line as one line.)
- ok: propose finds the existing append instruction without duplicating it or saving a version (This instruction is already in CLAUDE.md at line 5.)
- ok: apply finds the existing append instruction without duplicating it or saving a version (This instruction is already in CLAUDE.md at line 5.)
- ok: propose finds the existing after instruction without duplicating it or saving a version (This instruction is already in CLAUDE.md at line 4.)
- ok: apply finds the existing after instruction without duplicating it or saving a version (This instruction is already in CLAUDE.md at line 4.)
- ok: apply reports the manual fix at line 3 and leaves the other copy, versions and problem state alone (This fix is already applied in docs/testing.md at line 3.)
- ok: propose reports the manual fix at line 3 and leaves the other copy, versions and problem state alone (This fix is already applied in docs/testing.md at line 3.)
- ok: Send as a proposal finds the unique old sentence on line 4 and leaves the file alone
- ok: Apply replaces the unique old sentence on line 4
- ok: Append and Undo preserve the expected bytes for no final newline
- ok: Append and Undo preserve the expected bytes for a final newline
- ok: Append and Undo preserve the expected bytes for an empty file
- ok: Append and Undo preserve the expected bytes for later edits above and below the fix
- ok: Append and Undo preserve the expected bytes for an older record
- ok: You explained adds the typed line at the end of the start file
- ok: Undo refuses after a later change of that line, and writes nothing (Changed again later. Undo the newer change first.)
- ok: No model call (0 calls)

The project after Apply of the rule fix with the edited line (then undone):

```diff
--- CLAUDE.md
+++ CLAUDE.md
@@ line 3 @@
-- Run Python with uv run.
+- Run every Python command with uv run, also a quick one-off script.
```

The versions after Apply:

- Version of 11 Dec, 19:24 (in the project), fixes: Ran python instead of uv run, 4 times
- Version of 11 Dec, 19:24

## Problems: Ask the AI to rewrite it, and Send as a proposal

- ok: The button names its cost before the call: 1 model call (Sonnet) ({"file":"docs/testing.md","line":3,"now":"Run the tests with npm test.","new":"The tests run with uv run pytest.","how":"replace"})
- ok: Asking with no words is refused, with no call (Say what you want first, in your own words.)
- ok: One call, with the model Sonnet, for the asked problem (done, 1 calls, model sonnet)
- ok: The answer replaces the New line, and a reload keeps it ({"file":"docs/testing.md","line":3,"now":"Run the tests with npm test.","new":"The tests run with uv run pytest; npm test is gone.","how":"replace"})
- ok: An answer for another file shows an error, and the change before stays (failed: The AI picked another file (docs/run.md). The change above stays.)
- ok: An empty line shows an error, and the change before stays (The AI gave an empty line. The change above stays., 3 calls in all)
- ok: Send as a proposal changes no file of the project, and saves a draft with the fix
- ok: The row says Proposal sent, Sent as a proposal, and leads to the draft; the score stays (The pipeline uses public records as sources only You had to tell it Where it is written and where it happened Not a problem −7.7 points Proposal sent Sent as a proposal. Nothing changed yet. It waits as a draft in Versions. Open the draft Where it is written docs/sources.md · line 3 Open the file Th)
- ok: Using the draft writes the line, and the row waits in Fixed, waiting to see (200, waiting)
- ok: No en dash or em dash

The call log line of the rewrite (the fake model):

- argv: `-p --output-format stream-json --verbose --include-partial-messages --no-session-persistence --model sonnet --system-prompt --tools  --setting-sources`
- head: `context-health problem-rewrite problem-rewrite-v1 session d815487156853e90`
- the new line: The tests run with uv run pytest; npm test is gone.

The proposal: draft "Fix: The pipeline uses public records as sources only", fixes [{"id":"told:bbbbbbbb:f5","name":"The pipeline uses public records as sources only"}], changes [{"path":"docs/sources.md","kind":"edited","add":1,"rm":0}].

## Problems: a fix that waits, then later sessions

- ok: A later session that judged the fixed rule obeyed gives the points back: held, score 29 to 53 (held, 29 to 53)
- ok: A later verdict still confirms the fixed rule after an inserted line moved it down (rule:CLAUDE.md:3, line 4, held)
- ok: The page: the group Fixed and confirmed, +15 back, Confirmed, and the points that came back (Your score 53 of 100 Your agent had a rule or needed a fact 15 times in 7 sessions. Each time is worth 6.7 points. A problem takes away what it cost you. You stepped in 7 × 6.7 = 46.9 points It did the wrong thing 0 × 5 = 0 points Confirmed fixes gave back +15 points . 4 sessions are still open. They are checked when they end, or after 30 minutes with no new message. Check each session when it ends: on . Turn off Check now Ignored 2 Your notes say it. The agent did something else. Out of date 1 )
- ok: A later session that breaks it opens the row again, with 4 times, and the score follows: 41 (open, 4 times, score 41)
- ok: A later session that never met the fixed line keeps the fix waiting ( waiting, score 29)
- ok: A later session that read the fixed file, with no repeat, confirms the told fix: score 29 to 37 (held, score 37)
- ok: A later session where the user told the same fact again brings it back, as one more time of the same row: score 27 (open, 2 times, 14 needs, score 27)
- ok: The row that came back says so, and its proof shows both sessions
- ok: An applied fix stays waiting after its original row leaves the score window, with consistent pending points (waiting, needs 11, pending 6.8)

The score before the fix, after Apply, and after the later checks:

- Rule fix: before 29
- after Apply 29 (+17.3 pending)
- after a later session that obeyed it 53 (+15 back)
- after a later session that broke it 41
- Told fix: before 29
- after Apply 29 (+7.7 pending)
- after a later session that never met it 29
- after a later session that read it with no repeat 37
- after a later session that had to tell it again 27

All checks pass.

Repeat: `npm run e2e:project-screen`
