# Plugin proof

Repeat: `npm run e2e:plugin` (`tsx tests/e2e/plugin.ts`). Exit 0 only when every check passes.

The Claude Code plugin gcontext, draft 3: one install line with `--scope local` in each project folder, one Connect for each project. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder and the test handbooks gtasks and gymsite. The hook commands of clients/claude-code/plugin/hooks/hooks.json run through /bin/sh as Claude Code runs them: CLAUDE_PLUGIN_OPTION_SERVER, CLAUDE_PROJECT_DIR, fake hook input on stdin, and only /usr/bin and /bin on PATH. Connect and Ignore are HTTP requests with the Origin of the page. The MCP door by project is called at the address of .mcp.json with its values filled. The card is rendered with the page code of client-steps.tsx through Vite. Two small listeners stand in for a server that refuses everything and a server that never answers. `gcontext connect` runs with a fake claude command. No Claude Code, no `claude plugin install`, no model call.

The ways the plugin can fail are at the top of tests/e2e/plugin.ts, from the plan, written before the code. Each check names the ways that it covers. Ways 1 and 3 (the option and ${user_config.server} after a real install) need the live check of the plan. The second case of way 2 (Claude Code started from another folder with a path argument) needs Claude Code: an open point.

## Latest run: 22 of 22 checks pass

- PASS 1. A project with no agent: the start hook prints one line, "this project is not connected to a handbook" with the server, and exit 0; the prompt, read, compaction, and send hooks print nothing; the project is on the waiting list with its real folder and the machine; no agent file is written (ways 4, 20).
  - Claude Code starts through the link <run>/mac/gtasks-link. The start printed {"systemMessage":"gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: http://127.0.0.1:<port>"} in <n> ms. The five other hooks and a second prompt printed nothing.
  - The waiting list: [{"project":"<run>/mac/Documents/projects/gtasks","machine":"<hostname -s>","first":"<time>","last":"<time>"}]. No agent file.
- PASS 2. Connect is the register from the page: a request with the Origin of another site gets 403 and writes nothing; with the Origin of the page it writes the agent with the client claude-code, both, and the folder; the project leaves the waiting list; the next start answers the start text and writes nothing: the agent file keeps its bytes, its time, and its register count (ways 7, 14, 20).
  - Connect with the Origin https://evil.example: 403 {"error":"Connect the agent from the gcontext page of this server."}
  - Connect with the Origin of the page: 200. The agent file: {"schema":2,"id":"macbook-gtasks","label":"macbook-gtasks","client":"claude-code","does":"both","reader":{"name":"claude-code","project":"<run>/mac/Documents/projects/gtasks","records":"<run>/data/gtasks/records"},"load":"index-at-start","add":"whole-session"}. The waiting list is empty.
  - The start after Connect answered the start text (814 characters) in <n> ms. The agent file kept its bytes and its time, and the register count stayed undefined. The Connection view counts: {"start":1,"read":0,"send":0}.
- PASS 3. The reads: the read hook has the matcher mcp__plugin_gcontext_gcontext__read and logs one read; a read through the door by project is not logged again, and a list through it is logged once (way 11).
  - The matcher is mcp__plugin_gcontext_gcontext__read. The read count: 0, then 1 after a read through the door by project and its read hook, then 2 after a list through the door.
- PASS 4. The send: Stop and SessionEnd are async with timeout 60; the record is kept whole under the project key of connect, the key of the real folder, also when Claude Code starts through a link, and no other key (way 12).
  - Stop and SessionEnd: async, timeout 60. Stop through the link took <n> ms (it waits 2 seconds). SessionEnd from the subfolder src/cli sent too. The record is records/projects/<run>-mac-Documents-projects-gtasks/11111111-aaaa-4aaa-8aaa-111111111111.jsonl with its 682 bytes: the key of the real folder, as gcontext connect keys it, and the only key.
- PASS 5. Where a folder goes: a subfolder of gtasks goes to gtasks; a folder inside gtasks that gymsite connected goes to gymsite, also its subfolders; gtasks-old, a folder whose name starts as gtasks, goes nowhere; Connect of gtasks to gymsite gets 409 and writes nothing, also through gcontext connect (ways 2, 6, 8).
  - gymsite connected <run>/mac/Documents/projects/gtasks/site. POST /hooks/where:
    <run>/mac/Documents/projects/gtasks: 200 {"name":"gtasks","agent":"macbook-gtasks"}
    <run>/mac/Documents/projects/gtasks/src/cli: 200 {"name":"gtasks","agent":"macbook-gtasks"}
    <run>/mac/Documents/projects/gtasks/site: 200 {"name":"gymsite","agent":"macbook-site"}
    <run>/mac/Documents/projects/gtasks/site/pages: 200 {"name":"gymsite","agent":"macbook-site"}
    <run>/mac/Documents/projects/gtasks-old: 404 {"error":"This project is not connected to a handbook. Connect it on the Agents tab of a handbook."}
    <run>/mac/Documents/projects/gtasks/: 200 {"name":"gtasks","agent":"macbook-gtasks"}
  - The start in site answers the start text of gymsite. Connect of gtasks to gymsite: 409 The folder <run>/mac/Documents/projects/gtasks is connected to the handbook gtasks already (agent macbook-gtasks). One folder goes to one handbook: remove that agent on the Agents tab of gtasks first.
  - gcontext connect of gtasks to gymsite: exit 1, and no agent file, no settings file.
- PASS 6. The door by project answers as /mcp/<name>/<agent>: a subfolder lists the files of gtasks; an exclude path, a hidden file, and a link out are refused; a list of an agent that only sends answers that reading is off; tools/list of gtasks has the three tools, and tools/list of a folder with no agent or of an empty header is empty; a direct tools/call there answers a tool error with the line of the plugin; GET gets 405; with no header, /mcp/project stays the door of a handbook named project (ways 2, 10, 22).
  - POST /mcp/project with the header x-gcontext-project:
    list from src/cli: 200 The root of the handbook:
    read private/secret.md: 200 tool error private/secret.md is excluded by the settings of the handbook.
    read .hidden.md: 200 tool error A hidden file or folder is not part of the handbook.
    read out.md: 200 tool error out.md leads out of the handbook.
    read ../outside.md: 200 tool error A path with .. is refused. Give a path inside the handbook.
    list from a project of an agent that only sends: 200 {"result":{"content":[{"type":"text","text":"Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab."}],"isError":true},"jsonrpc":"2.0"
    tools/list from src/cli: edit, list, move, read, remove, search, write; from a folder with no agent: [] ; with an empty header: []
    list from a folder with no agent: 200 tool error gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: http://127.0.0.1:<port>
    read from a folder with no agent: 200 tool error gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: http://127.0.0.1:<port>
    search from a folder with no agent: 200 tool error gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: http://127.0.0.1:<port>
    GET: 405
    no header: 404 {"jsonrpc":"2.0","error":{"code":-32000,"message":"No handbook project on this server."},"id":null}
- PASS 7. The waiting list stays small: 55 new folders keep the newest 50, the oldest out first; an entry older than 30 days drops; a second call of a waiting folder within a minute does not write the file again (way 7).
  - 55 new folders: the list keeps 50, from many-54 to many-05; many-00 to many-04 and the older gtasks-old of check 5 went out. An entry 31 days old drops: 49 left. A second call of many-53 at once did not write the file.
- PASS 8. Ignore: a request with the Origin of another site gets 403 and changes nothing; from the page the folder leaves the list; then the start of that project prints nothing, the other hooks print nothing, and the folder does not come back on the list (ways 9, 14).
  - Ignore from https://evil.example: 403 {"error":"Ignore the project from the gcontext page of this server."}. From the page: 200 {"ignored":"<run>/mac/Documents/projects/scratch"}.
  - After Ignore, the six hooks printed nothing; POST /hooks/where answers 404 {"error":"This project is ignored.","ignored":true}; the folder is not on the list.
- PASS 9. A project with the hooks of gcontext connect gets nothing from the plugin: each of the six hooks prints nothing and makes no call; gcontext connect still refuses a project where the plugin is on (way 5).
  - A project whose .claude/settings.local.json has the hooks of gcontext connect: the six hooks of the plugin printed nothing, and the listener in place of the server got 0 requests.
  - gcontext connect in a project with "enabledPlugins": {"gcontext@gcontext": true}: exit 1, "gcontext: The plugin gcontext@gcontext is on in this project. Turn it off in Claude Code first (/plugin disable gcontext@gcontext), or use only the plugin.". Nothing changed.
- PASS 10. No server option: the start prints one line and exit 0, the other hooks print nothing, no call; a server that never answers: the start ends within 3 seconds with one line and exit 0; a closed port ends at once with one line (way 18).
  - No server option, and an empty one: the start printed one line, "the plugin has no server address. ...", the other hooks nothing; no request.
  - A server that never answers: <n> ms, exit 0, {"systemMessage":"gcontext: no handbook is loaded: the server 127.0.0.1 did not answer the plugin (HTTP 000)."}. It got only POST /hooks/where. A closed port: <n> ms, one line.
- PASS 11. No drift: hooks.json is the output of pluginHooks of cli.ts (npm run plugin:hooks writes it), each hook runs the same script, START, EVENT, or SEND, as the hooks that gcontext connect writes, for the same events, and no command has a ${...} form (ways 15, 19).
  - hooks.json is the output of pluginHooks, and no command has ${. The same script as the hooks that gcontext connect wrote:
    PostToolUse: EVENT, timeout 10, matcher mcp__plugin_gcontext_gcontext__read (connect: mcp__gcontext__read)
    PreCompact: EVENT, timeout 10
    PreCompact: SEND compact, timeout 60, async
    SessionEnd: SEND end, timeout 60, async
    SessionStart: START, timeout 10
    SessionStart: COPY, timeout 60, async
    Stop: SEND stop, timeout 60, async
    Stop: COPY, timeout 60, async
    UserPromptSubmit: EVENT, timeout 10
- PASS 12. The plugin files: plugin.json declares the option server (a string, required), the hooks read only CLAUDE_PLUGIN_OPTION_SERVER of the plugin (and CLAUDE_PROJECT_DIR and TMPDIR), .mcp.json has the address ${user_config.server}/mcp/project and the header x-gcontext-project ${PWD}, and that address with the values filled answers tools/call list; the marketplace names the plugin folder; step 1 of the card is the install line with --marketplace, --scope local, and --config server=<server> (ways 1, 3).
  - userConfig: {"server":{"type":"string","title":"gcontext server","description":"The address of gcontext serve, for example http://localhost:4330.","required":true}}. The hooks read the variables CLAUDE_PLUGIN_OPTION_SERVER and CLAUDE_PROJECT_DIR and TMPDIR.
  - .mcp.json: {"type":"http","url":"${user_config.server}/mcp/project","headers":{"x-gcontext-project":"${PWD}"}}. Filled as Claude Code fills it (the server, and ${PWD} the folder src/cli): tools/call list answered 200. The marketplace gcontext: the plugin gcontext in ./clients/claude-code/plugin, version 0.4.0, files .claude-plugin/plugin.json, .mcp.json, hooks/hooks.json.
  - Step 1 of the card: claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>
- PASS 13. A project folder with a quote, a backslash, a space, and $(...) in its name goes on the waiting list as that exact path, and nothing of it runs (way 17).
  - The folder "<run>/mac/Documents/projects/it's \"odd\" \\ $(touch PWNED) `touch PWNED2`": the start printed the line, the list has the exact path, and no PWNED file exists.
- PASS 14. The page never checks the client by name: client-steps.tsx, connection-page.tsx, and agent-card.tsx name no client and no address of one; the list and ignore addresses come from the step of client.json; the core files of the door and the register name no client (way 13).
  - viewer/src/client-steps.tsx and viewer/src/connection-page.tsx and viewer/src/agent-card.tsx name no client and no client address outside comments. The step "Open Claude Code in your project" of clients/claude-code/client.json declares list /hooks/waiting and ignore /hooks/ignore. The rendered card is check 30 of npm run e2e:connection.
- PASS 15. The proof stays in its temporary folders and makes no model call (way 16).
  - GCONTEXT_DATA_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got 1 calls, all claude mcp add or remove. ~/.gcontext, ~/gcontext-handbooks, and ~/.claude/plugins did not change. No claude plugin install ran.
- PASS 16. The lag: with a server that accepts and never answers, the start ends within 3 seconds and writes "none" to the cache of the session; then the prompt, read, and compaction hooks end well under 1 second with no call. With no cache, a prompt hook asks once with 1 second and writes the cache; the next prompt makes no call. With no cache in a connected project, a read hook asks once, writes "gtasks macbook-gtasks", and the read is logged (way 21).
  - A server that accepts and never answers. The start: <n> ms, one line, cache "none". After it: UserPromptSubmit <n> ms, PostToolUse <n> ms, PreCompact <n> ms, and the server got only the one where call of the start.
  - A new session with no cache: the first prompt took <n> ms (one where call with 1 second) and wrote "none"; the next prompt took <n> ms with no call.
  - A read hook with no cache in gtasks: it asked once, wrote "gtasks macbook-gtasks" to the cache, and the read count went from 4 to 5.
- PASS 17. One project at a time: step 1 of the card, as the Connection view gives it, is the install line with --scope local, and each install line of the README and the guides has --scope local (way 23).
  - Step 1 of the card in the Connection view: claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>
  - The install lines of clients/claude-code/client.json, clients/claude-code/README.md, manual/advanced/server.md, docs/agents/claude-code/plugin/install.md all have --scope local (5 lines).
- PASS 18. No text says the plugin is for the whole machine: the card, plugin.json, the README, and the guides have no "one time on each machine", "one time on the machine", "all projects on this machine", "all the projects of the user", or "for all projects"; step 1 says the project folder and this project only (way 24).
  - Read: clients/claude-code/client.json, clients/claude-code/README.md, manual/advanced/server.md, manual/advanced/setup.md, docs/agents/claude-code/plugin/install.md, docs/handbook/start/viewer.md, clients/claude-code/plugin/.claude-plugin/plugin.json. None says one time on each machine or all projects.
  - Step 1 of the card: "Run this in a terminal, in the project folder". Its note: "The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings."
- PASS 19. Step 1 is never done from another project: the card rendered with a waiting project of the same machine keeps step 1 with its number and its Copy, says no "Done on", and step 2 lists that project with Connect (way 25).
  - A waiting project ~/Documents/projects/notes on the same machine. Step 1: 1 Run this in a terminal, in the project folder claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=http://127.0.0.1:<port> Copy The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings.
  - No step says Done on. Step 2 lists the project with Connect to gtasks.
- PASS 20. No done mark before a Connect: with no folder, step 2 says "Waiting for Claude Code in your project. Open a new conversation there."; a folder that asked after the page opened shows open, with its name field and Connect to <name>; a folder that asked before shows under one folded line "1 other folder has the plugin", with a quiet Connect and no name field; no step has a done mark; the note of step 1 names the user settings; the card has the line "No plugin? Use gcontext connect" (way 26).
  - No folder: "Waiting for Claude Code in your project. Open a new conversation there." An older folder only: the wait line, then the folded line "1 other folder has the plugin" with a quiet Connect. A new and an older folder: the new one open with Connect to gtasks, the older one folded. No done mark in the three.
  - The note of step 1: "The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings." The line above the command: "No plugin? Use gcontext connect, with gcontext installed on this machine:"
- PASS 21. gcontext connect with no claude command on PATH stops before the register: it says so, exits 1, and writes no agent file on the server, no settings, and no state (way 27).
  - gcontext connect with PATH=<run>/empty-bin: exit 1, "gcontext: The claude command is not on PATH. Install Claude Code, then run gcontext connect again. No agent was registered.". No agent file, no .claude folder, no connect.json.
- PASS 22. The switches Read and Write of the card: with Read off the agent file has does send; the start hook prints {} and no line, each other hook prints {} or nothing, the status line is empty, the copy hook answers off, and the server logs no start and no read; the door by project still answers initialize, with no instructions, and tools/list is empty, and a direct call of list, read, or the write tool answers that reading is off with no file and no change; the record send still works. With Write off too (does none), a record post and a ready mark get 403 and the server keeps nothing; gcontext list says paused; the agent stays. Both on again: the start text comes back (ways 28, 29, 30).
  - Read off: the agent file has "does": "send". The start hook printed {}; the other hooks printed UserPromptSubmit "{}", PostToolUse "{}", PreCompact "{}", Stop "", SessionEnd "".
  - The status line: 200 "". The copy hook: {"copy":"off"}. The log: start 1 then 1, read 5 then 5.
  - The door by project: initialize 200 with no instructions, tools/list []; list, read, and write answer the tool error "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab.". index.md did not change.
  - Write off too ("does": "none"): POST /records with ?ready=ended: 403 The agent macbook-gtasks is paused: Read and Write are off. Turn on Write on its card in gcontext, Agents tab, or register it again with "does": "send" or "both".. No file of the state folder changed. gcontext list: agent       macbook-gtasks (macbook-gtasks): claude-code, paused, load index-at-start, add whole-session, project <run>/mac/Documents/projects/gtasks on its machine
  - Both on again: the start answers the start text.

Run files: `<run>/commands.json` holds each hook run, command, request, and answer.
