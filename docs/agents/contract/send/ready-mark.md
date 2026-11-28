# The ready mark

A client says when a session is ready with `?ready=<reason>` on a send that it already makes: the text send `POST /text/<name>/<agent>`, or the record send `POST /records/<name>/<agent>` of a Claude Code agent. The reason is one word of small letters, digits, and `-`, up to 32 characters, for example `ended`. The server does not ask why.

```sh
curl --data-binary 'The notes of the meeting.' "$SERVER/text/myproject/notes-script?id=meeting-1&ready=ended"
```

- The answer adds `"ready": "queued"` when the agent has the switch **Capture and accept by itself** (Automatic capture) on, and `"ready": "off"` when it has not. With the switch off, the server keeps nothing, so a later switch on does not capture old sends. A test send keeps no mark. A reason that does not fit gets 400.
- The switch is on the card of the agent on the Agents tab, off by default. It shows only for a client that declares `ready` in its client file ([The declared fields](../../write-a-client/client-file/declared.md)), and only for an agent that sends. The agent file keeps it as `"automatic": true`. A new register of the agent keeps it.
- The server keeps each mark as a file in `<state folder>/ready/`. One worker for the whole server takes the marks of every handbook, the oldest first, one at a time. A mark that comes while a capture or a write runs waits.
- For each mark the worker runs the flow of the viewer: the preview, the capture of the messages after the last capture, then the Accept of the proposal. The handbook changes with no click. The capture folder gets `automatic.json` with the reason and the agent.
- A mark with no new message since the last capture, of a discarded session, or of an agent whose switch is off now, starts nothing. A refusal (no first fact index, the lock of another process, rules that changed, a file that changed after the proposal) ends the mark with its message, and the row of the session shows it. It does not loop: the next mark of the session tries again.
- The mark ends in `<state folder>/ready/done/` with its result. Nothing is deleted.
