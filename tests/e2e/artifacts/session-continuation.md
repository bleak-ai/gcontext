# Session continuation proof

Run: `npm run e2e:sessions`.

Fixed answers. No browser. No live model calls.

- PASS: A two hour pause keeps one row with two messages.
- PASS: Old accepted capture excludes its messages and supplies context.
- PASS: An old queued path still selects the conversation.
- PASS: Source edits work on the new message range.
- PASS: Capture creates a proposal through HTTP.
- PASS: An open proposal blocks the next range.
- PASS: The proposal can be rejected.
- PASS: Rejection keeps old messages processed and leaves only the new reply.
- PASS: An answer with only an old quote fails.
- PASS: A failed extraction marks its proposal as failed, with the error.
- PASS: A capture saved before the fix, with waiting and a failed trace.json, reads as failed.
- PASS: A failed extraction keeps the new messages available.
- PASS: Retry creates a proposal for the new messages.
- PASS: The retry source keeps its exact range and context.
- PASS: Accept succeeds.
- PASS: A compaction summary creates no work and does not reset readiness.
- PASS: New activity makes the same row new again, and no time makes it open (no 30-minute rule).
- PASS: An active capture still needs approval.
- PASS: An active capture refuses an old preview.
- PASS: Refused active captures make no model calls.
- PASS: The active source edit saves.
- PASS: One capture request creates a proposal for an active session.
- PASS: Active capture uses the saved edit for the current range.
- PASS: Active capture keeps the transcript intact and needs no close mark.
- PASS: A second active capture cannot bypass proposal review.
- PASS: The active proposal can be accepted.
- PASS: A capture folder with no trace.json yet does not break the preview.
- PASS: Processed active messages cannot be captured twice.
- PASS: Close refuses a conversation: it is never open, so it needs no close.
- PASS: Later activity stays pending without repeating captured messages.
- PASS: A changed captured message blocks capture.
- PASS: Restoring the message restores the row.
- PASS: The old capture file is unchanged.
- PASS: Old discard choices do not hide later messages.
- PASS: A fully discarded old conversation stays in Discarded.
- PASS: Restore removes old cut discard marks.
- PASS: A fully deleted old conversation stays hidden.
- PASS: An old queued cut reserves the full conversation row.

Run files: tests/e2e/runs/continuation-1795873368971
