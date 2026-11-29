# The list of the sessions

In a registered local project, Sessions lists chats that changed since setup, newest message first. The maintainer chose on 2026-11-28 that each session shows from its start and is never hidden ("that it isn't never hidden better also"), so the person can follow a session even if its chat is missing when it ends. A row starts as **Open**. At session end it shows **Capturing**, then the file that changed, **Nothing added**, or **Not captured** after eight failed tries. Undo changes the row to **Undone**. A session normally stays open until its end signal arrives. For the Claude Code session that ran setup, the helper can also see that its process has stopped and capture the messages from after setup.

Opening the list finds chats in the project's saved records. A Claude Code chat belongs to the project if its first recorded working folder is inside the project and its session ID matches. Visiting another folder later keeps the same row. If the chat file is incomplete, the row appears first and the text follows when it can be read.

A local row takes its title from the first real message from the person. If there is no such message, the row shows the first command. If neither gives it a title, it shows the session date and time. Background runs started by `codex exec` and Codex subagents have no row.

An end signal can arrive before the list opens or before gcontext sees a start signal. The end creates the missing record and starts capture. If capture was switched off and on, it uses the later cutoff for an older start record. If an ended chat file changes more than 10 seconds after its end, the list creates an **Open** row for the new period and keeps the earlier result.

Capture skips the agent call when every message from the person is a listed command on its own, such as `/gcontext` or `$gcontext`. A work command such as `/code-review`, or a command followed by words, goes through capture. [Commands that skip the call](../../../../src/local/skipped-commands.md)

While a page listens, gcontext checks for changes every 15 seconds. It saves each open chat at most once in 30 seconds. Together those waits mean a new message can take up to 45 seconds to appear. Reading a large chat leaves the session lock free so start and end signals can get through.

The sidebar groups sessions by day. A local row shows the day and time of its last message. Other handbooks show the session's start time. **To do** shows sessions that wait for action. In a local project, only **Not captured** counts, both here and on the home page. **All** shows the rest too. A glyph shows the state. "auto" marks a session that gcontext captured by itself. "Request" marks a request of Change. The sidebar can be resized or collapsed. **Capture history** lists each capture and its title.
