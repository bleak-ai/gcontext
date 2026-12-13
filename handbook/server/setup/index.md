# Set up a server

You can keep a handbook on a server and work with Claude Code on another machine. The server holds everything of gcontext: the handbook, the rules and settings, the session records, the captures and proposals, the fact index, the model calls, and the viewer. The machine of the agent keeps the projects, and the tools that bring the handbook to an agent and send sessions. No gcontext code runs there after the setup of the plugin.

Why this split: the maintainer wants "the separation clear of what lives in the mac (project and tooling around bringing the handbook and sending things to the handbook), and what lives on the server. Logic to capture context". The server is general: it holds no code and no setup of one person or one source.

`gcontext serve` runs the viewer and all addresses of the agents on one port of `127.0.0.1`. It makes no model call at the start. A capture calls the model from the server.

The examples use a server `example-host` on a tailnet, a handbook `myproject`, and the address `https://example-host.TAILNET.ts.net`. Replace them with yours.

In this folder:

- [install/](install/index.md): the first start, the service, and the tailnet address
- [update.md](update.md): bring a new version to a server
- [environment.md](environment.md): each env value of `gcontext serve`
- [parts.md](parts.md): what is on the server and what is on the machine of the agent
- [limits.md](limits.md): sizes, secrets in a record, and the trust of the listener
