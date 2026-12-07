# Proof of the project screen

No model call. A small project with its own git repository, three sessions, and the fake claude binary with answers that the proof writes, all in a temporary folder.


## 1. Open the project screen

- ok: The analysis with the fake claude ran and saved its report (0 0, 5 moments in the input)
- ok: `context-health screen` gives every key of ScreenData
- ok: Its parts have their keys
- ok: The `screen` action through the real route answers the same data, with the edition and the job (200)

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
- ok: The Problems view draws the fold "Fixed, waiting to see" with a count of 1, and the address of the fixed problem opens it (Read [the docs](docs/index.md) first)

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
- ok: The result keeps its recorded run and call, and the route of the recorded runs answers that run with that call (338397db-dc1d-43d2-ae78-ddf9fb965f15 e389bf81-68eb-4a86-93ca-5d037ef16748, 200, Answer the benchmark question from the entry documents)
- ok: The opened test draws one link "See the trace" to the page of agent-trace for that run and call, and no viewer inside the page (<a class="ps-text-btn tight" href="/workspace/trace/tides-e1791d/view/338397db-dc1d-43d2-ae78-ddf9fb965f15?call=e389bf81-68eb-4a86-93ca-5d037ef16748" target="_blank" rel="noopener" data-trace-tab="">See the trace ↗</a>)
- ok: The page of that run answers through the viewer route: HTML with only the viewer of agent-trace (200 text/html; charset=utf-8)
- ok: The route of the recorded runs refuses a Host that is not this machine (403)
- ok: A test with no result, or a result saved with no recorded call, draws no link
- ok: With a result on the version, the button says "Run again"
- ok: While the test runs, the job carries the id of its recorded run, and the screen data too (running, 45e1529e-12c0-4e1f-ac46-8e9de04f08bc)
- ok: While the test runs, the Tests view draws "Watch it live" and "Open in a new tab" to the page of that run (<a class="ps-text-btn tight" href="/workspace/trace/tides-e1791d/view/45e1529e-12c0-4e1f-ac46-8e9de04f08bc" target="_blank" rel="noopener" data-live-tab="">Open in a new tab</a>)
- ok: While the test runs, the page of that run answers 200, and the run is recorded and not ended yet (200, 200, ended no)
- ok: When the run ends, the job has no run id, the live links leave the page, and the new result keeps that same run (null, 45e1529e-12c0-4e1f-ac46-8e9de04f08bc)
- ok: Run again replaces the result of that test, and the other test still has no result (done, missed, 2026-12-07T19:00:18.060Z to 2026-12-07T19:00:36.410Z)

## 6. Test on two versions and compare

- ok: Run all on version A runs the test with no result there, so both tests have a result on A, and none on B (200, done)
- ok: Run all on version B gives a result for each test on B, and the results on A stay as they were (200, done)
- ok: Compare of A and B: the two versions of the address, no row when no result differs, and totals over the 2 tests (Version of 7 Dec, 20:00 with Draft with the uv rule: No real difference on the 2 tests run on both.)
- ok: Both differing tests show, and Better follows the rule: a pass beats a miss (B), 20 percent fewer tokens wins (A) (2 rows, B and A)
- ok: The totals count all the tests, and the verdict names the version with more passes (Draft with the uv rule is better : 2 of 2 pass instead of 1, 18 s faster, 206 more tokens.)
- ok: With as many passes, the verdict follows the cost of the tests that pass on both, not of the missed ones (Version of 7 Dec, 20:00 is better : 200 fewer tokens.)
- ok: Under 15 percent fewer tokens is no difference: that test leaves the rows (Fixture judged: complete)
- ok: Another pair in the address compares those two versions (Draft with the uv rule with Version of 7 Dec, 20:00)
- ok: Use this version refuses a list of files that the confirm did not show (The files changed since the page showed them. Look at the change again.)
- ok: Use this version writes only the files it showed, and deletes no file (200, wrote CLAUDE.md)
- ok: Version B is in the handbook now, and the problem of its fix waits in "Fixed, waiting to see" (in the handbook: Draft with the uv rule)

## 7. The words

- ok: No rendered text has an en dash or an em dash (8 pages)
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
- ok: While the generator runs, map-versions/suggest-run.json holds the id of its recorded run, and the file is gone at the end (0, 15 reads, 1dd57fa6-e04f-4df6-9ea1-972f234a4d75, 1 recorded runs)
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
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":1,"missed":0,"waiting":0,"failed":0,"stopped":false}})
- ok: The answer earns four points from the text read at lines 3, 19 and 33 ([{"point":0,"stated":true,"answerSpan":"Gather the measurements","support":[{"path":"guide.md","from":3,"to":3,"quote":"Collect the tide readings.","seen":true}]},{"point":1,"stated":true,"answerSpan":"verify the station","support":[{"path":"guide.md","from":3,"to":3,"quote":"Check the station name.","seen":true}]},{"point":2,"stated":true,"answerSpan":"in time order","support":[{"path":"guide.md","from":19,"to":19,"quote":"Sort readings by time.","seen":true}]},{"point":3,"stated":true,"answerSpan":"store them","support":[{"path":"guide.md","from":33,"to":33,"quote":"Save the ordered rows.","seen":true}]}])
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Leaving out a point the agent read gives answer-missed
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: An offset read, a failed read and a file name cannot support unseen lines
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":1,"missed":0,"waiting":0,"failed":0,"stopped":false}})
- ok: The point check accepts support across two read files
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Missing support gives missing-content even with partial coverage
- ok: One blind answer and one point check ({"done":{"versionId":"41b879e1-0099-4737-b8c0-c3d7f143e828","ran":1,"found":0,"missed":1,"waiting":0,"failed":0,"stopped":false}})
- ok: Missing support gives missing-content even with partial coverage
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":0,"missed":0,"waiting":1,"failed":0,"stopped":false}})
- ok: An empty answer still reaches the judge and can need a decision
- ok: One blind answer and one point check ({"done":{"versionId":"2039458f-3248-43a8-be1a-b35f49677494","ran":1,"found":0,"missed":0,"waiting":1,"failed":0,"stopped":false}})
- ok: The latest invalid point check stays visible and retryable

## view-list. The list of tests

- ok: The failed check has a verdict and joins the bulk retry
- ok: The line says how many tests and how many have a result (tides Draft: Fix for test 26 Draft: Worker starts with uv run In the project: Version of 4 Dec Version of 2 Dec Score 64 Intents 4 Problems 5 Tests 3 of 5 pass Versions 4 Map 9 files Sessions 7 Tests )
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

- ok: Suggest tests through the real route runs the generator (1 or 2 model calls) and saves a draft with 3 open tests (done, 2 calls, {"ready":true,"reason":null,"draft":{"batchId":"8beed5e6-a08d-4d2b-9740-51b654b09427","at":"2026-12-07T19:00:41.595Z","open":3,"kept":0,"stale":false}})
- ok: The Tests view offers the review of the 3 suggested tests
- ok: A second click makes no model call: the draft for these files and this report waits (done, 0 calls)
- ok: tests-draft gives each candidate with its kind, work, state and corrections, each with its session and date ( 1 how available, 2 rule available, 3 overview rejected, 4 overview available; gap [{"said":"always use uv run for Python, never pip","at":"2026-11-20T10:00:01.000Z","sessionId":"000000a1-0000-0000-0000-000000000000","message":2,"outcome":"question"},{"said":"Use uv run, not python directly","at":"2026-11-22T10:00:01.000Z","sessionId":"000000a2-0000-0000-0000-000000000000","message":2,"outcome":"covered"}])
- ok: Keep refuses a navigation row sent directly to the route
- ok: Repair keeps the overview with its factual source
- ok: Keep saves the 3 tests with their kind, work and how often the work came up, and the draft counts them as kept (3, how Know how to run the pipeline 1)
- ok: The gap test keeps your correction with its session and date, and the expected answer is your words with no file ([{"said":"always use uv run for Python, never pip","at":"2026-11-20T10:00:01.000Z","sessionId":"000000a1-0000-0000-0000-000000000000","message":2},{"said":"Use uv run, not python directly","at":"2026-11-22T10:00:01.000Z","sessionId":"000000a2-0000-0000-0000-000000000000","message":2}])
- ok: Each test has its own number, in the order they were saved, after the tests saved before (6, 7, 8)
- ok: The reference of the find test has its line in the file of the version (3)
- ok: A found result: status found, its steps, reads and searches, the tokens of the whole session, the point marks and the cited line ({"verdict":"found","method":"context-health-test-answer-v2","revision":"571d7d5632db3ea9b3cd2a6b3cff8585ac5ee68a9e0479d4d321996832431d23","logId":10,"seconds":0.1,"tokens":21800,"citedFile":"docs/run.md","answer":"make run.","at":"2026-12-07T19:00:42.647Z","trace":{"runId":"9d92e33e-3baf-4c48-afac-4b950d516062","callId":"3b5e3d4f-5231-494a-898e-9dc4ddbdeca6"},"status":null,"reason":"The agent answered every point. Nothing to do.","fine":false,"steps":3,"reads":2,"searches":1,"readTokens":28,"heavy":null,"model":"fixture-sonnet","citedLine":3,"points":[true],"rev":1,"grade":"pass","reasonCode":"complete","citations":[{"path":"docs/run.md","quote":"Run the pipeline with make run.","line":3}],"marks":[{"point":0,"stated":true,"answerSpan":"","support":[{"path":"docs/run.md","from":3,"to":3,"quote":"Run the pipeline with make run.","seen":true}]}],"flags":{"answerContradicts":false,"usesOldAnswer":false,"unsupportedClaim":null,"conflicts":[]},"checkedWrong":false,"reference":{"rev":1,"answer":"make run.","points":["make run"],"source":"docs/run.md","quote":"Run the pipeline with make run.","mine":false,"line":null,"accepted":[],"outdated":""},"coverage":{"complete":true,"omitted":[]},"judgeTrace":{"runId":"9d92e33e-3baf-4c48-afac-4b950d516062","callId":"69943418-ace9-44f9-904b-36f9412d2182"},"judgeModel":null,"sessionMs":28,"sourceTarget":"docs/run.md","duplicateFiles":["docs/run.md"],"previousSource":null,"effectiveReference":{"rev":1,"answer":"make run.","points":["make run"],"quote":"Run the pipeline with make run.","source":"docs/run.md","line":3,"mine":false,"accepted":[]},"chosenExpectation":null})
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

- ok: A pass on the current pointer updates its source and keeps the original result ({"versionId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","revision":"91518d0ec9872a35512bfa8876daf8962098452906d2d0c3b3feb7ec8d053dc0","questionRevision":"e425499373c9c949e0fda5e201ca3aef066ef3a57910a3944809b07ab4cd0813","rev":1,"logId":4,"origin":"automatic","before":{"path":"docs/index.md","quote":"- [How to run](run.md)","line":null},"after":{"path":"docs/run.md","quote":"Run the pipeline with make run.","line":3},"id":"5d8f4d66-26cc-4d06-bf5b-a0f6a29bad84","questionId":"f455e027-655f-439a-b08d-c1e56c265783","kind":"source","at":"2026-12-07T19:00:45.859Z","status":"saved"})
- ok: Undo, repeat and explicit source update keep the same answer, revision and log id ([200,200,400,200])
- ok: The part has its test: a find test that expects a line of docs/run.md, and another file with a real sentence (c65de457, 96e40640, "Run the pipeline with make run.", CLAUDE.md: "Run every Python command with uv run, never pip.")
- ok: A first run finds the expected line (found)
- ok: `screen-test-quote-check` finds the exact words and their line, and says no for words or a file that is not there (line 3 of 3; false; This file is not in the saved version.)
- ok: Words that start with "- " (a list line) are checked as words, not read as an option (CLAUDE.md: 200 {"versionId":"c65de457-0391-465d-8674-43cdf1b9d252","file":"CLAUDE.md","found":true,"line":3,"match":"exact"})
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
- ok: Accept both files turns "found in another file" into found, with no model call (found-elsewhere then found; [{"versionId":"c65de457-0391-465d-8674-43cdf1b9d252","before":"found-elsewhere","after":"found"}]; 0 calls)
- ok: The result of before stays in the history, and the regraded one keeps the finding and the steps of the run (found old, found-elsewhere old, found current)
- ok: The same file cannot be accepted twice (This file is already a right place for this test.)
- ok: The decision is saved with the number of the expected answer, and a pick that is not known is refused ({"pick":"both","at":"2026-12-07T19:00:46.993Z","rev":4})
- ok: Rewrite with AI asks for a confirm first, and makes no call without it (Confirm before it makes a model call.)
- ok: A proposal with a quote that no file holds is saved as failed, with the reason, and the test does not change (done ; failed: These exact words are not in the file. (docs/run.md))
- ok: Rewrite with the fake makes one call, with the question, the kind, the expected answer of now and the sentence (done ; 1 calls)
- ok: The proposal is saved as ready, with the quote checked by code and its line, its recorded call, and the older proposal closed (ready line 3; trace 532947f2; older discarded)
- ok: The page gets the proposal with only its typed fields: no spending of the run (id,at,status,versionId,sentence,proposal,quoteCheck,reason,trace; row versionId,sentence,proposal,quoteCheck,reason,trace,model,run,id,questionId,kind,at,status)
- ok: The recorded run of Rewrite with AI has its label for the request inspection (Rewrite the expected answer)
- ok: Nothing changes on the test before Save (rev 4, answer With make run.)
- ok: A rewrite that fails after a ready one keeps the ready proposal, keeps the failed run closed with its reason, and says it failed (failed The new rewrite failed: These exact words are not in the file. (docs/run.md) The proposal of before stays.; discarded, ready, discarded)
- ok: Save as the expected answer writes the proposal, keeps the sentence and the call in the change, and marks the proposal as saved (200 ; ai; saved)

## The fix from a test: Copy a prompt and Propose changes

- ok: Copy a prompt answers with the text ({"prompt":"A test of the context of the project in /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-project-screen-b9At9W/v6-5/tides shows a problem. Fix the context files of the project: the files that an agent reads at the start (CLAUDE.md), and the files they link to. Do not chan)
- ok: The prompt names the question and the expected answer (the owner's words with their day)
- ok: The prompt says what the agent cited, in order, and its result
- ok: The prompt names the decision and the likely cause
- ok: The prompt names the other test that quotes the same file, with its words
- ok: The prompt names the folder of the project and ends with Run this test again
- ok: The prompt has no price, no dash, and says project (no handbook here)
- ok: Copy a prompt makes no model call
- ok: The prompt keeps the exact words of a quote, with their long dash ("Start it with uv run tides – never with make run.")
- ok: Propose changes without confirmed is refused ({"error":"Confirm before the agent runs."})
- ok: Propose changes runs as a job and ends ({"kind":"test-fix","id":"eac0c8d2-17e8-4f41-aefb-53657ce8eb34","state":"done","at":"2026-12-07T19:00:47.690Z","error":null,"traceRunId":null})
- ok: One agent run, with Opus, the edit tools, acceptEdits, and --restricted (opus Read,Grep,Glob,Edit,Write acceptEdits)
- ok: The agent ran in a temporary copy, not in the project, and the copy is gone (/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/context-health-test-fix-KjxYpX/files)
- ok: The agent got the brief: question, expected, actual, decision, cause, other tests, entry files ({"task":"context-health-test-fix-v1","question":"How do I start the tides pipeline?","kind":"rule","work":"Run the pipeline","need":"The agent starts the pipeline with make and skips uv.","expected":{"answer":"With uv run tides, never with make run.","points":["uv run tides"],"source":null,"ownerWords":"Start the pipeline with uv run tides, never with make run.","said":"20 Nov","accepted":[]},"act)
- ok: No file of the project changed (the snapshot before and after is the same)
- ok: A ready proposal is saved on the test ({"parentId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","draftId":"8cf273ff-a57a-49f7-b499-8327ec43fdaa","draftName":"Fix for test 3","files":[{"path":"docs/run.md","status":"edited","patch":"diff --git a/docs/run.md b/docs/run.md\nindex 33b06de..ec202d5 100644\n--- a/docs/run.md\n+++ b/docs/run.md\n@@ -1,3 +1,3 @@\n # Run\n \n-Run the pipeline with make run. Python runs with uv run.\n+Start the pipeli)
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
- ok: The draft is a child of the version of the result, named after the test, with fixes test:<id> ({"id":"8cf273ff-a57a-49f7-b499-8327ec43fdaa","name":"Fix for test 3","createdAt":"2026-12-07T19:00:47.779Z","updatedAt":"2026-12-07T19:00:47.779Z","fileCount":3,"revision":"902ca61b0665c377e316c937e2f097e01728a47152f48ec64fa8500db307eb60","reportKey":"97d21ccadd290b805876e890b1df0eadb5c7919ee6063ca2)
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
- ok: An agent that changes nothing gives empty, and no draft ({"parentId":"df8164bc-ba0b-465d-b4cc-5542cadeccda","draftId":null,"draftName":null,"files":[],"quotesGone":[],"decision":"owner","reason":"The agent proposed no change.","summary":"No change is needed.","trace":{"runId":"ffe55d3d-c26f-4470-9bbb-0d5858858d6c","callId":"c87b287f-0e72-4115-acd2-1528dab)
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

- ok: Suggest tests runs the generator and leaves a draft of 3 tests to review (1 done {"batchId":"a0d4cf14-2a08-49a0-b808-39887eb36373","at":"2026-12-07T19:00:50.579Z","open":3,"kept":0,"stale":false})
- ok: The Tests view offers the review
- ok: Keep saves the 3 tests; the gap test has the owner's words, the line that says the opposite, and the session of the correction (3 {"file":"docs/run.md","line":8,"text":"Any source can feed the pipeline.","readAtStep":null,"otherTest":null})
- ok: The list shows the new tests as Not run yet
- ok: The earlier file check shows its passage and offers an information check
- ok: Passed from the information read; the pointer changes and both checks stay in History (pass, point 1 at docs/run.md:3, source event automatic, action Undo source update)
- ok: Undo restores the pointer and the sole recommended action is Update the test (1 earlier file call, 2 information calls, 0 calls for Undo)
- ok: The 3 runs: found and found with their points marked, the gap test needs a decision with its point missing (null [true], null [true], null [false])
- ok: The point check made one judge call for each answer, including the gap test (3 judge calls)
- ok: The page asks Which one is true now?, with your words and the line of the project, and no fix band before a pick (data-action-card="64db89bb-143e-4c3f-87f6-c383d30c30d2" data-case="conflict"> Two answers disagree. Which one is true now? What you said: sources are only public records docs/run.md:8: Any source can feed the pipeline. Choose what is true Review the evidence <section class="ps-rc ps-tp-history")
- ok: What you said is saved, and the band Fix the context offers Copy a prompt and Propose changes (1 agent run, Opus)
- ok: Propose changes saves a draft, child of the version of the result, and the project does not change (done ready  Fix for test 12)
- ok: The page shows the diff of the draft, Saved as the draft, and Run this test on the draft
- ok: On the draft the agent finds the rule with its point: found now, and the result on the parent stays (done null)
- ok: Before and after says found on the draft, with Compare and Use this version
- ok: Compare shows the decision and the pass without picking a winner (row drawn)
- ok: Use this version writes only docs/run.md, with the line of the draft (200, wrote docs/run.md)
- ok: The draft is in the project now, and the page offers Use this as the expected answer (736d1e4a-8c28-486a-8b9b-4725640f6354 736d1e4a-8c28-486a-8b9b-4725640f6354)
- ok: The page offers the agent's answer with its file and its marked point ({"kind":"propose","way":"agent-answer","label":"take the agent's answer as the expected answer","note":null,"after":{"answer":"The guide says: Sources are only public records.","points":["public recor)
- ok: The agent's answer is the expected answer now: a file and a line, and the page says it is not run on it yet (200 {"rev":2,"answer":"The guide says: Sources are only public records.","points":["public records"],"quote":"Sources are only public records.","source":"docs/run.md","line":8,"mine":false,"accepted":[]})
- ok: Run again: found, every point marked, one find call and one judge call (done null 2 calls)
- ok: The page says Found, with the answer in docs/run.md, and no question to decide
- ok: The owner flow runs only the named calls and keeps the saved parent files (14 calls: context-health-map-find-v1, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-fix-v2, context-health-test-answer-v2, context-health-test-points-v2, context-health-test-answer-v2, context-health-test-points-v2. Parent snapshot unchanged.)
- ok: No drawn view of the flow says handbook: the project has none
- ok: No price word in a drawn view of the flow
- ok: No dash in a drawn view of the flow (12 views)

## One saved project score

- ok: Summary and history keep the goal score, label, method and sample
- ok: Chip, Score, project list and status line agree (65, mixed, current summary)
- ok: Chip, Score, project list and status line agree (83, good, older summary)
- ok: Chip, Score, project list and status line agree (0, poor, older summary)
- ok: Chip, Score, project list and status line agree (No score yet, no label, current summary)

## How the saved score is made

- ok: The three rows account for the whole score and 100 possible points (22 + 22 + 28 = 72)
- ok: Every contributing session has its own goal address
- ok: The saved goal opens at its first message with its analysis trace (Know which sources the pipeline uses)
- ok: An older goal keeps its session link alone
- ok: The saved goal opens at its first message with its analysis trace (Run the pipeline for Madrid)
- ok: An older goal keeps its session link alone
- ok: The saved goal opens at its first message with its analysis trace (Know how to run the pipeline)
- ok: An older goal keeps its session link alone

## What to do next

- ok: Only unlinked needs earn points, with the overlap counted once (Goals before: (0/5 + 1)/2, (1/2 + 1)/2. After the first link: 2/5 and 2/2 found. After the next: 3/5 and 2/2. Score 63 to 85 to 90.)
- ok: Three actions in order, one filled button, with settled problems left out
- ok: Reload opens the full long problem id (579 characters)
- ok: The historical start and search stay visible beside the current file evidence
- ok: A correction links only to its quoted rule. The other rule stays under Related problems

## A link, then Check again

- ok: Check again finished on the temporary project (done)
- ok: Open the recommended problem for the missing link (score 50, up to 22)
- ok: Writing the link keeps the last checked score
- ok: Check again finished on the temporary project (done)
- ok: The measured gain equals the estimate, with the next open action (50 to 72, next: report:searched:docs/run.md)
- ok: Check again finished on the temporary project (done)
- ok: Checking the same files again gives the same score
- ok: Check again finished on the temporary project (done)
- ok: Removing the link from the index shows the measured drop
- ok: A completed check with no measured goal keeps the names and reasons folded
- ok: The cost names the configured analysis model and the waiting sessions

All checks pass.

Repeat: `npm run e2e:project-screen`
