# The page of one session

The page answers one question of the person: "what did my agent read in this session, and was it a lot?". It is at `#/project/<report folder>/session/<session id>`, inside the pages of the project, in the look of the viewer. The transcript of a session on the Sessions tab of the project screen leads here. The way back, "Sessions", goes to that tab (`#/project/<key>/sessions`). The page says "the project screen", never "Dashboard". Opening it makes no model call.

The data comes from show-context, which stays its own tool and its own repo. The viewer uses it as a library: it finds the show-context command on PATH, takes the folder of the tool behind it, and runs `parseTranscript` of its `src/show-context.mjs` in a worker thread. `viewer/server/session-data.ts` turns the result into a small view, and `viewer/src/session-page.tsx` draws it. Why a library and not the page of the tool: the person stays in one place with one look, and the tool can change on its own. Why a worker thread: the module of the tool is loaded fresh for each read (a new version counts at once), and an error, an exit, or a hang of the tool ends the worker, never the viewer. The worker reads the saved chat itself and sends back only the small model, so the server thread never holds the chat. One worker runs at a time in the viewer: a second request for the same chat shares its read, and at most 4 other reads wait; a read past them gets "The viewer reads other sessions now. Try again in a moment." (`tool-failed`).

## Two numbers of "tokens read"

The two tools count different things, so either number can be the larger one:

- The report of the context analysis (context-health, the Dashboard row) counts the **files read**: by the Read tool and by commands that print a file, by the main agent and its subagents, each read again counted again, with tokens estimated from the characters. Searches are not in it.
- show-context counts **everything the main agent read**: files, searches, listings, skills, web pages and tools, measured from the growth of the input. Subagents are not in it.

The page names each number by what it counts: "28,015 tokens: all that the main agent read (files, searches, tool output)", and, when the report lists the session, "24,191 tokens: files only, workers included". One line under them says why the count of the project screen can differ. An open session or one that is not analyzed has only the number of the main agent. The Dashboard row says "tokens of files read".

## What it shows

- **The head**: the title of the session (the title of the report, else its first message, shortened; a session that the report does not have takes the title of the head of its saved chat, the one of its Dashboard row, so a row and its page never disagree), the day and time as the Dashboard writes them, how long it lasted, "Not ended yet" when the session is open in the folder of the project (the word of Review and of the Dashboard row for this state), and one calm word for where the session stands in the report: "In the score", "Analyzed, no score yet", "In the report, not analyzed", "Newer than the report", "Not in the report", or "Not analyzed yet" with no report (`report` of the view). When the estimate of an analysis names the session, the head says the word of its row on the Dashboard instead, with the same calm word: "Waits for an analysis" when an analysis reads it now, or, for a session that the report does not have, why an analysis leaves it out, such as "One message only, not analyzed" (`analysis` of the view). The server takes it from the same estimate as the rows (`sessionMark` of `viewer/server/health.ts`, `analysisMark` of `viewer/server/contract.ts`): a kept estimate of the same report answers at once, and an older one is asked again behind it. Why: a row said "Waits for an analysis" and its page said "Newer than the report". "In the score" has the green dot of the row of the Dashboard before it: one mark for one meaning on both pages. Why: the page never said if the session counts. Then the totals in one panel: the tokens read by the main agent, in how many reads, for how many messages (and commands and background tasks); the tokens of files read of the report; the tokens that load at the start with the share of the project files; and the tokens in the context at the end (or now), with the compactions. One word for this count: reads. Under the numbers a closed part, **How these are counted**, holds the notes: a read of the main agent is an estimate, why the same read can show two numbers, and why the number of a start file can differ. Why closed: three paragraphs of method stood in the panel over the data, and the Dashboard has How this is scored in the same place.
- **Your messages and what the main agent read**: each turn in order, with its time (with the day when it is not the day of the turn before), and the sum of its reads. A turn is a message of the person (numbered), a command that the person ran with `!` ("You ran a command"), its output, or a background task that finished (not counted as a message). Raw tags of Claude Code never show: pasted text keeps its words. Under each turn, what the agent read: Read (a file, also when a shell command printed it), Search (with its command), Skill, Web, or Tool (an MCP tool), each with its tokens. A file that the report knows as a context file has the calm mark "context file" (`Word` of `page-kit.tsx`). The mark is no link. Why: a link on each read would put the same way to the Context map on the page many times, and the map has no place of one file to open. Its tooltip says what it is: "A context file of this project. The Context map lists them." A file that a shell command named with a variable (`$f`), or that show-context could not name, shows as the command. Several files of one command show by their names and their folder. A read of 5,000 tokens or more has its tokens in warn, and a turn whose reads add up to 20,000 tokens or more has its sum in warn: the same warn and weight as the word Heavy of the Dashboard. A message with no read says "No reads". A command, its output, and a task say nothing there. A long message shows four lines with "Show the whole message". A turn shows six reads, then "N more reads". The page shows 30 turns, then "30 more messages". What the person opened (more messages, the reads of a message, a whole message) is open again when the person comes back to the page (`usePlaceState` of `viewer/src/keep-place.ts`). A compaction shows as one line before the next turn.
- **Heaviest reads of the main agent**: the ten sources with the most tokens in the whole session, with how often they were read, and a bar for their size. A phone shows the first four, and "6 more". No row has a name that says nothing (".", "2 files").
- **Loaded at the start**: the sum of the start with its unit in the head ("57,085 tokens"), then the parts. On a phone the part is closed at first: its head, with the sum, is the handle (`Fold` of the kit). In full: the parts (the system prompt, the tools, the instruction files with their tokens, the skills, the MCP instructions, the hooks, and more). A file in the folder of the project has the mark "project file". The tokens of the project files are said one time, in the panel of the head. Why: the part said both sums again right under the panel.
- **View transcript**: one quiet button. It opens the live show-context transcript inside the project navigation. Dashboard findings open the matching read or a verified main-agent message. A stale or ambiguous target reports that the exact occurrence is unavailable. The project, session, and occurrence stay in the gcontext address, so the link can be opened again directly.

Paths under the folder of the project are relative, paths under the home folder start with `~`, and the scratchpad of a Claude Code session is `scratchpad`. Numbers are written as on the project screen (1,234). How these are counted says that the tokens of a read of the main agent are an estimate from the growth of its input.

On a narrow screen the order is: the head, the heaviest reads, the messages, then what loaded at the start.

## The start, in the numbers of the project screen

show-context measures the whole first request of the session and splits it over the parts by their length, so its number for one file is a share of that measure. context-health counts a file from its characters (length divided by 4). The two differ (CLAUDE.md of bjjgym: 1,957 and 1,364). When the session is in the report and it loaded each start file that the report counts, the page shows the number of the report for each of them, the total with the words of the project screen ("tokens of your project files load at the start of every session"), and one line: "Your project files are counted as on the project screen, from their length. The measure of this session splits the whole start by length, so its number for a file can differ." The measure of the session stays in the tooltip of the file. Else (a session that the report does not have, or one that ran when the start files were other files) the page shows only the measure of the session, and says so: "57,085 tokens load at the start, 1,364 of them your project files, by the measure of this session". Why: a bjjgym session of 29 Nov showed 1,364, the number of the report, though CLAUDE.md changed on 28 Nov, and a faithmap session said 715 while its own list showed 657. When the project has a gcontext handbook, the Hooks part says "Holds the start page of your handbook" and names that page with the number of the report. The lists of numbers have "tokens" at the right of their head. A message is cut at 20,000 characters, and then points to View transcript for the rest.

## An open session

When the session is open now, the page reads it again every 5 seconds while its tab is visible, and at once when the tab comes back. The server keeps the view of a transcript while the file keeps its time and its size, so a poll of a session that did not move reads nothing again, and a transcript that grew is read again. A failed poll keeps the page as it was. A poll waits while a read of the page still runs.

## Limits

A saved chat over 200 MB is refused with its size in the sentence (a chat of 31 MB takes about 175 ms). A read that takes more than 30 seconds is stopped. The worker has at most 4 GB of memory.

## What it refuses, with a code

The action `session-view` takes `{ project, session }` and answers the view, or `{ error, code }` with HTTP 400. The page decides by the code, never by the words:

| code | when | the page offers |
| --- | --- | --- |
| `not-ours` | not a session of the project (not in its report, not open in its folder, and no saved chat in the Claude projects folder of the project), no report, or no valid id | All projects |
| `no-transcript` | the saved chat is not in the Claude projects folder, or a link leads outside it | All projects |
| `no-tool` | show-context is not on this Mac | the sentence that installs it, with "Copy for your agent" as the one filled button of the state, Try again, All projects |
| `tool-form` | the module of the tool has another form | View transcript, All projects |
| `too-large` | the saved chat is over the limit | View transcript, All projects |
| `tool-failed` | the tool threw, ended, ran out of memory, or took too long | View transcript, Try again, All projects |

An error with no code (the server did not answer) offers Try again. The error has the form of every page of a project (`PageError` of `viewer/src/page-kit.tsx`): one sentence, then the actions. The session id must match `^[A-Za-z0-9][A-Za-z0-9._-]*$`. The transcript is read only in the Claude projects folder (`$CLAUDE_CONFIG_DIR/projects`, else `~/.claude/projects`): in the folder that the report names for the session (a worktree has its own one), or in the folder of the project. `gcontext serve` has no such action: it answers 404.

## States

- Loading: the spinner of the viewer and the way back.
- Error: by its code, as above.
- Empty: "This session has no message yet."

The frame, the panel of the totals, the numbers, the lists with hairlines, and the buttons are the shared pieces of the pages of a project ([design/code.md](../design/code.md)). `viewer/src/session-page.css` has only what this page has alone.

## Proof

`npm run e2e:session-page` (`tests/e2e/session-page.ts`) makes a small transcript and a report in a temporary folder, reads them through the show-context of the machine, checks the kinds of turns, the counts, the names of the numbers, the refusals and their codes, stand-in tools that are of another form, throw, end their process or never end, the limit of size, a transcript that grows, what the page draws (also the errors by code), and the action through the route. Every check of a date holds in any time zone. It writes `tests/e2e/artifacts/session-page.md`. It needs show-context on PATH.
