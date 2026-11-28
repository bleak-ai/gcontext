# The lock, and what a failed capture leaves

- A capture folder holds everything: the source, the pieces, the calls, `units.json`, `select.json` and `shortlist/` in Jev modes, `addition/` with the copy, the diff, and the operations, `measures.md`, and `timings.json`. Nothing is deleted.
- The capture can stop on your request until the proposal starts. After that it runs to its end.
- A failure of the reading or of the extraction leaves the session new. A failed proposal leaves it new too: the next capture tries again. A failed index update has its own retry ([handbook/fact-index/](../../handbook/fact-index/index.md)).
- A stop with no change (for example "nothing scored over the threshold") counts as a result: the messages are captured, and the row says no change.
