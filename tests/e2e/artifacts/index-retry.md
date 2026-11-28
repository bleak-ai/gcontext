# Index retry proof

Run: `npm run e2e -- --stub`.

- PASS: Failed preparation publishes no index update or proposal calls.
- PASS: Retry requires a click before model work.
- PASS: Explicit retry produces a proposal without advancing the queue.
- PASS: Retry preserves the exact saved session.
- PASS: Retry updates the fact index.
- PASS: Repeated retry returns its proposal without a model call.
