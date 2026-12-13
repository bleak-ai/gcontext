# gcontext serve

The routes of a handbook on a server, next to the viewer. [../../../handbook/server/setup/](../../../handbook/server/setup/index.md) says how to set it up.

- [routes.ts](routes.ts): the addresses /agents, /text, /records, /mcp, and /packages, and the register of any agent (schema 2) or of gcontext connect (schema 1). The door takes /mcp/<name>/<agent> and /mcp/<name>. Every other address goes to the routes of the clients. Each call of an agent goes into the log of what the server saw ([../agents/seen.ts](../agents/seen.ts)).
- [client-routes.ts](client-routes.ts): the loader of the addresses of the clients, and the tools of the contract (also `readBody` and `claudeCodeLoad`, the load of the Claude Code reader for a hook). A client that declares a `prefix` in `clients/<id>/client.json` answers every address under it with the route of its `server.ts`, from the static list [../../../clients/index.ts](../../../clients/index.ts). The core gives the route its tools (`ClientTools` of [../agents/clients.ts](../agents/clients.ts)). A client that does not load is left out with its reason, and the server goes on.
- [viewer-routes.ts](viewer-routes.ts): the addresses of gcontext viewer: the routes of each client with `local`, the text send, the remove of an agent, and the remove of a handbook, so a local handbook has the same clients.
- [text.ts](text.ts): `POST /text/<name>/<agent>`, the text of one session from any agent that registered to send. It keeps a session package with one part in `<state folder>/text/`, ended at once. `?test=1` checks and counts the send, and writes nothing. `takesNoText`: a handbook with evidence in its settings takes no text.
- [packages.ts](packages.ts): `PUT /packages/<name>/<session>`, one session package of a package handbook, written one time.
- [agent-remove.ts](agent-remove.ts): `DELETE /agents/<name>/<agent>`, the remove of one agent: its agent file and its log go, the sessions that it sent stay. 404 for an unknown handbook or agent, 403 for the Origin of another site.
- [handbook-remove.ts](handbook-remove.ts): `DELETE /handbooks/<name>` with `{"confirm": "<name>"}`, the remove of one handbook: it ends the logins of the public door of its agents, deletes the handbook folder when it is strictly inside `GCONTEXT_HANDBOOKS_DIR` and no other handbook uses it, and deletes the state folder last. All checks before the first delete. 403 for the Origin of another site, 404 for an unknown handbook, 409 for a wrong confirm or a running capture. gcontext serve and gcontext viewer answer it.
- [http.ts](http.ts): the answer, the body of a request, and the handbook and the agent of an address. An unknown one gets 404; an agent that does not do what the address needs gets 403; an agent with no reader of Claude Code records at /records gets 409.
- [records.ts](records.ts): the raw record of one session, kept whole lines only, in the shape of ~/.claude/projects/. The send of the session type Claude Code record.
- [mcp.ts](mcp.ts): the MCP door with the official MCP SDK: list, read, search. Read only. It refuses .., links out, hidden files, and the exclude paths.
- [mcp-list.md](mcp-list.md), [mcp-read.md](mcp-read.md), [mcp-search.md](mcp-search.md): the descriptions of the three tools. The agent reads them.
- [read-answer.ts](read-answer.ts): the form of the answer of the read tool, and its reverse for the read hook. No MCP code.
- [../../../viewer/vite.config.ts](../../../viewer/vite.config.ts): gcontext serve adds these routes to the viewer.
- [../../../clients/claude-code/](../../../clients/claude-code/README.md): the client of gcontext connect: the hooks under `/hooks` (its `server.ts`), and `gcontext connect` (its `cli.ts`), whose curl lines call these routes.
- [../../../tests/e2e/server-slice.ts](../../../tests/e2e/server-slice.ts): the proof, npm run e2e:server.
- [../../../tests/e2e/text-send.ts](../../../tests/e2e/text-send.ts): the proof of the register and the text send, npm run e2e:text.
- [../../../tests/e2e/connection.ts](../../../tests/e2e/connection.ts): the proof of the log, the door with the agent, the catalogue, the Connection tab, New handbook, the Test of an agent, and Remove handbook, npm run e2e:connection.
- [../../../clients/](../../../clients/): the clients, one folder each. A client with a prefix has its own addresses in its `server.ts`, with its prompts and its README.
- [../../../handbook/agents/contract/](../../../handbook/agents/contract/index.md): the contract of the register, the read, and the send for any client.
