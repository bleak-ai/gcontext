# gcontext: the vision

Status: approved by the maintainer on 2026-10-24. Written from scratch from his answers in a vision session.

## What we build

gcontext gives an agent a handbook: the knowledge and the know-how that it needs for its work, in folders and files. In a session, the agent picks up what it needs from the handbook, works with it (it uses it, explores, and talks with the user), and new information comes out. The handbook takes in the contributions that matter, in the right place.

## Why

If the AI alone adds the information, it does not do it in the right way. A model is good at predicting the next token, but it cannot organize context properly. A very large model can do better with specific rules, but then a human must write the rules and give it the sense of the whole agent. gcontext gives the AI tools (tools in general, not tool calls) to structure the information, by rules that come from non-deterministic values: the purposes.

## The goal and how we measure it

The AI makes the structure in a non-deterministic way, and the result is even better than a structure that a person designs.

Success: the agent that uses the handbook does its actions, gives its answers, and does its research faster, more accurately, and cheaper than before. One structure is better than another when the right information is structured better for this agent.

## How it works

1. **The handbook.** A top folder with folders and files in it, at many levels. Each folder has a purpose. A file holds information. The handbook holds knowledge (what is true) and know-how (how to do things: playbooks, connection files, rules, scripts). More kinds can come later. The kind of information decides where it goes. The purpose of a file comes from its folder.
2. **Templates.** A parent folder defines the template of what is under it: its folders, the files in them, and the structure inside those files. Examples: each connection has a guide and a `verify.py` that checks that the connection works; each playbook has a `playbook.md`, so the agent knows which file to search for. A parent can also guide the agent: what is inside it, and what to read for what. How a parent guides is not decided; `index.md` is only an example.
3. **The gateway.** The part in the middle, between the sessions of an agent and the handbook with its backend. Which information matters depends on the agent, so the person who sets up gcontext for an agent defines the rules of the gateway: how information is loaded, which information is kept, and how information is extracted from each session.
4. **Agents and sessions.** An agent is anything that works with AI and connects to gcontext, also a plain process. Any agent can use a handbook if it connects properly to the gateway: it reads the contents, and it updates them if it is able. A session is one period of work that an agent does with AI, from start to end: a conversation, a task, or a workflow run.
5. **Contributions.** A contribution is what a session adds to the handbook, of any size: one fact, a rule, a new playbook, a new connection with the files of its template, or a whole new workflow. The AI puts each contribution where its purpose is, at the top of the handbook or in a folder at any level, and it follows the template of that folder.
6. **What helps the placement.** We can use a lot of information. Named so far: what the agent loaded (when the agent works on loaded information and adds new things, they most likely serve the same purpose), the kind of information, and the template of the parent.
7. **Information from outside.** Documents and other systems can also bring information, if the purpose of the handbook needs it.
8. **Change.** The handbook adapts: new folders, and maybe new domains, can be created. A complete reshuffle is not required: good if it is possible, but it may not be feasible.

## Hard limits

- Information is not repeated.
- Data that exists in another place, such as Notion, Stripe, or a database, is not copied. The handbook holds the instructions to access it.
- Everything in a handbook has a meaning.
- Each handbook has its own rules, purpose, and process, from the person who sets it up. They must be respected.
- gcontext does not put general rules. The people who use gcontext set their own rules and the needs of their agent, and this is easy.
- gcontext is very easy to use and to understand. A basic setup already gives very good value. Without a good setup and rules that are easy to enforce, it does not work.

## Words

| Word | Meaning |
| --- | --- |
| handbook | One gcontext for one purpose, and what it holds: folders and files with knowledge and know-how. |
| gateway | The part in the middle, between the sessions of an agent and the handbook. Its rules say what is loaded, what is kept, and how information is extracted. |
| agent | Anything that works with AI and connects to gcontext, also a plain process. |
| session | One period of work that an agent does with AI, from start to end: a conversation, a task, or a workflow run. |
| contribution | What a session adds to the handbook, of any size. |
| knowledge, know-how | What is true, and how to do things. More kinds can come. |
| template | What a parent folder defines for what is under it. |
| purpose | What a handbook or a folder is for. |

## Open, to explore in the third iteration

- How to define the structure, and how the AI makes it.
- How much a human is involved, and when.
- What makes the handbook change over time, and whether a complete reshuffle is feasible.
- The line between what the person defines in the gateway and what the AI decides.
- The form of the gateway rules, so that the setup is easy.
- Where a template is written, and how a parent guides the agent.
- How people change and adjust their rules later.
- How a handbook holds the instructions to access a third party.
- What wins when the three measures disagree, and how to measure them in practice.

## How to use this file

- This is the newest view of gcontext. Where an older document says something else, this file holds.
- Before a plan, a test, or a question, say which line of this file it serves and what the answer changes. If no line fits, do not do it.
- Only the maintainer changes this file. Each change has a date.
