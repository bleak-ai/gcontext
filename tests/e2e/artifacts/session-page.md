# Proof of the session page

No model call. A small transcript and a report in a temporary folder, read through the show-context tool of this machine.

Time zone of this run: Europe/Madrid.

- ok: show-context is on this machine (the proof needs it) (/Users/bsampera/Documents/tools/show-context/bin/show-context.mjs)
- ok: The session has the title of the report, its start, its end, and is not open (Tide cache speed 2026-11-28T12:00:00.000Z 2026-11-30T12:17:00.000Z)
- ok: Each turn has its kind: three messages of the person (numbered), a finished task, a command and its output (message:1 message:2 task:- command:- output:- message:3)
- ok: The reads of the first message: the files under the project as relative paths, with tokens (read:src/cache.ts:500 read:docs/tides.md:7000)
- ok: The second message has eight file reads and one search, the search with its command (read:src/a.ts read:src/b.ts read:src/c.ts read:src/d.ts read:src/e.ts read:src/f.ts read:src/g.ts read:src/h.ts search:Find the uses of the cache)
- ok: A compaction between two messages marks the next message
- ok: Only what the person wrote counts as a message: 3 messages, 1 command, 1 background task ({"reads":13,"readTokens":9100,"startTokens":10000,"projectStart":9289,"lastInput":20100,"reportStart":null,"messages":3,"commands":1,"tasks":1,"compactions":1,"files":{"reads":23,"tokens":31000}})
- ok: The task, the command, and its output are in plain words, with no tags (A background task finished: Agent "Check the cache" finished. | npm test | all 12 tests pass)
- ok: Pasted text keeps its words without the tags ("Thanks. Here is the log:\ncache hit 98%")
- ok: A file named by a shell variable shows as its command, not as a path ({"label":"Show the cache file","path":false,"detail":"f=src/cache.ts; cat \"$f\"","how":"read","tokens":400,"context":false})
- ok: The totals of the main agent: reads, tokens read, the start, the project files of the start, the context at the end ({"reads":13,"readTokens":9100,"startTokens":10000,"projectStart":9289,"lastInput":20100,"reportStart":null,"messages":3,"commands":1,"tasks":1,"compactions":1,"files":{"reads":23,"tokens":31000}})
- ok: The files read of the report come with the view, apart from the reads of the main agent ({"reads":23,"tokens":31000})
- ok: The heaviest reads come first, the heaviest is the 7,000 token file, a context file of the report (docs/tides.md:7000:true src/cache.ts:500:false Show the cache file:400:false)
- ok: No heaviest read has a name that says nothing (".", "2 files") (docs/tides.md | src/cache.ts | Show the cache file | Find the uses of the cache | src/a.ts | src/b.ts | src/c.ts | src/d.ts | src/e.ts | src/f.ts)
- ok: What loaded at the start has its parts, and the instruction files with tokens, marked as project files ([{"path":"CLAUDE.md","tokens":6712,"project":true,"report":null},{"path":"AGENTS.md","tokens":2577,"project":true,"report":null}])
- ok: A session that is open now in the folder of the project opens, says that it is open, has the first message as its title, and no files of a report (true Add a test for the cache)
- ok: A transcript that grew gives a new view, not the kept one (2 turns)
- ok: The page of a session gets the mark of its row from the estimate: waits, or the reason it is left out ({"waits":true} {"reason":"one-message"} null)
- ok: A session whose saved chat is in the folder of the project opens, though the report does not have it yet, and its Dashboard row has the title of its page (Not listed {"id":"dddd4444-0000-4000-8000-000000000004","title":"Not listed","start":"2026-11-30T12:05:00.000Z","reads":0,"readTokens":0,"fresh":true})
- ok: A session that is not in the report, not open, and has no saved chat in the folder of the project is refused with the code not-ours
- ok: A session that did not load each start file of the report keeps its own measure, with no number of the report (null)
- ok: A session of the report that loaded each start file of the report carries the number of the report, the one of the Dashboard, and the totals carry the start of the report ({"tokens":647,"files":2})
- ok: The page says where the session stands in the report: in the report and not analyzed, or not in the report (a session of 30 Nov under a report of today) (not-analyzed not-in-report)
- ok: A session that the report does not have shows only its own measure (null)
- ok: With a gcontext handbook, the Hooks part says that it holds the start page of the handbook, and names it with the number of the report ({"key":"hooks","name":"Hooks","detail":"Holds the start page of your handbook","tokens":1353,"files":[{"path":"handbook/index.md","tokens":null,"project":true,"report":397}]})
- ok: A transcript that links outside the Claude projects folder is not read: no-transcript
- ok: A report folder name that leaves the projects folder is not used
- ok: A session id with a path in it is refused before any read: not-ours
- ok: A project with no report is refused: not-ours
- ok: Without show-context the action says so: no-tool
- ok: A show-context of another form: tool-form
- ok: A tool that throws: tool-failed, with its reason (show-context could not read this session: bad record at line 3.)
- ok: A tool that ends its process ends only its worker: tool-failed, and this process lives on (show-context stopped while it read this session.)
- ok: A tool that never ends is stopped at the time limit: tool-failed (1501 ms: show-context took more than 1.5 seconds on this saved chat, so it was stopped.)
- ok: One worker reads at a time: the same chat shares its read, another chat waits, and a full queue answers at once ({"running":1,"waiting":0} {"running":1,"waiting":1} The viewer reads other sessions now. Try again in a moment.)
- ok: After the tool failed, threw, ended, and hung, the next read works
- ok: A saved chat over the size limit is refused with a clear sentence: too-large (The saved chat of this session is 0 MB. This page reads saved chats up to 0 MB.)
- ok: The head: the title, the day as the Dashboard writes it, how long it lasted
- ok: The head names each number by what it counts: the main agent, and the files read of the report with subagents
- ok: The start: its sum is in the head of the part and is said one time more only in the panel, with the tokens of the project files in the number and the words of the Dashboard, and one line that says why the measure of the session can differ (data-sess-total="start"><b>6,000</b><span>tokens load at the start. Your project files: 647 tokens, as on the Dashboard</span></li>)
- ok: A session that ran with other start files shows the measure of the session, and says so
- ok: The line under the title says in one calm word where the session stands in the report
- ok: A session that waits says Waits for an analysis in its head, as its row, and a session that the report does not have says why an analysis leaves it out (class="sess-state"><small class="page-word" data-sess-report-state="waits">Waits for an analysis</small></span>)
- ok: The lists of numbers say their unit, and the start says its sum with it
- ok: A closed part under the totals, How these are counted, says that a read is an estimate and why the same read can show two numbers
- ok: Show the whole message shows all of it with no dots, and a message cut by the viewer says where the rest is
- ok: One word for one count: reads, never sources
- ok: A heavy read has its tokens marked, a small one has not; a context file is marked
- ok: The lists say that they are of the main agent
- ok: A message with many reads folds them, and says how many more
- ok: The reads that the person opened come back with the page
- ok: The mark of a context file stays a mark with its reason, and is no link
- ok: The parts of the page are the shared pieces of every page: the panel, the facts, the lists with hairlines
- ok: The compaction is said in its place
- ok: The task, the command, and the output show in plain words, no tag
- ok: A turn on a new day shows the day; the next turn on the same day shows only the time
- ok: The day of a turn holds in this time zone: one minute later on the same day is only the clock, two days later has the day
- ok: Numbers are written as the Dashboard writes them (1,234)
- ok: View transcript is there, quiet, and the way back goes to the Dashboard
- ok: A project with a handbook goes back to the same project Dashboard
- ok: An open session says Not ended yet, the word of Review, and the context now, and only the number of the main agent
- ok: A session with no message yet says so, with no name of a tool in the sentence
- ok: Before the data the page shows the loading state and the way back
- ok: How long a session lasted, in words
- ok: No show-context: one sentence, the install sentence for the agent with its copy as the one filled button, Try again, and no View transcript
- ok: A session that is not of the project: the sentence and All projects, no Try again, no page of the tool
- ok: A tool of another form: View transcript as the one action, no Try again
- ok: An error with no code (the server did not answer): Try again
- ok: The action session-view answers through the route (200)
- ok: A refused session answers with its error and its code through the route (400 {"error":"This session is not a session of the project.","code":"not-ours"})
- ok: gcontext serve has no session page action (404)

All checks pass.
