# Connection proof

Repeat: `npm run e2e:connection` (`tsx tests/e2e/connection.ts`). Exit 0 only when every check passes.

Phases 2 and 3 of clients and conventions. Phase 2: the log of what the server saw, the door with the agent in its address, the catalogue of clients (clients/), the Connection tab, and New handbook with Create. Phase 3 (checks 18 to 23, run before check 16 stops the server): the Test of an agent, with the server side check, the calls in memory, `?test=1`, and the test texts of the client files. The real CLI runs `gcontext serve` (and, for check 14, `gcontext viewer`) on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, and Claude. The agents are plain HTTP requests, as the hooks of connect and curl make them; `gcontext connect` runs with a fake claude command. The viewer actions are called over HTTP. No capture, no Preanalyse, no model call. The times of the files and of the log change at each run; `<run>` is the temporary folder and `<port>` the port of the server.

Phase 1 of the client folders (checks 9, 24, and 25): each client in its own folder, clients/<id>/client.json, the two reader descriptions next to their readers, and the loader of client routes with its refusals, on temporary copies of the catalogue. Phase 3 (checks 26 and 27): the client claude-code in its folder; the calls of gtasks as gcontext connect wrote them give the answers of the code before the move (tests/e2e/hook-answers.ts, the run before the move in tests/e2e/answers/hook-answers-before.json); registerDefault, sessionType, and the command connect.

The Claude Code plugin (checks 30 and 31): the steps field of a client file and the card of Claude Code, rendered with the viewer component through Vite. The plugin itself is `npm run e2e:plugin`.

Remove handbook (handbook/server/handbooks/remove.md, check 33): `DELETE /handbooks/<name>` on `gcontext serve` and `gcontext viewer`, its refusals, what it deletes and what it leaves, and the block and the dialog of the Connection tab, rendered with the viewer component through Vite. Every delete is inside the temporary folder.

The cards of the Connection tab (checks 34 to 37): a new handbook `cards` with one agent of each kind, the Read and Write rows of the Connection view, and the card, its menu, its Test, and Add agent, rendered with the viewer components (viewer/src/agent-card.tsx, viewer/src/connection-page.tsx) through Vite. The calls are real calls to the server: a copy of the handbook of chat-copy, a text send of curl, and a test send with `?test=1`.

The ways phases 2 and 3, and phases 1 and 3 of the client folders, can fail are at the top of tests/e2e/connection.ts, written before the code. Each check names the ways that it covers.

## Latest run: 40 of 40 checks pass

- PASS 1. gtasks on the day of the deploy: an old-form Claude Code agent with records and no log gets its block, with the register time of the agent file and the send time of its newest record (way 4).
  - Before any logged call:
    MacBook [agent] Claude Code · /Users/me/Documents/projects/gtasks, registered 2026-11-10T09:00:00.000Z (file)
      POST /hooks/gtasks/macbook gets the index: waiting
      POST /mcp/gtasks/macbook reads a file: waiting
      POST /records/gtasks/macbook sends the session: 2026-11-11T13:05:00.000Z (file)
- PASS 2. The hooks of a Claude Code agent: the start hook, the read hook, and a record send show as start, read, and send from the log; the prompt hook and the status line are not logged, and six status calls do not write the log file (ways 1, 2).
  - The log data/gtasks/seen/macbook.json after the start hook, the read hook, the prompt hook, and one record send:
    {
      "schema": 1,
      "agent": "macbook",
      "calls": {
        "start": {
          "last": "2026-12-16T21:30:37.931Z",
          "count": 1
        },
        "read": {
          "last": "2026-12-16T21:30:37.943Z",
          "count": 1
        },
        "send": {
          "last": "2026-12-16T21:30:37.950Z",
          "count": 1
        }
      }
    }
  - agents/ holds macbook.json only. Six status calls, one each second: 200 each, and the log file has the same text and time. The next start hook answers 200.
  - The block:
    MacBook [agent] Claude Code · /Users/me/Documents/projects/gtasks, registered 2026-11-10T09:00:00.000Z (file)
      POST /hooks/gtasks/macbook gets the index: 2026-12-16T21:30:50.180Z (log, 2)
      POST /mcp/gtasks/macbook reads a file: 2026-12-16T21:30:37.943Z (log, 1)
      POST /records/gtasks/macbook sends the session: 2026-12-16T21:30:37.950Z (log, 1)
- PASS 3. A curl agent: its register and its text send show, and its block has no read call (way 15).
  - The block:
    Notes script [agent] curl, registered 2026-12-16T21:30:50.205Z (log)
      POST /agents/gtasks registers: 2026-12-16T21:30:50.205Z (log, 1)
      POST /text/gtasks/notes sends text: 2026-12-16T21:30:50.210Z (log, 1)
- PASS 4. The door with the agent: a read through /mcp/<name>/<agent> is logged for that agent only; /mcp/<name> still answers and logs nothing; an agent that did not register is refused, and a read of an agent that sends only answers that reading is off and is not logged (ways 5, 14).
  - tools/list through /mcp/gtasks/reader: 200, not a read. A read through /mcp/gtasks/reader: 200. A read through /mcp/gtasks: 200, no log.
  - An agent that did not register: 404 No agent ghost for the handbook gtasks. Register it first: curl -X POST <server>/agents/gtasks -H 'content-type: application/json' -d '{"id":"ghost","client":"curl","does":"any"}'. A Claude Code agent runs gcontext connect on its machine.
  - An agent that sends only: 200, the tool error "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab."
  - The log of reader: {"register":{"last":"2026-12-16T21:30:55.830Z","count":1},"read":{"last":"2026-12-16T21:30:55.849Z","count":1}}. The read count of macbook stays 1; notes has no read.
  - The block (a curl agent that reads gets the door read row):
    Reader [agent] curl, registered 2026-12-16T21:30:55.830Z (log)
      POST /agents/gtasks registers: 2026-12-16T21:30:55.830Z (log, 1)
      POST /text/gtasks/reader sends text: waiting
      POST /mcp/gtasks/reader reads a file: 2026-12-16T21:30:55.849Z (log, 1)
- PASS 5. A Claude Code agent through the door with its agent: the read tool counts once (at its hook), the list tool counts at the door (way 17).
  - One read with the read tool through /mcp/gtasks/macbook and its PostToolUse hook, then one list: the read count goes from 1 to 3.
- PASS 6. Calls at the same moment: 24 sends of two agents and 6 reads at once give whole log files and every count (way 3).
  - 30 calls at once. seen/ holds macbook.json, notes.json, notes2.json, reader.json, each whole JSON, no temporary file. notes: send 1 + 12, notes2: send 12, reader: read 1 + 6.
- PASS 7. A broken agent file: the Connection view still answers, with one plain line for it, and the other blocks (way 7).
  - With agents/broken.json not JSON, the view answers 4 blocks (agent:macbook, agent:notes, agent:notes2, agent:reader) and one line: The agent file broken.json does not read. Register the agent again.
- PASS 8. team-brain (the reader package, no agent) shows the package inbox, not registered, with the time of its newest package; a local Claude Code handbook shows Claude Code, local folder, with no call and the time of its newest record (way 6).
  - team-brain:
    Package inbox [unregistered] Package inbox
      PUT /packages/team-brain/<session> sends a session: 2026-11-05T12:00:00.000Z (file)
  - local:
    Claude Code, local folder [local] Claude Code, local folder · <run>/projects/local, newest 2026-11-09T17:20:00.000Z
- PASS 9. The catalogue: the three client folders load (the two reader descriptions are not clients any more), Add an agent offers chat-copy, claude-code, and curl; a copy with a missing field or a file that is not JSON leaves that folder out with its reason, and the others load (ways 12, 36).
  - clients/: chat-copy/ (Add an agent and New handbook, prefix /chat, local, picked first), claude-code/ (Add an agent and New handbook, prefix /hooks), connector/ (Add an agent and New handbook), curl/ (Add an agent and New handbook). Nothing left out. The reader blocks come from src/readers/claude-code/connection-block.ts and src/readers/package/connection-block.ts.
  - A copy with curl/client.json without sentences and a broken/client.json: the clients chat-copy, claude-code, connector; left out: broken/client.json: not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3); curl/client.json: sentences is missing.
- PASS 10. Create from the coding project rules: the starter folders, no {{ in any file, the reader package with an empty inbox, the Sessions listing works, the viewer lists the handbook and may read its folder, and the Connection view shows the picked clients as waiting with their commands and the connect address (ways 10, 11, 20, 21).
  - handbook-create: {"name":"fresh","traces":"<run>/data/fresh/traces","handbook":"<run>/handbooks-new/fresh","files":["architecture/index.md","connections/index.md","index.md","plans/index.md","product/index.md"]}
  - settings.json: {"handbook":"<run>/handbooks-new/fresh","reader":{"name":"package"},"since":"2026-12-16T21:31:13.145Z","model":"sonnet","grouped":true,"exclude":[],"protect":[],"clients":["claude-code","curl"]}
  - The root index.md:
    # fresh handbook
    
    This handbook keeps what a coding agent needs to understand and develop fresh across sessions.
    
    - [product/](product/index.md): what the project is for, who uses it, its features, and the product decisions with their reasons.
    - [architecture/](architecture/index.md): the technical system: its parts, how they work together, and the technical decisions with their reasons.
    - [connections/](connections/index.md): one file for each third-party service or machine: what it does, and how the project reaches it.
    - [plans/](plans/index.md): future plans. A plan is not built behavior.
    
    The code is the source for exact implementation details. A new folder gets its own index.md and one line here.
  - No {{ in the 7 files. The Sessions listing gives 0 rows and no error; the viewer lists fresh with the source <run>/data/fresh/inbox; /fs/list of its folder gives 200.
  - The Connection view (address http://localhost:4330, the page puts it in place of <server>):
    Claude Code [waiting] Claude Code
      POST /hooks/fresh/<agent> gets the index: waiting
      POST /mcp/fresh/<agent> reads a file: waiting
      POST /records/fresh/<agent> sends the session: waiting
      command: gcontext connect <server> fresh
    curl [waiting] curl
      POST /agents/fresh registers: waiting
      POST /text/fresh/<agent> sends text: waiting
      command: curl -X POST <server>/agents/fresh -H 'content-type: application/json' -d '{"id":"<agent>","client":"curl","does":"send"}'
    curl --data-binary "test" "<server>/text/fresh/<agent>?test=1"
- PASS 11. Create from the rules of another handbook: a copy of its rules.md and one index.md, no {{ in any file (way 10).
  - handbook-create: {"name":"copied","traces":"<run>/data/copied/traces","handbook":"<run>/handbooks-new/copied","files":["index.md"]}. rules.md is the rules.md of gtasks, byte for byte.
  - index.md:
    # copied handbook
    
    This handbook keeps what the agents of copied need across sessions. A new folder gets its own index.md and one line here.
- PASS 12. Create refuses a taken name, bad names, a handbook folder with files, no client, and an unknown client, with plain messages, and writes nothing (way 8).
  - the taken name gtasks: 400 The name gtasks is taken: <run>/data/gtasks exists. Nothing is written. Pick another name.
  - the taken name fresh: 400 The name fresh is taken: <run>/data/fresh exists. Nothing is written. Pick another name.
  - the name ../x: 400 The name uses letters, digits, ".", "_", and "-", starts with a letter or a digit, and has at most 64 characters.
  - the name a b: 400 The name uses letters, digits, ".", "_", and "-", starts with a letter or a digit, and has at most 64 characters.
  - the name -x: 400 The name uses letters, digits, ".", "_", and "-", starts with a letter or a digit, and has at most 64 characters.
  - an empty name: 400 The name uses letters, digits, ".", "_", and "-", starts with a letter or a digit, and has at most 64 characters.
  - a handbook folder with files: 400 The folder <run>/handbooks-new/occupied exists and holds files. Nothing is written. Pick another name, or move that folder.
  - no client: 400 Pick one or more clients.
  - a client that a new handbook cannot pick: 400 package-inbox is not a client that a new handbook can pick.
  - the rules of a handbook that does not exist: 400 No handbook nobody with a rules.md in the data folder.
  - The data folder and the handbooks folder have the same files before and after.
- PASS 13. Create writes only the state folder and the handbook folder of the new handbook: no project folder, nothing outside the data folder and the handbooks folder (way 9).
  - Create of fresh added 14 paths, all under data/fresh/ and handbooks-new/fresh/: data/fresh/, data/fresh/inbox/, data/fresh/rules.md, data/fresh/settings.json, handbooks-new/fresh/, handbooks-new/fresh/architecture/, handbooks-new/fresh/architecture/index.md, handbooks-new/fresh/connections/, handbooks-new/fresh/connections/index.md, handbooks-new/fresh/index.md, handbooks-new/fresh/plans/, handbooks-new/fresh/plans/index.md, handbooks-new/fresh/product/, handbooks-new/fresh/product/index.md. The project folder of local is still empty.
- PASS 14. Create on gcontext viewer works too; its Connection view says that the page has no agent addresses (way 19).
  - gcontext viewer: handbook-create gives {"name":"viewer-made","traces":"<run>/data/viewer-made/traces","handbook":"<run>/handbooks-new/viewer-made","files":["architecture/index.md","connections/index.md","index.md","plans/index.md","product/index.md"]}. Its Connection view has serve false and address null, so the commands keep <server>: curl --data-binary "test" "<server>/text/viewer-made/<agent>?test=1"
- PASS 15. gcontext connect writes the door with the agent; a second connect of a project with the old address /mcp/<name> replaces it; a third connect changes nothing (way 16).
  - The first connect runs: claude mcp add --scope local --transport http gcontext http://127.0.0.1:<port>/mcp/gtasks/laptop
  - With connect.json set to the old address http://127.0.0.1:<port>/mcp/gtasks, the second connect runs: claude mcp remove --scope local gcontext; claude mcp add --scope local --transport http gcontext http://127.0.0.1:<port>/mcp/gtasks/laptop
  - The third connect: gtasks is connected to 127.0.0.1 already. No change. No model call.
  - The log of laptop: {"register":{"last":"2026-12-16T21:31:17.589Z","count":3}}
- PASS 16. The counts that wait for the timer are written when gcontext serve stops (way 18).
  - Two sends right after a write: the file says 14 while the second waits for the timer. After SIGTERM to gcontext serve, it says 15.
- PASS 17. The proof stays in its temporary folders and makes no model call (way 13).
  - GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got 3 calls, all claude mcp add or remove. No handbook has a capture. ~/.gcontext and ~/gcontext-handbooks did not change.
- PASS 18. The server side check passes its three checks for a Claude Code agent with records, a curl agent with texts, a Claude Code agent with no record yet, and a curl agent of a handbook with no text folder; it makes the missing folders, the Claude Code one in its records folder, and leaves no file in any folder of the sends (way 23).
  - gtasks/macbook: {"now":"2026-12-16T21:31:23.208Z","checks":[{"check":"handbook","ok":true},{"check":"agent","ok":true},{"check":"sends","ok":true}]}. data/gtasks/records/projects/-Users-me-Documents-projects-gtasks holds the same 2 files before and after.
  - gtasks/notes: {"now":"2026-12-16T21:31:23.212Z","checks":[{"check":"handbook","ok":true},{"check":"agent","ok":true},{"check":"sends","ok":true}]}. data/gtasks/text holds the same 25 files before and after.
  - gtasks/laptop: {"now":"2026-12-16T21:31:23.216Z","checks":[{"check":"handbook","ok":true},{"check":"agent","ok":true},{"check":"sends","ok":true}]}. data/gtasks/records/projects/<key of the laptop project> was missing; the check made it, empty.
  - copied/mailer: {"now":"2026-12-16T21:31:23.220Z","checks":[{"check":"handbook","ok":true},{"check":"agent","ok":true},{"check":"sends","ok":true}]}. data/copied/text was missing; the check made it, empty.
- PASS 19. The server side check fails with a plain reason for a handbook folder that is missing, an agent file that does not read, and an agent with no file, and still answers 200 (way 22).
  - a handbook folder that is missing: handbook failed: "The handbook folder <run>/handbooks/gone is missing."; agent ok; sends ok
  - an agent file that does not read: handbook ok; agent failed: "The agent file broken.json does not read. Register the agent again."; sends failed: "The agent file names the folder of the sends, so this check waits for it."
  - an agent with no file: handbook ok; agent failed: "No agent file ghost.json. Register the agent again."; sends failed: "The agent file names the folder of the sends, so this check waits for it."
- PASS 20. A call after the start of the test shows in the Connection view within 2 seconds while the log file does not have it yet, with a time after the start; a call before the start has a time before it (ways 24, 25).
  - The start of the test: 2026-12-16T21:31:23.286Z. A read of probe before it: 2026-12-16T21:31:23.234Z. A test send after it: the view shows 2026-12-16T21:31:23.309Z (count 1) 6 ms after the send answer, while the log file holds ["register"].
  - After the write of the log: {"register":{"last":"2026-12-16T21:31:23.232Z","count":1},"read":{"last":"2026-12-16T21:31:23.234Z","count":1},"send":{"last":"2026-12-16T21:31:23.309Z","count":1}}
- PASS 21. ?test=1 answers 200 {"state":"test"}, counts a send, writes nothing in the text folder, and adds no session to the listing; an agent that did not register, an agent that reads only, an empty text, only spaces, a handbook with evidence, and test=yes are refused as a normal send is, and are not counted (ways 26, 27).
  - POST /text/gtasks/notes2?test=1&title=A%20test with "test": 200 {"state":"test"}. The send count of notes2 goes from 12 to 13. The text folder keeps its 25 files, and the listing keeps its 27 rows.
  - an agent that did not register: 404 No agent ghost for the handbook gtasks. Register it first: curl -X POST <server>/agents/gtasks -H 'content-type: application/json' -d '{"id":"ghost","client":"curl","does":"send"}'. A Claude Code agent runs gcontext connect on its machine.
  - an agent that reads only: 403 The agent readonly does read only, not send. Turn on Write on its card in gcontext, Agents tab, or register it again with "does": "send" or "both".
  - an empty text: 400 The text is empty. Send the text of the session as the body.
  - only spaces: 400 The text is empty. Send the text of the session as the body.
  - a handbook with evidence: 409 The handbook strict has evidence in settings.json: a keep line needs a quote from a part of a kind. A text has no kind of part, so a capture would drop every piece. This handbook takes no text.
  - test=yes: 400 A test send has ?test=1. Without test, the send keeps the text.
  - No refused send is counted: notes2 stays at 13, readonly and the mailer of strict have no send. Nothing new in the text folder of gtasks; strict has no text folder.
- PASS 22. The test texts: claude-code and curl have a test and a help for each call but the register; in the Connection view every blank of the texts of a Claude Code agent and a curl agent is filled; a client file with no test texts still loads (ways 28, 29).
  - clients/: claude-code and curl have a test and a help for each call but the register. A copy with no test texts loads all 4 clients.
  - The filled texts in the Connection view of gtasks (GCONTEXT_CONNECT_ADDRESS http://localhost:4330):
    agent:macbook gets the index: Open a new Claude Code conversation in the project folder, `~/Documents/projects/gtasks`.
    agent:macbook gets the index: Nothing after 1 minute? In Claude Code, `/plugin` must list gcontext as on, and Claude Code must start in `~/Documents/projects/gtasks` or a folder in it. The server must answer: `curl -s -o /dev/null -w "%{http_code}" http://localhost:4330/` must give 200. With gcontext connect: connect the project again, `gcontext connect http://localhost:4330 gtasks`.
    agent:macbook reads a file: Open a new Claude Code conversation in `~/Documents/projects/gtasks`, and ask: `Read index.md of the handbook with the gcontext tools.`
    agent:macbook reads a file: Nothing after 1 minute? In Claude Code, `/mcp` must list the server gcontext of the plugin as connected. With gcontext connect: `claude mcp get gcontext` in the project must say Connected.
    agent:macbook sends the session: Wait for the answer of Claude. The session arrives 2 seconds later.
    agent:macbook sends the session: Nothing after 1 minute? `jq` must be installed on the machine of the agent. Then start a new conversation.
    agent:notes sends text: Run this where the script runs:
    agent:notes sends text: curl --data-binary "test" "http://localhost:4330/text/gtasks/notes?test=1"
    agent:notes sends text: Nothing after 1 minute? The agent must be registered with `"does": "send"` or `"does": "both"`.
- PASS 23. The test command of the curl step, run with curl as a person copies it (with the address of this server), answers {"state":"test"}, and the send of the agent then has a time after the start of the test (way 30).
  - The test command in the view: curl --data-binary "test" "http://localhost:4330/text/gtasks/notes2?test=1"
  - Run with the address of this server: {"state":"test"}. The send of notes2 is at 2026-12-16T21:31:34.653Z, after the start 2026-12-16T21:31:34.612Z.
- PASS 24. The catalogue refuses a client with a core address as its prefix, a second client with a prefix that another owns, a folder with no client.json, and local with no prefix, each with its reason; the first owner of a prefix keeps it, and the other clients load (ways 31, 32, 33, 34).
  - A copy of clients/ with five more folders and a README.md: the clients chat-copy, claude-code, connector, curl, own; left out: aa-text/client.json: the prefix /text is an address of the core; ab-workspace/client.json: the prefix /workspace is an address of the core; chat-second/client.json: the prefix /chat belongs to the client chat-copy; empty/client.json: client.json is missing; local-only/client.json: local: local needs a prefix. README.md is not a folder, so it is not a client.
- PASS 25. The loader of client routes leaves out a prefix with no server.ts, a server.ts that throws when it loads, a server.ts with no route, and a server.ts of a client with no prefix, each with its reason, and goes on; a loaded route answers under its prefix only, a route that throws answers its status and message, and the next request still answers (ways 31, 33, 34).
  - Routes: chat-copy /chat (local), claude-code /hooks, good /good. Left out: curl/server.ts: the client has a server.ts and declares no prefix in its client.json; no-route/server.ts: server.ts exports no function route; no-server/server.ts: the client declares the prefix /none, and clients/index.ts has no server.ts for it; throws/server.ts: server.ts throws when it loads: a broken import.
  - GET /good/a/b: 200 good /good/a/b
    GET /goodness: 404 not a client address
    GET /good/boom: 418 {"error":"The route of good fails here."}
    GET /good: 200 good /good
    GET /throws/x: 404 not a client address
    GET /none/x: 404 not a client address
- PASS 26. The calls of gtasks as gcontext connect wrote them (the hooks with the hook input as the body, the status line, the record of the Stop hook) on an agent file of schema 1 give exactly the answers of the code before the move (tests/e2e/answers/hook-answers-before.json), and the record keeps its bytes (ways 37, 38, 39).
  - 13 calls, each with the same status, type, and body as before the move: SessionStart 200; UserPromptSubmit 200; PostToolUse read 200; status after the read 200; status 200; PreCompact 200; SessionStart compact 200; not JSON 400; GET 405; unknown agent 404; unknown handbook 404; Stop record 200; the record on the server.
- PASS 27. The catalogue refuses a second client with registerDefault, a command of gcontext, and a command that another client owns, each with its reason; the shipped catalogue has one registerDefault (claude-code), the prefix /hooks, and the command connect, and the Server heading lists connect and its help gives the options (ways 40, 41).
  - The shipped catalogue: registerDefault claude-code; claude-code has the prefix /hooks, the session type claude-code-record, and the command connect. A copy with four more clients: left out second-default/client.json: registerDefault belongs to the client claude-code; takes-connect/client.json: the command connect belongs to the client claude-code; takes-serve/client.json: the command serve is a command of gcontext.
  - The Server heading lists connect and its command help includes the agent option; gcontext connect with one word ends with 2: gcontext: gcontext connect takes 2 words. See gcontext --help.
- PASS 28. An agent file of schema 2 with the old client ID claude-code-hooks reads as claude-code: its block has the client claude-code, and its start hook answers the start text (way 43).
  - agents/testbox.json has schema 2 and "client": "claude-code-hooks". Its block: client claude-code (Claude Code). Its start hook answers 200 with the start text.
- PASS 29. The read hook logs a read of the plugin read tool mcp__plugin_gcontext_gcontext__read as of mcp__gcontext__read, and logs nothing for a PostToolUse of another tool (way 44).
  - The read count of testbox: 0, then 1 after mcp__plugin_gcontext_gcontext__read, 1 after a PostToolUse of Read, 2 after mcp__gcontext__read.
- PASS 30. The card of Claude Code: the view gives its two steps, the install line and the step with the list /hooks/waiting; rendered with no item, the steps fill <server>, keep no blank, have one Copy, no name field, and the waiting line; rendered with an item, only step 2 is done and step 1 keeps its install line and its Copy (the plugin goes in each project folder), and the item shows its folder, its machine, its time, Connect to gtasks, Ignore, and the name macbook-notes; the built page has the other way line, the list, the banner, and the line about the address of the page (ways 46, 48, 49, 50).
  - The steps of the card with no item, and GCONTEXT_CONNECT_ADDRESS:
    1 Run this in a terminal, in the project folder claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=http://localhost:4330 [Copy] The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings.
    2 Open Claude Code in your project Waiting for Claude Code in your project. Open a new conversation there.
  - With one item (the folder /Users/me/Documents/projects/notes on macbook, 8 seconds ago):
    1 Run this in a terminal, in the project folder claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=http://localhost:4330 Copy The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings.
    2 Open Claude Code in your project ~/Documents/projects/notes Claude Code on macbook · opened 8 seconds ago · not connected Connect to gtasks Ignore Agent name
    The agent name field has macbook-notes.
  - With no GCONTEXT_CONNECT_ADDRESS the steps end with: "This is the address of this page. Claude Code may reach the server at another address." The built page has the other way line, the list, and the banner. No agent file changed.
- PASS 31. The steps field: a client with actions and steps loads with both; a step with no title, a step with an unknown field, and an empty steps list leave that client out with the reason, and the others load (way 47).
  - chat-copy with 3 actions and 2 steps loads with both. Left out: curl/client.json: steps.0.title: Invalid input: expected string, received undefined; empty/client.json: steps: Too small: expected array to have >=1 items; no-title/client.json: steps.0: Unrecognized key: "button".
- PASS 32. The waiting list on the server: a folder with no agent shows on GET /hooks/waiting; Connect from another site gets 403; Connect from the page registers the agent with the folder, the agent block shows, and the folder leaves the list; Connect of a folder that gtasks has to another handbook gets 409; Ignore from another site gets 403, from the page it takes the folder off the list for good (ways 50, 51, 52).
  - The older notes folder offers its Agent name field when macbook-notes is taken. Registering archive-notes removes that folder from the waiting list and keeps both agents.
  - POST /hooks/where of /Users/me/Documents/projects/notes: 404 {"error":"This project is not connected to a handbook. Connect it on the Agents tab of a handbook."}. It shows on GET /hooks/waiting.
  - Connect from https://evil.example: 403 {"error":"Connect the agent from the gcontext page of this server."}. From the page: 200; the block agent:macbook-notes shows at /Users/me/Documents/projects/notes; the list no longer has the folder; a subfolder goes to {"name":"gtasks","agent":"macbook-notes"}.
  - Connect of /Users/me/Documents/projects/gtasks (the folder of macbook in gtasks) to renamed: 409 The folder /Users/me/Documents/projects/gtasks is connected to the handbook gtasks already (agent macbook). One folder goes to one handbook: remove that agent on the Agents tab of gtasks first.
  - Ignore of /Users/me/Documents/projects/scratch from https://evil.example: 403; from the page: 200 {"ignored":"/Users/me/Documents/projects/scratch"}; the next where answers 404 {"error":"This project is ignored.","ignored":true}, and the list does not have it.
- PASS 33. Remove handbook: from another site 403; a wrong, missing, or not JSON confirm, a running capture, an unknown handbook, and .. are refused before any delete; Remove deletes the state folder and the handbook folder of New handbook, ends the door logins of its agents only, the handbook leaves the list, its agent gets 404 on a send and a read, and a log count that waits does not bring the folder back; a handbook folder outside GCONTEXT_HANDBOOKS_DIR, the handbooks folder itself, a link, and a folder of another handbook stay; gcontext viewer answers it; a client may not own /handbooks; the block and the dialog of the Connection tab say there is no way back, list the agents with their folders, and keep Remove off until the name matches (ways 53 to 62).
  - Refused: another site 403, confirm "doome" 409, no body 409, not JSON 400, unknown handbook 404, ".." 404, lock file 409 (A capture runs on the handbook doomed. Remove it when the capture ends.). Nothing changed.
  - Remove: 200 {"removed":"doomed","handbook":"deleted","handbookPath":"<run>/handbooks-new/doomed","agents":[{"id":"notes","label":"Notes"}]}. data/doomed and handbooks-new/doomed are gone, handbooks-new/ and fresh stay. The list has no doomed. A send then gets 404 {"error":"No handbook doomed on this server."}; a read 404; a second Remove 404. The login of doomed/notes ended, the login of gtasks/macbook stays. 5600 ms later the state folder is still gone.
  - Left in place: kept (<run>/projects/kept-repo), linked (<run>/handbooks-new/linked-link), whole (<run>/handbooks-new), twin-a (<run>/handbooks-new/twin-a). The repository folder keeps index.md and notes/a.md; the link and its folder stay; handbooks-new/ keeps all its folders.
  - twin-a stayed while twin-b used it. Then Remove of twin-b deleted handbooks-new/twin-a. handbooks-new/twin-b stays: no handbook names it.
  - gcontext viewer: another site 403; from its page 200 {"removed":"viewer-gone","handbook":"deleted","handbookPath":"<run>/handbooks-new/viewer-gone","agents":[]}. /handbooks is a core prefix, so no client may own it.
  - The block: Remove handbook The handbook leaves this server. Its agents stop working. Its files are deleted. There is no way back. Remove handbook…
  - The dialog, with the name field empty (Remove handbook is disabled): The handbook gtasks leaves this server. Its agents stop working: each call gets "No handbook gtasks on this server." Its files are deleted. There is no way back. Remove does not change a project or a chat app. Turn off these agents there: archive-notes Claude Code · ~/Documents/archive/notes In Claude Code, in the project: /plugin disable gcontext@gcontext. After gcontext connect: gcontext load gtasks --off. Laptop Claude Code · <run>/projects/laptop-project In Claude Code, in the project: /plugin disable gcontext@gcontext. After gcontext connect: gcontext load gtasks --off. MacBook Claude Code · ~/Documents/projects/gtasks In Claude Code, in the project: /plugin disable gcontext@gcontext. After gcontext connect: gcontext load gtasks --off. macbook-notes Claude Code · ~/Documents/projects/notes In Claude Code, in the project: /plugin disable gcontext@gcontext. After gcontext connect: gcontext load gtasks --off. Notes script curl Take the curl calls to gtasks out of the script. notes2 curl Take the curl calls to gtasks out of the script. Probe curl Take the curl calls to gtasks out of the script. Reader curl Take the curl calls to gtasks out of the script. readonly curl Take the curl calls to gtasks out of the script. Type gtasks to confirm Remove handbook Cancel
  - The line on the list of handbooks: "The handbook doomed is removed. Its files are deleted." / "The handbook kept is removed. Its handbook folder stays in its place: <run>/projects/kept-repo"
- PASS 34. The cards of a new handbook with one agent of each kind: one card for each agent, the where sentence of its client file with the blanks filled, a Read and a Write row with the texts of its client file mapped to the right call (the read of chat-copy is its start), never on each row before a call, then last <time> of exactly that call; no status word; a curl agent says that it does not read, and a curl agent that reads gets a Read row from its door call; the actions of chat-copy stay on its card (ways 63, 64, 65, 69, 71).
  - agent:chatgpt: ChatGPT chatgpt ChatGPT chats where you paste the handbook ← Read You paste the handbook into the chat via copy and paste: the button Copy the handbook last today, 22:31 → Write You paste the report of the chat here via copy and paste: the box Paste the report on this card never 1 Copy the handbook Copy the handbook Paste it as the first message of a new chat. Then talk with the chat as long as you want. 2 At the end, copy the report prompt Copy the report prompt Paste it into the chat. The chat writes a report by the rules of this handbook. 3 Paste the report of the chat Copy the full answer of the chat, and paste it here. Send the report
  - agent:claude-app: Claude app claude-app Chats in claude.ai and the Claude app with this connector on ← Read The chat opens the files it needs via the MCP tools list, read, search of the connector never → Write You ask, and the chat sends a report via the MCP tool report of the connector, after your OK never You allow Change files directly off The agent only reads the handbook. Its changes come as proposals.
  - agent:mac-cards: mac-cards Claude Code sessions in the folder ~/Documents/projects/cards ← Read Claude Code gets the index at the start, then opens the files it needs via a start hook of the plugin (the index) and the MCP tools list, read, search (the files) never → Write Claude Code sends the session after each answer via a hook of the plugin: it posts the whole session file to the server never You allow Capture and accept by itself off You capture and accept each session in Sessions. Change files directly off The agent only reads the handbook. Its changes come as proposals. Copy in the project folder off No copy of the handbook in the project folder.
  - agent:reader: Reader reader A script that sends text when it runs ← Read Reads a file via POST /mcp/cards/reader never → Write The script sends text when it runs via one HTTP call: POST /text never You allow Change files directly off The agent only reads the handbook. Its changes come as proposals.
  - agent:script: Notes script script A script that sends text when it runs ← Read Off: does not read the handbook → Write The script sends text when it runs via one HTTP call: POST /text last today, 22:31 You allow Change files directly off Turn on Read to use this.
- PASS 35. The menu of a card: no menu before the click; open, it has How it was set up, Test the connection, and Remove agent; How it was set up shows the steps of the client, or its command, and the Details with the addresses (way 66).
  - Closed: no menu. Open: How it was set up, Test the connection, Remove agent.
  - How it was set up, mac-cards: How it was set up 1 Run this in a terminal, in the project folder claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=http://localhost:4330 [Copy] The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings. 2 Open Claude Code in your project The project shows here. Then click Connect. Details POST /hooks/cards/mac-cards gets the index waiting POST /mcp/cards/mac-cards reads a file waiting POST /records/cards/mac-cards sends the session waiting
  - How it was set up, script: How it was set up curl -X POST http://localhost:4330/agents/cards -H 'content-type: application/json' -d '{"id":"script","client":"curl","does":"send"}' curl --data-binary "test" "http://localhost:4330/text/cards/script?test=1" Copy Details POST /agents/cards registers today, 22:31 POST /text/cards/script sends text today, 22:31
- PASS 36. The Test in the card: a row waits for its call, a call from before the start does not count, the curl test send with ?test=1 turns its row to came <time>, writes nothing in the text folder, and the line says that the connection works; Add agent shows the kinds with their icons and lines, the rows of the picked kind, the name field or the steps, and agent-add gives a card with never on both rows (ways 67, 68).
  - The test of script, before the test send: Test Do each step. A line turns green when the server sees the call. Stop → Write Run this where the script runs: curl --data-binary "test" "http://localhost:4330/text/cards/script?test=1" Copy waiting
  - After the test send POST /text/cards/script?test=1 (answer {"state":"test"}): Test It came. The connection works now. The test text did not go into Sessions. Close → Write Run this where the script runs: curl --data-binary "test" "http://localhost:4330/text/cards/script?test=1" Copy ✓ came 22:31. The text folder did not change.
  - The test of chatgpt, whose copy came before the start: read:wait, write:wait.
  - Add agent with chat-copy picked: Add agent Cancel 1. What kind of agent? Chat app, copy and paste You bring the handbook in and the report out, by hand. Claude Code Reads the handbook and sends each session by itself. Chat app, connector The chat reads the handbook by itself. It sends a report when you ask. curl A script sends text. It does not read the handbook. 2. How it works ← Read You paste the handbook into the chat via copy and paste: the button Copy the handbook → Write You paste the report of the chat here via copy and paste: the box Paste the report on this card 3. Name Name of the agent Add
  - agent-add of the connector gave the card claude-app with never on both rows.
- PASS 37. The texts of a kind come from its client file: the card files of the viewer name no client; a made-up client gets its own where, rows, and hue; a client file with a row of a call that it does not make, or a mark with markup, is left out with its reason; a client file without the card fields still loads, and its rows come from its calls (way 70).
  - viewer/src/agent-card.tsx, viewer/src/connection-page.tsx, viewer/src/client-steps.tsx name no client outside comments.
  - A made-up client notes-bot: Bot The bot in the kitchen ⋯ ← Read The bot reads the board via a camera never → Write The bot writes the list via a pen never, with the hue 120 in its icon.
  - A copy with a write row on a call that chat-copy does not make, a curl mark with markup, and a claude-code file without the card fields: loaded claude-code, connector; left out: chat-copy/client.json: write.call: the call of a row is the kind of one of the calls of the client; curl/client.json: mark.paths.0: a path is SVG path data only.
  - On a server with that copy, mac-cards gets the rows "Reads a file" (via POST /mcp/cards/mac-cards) and "Sends the session" (via POST /records/cards/mac-cards), and no where line.
- PASS 38. What you allow (viewer review, item 3, and its bugs): the switches sit under a hairline and the label You allow, with full names (Capture and accept by itself, Change files directly, Copy in the project folder), no arrow label, and only the automatic one speaks of model calls; Change files directly says where the Undo is; a chat copy agent has no Change files switch, a connector, a Claude Code agent, and a curl agent have one (grey for a curl agent that does not read); the title is the label with the ID as a quiet second name; the tab and New handbook say agents; the Rules flow names the agents and how each is captured; curl in Add agent has a name field and the ?test=1 send; How it was set up of an agent of gcontext connect shows the command and the rows of connect; the first agent card of a client can carry the line of where its setup went (ways 72 to 77).
  - mac-cards: You allow Capture and accept by itself on gcontext reads new messages and uses the handbook rules to decide what to keep. It applies the changes without review. It starts when the conversation ends, after compaction, and after 100 new messages. Change files directly on The agent writes handbook files at once, with no proposal. Each change has an Undo in Handbook, Changes. Copy in the project folder off No copy of the handbook in the project folder.
  - claude-app: You allow Change files directly off The agent only reads the handbook. Its changes come as proposals.. chatgpt: no You allow group. script (Read off): You allow Change files directly off Turn on Read to use this.
  - The title of script: Notes script, with the quiet ID script. The tab: Agents. New handbook: Which agents will connect?
  - Rules flow: A session ends: From mac-cards, automatic: no review. From ChatGPT, Claude app, MacBook, Reader, and Notes script, you review. gcontext reads each session and takes out pieces of information. The handbook: Sessions of mac-cards change it with no review. mac-cards also writes files directly. Other changes wait for your Accept.
  - Add agent, curl: 3. Set it up Name of the agent curl -X POST http://localhost:4330/agents/cards -H 'content-type: application/json' -d '{"id":"my-script","client":"curl","does":"send"}' curl --data-binary "test" "http://localhost:4330/text/cards/my-script?test=1" Copy
  - How it was set up, cli-mac (a register with no client, as gcontext connect makes it): How it was set up Set up with this command, in the project folder: gcontext connect http://localhost:4330 cards Copy Read via: via a start hook in .claude/settings.local.json of the project (the index) and the MCP tools list, read, search of the MCP server gcontext (the files)
- PASS 39. New handbook and the home page (viewer review, items 7 and 11): Empty makes the purpose and no folder, the purpose of each start is the one given, the purpose saves on rules with no keep line, a capture of an Empty handbook runs with the stub runner and gets the purpose and no keep line, the form has three labelled fields and check marks, the Rules page of a new handbook has its first line, a purpose with no verb reads Purpose:, Remove shows Undo, and the home line says what waits and the last change (ways 78 to 81).
  - Empty: rules.md
    # Rules of the handbook empty-one
    
    Purpose: keep what a later session needs about tiny-greeter
    
    ## Keep
    
    ## Drop
    
    ## Writing
    and the handbook folder: index.md.
  - A capture of empty-one with the stub runner: 1 piece with line null, keep [] in the extraction call with the purpose, accepted into index.md.
  - Coding with a purpose: Purpose: Record how the tide app works
  - New handbook: Start a handbook Create Makes an empty handbook on this server. No model call. Then you connect your first agent.
  - Rules page of a new handbook: Rules Since 16 Dec Current 16 Dec no capture yet The first rules. Edit the file These are the starting rules. Change them, then connect an agent. Go to Agents empty-one. Purpose: a later session finds
  - Home: Your handbooks notes-handbook 2 to do. Last change today 21:03, automatic. gymsite Nothing to do. Last change 14 Nov. fresh Nothing to do. No change yet. + Start a handbook
- PASS 40. The switches Read and Write of a card: each row has its switch at the right; agent-flow writes does (read, send, both, none) and keeps the other switches of the agent file; a row that is off shows Off: with the texts of its client file (or the core line), and no time; Capture and accept by itself waits for Write, Change files directly and Copy in the project folder wait for Read, grey and disabled, with their saved values; both off shows Paused and the agent stays; a refused save puts the switch back with the error (ways 82 to 86).
  - Read off: the agent file has "does": "send", automatic and changeFiles stay true.
  - The card with Read off: mac-cards Claude Code sessions in the folder ~/Documents/projects/cards ← Read Off: Claude Code gets nothing from the handbook No index and no rules of use at the start. The gcontext MCP server stays connected with no tools. No error shows in the session. → Write Claude Code sends the session after each answer via a hook of the plugin: it posts the whole session file to the server never You allow Capture and accept by itself on gcontext reads new messages and uses the handbook rules to decide what to keep. It applies the changes without review. It starts when the conversation ends, after compaction, and after 100 new messages. Change files directly on Turn on Read to use this. Copy in the project folder off Turn on Read to use this.
  - The card with both off ("does": "none"): mac-cards Paused Claude Code sessions in the folder ~/Documents/projects/cards ← Read Off: Claude Code gets nothing from the handbook No index and no rules of use at the start. The gcontext MCP server stays connected with no tools. No error shows in the session. → Write Off: no session goes to the server The server keeps nothing that the hooks of the plugin post. No new session from this agent shows up. You allow Capture and accept by itself on Turn on Write to use this. Change files directly on Turn on Read to use this. Copy in the project folder off Turn on Read to use this.
  - A curl agent that sends only (no off text in its client file): ← Read Off: does not read the handbook 
  - A refused save: the switch shows off, then on again with "Not saved: No agent nobody for the handbook cards. The switch is back in its old position."
  - Both on again: "does": "both".

Run files: `<run>/commands.json` holds each command, request, and answer.
