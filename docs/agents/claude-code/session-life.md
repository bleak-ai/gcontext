# The life of a Claude Code session

1. **Start.** The start text comes, or one line that the handbook is not loaded.
2. **During the work.** The agent reads the handbook through the door.
3. **After each answer.** The whole session file goes to `/records/<name>/<agent>`. A missed send is not a loss: the next send holds the whole file. The server keeps whole lines only.
4. **At the end.** `SessionEnd` sends the file one last time with the ready mark `ended` (also after `/clear`). A lost end mark waits in `<TMPDIR>/gcontext-ready/` on the machine, and the next send of the same agent sends it.
5. **In the viewer.** One conversation is one row for as long as it lasts: no time cuts it. Each capture is one part of the row. Reload the page to see new messages.
6. **The capture.** By hand, or by itself with the switch: [capture/sessions/](../../capture/sessions/index.md).

A session that ended while the server was not reachable, and that nobody opens again, needs a send by hand:

```text
curl --form-string 'input={"session_id":"<session>"}' \
  -F record=@$HOME/.claude/projects/<project key>/<session>.jsonl "<server>/records/<name>/<agent>"
```

The record holds everything that Claude Code wrote, also tool output, file contents, and secrets. The reader drops the secret files before any model call.
