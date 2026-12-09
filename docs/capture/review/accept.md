# Accept and Reject a proposal

- **Accept** writes the copy into the real handbook, without the parts marked Bad, and updates the fact index. It checks that the rules and the settings are as they were at the proposal. If one changed, Accept stops. Make a new capture.
- **The handbook changed during the review** (another Accept, a person, git): Accept does not stop. If no file of the proposal changed, it writes the proposal onto the current handbook with no model call, keeps the other change, and the fact index update reads the other changed files. If a file of the proposal changed too, gcontext makes the proposal again on the current handbook, with the same pieces and mode, and accepts it: this makes the model calls of a proposal. A remade proposal that fails or changes nothing is not written. A proposal with Bad marks is remade and waits for a new review, because the marks were on the old one. The old proposal stays in `addition-before-remake-<time>/` of the capture folder. The page and the command say what happened in one line. The owner: "This should be done automatically by the AI, ignoring or resolving the conflicts with the things that have been changed." Undo takes back only what this Accept wrote.
- **Reject** changes nothing. It can hold a reason. The messages stay processed.

Accept is not all or nothing. The maintainer: "we want to be able to trimm the proposals". An Accept that leaves parts out prints them.

## Automatic Accept

With **Automatic capture** on for an agent, the server captures and accepts by itself ([sessions/automatic.md](../sessions/automatic.md)). A person who wants to look sees each change on its part of the conversation. There is no undo: "the undo is not necessary then, no problems, we can survive without an undo". The safety is the quality of the capture and the rules. A Bad mark on an automatic change does not undo it.

The public local version decides the other way: Accept is automatic by default, and `gcontext undo` takes back the last capture. It is decided and not built: see [the table of modes](../modes/table.md).
