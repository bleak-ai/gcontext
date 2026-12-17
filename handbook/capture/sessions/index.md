# Sessions

A session is one period of work that an agent does with AI. A reader turns the record of a session into numbered parts. A capture takes the parts that no earlier capture took.

In this folder:

- [rows.md](rows.md): what one row is, continuation, and which messages are new
- [automatic.md](automatic.md): the switch of automatic capture, the ready mark, and its rules
- [queue.md](queue.md): what waits for a capture, and the lock
- [helper.md](helper.md): the local helper that captures finished sessions, when it starts and stops, and why no system service
- [readers.md](readers.md): how a record becomes parts, and what a reader leaves out
- [preanalyse.md](preanalyse.md): the optional call that says what happened

## Commands

`gcontext inbox <name>` lists the sessions with their state. `gcontext capture <name> <session>` captures one into a proposal. `gcontext relocate <name>` moves the Preanalyses, discard marks, and source edits when the folder of the sessions moved (`--dry` shows it).
