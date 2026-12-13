# Send with the tool report

A chat app that reads through the door cannot make a plain HTTP call. For it, the door of a client that declares `doorSend` has the tool `report`, for an agent that sends (`"does": "send"` or `"both"`), in a handbook with no `evidence`. The client "Chat app, connector" declares it. A chat calls it with `tools/call`, in the form of [the read](../read.md), with the name `report` and these arguments:

| Argument | Value |
| --- | --- |
| `text` | The text of the session. Required. |
| `title` | Optional. As `title` of the send. |
| `id` | Optional. As `id` of the send: the same `id` with the same text makes no second session, and another text with the same `id` is refused. |
| `test` | Optional. `true`: the check of the send, as `?test=1`. It writes nothing and counts a send. |

`report` goes through the same code as `POST /text/<name>/<agent>`: the same checks, the same limits, the same session, and the same log of a send. A refusal is a tool error with the words of [the text send](text.md). Its description, which the chat reads, holds the purpose and the keep and drop lines of `rules.md`. Its annotation `readOnlyHint` is `false`, so Claude asks the person before it sends.
