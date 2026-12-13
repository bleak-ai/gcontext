# Server

This folder says how to run `gcontext serve`: one server that holds the handbooks, the sessions, the captures, the model calls, and the viewer. The machine of the agent keeps the project and Claude Code.

In this folder:

- [setup/](setup/index.md): install, run, and update `gcontext serve`
- [handbooks/](handbooks/index.md): make, move, or remove a handbook on a server
- [public/](public/index.md): reach a handbook from the internet, with a login
- [state/](state/index.md): the files that the server keeps

Where new information goes:

- General steps that any user can follow go in the files of this folder, with the example names `example-host`, `myproject`, and `TAILNET`.
- A real host, account, ID, or handbook name goes in no file of this repo.
- A new env value goes in [setup/environment.md](setup/environment.md), or in [public/values.md](public/values.md) when it is for the public listener. A new file of the state goes in [state/paths.md](state/paths.md).
- The HTTP addresses are in [agents/contract/addresses.md](../agents/contract/addresses.md).
- A secret value goes in no file: only the name of the env value that holds it.
