# Setup events proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-events`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-G6jE0J/TMPDIR/gcontext-proof-uFUQgG

- Passed. Two open chats and compacting a turn create zero jobs
- Passed. A partial final line is retriable and two ends enqueue one job
- Passed. A restarted helper reads the exact header ID and only user text
- Passed. A resumed session produces just one new ended range
- Passed. The second open chat still has no capture

Result: passed.
Fixture workers stopped: 24837, 25145, 25232, 25749, 25922.
