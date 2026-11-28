# Setup view-idle proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view-idle`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-BLvEFR/TMPDIR/gcontext-proof-TRKTQs

- Passed. An idle viewer exits with its event stream open
- Passed. Moving the data folder stops a foreground viewer within 20 seconds
- Passed. A foreground viewer exits after its starter dies and it becomes idle
- Passed. All starter and viewer PIDs stopped: 67714, 67712, 67892, 67905, 67963, 67964, 67968

Result: passed.
Fixture workers stopped: 67560.
