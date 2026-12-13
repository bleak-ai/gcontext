# One row for each conversation in Sessions

- Each Claude Code conversation is one row. A pause does not make another row, and a conversation that lasts two days is still one. Each capture is one part of it.
- **No time decides when a conversation is ready.** You can capture the new messages at any time. The maintainer: "I preer that I can work in a session for X time, then decide to capture, then maybe continue the conversation". A 30 minute rule was tried and "doesn't really work": it made one session appear six times.
- The next capture takes the messages that no earlier capture took. Up to 24,000 characters of earlier messages can supply context. Each extracted piece must cite a new message.
- Conversations with no activity after `since` of `settings.json` do not show. Messages before `since` supply context only.
- Old captures stay in History. If a captured message changed or went, the reader stops and says why.
- A Discard skips the new entries of that moment. Later entries make the row new again.

The row says how many entries are new. The state of a session is open, new, captured, or discarded. Records from before 2026-11-04 use an old cut reader that cut at a quiet gap of 30 minutes. Their sessions keep **Close session**.

Accept or reject the open proposal before the next capture. Rejected messages stay processed. A failed extraction or a failed proposal leaves its messages new. A failed index update has its own retry: [handbook/fact-index/](../../handbook/fact-index/index.md).
