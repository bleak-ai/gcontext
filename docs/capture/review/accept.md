# Accept and Reject a proposal

- **Accept** writes the copy into the real handbook, without the parts marked Bad, and updates the fact index. It checks that each included file, the rules, and the settings are as they were at the proposal. If one changed, Accept stops and keeps the edit. Make a new capture.
- **Reject** changes nothing. It can hold a reason. The messages stay processed.
- `gcontext accept <name> <proposal>` and `gcontext reject <name> <proposal> --reason <text>` do the same.

Accept is not all or nothing. The maintainer: "we want to be able to trimm the proposals". An Accept that leaves parts out prints them.

## Automatic Accept

With **Automatic capture** on for an agent, the server captures and accepts by itself ([sessions/automatic.md](../sessions/automatic.md)). A person who wants to look sees each change on its part of the conversation. There is no undo: "the undo is not necessary then, no problems, we can survive without an undo". The safety is the quality of the capture and the rules. A Bad mark on an automatic change does not undo it.

The public local version decides the other way: Accept is automatic by default, and `gcontext undo` takes back the last capture. It is decided and not built: see [the table of modes](../modes/table.md).
