# Start a handbook

Two ways exist. Both end with the same parts: a handbook folder, `rules.md`, `settings.json`, a fact index, and an agent that reads the handbook.

| Way | Use it when | You start in |
| --- | --- | --- |
| From the viewer | The handbook lives on a server (`gcontext serve`). | The viewer, **+ Start a handbook** |
| `gcontext init` | The handbook, its state, and the agent are on one machine. | The project folder |

In this folder:

- [viewer.md](viewer.md): the Start box, the prompt, and the first session of the agent
- [init.md](init.md): `gcontext init`, its options, and what it writes
- [remove.md](remove.md): take the hooks and the state out of a project
