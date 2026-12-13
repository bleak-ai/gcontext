# Add agent on the Agents tab

Add agent shows the clients of the catalogue: the icon, the name, and one line. The picked client shows its Read and Write rows, then:

- its name field and Add (a chat app: the page registers it with `"does": "both"`),
- or its numbered steps, each command with Copy (Claude Code). The name field fills only the agent ID of the steps: it registers nothing,
- or its command to copy.

The command holds the address of the server: `GCONTEXT_CONNECT_ADDRESS` of `gcontext serve`, else the address of the page, and a line says so. Set it when the agents reach the server at another address than the browser, for example `GCONTEXT_CONNECT_ADDRESS=http://localhost:4330` through a tunnel. `gcontext viewer` has no addresses for the agents, so there the command keeps `<server>`.

The server never lists a folder that nobody chose: only a folder with the plugin asks it. A folder that asked before the page opened shows under one folded line, "1 other folder has the plugin", with a quiet Connect.
