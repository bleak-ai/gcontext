# The project screen

The project screen is the first page of a project (`#/project/<report folder>`, or `#/home/<handbook>/dashboard` for a handbook). It shows what the agent keeps having to learn again in this project, where the handbook did not help, and whether a change made it better. The approved form is the prototype project-screen-v5 ([design/choices/approved/project-screen.md](../design/choices/approved/project-screen.md)). Opening the page makes no model call.

## The head

Under the top bar of the app, one row: the name of the project at the left, and two chips at the right.

- **The version chip** says which version of the handbook you look at, and lets you pick another one: "In the handbook: Version of 4 Dec", "Draft: <name>", or the name. When the files differ from every saved version, the first choice is "In the handbook: changed since <name>". Another version than the one in the handbook gets an amber border, and every tab shows that version.
- **The score chip** says "Score 64", or "No score yet". A version that is not in the handbook has no score, because the score comes from sessions on the files in the handbook. It opens Score.

Then six small cards, each with an icon, its name, and one fact: Intents (the count), Problems (the open ones), Tests ("2 of 4 pass" on the version you look at, or "Not tested"), Versions (the count), Map ("9 files"), Sessions (yours and the agents'). The card of the tab you are on has the amber border.

On Intents the title is one line about the project, from the step that finds the intents, or the name of the project. On the other tabs the title is only for a screen reader. One line under it says what the tab shows.

## The tabs

| Tab | Address | What it shows |
| --- | --- | --- |
| Intents | `#/project/<key>`, `/i/<intent id>` opens one | "N things the agent had to learn again and again", in two groups: "What <project> is" and "How to work on it". A row: the name, its meaning now, "asked in N sessions". Opened: the dated words of the person (each opens its session at that message), the files that many sessions read, one sentence about the handbook, one button ("See the fix" opens the problem, or "Open the test"), and links to the map, more problems, and tests |
| Problems | `/problems/<id>` | Where the handbook did not help, by type: Not followed, Out of date, Contradicts, Missing, Hard to find. Opened: what happened, the dated evidence, where, the rule, the intent, the fix. Then the folds Fixed, waiting to see, Works, Dismissed |
| Tests | `/tests/<id>` | Each question, what we expected, what the agent got, the time, the files it opened and the tokens it read, on the version you look at. Add a test, Suggest tests, Remove with Undo, Run |
| Versions | `/versions/<id>`, `/versions/new?fix=<id>`, `/versions/compare/<a>/<b>` | The saved copies of the handbook, newest first, with what changed and the test result. Make a draft from fixes, test a version, compare two, Use this version |
| Map | `/lanes?intent=<id>` or `/lanes?file=<path>` | The files in five lanes by how many links the agent follows from the start, with the intents on their home file and a mark on a file that a problem names |
| Sessions | `/sessions` | The sessions by day, yours and the agents', with the same agent instruction folded into one row. A row opens the session page |
| Score | `/score` | The score, when it was checked, from how many sessions, its three parts, and the sessions with a score |

Compare shows only the tests whose result differs, and the totals always count all tests. One result is better than the other when it passed and the other missed, else when it read 15 percent fewer tokens, else when it took 15 percent less time.

`?v=<version id>` on any address is the version you look at. The older Context map (`/map`), History (`/history`), and session (`/session/<id>`) pages keep their addresses.

## Which click writes, and which makes a model call

Every button says what it does and what it costs beside it.

- **Model calls:** Check again (reads the new sessions with the model, also to find the intents), Ask an agent for a fix (one agent run in a copy of the project, you see the diff first), Run the tests (one call per test with no result, the count is in the button). Each needs a click. No key starts one.
- **Writes, no model call:** Write the fix (writes the file and saves a new version), Use this version (first says which files it writes, never deletes a file), Save as a draft (only in the version store, the handbook does not change), Dismiss and Put back, Add a test, Remove a test (after 6 seconds, with Undo).
- **Free:** opening any tab or row, Suggest tests, Compare, the map of another version.

## Proof

`npm run check`, and the screenshots of each view from the fixture `tests/e2e/fixtures/project-screen/screen.json` (the made-up project "tides"): in development, `http://127.0.0.1:<port>/?fixture=1#/project/tides-abc123` shows it with no server data. The repeatable proof is `e2e:project-screen` ([code.md](code.md)).
