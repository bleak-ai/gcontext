# cli.ts of a client, and the static list

`cli.ts` exports `run(command, words, options, tools)` and, optional, `off(name, tools)`. gcontext checks the words and the options of a command of the client file first, as for its own commands, then calls `run`, and prints the text that it gives. `gcontext load <name> --off` calls `off` of each client: it gives the text to print, or `undefined` when the client has nothing on for that handbook. The tools are `CliTools` in `src/gateway/agents/clients.ts`: the state folder of a handbook, a JSON write, the settings of a Claude Code project, the load events and the status line of the Claude Code reader, the parse of an agent file, and the names of the MCP door.

## The static list

`clients/index.ts` imports the `server.ts` (`SERVERS`) and the `cli.ts` (`COMMANDS`) of each client, by its ID, as one function each: `() => import("./<id>/server.js")`. `npm run check` checks every `.ts` file of `clients/`.
