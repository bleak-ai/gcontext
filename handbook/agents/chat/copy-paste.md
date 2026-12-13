# Copy and paste with a chat app

The client `chat-copy` works with any chat app and needs no connection. Its card on the Agents tab has the buttons and the box for these steps:

1. Copy the handbook, and paste it as the first message of a new chat.
2. At the end, copy the report prompt, and paste it into the chat.
3. Paste the answer of the chat into the box of the card, and send.

The report rules stay out of the handbook text. The maintainer: "the report rules are exclusive to the setup. the handbook just should have info about whatever project it is". Tip: put the handbook text in a ChatGPT Project one time, so step 1 is done for each chat.

## The addresses of chat-copy

| Address | What it gives |
| --- | --- |
| `GET /chat/<name>/<agent>/start` | The handbook as one text: the purpose, how to read it, the guides, then the other files, each after a line `FILE: <path>`, whole, within 40,000 characters. The files that do not fit are listed at the end. The log counts it as `start`. |
| `GET /chat/<name>/<agent>/report` | The report prompt, from `rules.md`: the chat writes a report by the keep, drop, and writing lines. Not logged. |
| `GET /chat/<name>/<agent>/fit` | One line: how many files fit, for example `All 9 files fit.` Not logged. |

The report goes back with `POST /text/<name>/<agent>`. The agent must be an agent of `chat-copy`, registered to read.

Proofs: `npm run e2e:connector`, `npm run e2e:chat`.
