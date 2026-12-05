# The project screen

The project screen is the first page of a project (`#/project/<report folder>`, or `#/home/<handbook>/dashboard` for a handbook). It shows what the agent keeps having to learn again in this project, where the handbook did not help, and whether a change made it better. The approved form is the prototype project-screen-v5 ([design/choices/approved/project-screen.md](../design/choices/approved/project-screen.md)). Opening the page makes no model call.

## Handbook or project

A project has a handbook only when gcontext is set up for it (a registration, and its state in `~/.gcontext/<name>/`). With a handbook, every sentence of the screen says "the handbook" for the files that the agent reads. With none, the same sentence says "the project": "In the project: Version of 4 Dec", "Where the project did not help the agent.", "Not written in the project.". One helper gives the word: `placeName` in `viewer/src/screen/kit.tsx`, and `place` in `health/src/screen-data.mjs` for the sentences that the health tool writes (it finds the registration like the viewer does). The examples below use the words with a handbook.

## The head

Under the top bar of the app, one row: the name of the project at the left, and two chips at the right.

- **The version chip** says which version of the handbook you look at, and lets you pick another one: "In the handbook: Version of 4 Dec", "Draft: <name>", or the name. When the files differ from every saved version, the first choice is "In the handbook: not saved yet" (the Versions tab says since which version). On a phone the start "In the handbook: " is left out. A version that the tool named ("Current files ...", "Original map") shows as "Version of 4 Dec", in local time, with the time when one day has two. Another version than the one in the handbook gets an amber border, and every tab shows that version.
- **The score chip** says "Score 64", or "No score yet". A version that is not in the handbook has no score, because the score comes from sessions on the files in the handbook. It opens Score.

Then six small cards, each with an icon, its name, and one fact: Intents (the count), Problems (the open ones), Tests ("2 of 4 pass" on the version you look at, or "Not tested"; when the files are not saved yet, the result of the closest tested version, and the Tests tab names it), Versions (the count), Map ("9 files"), Sessions (yours and the agents'). The card of the tab you are on has the amber border.

On Intents the title is one line about the project, from the step that finds the intents, or the name of the project. On the other tabs the title is only for a screen reader. One line under it says what the tab shows.

## The tabs

| Tab | Address | What it shows |
| --- | --- | --- |
| Intents | `#/project/<key>`, `/i/<intent id>` opens one | "N things the agent had to learn again and again", in two groups: "What <project> is" and "How to work on it". A row: the name, its meaning now, "asked in N sessions". Opened: the dated words of the person (each opens its session at that message), one line for the files that many sessions read ("14 sessions read e2e/run.py to learn this, and 6 more code files"), one sentence about the handbook with the short name of its file, one button ("See the fix" opens the problem, or "Open the test"), and links to the map, more problems, and tests |
| Problems | `/problems/<id>` | Where the handbook did not help, by type: Not followed, Out of date, Contradicts, Missing, Hard to find. Opened: what happened, the dated evidence, where, the rule, the intent, the fix. A broken rule joins no intent by its file, and a link problem joins an intent only through the files agents needed. A rule that changed after the session that broke it waits in Fixed, waiting to see. Then the folds Fixed, waiting to see, Works, Dismissed |
| Tests | `/tests/<id>` | Each question, what we expected, what the agent got, the time, the files it opened and the tokens it read, on the version you look at. Add a test, Suggest tests, Remove with Undo, Run. An opened test has Run this test (Run again when it has a result there; the new result replaces the old one). When its result kept its recorded model call (the first call of the test, saved as `trace` on the result since 5 Dec 2026; older results have none and show no link), it has See what the agent did (the agent-trace viewer under the result, opened on that call) and Open in a new tab (the page of agent-trace for that one run, its own UI with nothing of gcontext around it). While tests run (all, one, or on a version, also in Versions), and as soon as the bench has started its recorded run, the waiting line has Watch it live (the same viewer, under the line, on that run as it goes) and Open in a new tab (the page of that run, which follows it live too). The bench picks the run id before the run and writes it as `traceRunId` in `map-versions/bench-run.json`, which it deletes at the end; the job answer (`screen`, `screen-job`) carries it while the job runs, else null. Before the id is known, nothing more shows. When the job ends, the waiting line and the live viewer leave the page (an open viewer closes too), and the new result has its own links. Both viewers use the colors of this screen (`--agent-trace-*` in tests.css, theme dark). The viewer server serves the recorded runs of the project at `/workspace/trace/<key>/` (viewer/server/trace.ts): GET only, on this machine only, and not in gcontext serve |
| Versions | `/versions/<id>`, `/versions/new?fix=<id>`, `/versions/compare/<a>/<b>` | The saved copies of the handbook, newest first, with what changed and the test result. Make a draft from fixes, test a version, compare two, Use this version |
| Map | `/lanes?intent=<id>` or `/lanes?file=<path>` | The files in five lanes by how many links the agent follows from the start, with the intents on their home file and a mark on a file that a problem names |
| Sessions | `/sessions` | The sessions by day, yours and the agents', with the same agent instruction folded into one row. A row opens the session page |
| Score | `/score` | The score, when it was checked, from how many sessions, its three parts, and the sessions with a score |

Compare shows only the tests whose result differs, and the totals always count all tests. One result is better than the other when it passed and the other missed, else when it read 15 percent fewer tokens, else when it took 15 percent and 5 seconds less time. The verdict over the two versions: more passes wins; with as many passes, the same rule on the sums of the tests that pass on both, because a missed answer has no cost to compare. Why: the cost of missed answers made a version "better" while no row differed.

`?v=<version id>` on any address is the version you look at. The older Context map (`/map`), History (`/history`), and session (`/session/<id>`) pages keep their addresses.

## Which click writes, and which makes a model call

Every button says what it does and what it costs beside it.

- **Model calls:** Check again (says how many new sessions it reads with the model, the analysis, one call for the intents, and the rule check, then asks once), Ask an agent for a fix (one agent run in a copy of the project, you see the diff first), the buttons that run tests, in Tests and in Versions (one call per test with no result, the count is in the button; on files that are not saved yet, it saves them first as a version and runs every test on it), Run this test and Run again on an opened test (one call, only that test, on the version you look at; on files that are not saved yet, it saves them first as a version). Each needs a click. No key starts one.
- **Writes, no model call:** Write the fix (saves the files from before the fix as a version when no version holds them, writes the file, and saves a new version), Use this version (first says which files it writes, never deletes a file; an open problem whose fix the version holds moves to Fixed, waiting to see, as with Write the fix), Save as a draft (only in the version store, the handbook does not change), Dismiss and Put back, Add a test, Remove a test (after 6 seconds, with Undo).
- **No write, no model call:** opening any tab or row, Suggest tests, Compare, the map of another version.

## Proof

`npm run check`, and the screenshots of each view from the fixture `tests/e2e/fixtures/project-screen/screen.json` (the made-up project "tides"): in development, `http://127.0.0.1:<port>/?fixture=1#/project/tides-abc123` shows it with no server data. The repeatable proof is `e2e:project-screen` ([code.md](code.md)).
