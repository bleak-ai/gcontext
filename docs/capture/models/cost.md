# Tokens and cost of a capture

- Claude tokens matter most, because Jev is much cheaper. Cut Claude tokens first. Report Claude and Jev tokens apart, with calls, time, and correctness. Never a price.
- `two-calls` on a normal session: about 3 model calls or more, plus the fact index check. Time goes with the length of the answer, so shorter answers are the first saving.
- A session with nothing to keep: with `shortlist`, no call for an automated run or when nothing scores over the line, and a few Jev calls when Jev drops everything. With `two-calls` it pays the full extraction.
- The index costs nothing by code ([handbook/fact-index/](../../handbook/fact-index/index.md)).
- Each capture folder has `measures.md`: the mode, Claude tokens and calls, Jev tokens and calls, the index check, and the time, one line each. A failed proposal also writes it.

Private benches measure this.
