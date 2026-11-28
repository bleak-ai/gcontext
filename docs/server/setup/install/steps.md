# Set up the server, step by step

1. Install gcontext as the [README](../../../../README.md#install-and-set-up) says. The server needs Node, uv, and Claude Code with a login, because the captures run there.
2. Start it one time by hand to check it:

   ```text
   GCONTEXT_HOSTS=example-host.TAILNET.ts.net gcontext serve
   ```

   `--port <n>` sets the port. The default is 4320. The server listens on `127.0.0.1` only. `GCONTEXT_HOSTS` names the host names that the viewer accepts, with commas between them. Vite refuses any other host name.
3. Make [the service](service.md) and [the tailnet address](tailnet.md).
4. Make a handbook with [Start a handbook](../../handbooks/start.md) in the viewer, or [move one](../../handbooks/move.md). Then connect an agent: [agents/clients/](../../../agents/clients/index.md).
