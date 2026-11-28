# Why a client is made this way

- **The person understands the way.** The maintainer on an installer that does it all: "I think that too much happens [in the background] ... a bit weird". So a client is a few plain calls, and the card of the agent says what happens, how, and when it happened last.
- **Free ways, one contract, one proof.** Each person chooses how the handbook is read and how sessions are sent. gcontext only checks that the calls arrive: "prove to us that your setup works".
- **Text is the base input.** Claude Code records and session packages are richer types on top.
- **Load and add are independent.** How an agent gets the handbook, and how new information reaches gcontext, are two sides. Each can change without the other. The rules of the handbook say what is kept, for every client.
- **Per project and intentional, never global.** "It should be per project just not globally ... it should be intentional. Always but project, never globally." A client must not install for the whole machine, and gcontext must not suggest a folder that nobody chose. Show the side effects of a machine-wide step before it is approved.
- **The setup is easy.** "telling people to [copy] things to the .claude/settings.local.json is amateurish, no real product will ask for that". One line, then one click.
- **The core never checks a client by its name.** A client declares what it needs.
- **A switch, not a mode.** A permission of an agent is a switch that stays, with a history and an Undo. A mode that a person must start and end was rejected: "I am not a big fan of that".
- **gcontext does not run agents.** The Claude app, ChatGPT, and Claude Code come from elsewhere and connect.
