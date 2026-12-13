# How gcontext works, in detail

The current user page is [How it works](../../manual/how-it-works.md).

gcontext sits between the sessions of a coding agent and a handbook: a folder of Markdown files with what the agent needs to know about a project. It works in two directions.

- **Write:** when a session is finished, gcontext reads it, takes out what your rules keep, and proposes changes to the handbook files. A new handbook on this machine accepts the proposal by itself: `gcontext` shows each change, and `gcontext undo` takes the newest change back. With `"review": true`, in a handbook of an earlier version, and on a server without Automatic capture, you accept or reject the proposal.
- **Load:** at the start of each session, a hook of the project gives the agent the root `index.md` of the handbook and the rules of use. With a handbook on a server (`gcontext connect`), the agent then opens the files through the MCP door of the server. With a handbook on this machine (`gcontext load <name> --on`), it opens them with its own tools, and a guard asks you before a file tool writes there. While the handbook is new, the start text also asks the agent to offer the setup. The agent then follows the seed skill: it reads a project with code, or it asks the user about a new project, and it writes the first files. See [load.md](load.md).

```
write:  agent sessions --> reader --> Preanalyse --> extraction --> proposal --> Accept (by itself, or you) --> handbook
load:   handbook index.md --> start hook (Claude Code) or block in AGENTS.md (other agents) --> agent --> MCP door (server) or file tools (this machine)
```

## The parts

| Part | What it does | Where it is |
| --- | --- | --- |
| Handbook | Folders and Markdown files. Each folder has an `index.md` guide: what the folder holds and where new information goes. | Any folder that you choose. |
| Rules | What a session adds, what it drops, and how to write: one named line for each Keep or Drop rule, and a list of Writing rules. You edit them. | `rules.md` of the handbook folder. A handbook of an earlier version, or one that the viewer made: `~/.gcontext/<name>/rules.md` |
| Lines of gcontext | Three Drop lines and two sentences that every capture of every handbook reads: no repeat of the handbook, no secret, and no copy of data that lives in another system. | `src/gateway/extraction/gcontext-rules.md` |
| Settings | The handbook folder, the reader, the model, the start time. | `~/.gcontext/<name>/settings.json` |
| Reader | Reads the session records of one agent where the agent saves them. `claude-code` reads the Claude Code transcripts of the project. | `src/readers/` |
| Fact index | One entry for each line of information of the handbook, with a local vector. A capture uses it to find the lines that are close to new information. | `~/.gcontext/<name>/fact-index/` |
| Model runner | Answers the model calls of gcontext. `claude` runs `claude -p` with your Claude Code login. | `src/models/` |
| Viewer | The local web app where you see the sessions, capture them, and review the proposals. | `gcontext viewer` |
| Server | The viewer, the register and the text send of any agent ([conventions.md](conventions.md)), and the addresses of the hooks, the records, and the MCP door of the agents on other machines. See [A handbook on a server](server.md). | `gcontext serve` |

## Sessions

The `claude-code` reader reads the transcripts that Claude Code saves for the project. Each conversation has one row. A pause does not create another row. Automatic compaction summaries do not count as new work.

- No time decides when a conversation is ready. You can capture its new messages at any time. One conversation is one row, also when it lasts two days, and each capture is one part of it.
- **The captures of the hooks.** On this machine, the hooks of a handbook with the key `rules` or `review` in `settings.json` capture each session in the background: when it ends, before a compaction, and at the next start for a session that a closed terminal left. One capture runs at a time in each handbook. A failed capture runs again at the next start, at most 3 times. A session that gave nothing runs again only after new messages. `gcontext off` stops it, and `gcontext log` shows it.
- **Automatic capture on a server.** A switch on the card of an agent, on the Agents tab, off by default. When it is on, the client of the agent says when a session is ready, with a "ready" mark on a send that it already makes. The server then captures the new messages and accepts the proposal by itself, one capture at a time for the whole server. The Claude Code client sends the mark when the conversation ends (also after `/clear`), at compaction, and after 100 new messages. The row says "automatic" and why, for example "part 2: automatic, the conversation ended". A refused automatic capture (no first fact index, a lock) shows its message on the row, and the next mark tries again. See [conventions.md](conventions.md#the-ready-mark).
- **One job at a time in each handbook.** A capture, a build of the fact index, an Accept, a save of the rules, and an Undo of a direct change never run at the same time in one handbook. A job in one handbook never blocks another handbook. A mark, a switch, Ask why, Reject, Discard, and an edit of a source never wait for a capture. When an action must wait, the viewer names the job, for example: A capture of "Recurring almost full warning" runs. Accept waits for it. The action then runs by itself when the job ends, or you click Cancel. A mark on a proposal waits for the Accept of that same proposal, and then says that it was not saved.
- A lock of a handbook whose process is gone (a capture that was killed, a server that stopped) does not block: the next capture moves it aside and runs. A build of the fact index whose process is gone shows Stopped, with Build again.
- The old cut reader (`claude-code/2`, records from before 2026-11-04) still cuts at a quiet gap of 30 minutes, and **Close session** still closes one of its sessions.
- The next capture processes messages that no earlier capture processed. Up to 24,000 characters of earlier messages can supply context. Each extracted piece must cite a new message.
- Accept or reject the current proposal before the next capture. Rejection keeps its messages processed. A failed extraction or a failed proposal leaves its messages available for a new capture. A failed index update has its own retry: `gcontext retry <name> <proposal>`.
- Old captures stay in History. The new reader uses their saved messages to avoid processing them again. It stops if a captured message changed or is missing.
- Conversations with no activity after `since` do not show. Messages before `since` supply context only. Packages still use their session start time.

## The fact index

`gcontext build <name>` reads the content files of the handbook. The `index.md` guides give no facts. Code makes one entry for each line of information: a line that is not blank, not a heading, not a code fence, and not a table separator. The fact and its exact text are the line without its list marker. The section is the `#` title of the file, then the heading path, for example `Leipzig trip > Hotel`. Then a small local model makes a vector for each entry from `file > section: line`. No model call runs: a full build of a handbook of about 100 files takes about 15 seconds, most of it for the vectors.

With `"factIndex": "claude"` in `settings.json` (the old build, kept as an off switch), one model call for each folder writes one entry for each fact: the fact in one sentence, the exact text in the file, its section, and search words. A change of `factIndex` makes the next build or capture build the whole index again with the new way. The rest of this section is the same for both, except where it names the calls.

`gcontext init` makes the first index of a new handbook, by code. In an older handbook, or with `"factIndex": "claude"`, run `gcontext build <name>` once, before the first capture. A capture never builds the first index: until the first build ends, a capture stops before any model call and says to build the fact index first. A handbook with no content file gets its empty index at once, with no call, and needs no build.

In the viewer, the Handbook tab has a **Fact index** button at the top right. A dot on it shows the state: yellow not built, blue building, red failed, no dot when built. A click opens the panel: the cost and **Build** before the first build, the progress during it, then the facts of each file, the last update, and the report. Before the first build, the Capture screen of a session shows only **Build the fact index first** and the same Build.

`gcontext build <name> --dry` makes no model call and changes nothing. By code, it shows the files to read and 0 calls. With `"factIndex": "claude"`, it shows the planned calls, the files to read, the prompt characters, and a time estimate. The estimate is rough: about 20 seconds for each call, plus one second for each 350 characters of its prompt, with 5 calls at the same time.

A build by code reads every changed file again, and also a file whose entries differ from its lines (for example a line that a proposal wrote). A line that did not change keeps the id of its entry. The Claude build saves each group of files as soon as its call passes. A failed call does not stop the other calls. At the end, the build names each file that failed and why. Run the build again: it sends only the calls of the files that failed or changed. A file with no fact is fine, for example a template with only placeholders. The build keeps it with no facts and reads it again only when its text changes. The build folder (`builds/<time>/` of the state folder) holds the progress of each call in `status.json` and the report in `build.json`. `fact-index/updated.json` notes the last update of the index: when, by a build or by a capture, and its calls. The report has the facts of each file, the files with no facts, the files that failed and why, the calls, the time, and the tokens. `gcontext build` prints the same report.

After the first build, captures update changed files by themselves before making a proposal. Unchanged files keep their fact IDs and vectors. A folder guide change updates its group. Old indexes get guide metadata on their first update. An accepted proposal updates the index by itself.

A failed index update in a capture stops the proposal. The groups that passed stay saved. Use **Retry capture** in the viewer, or `gcontext retry <name> <proposal>`, to retry with the saved session. The retry sends only the missing index calls. A retry makes model calls. A saved rule change uses its own **Retry capture** action.

The proposal uses one copy of the handbook. Accept checks all included files, rules, and settings. If they changed, Accept stops and keeps the edit.

## One capture, step by step

1. **Read (code).** The reader turns the session into a numbered list of parts: user messages, agent messages, and tool calls. It leaves out what the reader excludes, such as the contents of secret files.
2. **Preanalyse (optional, 1 call).** The model reads only the session, not your rules and not the handbook. It says what happened, the topic, and up to three changes and three research findings. You use it to choose what to capture. Nothing changes. Run it in the viewer, or with `gcontext preanalyse <name>`: one call for each session with no Preanalyse, or with an older one (for example, the session changed after it). A session over the size limit is refused, with no call. A failed or refused Preanalyse does not run again by itself: `gcontext preanalyse <name> <session>` runs one session again.

The capture has two steps:

1. **Extraction (1 call, and 1 correction if the answer is not valid).** The model reads the session, your rules, the lines of gcontext, and the folder guides. The Drop lines start with the three lines of gcontext: `in-handbook`, `secret`, and `data-elsewhere`. Then come the Drop lines of your rules. It answers with:
   - **pieces:** short texts, each with its best Keep line or no Keep line, its type, and supporting quotes from the session;
   - **discards:** what it dropped, each with its Drop line or a reason.
2. **Proposal (1 call for each group of pieces).**
   - Code finds the facts of the fact index that are close to each piece.
   - Code makes a view of the handbook: the full folder guides, the headings of the other files, and the close facts under their headings.
   - The model reads the pieces, the view, and your Writing rules, as sentences. It answers with operations: `update` (change a line; with empty text it removes a line with no fact, such as a line of an `index.md`), `supersede` (remove a line that is now false), `add` (add a line), `new_file`, or `remove_file` (remove a whole file, also an `index.md` other than the root one). A removed file shows in the proposal with its old text. At Accept the file goes, its facts leave the fact index, and a folder with no file left goes too.
   - Code applies the operations to a copy of the handbook, not to the real one.

The viewer shows the changes for each file, before and after Accept. `gcontext log` shows them as lines.

- **Accept**, by itself or by you, writes the copy into the real handbook and updates the fact index. It works only if the files did not change after the proposal.
- **Reject** changes nothing.
- **Undo** (`gcontext undo`) gives the files back as they were before the newest change, and puts the fact index back. It refuses when one of these files changed later.

A capture of a normal session makes 2 model calls: one extraction and one proposal. A long session makes more. It takes up to three minutes.

## Ask the handbook

The page **Handbook** of the viewer has a **Change** button that opens the **Change the handbook** dialog. Write the change that you want, for example "Remove the line about the weekly laptop restart", and click **Propose changes** to start a proposal for review in Sessions.

1. **The request.** Ask keeps your words as a session in the text folder of the handbook, `<state folder>/text/<session>.json`, with `"kind": "request"`. The viewer goes to **Sessions**. The request is a new row with the mark **Request**, and its first line is the title. Its capture starts at once and shows its progress there.
2. **No Preanalyse, no extraction.** Your words are the one contribution, as they are. Your Keep and Drop lines do not apply: you decide.
3. **The related lines (code).** Code finds the facts of the fact index that relate to the request: a close meaning, or a word that few facts share. With no related line, the request ends with **Nothing to change**, and no model call runs.
4. **Proposal (1 call).** The model reads the request, the view of the handbook, and your Writing rules. The prompt tells it to do the change, and to change only what the request names. It answers with the same operations as a capture: `update`, `supersede`, `add`, `new_file`, or `remove_file`.

The result is a normal proposal: the same review, Good and Bad marks, **Accept**, and **Reject**. Nothing changes before Accept. A request can remove a whole file with `remove_file`, and the line that links to it in a guide. A file that changed since the last build gets its build first, as in a capture: that adds model calls.

## What decides the result

| What | Where | Acts on |
| --- | --- | --- |
| What a session adds and drops | `rules.md`: Keep and Drop | extraction |
| What no handbook keeps, and the two general rules of the extraction | `src/gateway/extraction/gcontext-rules.md`, the lines of gcontext | extraction, in every handbook |
| How and where the proposal writes | `rules.md`: Writing; the `index.md` guides | proposal |
| One call for all pieces, or one call for each piece | `settings.json`: `grouped` | proposal |
| The general frame of the Preanalyse and of the extraction: the answer format, the five piece types, the quotes | prompts in the code | every handbook |

Your part is `rules.md`, `settings.json`, and the guides. The prompts in the code and the lines of gcontext are the same for every handbook.
