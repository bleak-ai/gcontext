# Tokens and cost of a capture

- Claude tokens matter most, because Jev is much cheaper. Cut Claude tokens first. Report Claude and Jev tokens apart, with calls, time, and correctness. Never a price.
- In `two-calls` mode, a capture with one group uses 2 model calls on its first attempt. One reads the session and one drafts the changes. Additional groups or retries can take more calls. Time goes with the length of the answer, so shorter answers are the first saving.
- A session with nothing to keep: with `shortlist`, no call for an automated run or when nothing scores over the line, and a few Jev calls when Jev drops everything. With `two-calls` it pays the full extraction.
- The index costs nothing by code ([handbook/fact-index/](../../handbook/fact-index/index.md)).
- Each capture folder has `measures.md`: the mode, Claude tokens and calls, Jev tokens and calls, the index check, and the time, one line each. A failed proposal also writes it.

Private benches measure this.
