# When the Claude Code client does not work

For Claude Code with a handbook on a server. For a local handbook, see [local/troubles.md](local/troubles.md).

| Symptom | Cause | Fix |
| --- | --- | --- |
| Nothing at the start, no gcontext tool | the plugin is not on in this folder, or Read is off | `claude plugin list` in the folder; the card on the Agents tab |
| "this project is not connected to a handbook" | no Connect for this folder | Connect on the Agents tab, then a new conversation |
| "jq is not installed on this machine" | `jq` is missing | install `jq` |
| The door shows `ENOTFOUND` or is not connected | Claude Code and curl cannot resolve the address of the server | `claude mcp get gcontext` in the project; use an address that `curl` reaches, and connect again |
| A plugin change does not arrive | the version did not change | bump `plugin.json`, then `claude plugin update` |
| Sessions do not arrive | the server was not reachable, or Write is off | compare the size of the record in `~/.claude/projects/<project key>/` with the file on the server ([server/state/](../../server/state/index.md)) |

## Proofs

The proofs use fake hook input, not a live Claude Code session. `npm run e2e:plugin` (the hooks of the plugin and the door by project), `npm run e2e:server` (connect, the hooks, the door, `--off`), `npm run e2e:connection` (the Agents tab), `npm run e2e:automatic` (the ready marks).
