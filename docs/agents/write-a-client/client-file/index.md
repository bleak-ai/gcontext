# The client file

`clients/<id>/client.json` describes a client: what a person sees of it, its calls, and what it needs from the core.

In this folder:

- [form.md](form.md): an example, and the main fields. Read it first.
- [card.md](card.md): the texts and the icon of the card of an agent.
- [steps.md](steps.md): what a person does where the agent runs.
- [waiting-list.md](waiting-list.md): the agents that did the steps and wait for a handbook.
- [actions.md](actions.md): the buttons of the card, for an agent that is a person at a chat app.
- [test.md](test.md): the texts of the Test of an agent.
- [declared.md](declared.md): what the client needs from the core, such as `public`, `ready`, and `copy`.

Where new information goes: a new field goes in the file of its subject here. A field that the core reads to decide something goes in declared.md.
