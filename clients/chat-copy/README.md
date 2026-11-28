# Chat app, copy and paste

A person works with a handbook in any chat app: ChatGPT, Claude, Gemini, or another one. Nothing to install and nothing to download. The person copies the handbook into the chat, talks with the chat, and at the end pastes a report of the chat back into gcontext. No model call of gcontext.

## Use it

On the Agents tab of the handbook, in Add agent, pick "Chat app, copy and paste", and give the agent a name, for example ChatGPT. The card of the agent then has three steps, under its Read and Write rows:

1. **Copy the handbook.** Paste it as the first message of a new chat. The text has the purpose of the handbook, how to read it, the guides, and then the other files, each after a line `FILE: <path>`, within 40,000 characters. The line under the step says how many files fit. When the chat needs a file that did not fit, it asks you, and you paste that file from the Handbook tab.
2. **At the end, copy the report prompt.** Paste it into the chat. The chat writes a report of what it found, by the keep, drop, and writing lines of `rules.md` of the handbook.
3. **Paste the report of the chat.** Copy the full answer of the chat, paste it in the box, and click Send the report.

The report shows in Sessions, ready to capture. Nothing changes in the handbook before you accept a proposal.

## Tip: a ChatGPT Project

To skip step 1 in each new chat, make a Project in ChatGPT (or in the Claude app) one time, and put the handbook text in its instructions or its files. Each chat of the Project then starts with the handbook. Copy the handbook again when the handbook changes.

## What it sends

- One text for each chat: the report, through `POST /text/<name>/<agent>` of the conventions ([manual/advanced/conventions.md](../../manual/advanced/conventions.md)). A handbook with evidence in its `settings.json` takes no text.
- The server logs a copy of the handbook as `start` for the agent. The report prompt and the line of the files that fit are not logged.

## Files

- [client.json](client.json): the card, the calls, the three steps, and the declared fields: the prefix `/chat`, `local` (gcontext viewer has the steps too), and `pickFirst` (a page with client cards picks it at the start; Start a handbook has no cards since 2026-11-16).
- [server.ts](server.ts): the addresses `GET /chat/<name>/<agent>/start`, `/report`, and `/fit`. It uses only the tools that the core gives it.
- [prompts/](prompts/): the texts with `{{...}}` blanks: `handbook.md` and `handbook-left.md` (the handbook text), `report.md`, `report-rules.md`, and `report-no-rules.md` (the report prompt).
- The proof is `npm run e2e:chat` ([tests/e2e/chat-copy.ts](../../tests/e2e/chat-copy.ts)).

[Write a client](../../manual/advanced/conventions.md#write-a-client) says what each file and field does.
