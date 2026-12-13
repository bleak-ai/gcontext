# Claude Code

At the start of a session Claude Code gets the root guide of the handbook and the rules of use. It opens the other files with the gcontext tools. After each answer, it sends the whole session to the server. No gcontext code runs on the machine of the agent: the hooks are `sh`, `curl`, and `jq` (macOS 15 has them in `/usr/bin`). No model call.

For a handbook on the same machine, with no server, see [local/](local/index.md). The calls, the answers, and the files of this client are in [clients/claude-code/README.md](../../../clients/claude-code/README.md).

| Way | State | Use it when |
| --- | --- | --- |
| The plugin `gcontext` | the main way | always, unless you need the second way. Nothing of gcontext is on the machine, and no file is edited by hand |
| `gcontext connect` | the second way | gcontext is installed on the machine, and you want its status line |

Use one way in a project. The plugin hooks do nothing in a project with the hooks of `connect`, and `connect` refuses a project where the plugin is on.

Why a plugin: `gcontext connect` needs a gcontext install on each machine of an agent, and that goes against "gcontext does not install a client". The plugin knows only the server, and a click on the Agents tab gives the project its handbook. Values in an `env` block of `.claude/settings.local.json` were built first and rejected: "amateurish".

In this folder:

- [plugin/](plugin/index.md): the main way: install, the lookup of the project, and a change of the plugin
- [connect.md](connect.md): the second way, `gcontext connect`: hooks written into the project, and off
- [hooks.md](hooks.md): each hook, what it sends, and what it prints
- [session-life.md](session-life.md): from the start text to the capture, and how to send a lost session by hand
- [troubles.md](troubles.md): symptom, cause, fix. Read it when something does not arrive
- [copy/](copy/index.md): the read-only copy of the handbook in the project folder
- [local/](local/index.md): a handbook on the same machine: `gcontext load`, the guard, and the read display
