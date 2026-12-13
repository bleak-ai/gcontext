# Send text to a handbook

`POST /text/<name>/<agent>`. The body is the text, in UTF-8. The server reads the body as text, whatever its content type.

```text
curl --data-binary 'A first note for the handbook.' "$SERVER/text/myproject/notes-script?title=First%20note"
```

To send a file, put `@` before its path: `--data-binary @meeting-notes.md`. The file must exist in the folder where you run curl, else curl says `Failed to open`. Use `--data-binary`. A plain `-d` drops the line breaks of a file.

| Query | Value |
| --- | --- |
| `title` | Optional. One line: the title of the row. Without it, the row shows the first line of the text. |
| `id` | Optional. The session ID: letters, digits, `.`, `_`, and `-`, up to 128 characters. It starts with a letter or a digit. Without it, the server makes one from the time and a random part, for example `2026-11-12T10-15-00-123Z-3f9c2a7b1e04`. |
| `test` | Optional. Only `1`: a test send. The server checks the send as any send and counts it in the log of what the server saw, but it writes nothing, so the text never shows in Sessions. The Test of an agent on the Agents tab uses it. |
| `ready` | Optional. The ready mark of automatic capture: one short word, the reason, for example `ended`. See [The ready mark](ready-mark.md). |

The answer is JSON: `{"session": "<id>", "state": "new"}`, or `{"error": "<why>"}`.

| Answer | When |
| --- | --- |
| 201, `"state": "new"` | The server keeps the text as a new session. |
| 200, `"state": "test"` | `?test=1`, and the send passed every check. Nothing is written. |
| 200, `"state": "unchanged"` | The session `id` has the same text and title already. Nothing changes. |
| 400 | The text is empty or only spaces, it is not UTF-8, the `id` does not fit, the title is not one line, or `test` is not `1`. |
| 403 | The Write of the agent is off: `"does": "read"` or `"none"`. The server keeps nothing. |
| 404 | No handbook `<name>`, or the agent did not register. The message gives the register line. |
| 409 | The session `id` has another text or title. Nothing changes: send the new text with a new `id`. Also: the handbook has `evidence` in `settings.json` (see [Limits of a text](#limits-of-a-text)). |
| 413 | The text is longer than 200,000 characters. |

## What the server does with a text

- It keeps the text as a session package with one part, in `~/.gcontext/<name>/text/<session>.json`. The time of the receive is the start of the session.
- The session is done at once. Its row shows as new in the viewer and in `gcontext inbox`, next to the other sessions of the handbook, and a person can capture it. `since` of `settings.json` applies to it, as to every session.
- A send is written one time, as a session package. One send of a session at a time: two sends of the same new session give one 201 and one 200.
- No model call. A person still captures the session and accepts each proposal.

## Limits of a text

- 200,000 characters at most. That is the size of one extraction call. A longer text would fail at the capture, so the send refuses it. Split it into more sends.
- A handbook with `evidence` in `settings.json` takes no text. A keep line with `evidence` needs a quote from a part of a kind, and a text has no kind of part, so the capture would drop every piece. The send says so.
