# Ask the handbook proof

Run by `npm run e2e:ask`. One test handbook with an up-to-date fact index in a temporary data folder
(`/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-ask-request-cuXgPR`). The model runner is the stub runner: one fixed answer, no model call. The embeddings run with the local
model of embed.py.

Result: all checks pass. Ways checked: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.

## Checks

- PASS: The fact index of the test handbook is up to date, so a capture makes no build call
- PASS: request-create answers the row and its revision (request-2026-12-16T20-42-31-598Z-a84321d9)
- PASS [1]: The request is a session package in the text folder, with kind request, the words as its text, and the first line as its title (kind request, title "The laptop needs a restart each month now, not each week.")
- PASS [1, 2]: Sessions lists the request at the top, as new, with the Request mark and its words as the title (status new, state done, request true, title "The laptop needs a restart each month now, not each week.")
- PASS [1]: The preview of the request says request
- PASS [2]: The capture of the request ends with a capture folder and no error (<run>/data/asks/traces/request-2026-12-16T20-42-31-598Z-a84321d9/capture-2026-12-16T20-42-31)
- PASS [3, 4]: The capture makes exactly one model call, the request call, and no Preanalyse, extraction, or build call (request)
- PASS [4]: No claude -p call
- PASS [3]: The extraction stage is skipped, with no call, and its summary says so (done: Skipped: a request goes to the proposal in the words of the owner, with no extraction call)
- PASS [3]: No preanalysis: preanalyse.json is null and the state folder has no maps/
- PASS [3]: units.json holds one piece, the words of the request, and request.json marks the capture
- PASS [5]: The prompt is the request prompt: the owner asks, the words of the request, the operations, and the selected lines
- PASS [5]: The prompt keeps the writing rules of rules.md, and has no keep line and no drop line
- PASS [6]: The proposal is proposed, changes workflow.md, and has a diff (proposed, ["workflow.md"])
- PASS [6]: The operations are one update and one supersede, and both apply (update f1, supersede f4)
- PASS [6]: The selection of the request names its related lines (related ["f1","f4"])
- PASS [6]: The review page reads the proposal as any other (1 piece)
- PASS [6]: The row of the request now has a proposal to review (captured, proposed)
- PASS [7]: Accept writes workflow.md: the new restart line, and no line about the notes (["workflow.md"])
- PASS [7]: The fact index has the new fact, and no current fact of the old restart line or of the notes (f1: The laptop needs a restart each month. | f2: The server runs the viewer. | f3: The standup is on Monday at 9:00.)
- PASS [7]: The fact index stays up to date after Accept
- PASS [8]: A request with no related line makes no model call (0 calls)
- PASS [8]: It ends as no-change with nothing: true, and the handbook does not change (no-change, nothing true)
- PASS [8]: The row of that request reads as captured with nothing: true (the viewer says Nothing to change) (captured, {"status":"no-change","changed":0,"nothing":true})
- PASS [9]: After Ask, the new row says: Your request. The proposal comes here. A captured request row does not (["Your request. The proposal comes here."] ["Your request. The proposal comes here."])
- PASS [9]: The Ask dialog has only the title, the textarea with its placeholder, Cancel, and Propose changes (<div data-ask="true"><h2 class="mb-3 text-[15px] font-semibold">Change the handbook</h2><textarea id="ask-text" aria-label="Change the handbook" placeholder="What should change in the handbook?" rows="4" autofocus="" class="w-full resize-none rounded-lg border border-line-strong bg-background px-3 p)
- PASS [10]: The requests, the captures, the handbook, and the state folder are all under the temporary folder

## The request

```
The laptop needs a restart each month now, not each week.
Remove the line that Ana takes the notes.
```

The model calls of the stub runner, by label: request.

## The related lines

A line relates when its meaning score is at least 0.6, or when it shares a rare word with the request.

- The request: related ["f1","f4"], best meaning scores {"f1":0.836,"f4":0.665,"f3":0.507,"f2":0.491}
- "Order oat milk for the office kitchen before Friday.": related [], best meaning scores {"f3":0.545,"f1":0.497,"f2":0.439}

## The prompt of the request call

```
You keep a handbook. The owner of the handbook asks for the change below. Do it. Change only what the request names.

Below is a part of the handbook. First, in full, the index.md of the top folder and of each folder on the path of the files shown. Then, in `<folders>`, one line for each other folder that has an index.md: its path, its title, and its first line. Then the files that hold facts close to the contribution, as their heading lines with the lines of those facts under them, exactly as in the file. Each line has an id: the id of its fact. Other lines of these files are not shown. Use it to find the place and to see what the handbook already says. The index.md of a folder says what goes under it and in which form. The request takes the place of the contribution. The owner decides what the handbook holds, so do not judge whether the change belongs in it. Keep the other lines as they are, and keep in a changed line what the request does not name. A line that the request removes is a supersede by its fact id, or an update with empty new_text when it has no fact id. If the handbook does not hold what the request names, change nothing. A new subject gets its own file, with headings, lists, and tables. Put related lines together under a heading. Write each fact in the fewest words, in the form of the file. Never write a fact ID in the text.

You have no tools. Answer with one JSON object only, with no other text:
{"operations": [<operation>, ...], "summary": "<two sentences: what you changed and why>"}

The operations:
- {"op": "update", "id": "<fact id>", "new_text": "<the new line>", "fact": "<the new fact in one sentence>"}: new_text replaces the line of the file that states the fact, without its list marker. Keep in it what stays true of that line.
- {"op": "update", "file": "<path>", "span": "<exact text of the file>", "new_text": "<new text>"}: the same for text that has no fact id, for example a heading or a line of an index.md. An empty new_text removes that text.
- {"op": "supersede", "id": "<fact id>"}: the fact is false or old, and nothing takes its place. Code removes its span.
- {"op": "add", "file": "<path>", "after": "<fact id>", "text": "<new text>", "fact": "<the new fact in one sentence>"}: the text goes on a new line after the line of that fact. With "section": "<heading>" in place of "after", the text goes at the end of that section. With "after_span": "<exact text of the file>", after the line that holds it (for an index.md). With none, at the end of the file. Start the text with "- " when it is a list item.
- {"op": "new_file", "file": "<path>", "text": "<the whole file>", "facts": [{"fact": "<one sentence>", "span": "<exact text of the new file>"}]}
- {"op": "remove_file", "file": "<path>"}: code removes the whole file, also an index.md, and its facts.
- Each add, each new_file, and each remove_file names its "file", also an add after a fact id. Only an update or a supersede by a fact id has no file.
- A fact that the contribution makes false does not stay beside the new fact: update it or supersede it.
- When a subject goes from the handbook, remove its files with remove_file, and the lines that link to them in the index.md files with an update with empty new_text.
- If nothing must change, "operations" is [].
- If you must see the full text of a file, answer only {"need": ["<path>", ...]}. You get those files, and then you answer with the operations. Ask only one time. Before you write a new file under a folder of `<folders>`, ask for its index.md.

<view>
<file path="index.md">
# asks

- [workflow.md](workflow.md): how the team works.
</file>

<file path="workflow.md">
# Workflow
## Machines
f1: The laptop needs a restart each week.
f2: The server runs the viewer.
## Meetings
f3: The standup is on Monday at 9:00.
f4: Ana takes the notes of each meeting.
</file>
</view>

<request>
The laptop needs a restart each month now, not each week.
Remove the line that Ana takes the notes.
</request>
```

## workflow.md after Accept

```markdown
# Workflow

## Machines

- The laptop needs a restart each month.
- The server runs the viewer.

## Meetings

- The standup is on Monday at 9:00.
```
