# Setup capture proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-capture`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-SyoF5B

- Passed. A daily decision that resembles the setup check stays in daily history
- Passed. Both signed-in runner formats produced a traceable change
- Passed. Restart after apply recovers the same evidence without a second change
- Passed. Named off stops capture and loading for Claude Code and Codex
- Passed. Named on resumes both agents
- Passed. Targeted Undo preserves the later disjoint file
- Passed. A later edit survives refused Undo

Result: passed.
Fixture workers stopped: 90386, 90391.
