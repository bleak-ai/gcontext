# Start a handbook

This page is for a handbook on a server ([server.md](server.md)). A handbook on your machine starts with `gcontext init`, as the [README](../../README.md) says.

A person starts a handbook in the viewer, and an AI agent does the rest from one prompt. The viewer shows a live check for each step.

## gcontext in a few lines

gcontext gives an AI agent a **handbook**: a folder of Markdown files with the knowledge and the know-how that the agent needs for its work. In a session, the agent reads what it needs from the handbook. After the session, gcontext reads what happened and proposes changes to the handbook. A person accepts or rejects each proposal. Nothing changes in the handbook before Accept.

The handbooks live on a server (`gcontext serve`). The person sees and checks everything in the **viewer**, a web page of the server.

## The steps

1. **Start a handbook.** In the viewer, click **+ Start a handbook**, type the name, and click Create. The handbook is empty and has no rules yet. The viewer opens its Agents tab.
2. **Copy the prompt.** The **Start** box at the top of the Agents tab has the prompt for the agent. Click Copy.
3. **Paste it into Claude Code**, in the project folder: an existing project, or a new folder for a project from zero.
4. **The agent does the rest.** It asks what the handbook is for, drafts the rules, and shows the whole plan once. After your yes, it saves the rules, installs the gcontext plugin for this project only, and connects the folder to the handbook.
5. **The kickoff session.** Close Claude Code and open it again in the folder. This session is the kickoff: in an existing project the agent reads the README, the documents, and the top folders; in a project from zero it asks you up to five questions. It says each finding in the chat. Then it asks you how the findings go into the handbook.
6. **The first content.** You choose one of two ways:
   - **The agent writes the files now.** Turn on the switch **Change files directly** of the agent in the Agents tab. The agent shows the files, and writes them after your yes. Each change has an Undo in Handbook, Changes.
   - **Through a capture.** gcontext reads the kickoff session and proposes the first files. Review them in Sessions, and Accept.

The rules can change at any time: ask the agent, or edit them on the Rules page. The agent reads them first (`GET /rules/<name>`), then saves the whole text with the version it read. The Changes list of the Handbook tab shows each change of the agent, with an Undo.

## The checks

The Start box asks the server every 2 seconds. A check turns done when the server sees it happen:

| Check | Done when |
| --- | --- |
| Rules saved | The handbook has its rules (`PUT /rules/<name>`). |
| Plugin in the project folder | The plugin asked the server from a folder that is not connected yet, or the project is connected. |
| Project connected | The handbook has a Claude Code agent. |
| Kickoff session arrived | The agent sent its first session. |
| First content in the handbook | A proposal of the handbook was accepted, or an agent changed its files directly. |

The box goes when every check is done. Until the first content (an accepted capture or a direct change), Claude Code gets the kickoff text at each session start in place of the index. Before the rules, a capture is refused with "No rules yet."

## The clients

A client is the way an agent connects to a handbook. Start a handbook sets up Claude Code. Add more agents later with **Add agent** on the Agents tab.

| Client | Use it when | Reads | Sends |
| --- | --- | --- | --- |
| **Claude Code** | The agent is Claude Code in a project folder. | At the start it gets the index; it opens files with the gcontext tools. | The whole session after each answer, by itself. |
| **Chat app, copy and paste** | The agent is a chat app: ChatGPT, Claude, Gemini, or another one. | The person copies the handbook into the first message. | The person pastes the report of the chat in the viewer. |
| **Chat app, connector** | claude.ai or the Claude app, on a server with a public address. | With the tools list, read, and search. | When the chat calls report. |
| **curl** | A program or a script that makes HTTP calls. | No. | One HTTP call with the text of a session. |

The Agents tab shows the steps of each client with the values filled. The contract of a client is in [conventions.md](conventions.md); "Write a client" shows the files.

## Limits

- The install line names the marketplace `bleak-ai/framework`. The prompt says what to run when the marketplace `gcontext` is known from another source.
- The Claude Code plugin is in a private repo: only people with access can install it.
