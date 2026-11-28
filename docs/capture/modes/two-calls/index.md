# The two-calls mode

The default mode. Claude reads the full session once, and then Claude writes the change of each group of pieces. It needs only the Claude login. Every handbook with no `capture` value uses it, and it is the fallback of the Jev modes.

In this folder:

- [extraction.md](extraction.md): step 1: Claude takes pieces and discards from the session, and the quote check
- [groups.md](groups.md): steps 2 and 3: how pieces find lines, become groups, and get a view
- [proposal-call.md](proposal-call.md): step 4: Claude writes the operations
- [filter.md](filter.md): the mode `filter`: Jev cuts the session first
- [limits.md](limits.md): what it does not do well, and its proofs
