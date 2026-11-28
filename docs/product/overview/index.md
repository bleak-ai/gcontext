# What gcontext is

gcontext gives an agent a handbook: a folder of Markdown files with the knowledge and the know-how of its work. The decisions and their reasons, how the parts work together, the third-party services, the plans. A person can read the handbook, edit it, and keep it in git.

The first users are developers who work with Claude Code. An agent is anything that works with AI and connects to gcontext, so other agents and plain processes can use a handbook too.

## The two directions

```
write:  agent sessions --> reader --> capture --> proposal --> Accept --> handbook
load:   handbook index.md --> start text --> agent --> file tools (this machine) or MCP door (server)
```

- **Write.** gcontext reads a session of the agent. It keeps what the rules of the handbook ask for, and proposes changes to the handbook files. A person accepts or rejects the proposal, or the server accepts it by itself for an agent with Automatic capture on. More: [the flow of one capture](../../capture/flow/index.md).
- **Load.** At the start of each session, the agent gets the root `index.md` of the handbook and the rules of use. It then opens the files that it needs. More: [agents](../../agents/index.md).

The agent reads the handbook. gcontext writes it. One exception: an agent on a server with the switch Change files on can change the files directly, and each change has an Undo ([the MCP door](../../agents/door/index.md)).

## More

In this folder:

- [parts.md](parts.md): each part, what it does, and where it is.
- [needs.md](needs.md): Node, uv, Claude Code, and the Jev key.

## What makes it different

- The output is Markdown files that a person can read and edit. It is not a hidden store or a graph.
- The structure is the product: the AI decides when information makes a folder, a file, or a line in a file, by the purpose of each folder.
- It must be very easy to start and to understand ([principles](../principles/index.md)).
