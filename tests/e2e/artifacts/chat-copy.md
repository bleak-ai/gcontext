# Chat copy proof

Repeat: `npm run e2e:chat` (`tsx tests/e2e/chat-copy.ts`). Exit 0 only when every check passes.

"Any chat app", a client of the conventions: the client `chat-copy`, "Chat app, copy and paste", a normal client. A person adds an agent of it with a name. Its block has the template of every client plus the actions of its client file: copy the handbook, copy the report prompt, paste the report. The handbook text holds the guides and then the other files, whole, within a budget of 40,000 characters; the files that do not fit are listed at the end.

The real CLI runs `gcontext serve` with the default budget, then `gcontext viewer` with a small budget of 1708 characters (`GCONTEXT_CHAT_BUDGET`, for the proof only), on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, and Claude. The calls of the page are plain HTTP requests. No capture, no Preanalyse, no model call. `<run>` is the temporary folder.

The one allowed case over the budget: the guides always go in, so a set of guides larger than the budget gives a longer text, with every other file in the left-out list (check 15).

The ways it can fail are at the top of tests/e2e/chat-copy.ts, written before the code. Each check names the ways that it covers.

## Latest run: 21 of 21 checks pass

- PASS 1. Add an agent with a name: ChatGPT gives the agent chatgpt of chat-copy that reads and sends, and Claude app gives claude-app; an empty name, a name with no letter, a name that is taken, and the client curl (a command) are refused and write nothing (ways 10, 11).
  - ChatGPT gives {"schema":2,"id":"chatgpt","label":"ChatGPT","client":"chat-copy","does":"both"}. "  Claude   app " gives claude-app with the label "Claude app".
  - Refused: Give the agent a name, for example ChatGPT. | The name needs a letter or a digit. | The handbook has an agent chatgpt already. Give another name. | The client curl connects with its command. Run the command where the agent runs. | The handbook has an agent chatgpt already. Give another name.
- PASS 2. The addresses of an agent: the handbook text and the report prompt of chatgpt answer; an agent that did not register gets 404; an agent of the client curl that reads gets 409; the old addresses /chat/<name>/start and /chat/<name>/send are gone (ways 12, 33).
  - GET /chat/notes/chatgpt/start: 200, 2108 characters. GET /chat/notes/chatgpt/report: 200. An agent nobody: 404 No agent nobody for the handbook notes. Register it first: curl -X POST <server>/agents/notes -H 'content-type: application/json' -d '{"id":"nobody","client":"curl","does":"read"}'. A Claude Code agent runs gcontext connect on its machine. An agent of curl: 409 The agent script uses the client curl, not chat-copy.
  - The old addresses: 404, 404.
- PASS 3. Default budget, all files fit: the handbook text of notes has the purpose, how to read it, the guides first (the root guide first), then every other file in path order, each one whole; no left-out section; no word of an attachment; within 40,000 characters (ways 1, 2, 3, 6).
  - The text has 2108 characters and all 7 files, in this order: index.md, beds/index.md, tools/index.md, beds/north.md, beds/south.md, misc/todo.md, tools/pump.md.
- PASS 4. Default budget, too many files: the text of big stays within 40,000 characters, every file in it is whole, and the left-out list is exactly the files after the first one that does not fit, with its line (ways 3, 4, 6).
  - big: 31 files of 58114 characters. The text has 39968 characters: the guide and 20 files. Left out: docs/f21.md to docs/f30.md (10 files). The fit line says: 21 of 31 files fit in one paste. The chat does not see the other 10. When it needs one, it asks you, and you paste it from the Handbook tab.
- PASS 5. The exclude paths, the hidden files, and the links out stay out of the text and the left-out list (way 7).
  - Not in the text or the left-out list: drafts/ and private.md (exclude of settings.json), .hidden.md, .git/, beds/.cache.md (hidden), linked.md and linked-folder/ (links out).
- PASS 6. The report prompt: each keep line, drop line, and writing rule of rules.md, the purpose, no {{ (way 8).
  - The report prompt has 22 lines.
- PASS 7. A handbook with no rules.md and no guide: the handbook text and the report prompt work, with no {{ (way 9).
  - bare has no rules.md, no index.md, and a folder with no guide. Its texts are in the artifact below.
- PASS 8. The report through POST /text/notes/chatgpt keeps a session; the row shows in Sessions as new and done, ready to capture (way 13).
  - The send answered 201 {"session":"2026-11-16T14-45-33-501Z-76945a67c186","state":"new"}. The row shows in Sessions as new and done, from the agent ChatGPT.
- PASS 9. The block of chatgpt: the client chat-copy, its three actions with the addresses of chatgpt, the info address of the copy step and its fit line (all 7 files), the two calls with their seen times from the log for chatgpt only, and the test texts of the Test; the report prompt and the fit line are not logged (ways 12, 14, 30, 32).
  - The log of chatgpt: {"start":{"last":"2026-11-16T14:45:32.927Z","count":2},"send":{"last":"2026-11-16T14:45:33.502Z","count":1}}. claude-app has no log: the copies of chatgpt count for chatgpt only.
- PASS 10. A handbook with no agent of chat-copy has no chat block; its Add an agent offers chat-copy first, and New handbook gets chat-copy first (ways 15, 17).
  - strict, with no agent, has the blocks [] and no chat block. Add an agent offers chat-copy, claude-code, connector, curl.
- PASS 11. The client file and the built page: the actions of chat-copy, with the info address, pickFirst, the prefix /chat, and local; the page has the steps, the status texts, the info line, Add an agent with its cards and the name field, and New handbook picks the clients with pickFirst; no + Add an agent, no download, no old block, no ID chat-copy in the page (ways 16, 17, 31).
  - The actions of clients/chat-copy/client.json: Copy the handbook [Copy the handbook]; At the end, copy the report prompt [Copy the report prompt]; Paste the report of the chat [Send the report]. The built page holds the steps, the status texts, Add agent with the name field, the info line, and the Start box (Start a handbook picks no client card since 2026-11-16); no + Add an agent button, no download, and no ID chat-copy or fit words in the page: they come from the client file and its info address. pickFirst true, prefix /chat, local true.
- PASS 12. A handbook with evidence: the block of its agent says that it takes no text, and the send gives 409 and writes nothing (way 18).
  - The send answered 409: The handbook strict has evidence in settings.json: a keep line needs a quote from a part of a kind. A text has no kind of part, so a capture would drop every piece. This handbook takes no text.
- PASS 13. team-brain with an agent of chat-copy keeps the package inbox block (way 19).
  - team-brain with the agent chatgpt has the blocks agent:chatgpt, unregistered.
- PASS 14. A small budget on gcontext viewer: the guides of notes stay, the later files are left out whole, the left-out list is right, the text is within the budget, and the fit line of the block says so through the loader of client routes (ways 3, 4, 5, 6, 29, 30).
  - Budget 1708: the text has 1652 characters, the 3 guides and 2 other files. Left out: misc/todo.md, tools/pump.md. The fit line on gcontext viewer says: 5 of 7 files fit in one paste. The chat does not see the other 2. When it needs one, it asks you, and you paste it from the Handbook tab.
- PASS 15. A guide larger than the small budget: the guide goes in whole, every other file is in the left-out list; the text is over the budget, the one allowed exception (ways 4, 5).
  - The guide of wide has 3809 characters, more than the budget of 1708. The text has 4513 characters: the whole guide, and a.md in the left-out list. This is the one case where the text is over the budget: the guides always go in.
- PASS 16. A local handbook on gcontext viewer: Add an agent writes the agent file, the handbook text and the send work, the local block stays, and a send with the Origin of another site gets 403 (ways 19, 20).
  - gcontext viewer: Add an agent wrote agents/chatgpt.json, the handbook text answers, the send answered 201, a send with Origin https://example.com answered 403, and the Connection tab has the blocks agent:chatgpt, local.
- PASS 17. The proof stays in its temporary folders and makes no model call (way 21).
  - GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got no call. No handbook has a capture. ~/.gcontext and ~/gcontext-handbooks did not change.
- PASS 18. Remove on gcontext serve: the agent chatgpt of team-brain goes with its log, its session stays and still lists, its copy and its send are refused, its block goes, the package inbox block and the cards stay, and a count that waited does not write the log again (ways 22, 23, 24, 27).
  - DELETE /agents/team-brain/chatgpt: 200 {"removed":"chatgpt"}. Gone: agents/chatgpt.json, seen/chatgpt.json. Nothing else changed; the session text/2026-11-16T14-45-39-544Z-1fa3b7c16d34.json stays and lists in Sessions.
  - After the remove: the copy gives 404, the send gives 404 (No agent chatgpt for the handbook team-brain. Register it first: curl -X POST <s...). The blocks: unregistered; the cards: chat-copy, claude-code, connector, curl. 5600 ms later, no seen/chatgpt.json.
- PASS 19. Remove refuses an ID with .. or /, an unknown agent, an unknown handbook, and a foreign Origin, and writes nothing (ways 25, 26).
  - 404 for: .., ..%2Fsettings, a%2Fb, chatgpt/more, nobody, and a handbook nohandbook. 403 for the Origin https://example.com: Remove the agent from the gcontext page of this server.
- PASS 20. Remove on gcontext viewer: the agent of the local handbook goes, its session stays, the local block stays and has no Remove; the built page has the confirm step (way 28).
  - gcontext viewer: DELETE /agents/local/chatgpt gives 200; the 1 text of the local handbook stays. The blocks: local. Remove shows only on a block of state agent; the local block has state local. The built page holds the confirm step.
- PASS 21. gcontext serve with a copy of the catalogue that has no chat-copy folder: it starts, the Connection tab of notes works with the agent chatgpt as a block of an unknown client, Add an agent and New handbook offer no chat-copy, and /chat gives 404 (way 35).
  - GCONTEXT_CLIENTS_DIR is a copy of clients/ with claude-code and connector and curl only. GET / gives 200. The Connection view of notes has the blocks agent:chatgpt, agent:claude-app; chatgpt shows as a block of an unknown client, with no steps. Add an agent and New handbook offer claude-code, connector, curl.
  - GET /chat/notes/chatgpt/start gives 404: {"error":"Unknown address."}. GET /chat/notes/chatgpt/report gives 404.

## The block of the agent ChatGPT of notes, as the Connection view gives it

````text
ChatGPT · Chat app, copy and paste
For ChatGPT, Claude, or any chat app. You copy the handbook into a chat. At the end of the chat, you ask for a report, and you paste the report here.
1. Copy the handbook [Copy the handbook] /chat/notes/chatgpt/start · Paste it as the first message of a new chat. · info /chat/notes/chatgpt/fit: All 7 files fit.
   Then talk with the chat as long as you want.
2. At the end, copy the report prompt [Copy the report prompt] /chat/notes/chatgpt/report · Paste it into the chat. The chat writes a report by the rules of this handbook.
3. Paste the report of the chat [Send the report] /text/notes/chatgpt · Copy the full answer of the chat, and paste it here.
GET /chat/notes/chatgpt/start  copies the handbook  seen 2 (log)  · test: Click Copy the handbook.
POST /text/notes/chatgpt  sends a report  seen 1 (log)  · test: Paste any short text in the box Paste the report of the chat on this card, and click Send the report.
````

## The handbook text of notes, default budget (all files fit)

````text
# The handbook notes

In this chat, you work with the handbook notes: the knowledge and the know-how of notes, in folders and files. The handbook is below in this text.
Purpose: keep what a later chat needs to plan the garden.

## How to read the handbook

- Each file of the handbook starts with a line FILE: <path>, for example FILE: index.md.
- The guides come first. A guide, index.md, says what its folder holds. The other files come after the guides, in path order.
- Before you answer, find the files that matter for the question, and read them.
- When the handbook does not answer the question, say so. Do not guess.

## The files

FILE: index.md
# notes

The garden plan of the house. Folders:

- beds/: one file for each bed.
- tools/: how to use the tools.

FILE: beds/index.md
# Beds

One file for each bed of the garden.

FILE: tools/index.md
# Tools

How to use each tool of the shed.

FILE: beds/north.md
# North bed

MARKER-NORTH: tomatoes, with basil at the edge.

A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.

FILE: beds/south.md
# South bed

MARKER-SOUTH: clay soil, add sand in spring.

A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.

FILE: misc/todo.md
# To do

MARKER-TODO: fix the fence.

A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.

FILE: tools/pump.md
# Pump

MARKER-PUMP: open the valve before the switch.
A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.
````

## The handbook text of notes, budget 1708

````text
# The handbook notes

In this chat, you work with the handbook notes: the knowledge and the know-how of notes, in folders and files. The handbook is below in this text.
Purpose: keep what a later chat needs to plan the garden.

## How to read the handbook

- Each file of the handbook starts with a line FILE: <path>, for example FILE: index.md.
- The guides come first. A guide, index.md, says what its folder holds. The other files come after the guides, in path order.
- Before you answer, find the files that matter for the question, and read them.
- When the handbook does not answer the question, say so. Do not guess.

## The files

FILE: index.md
# notes

The garden plan of the house. Folders:

- beds/: one file for each bed.
- tools/: how to use the tools.

FILE: beds/index.md
# Beds

One file for each bed of the garden.

FILE: tools/index.md
# Tools

How to use each tool of the shed.

FILE: beds/north.md
# North bed

MARKER-NORTH: tomatoes, with basil at the edge.

A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.

FILE: beds/south.md
# South bed

MARKER-SOUTH: clay soil, add sand in spring.

A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size. A line about this file, for its size.

## Files not in this text

- misc/todo.md
- tools/pump.md

These files are not in this text. If you need one, ask me, and I paste it.
````

## The end of the handbook text of big, default budget

````text
BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md BIG-docs/f20.md 

## Files not in this text

- docs/f21.md
- docs/f22.md
- docs/f23.md
- docs/f24.md
- docs/f25.md
- docs/f26.md
- docs/f27.md
- docs/f28.md
- docs/f29.md
- docs/f30.md

These files are not in this text. If you need one, ask me, and I paste it.
````

## The report prompt of notes

````text
The chat ends here. Write a report of what this chat found, for the handbook notes. I paste the report into gcontext, and gcontext proposes what goes into the handbook.

Purpose: keep what a later chat needs to plan the garden.

Keep these kinds of information:
- plant-choice: A plant that we chose or dropped, with the reason.
- soil-fact: A fact about the soil of a bed.

Leave out these kinds of information, also when a keep line fits:
- price: A price of one shop on one day.
- small-talk: Talk that is not about the garden.

The rules of the handbook for its text:
- One bed per file.
- Short sentences.

How to write the report:
- Write only what this chat found, decided, or corrected. Do not repeat what the handbook already says.
- Write no key, password, or other secret value.
- Write plain text in short sentences. Put each finding on its own line, as a list item.
- Start with one line: the topic of the chat.
- If the chat found nothing to keep, write only: Nothing to keep.
````

## The handbook text of bare (no rules.md, no guide)

````text
# The handbook bare

In this chat, you work with the handbook bare: the knowledge and the know-how of bare, in folders and files. The handbook is below in this text.

## How to read the handbook

- Each file of the handbook starts with a line FILE: <path>, for example FILE: a.md.
- The guides come first. A guide, index.md, says what its folder holds. The other files come after the guides, in path order.
- Before you answer, find the files that matter for the question, and read them.
- When the handbook does not answer the question, say so. Do not guess.

## The files

FILE: a.md
# A

MARKER-A

FILE: sub/b.md
# B

MARKER-B
````

## The report prompt of bare

````text
The chat ends here. Write a report of what this chat found, for the handbook bare. I paste the report into gcontext, and gcontext proposes what goes into the handbook.

The handbook bare has no rules yet.

Keep the information that a later chat needs: the facts, the decisions with their reasons, and the steps that worked.

Leave out the small talk, the steps that did not work, and what any chat app already knows.

How to write the report:
- Write only what this chat found, decided, or corrected. Do not repeat what the handbook already says.
- Write no key, password, or other secret value.
- Write plain text in short sentences. Put each finding on its own line, as a list item.
- Start with one line: the topic of the chat.
- If the chat found nothing to keep, write only: Nothing to keep.
````

Run files: `<run>/commands.json` holds each request and answer.
