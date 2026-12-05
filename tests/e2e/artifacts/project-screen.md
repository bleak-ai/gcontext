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
- ok: The opened test draws the button "Run this test" with its cost, 1 model call
- ok: A test id that is not valid, or not saved, runs nothing (Choose a saved test.; This test is not saved any more. Reload the page.)
- ok: Running one test with the fake model gives a result for that test only, and the other test stays without a result (done, missed and no result, 7 fake calls)
- ok: The result keeps its recorded run and call, and the route of the recorded runs answers that run with that call (380c2d24-7c29-47c9-bb7f-33f224a82fbb 757c5dc6-0055-4f68-b564-33a5b63fd98c, 200, Answer the benchmark question from the entry documents)
- ok: The opened test draws "See what the agent did" and "Open in a new tab" to the page of agent-trace for that run and call (<a class="ps-text-btn tight" href="/workspace/trace/tides-4b7839/view/380c2d24-7c29-47c9-bb7f-33f224a82fbb?call=757c5dc6-0055-4f68-b564-33a5b63fd98c" target="_blank" rel="noopener" data-trace-tab="">Open in a new tab</a>)
- ok: The page of that run answers through the viewer route: HTML with only the viewer of agent-trace (200 text/html; charset=utf-8)
- ok: The route of the recorded runs refuses a Host that is not this machine (403)
- ok: A test with no result, or a result saved with no recorded call, draws neither link
- ok: With a result on the version, the button says "Run again"
- ok: Run again replaces the result of that test, and the other test still has no result (done, missed, 2026-12-05T07:54:44.674Z to 2026-12-05T07:54:45.295Z)

## 6. The words

- ok: No rendered text has an en dash or an em dash (5 pages)
- ok: The model calls of the analysis went to the fake claude, which wrote each one to its log (40 fake calls)

All checks pass.

Repeat: `npm run e2e:project-screen`
