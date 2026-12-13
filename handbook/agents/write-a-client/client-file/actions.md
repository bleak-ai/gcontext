# The actions of a client

A client whose agent is a person at a chat app does its calls from the page. Its file lists them in `actions`. The Agents tab draws them on the card of each agent of the client, as numbered steps under the Read and the Write row. A client with actions needs no command: a person adds its agent with a name on the page, and the page registers it with `"does": "both"`.

| Field | Value |
| --- | --- |
| `title` | The step, in a few words. |
| `button` | The text of its button. |
| `copy` | A `GET` address. The page asks it, and copies the answer. |
| `info` | Optional. A `GET` address. The page asks it, and shows the answer as one line under the step. An answer that fails shows nothing. |
| `paste` | A `POST` address. The page shows a box, and sends its text to the address as the body. |
| `note` | Optional. One sentence under the step. |
| `after` | Optional. A quiet line after the step. |
| `warn` | Optional, for `paste` only: `start`, the start of a text that is pasted by mistake, and `text`, the warning that the page shows then. |

An action has `copy` or `paste`, not both. The addresses take the blanks `<name>` and `<agent>`.

For example, the client `chat-copy` gives three addresses of its own under its prefix `/chat` to its actions ([chat/copy-paste.md](../../chat/copy-paste.md#the-addresses-of-chat-copy)).
