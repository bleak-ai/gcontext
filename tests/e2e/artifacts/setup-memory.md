# Setup memory proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-memory`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-6ZZCMU/TMPDIR/gcontext-proof-tGfzyH

- Passed. A fact written directly stays in its page and appears among the reasons
- Passed. The decision shows both versions and their locations
- Passed. Undo restores the report and keeps the private note
- Passed. The already observed note stays consumed after Undo

Result: passed.
Fixture workers stopped: 22620.
