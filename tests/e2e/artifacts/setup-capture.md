# Setup capture proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-capture`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-puPpYh/TMPDIR/gcontext-proof-BgBANJ

- Passed. A daily decision that resembles the setup check stays in daily history
- Passed. Both signed-in runner formats produced a traceable change
- Passed. Restart after apply recovers the same evidence without a second change
- Passed. A paused project makes no start receipt
- Passed. Targeted Undo preserves the later disjoint file
- Passed. A later edit survives refused Undo

Result: passed.
Fixture workers stopped: 22621.
