# Setup view-idle proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view-idle`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-htgru9/TMPDIR/gcontext-proof-JZdgB4

- Passed. The first Basic shortcut opens this project before any handbook exists
- Passed. An idle viewer exits with its event stream open
- Passed. Moving the data folder stops a foreground viewer within 20 seconds
- Passed. A foreground viewer exits after its starter dies and it becomes idle
- Passed. All starter and viewer PIDs stopped: 31282, 31281, 31432, 31431, 31453, 31454, 31466, 31467, 31471

Result: passed.
Fixture workers stopped: 31367, 31371.
