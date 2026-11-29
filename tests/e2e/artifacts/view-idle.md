# Setup view-idle proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:view-idle`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-Zuvo78

- Passed. An idle viewer exits with its event stream open
- Passed. Moving the data folder stops a foreground viewer within 20 seconds
- Passed. A foreground viewer exits after its starter dies and it becomes idle
- Passed. All starter and viewer PIDs stopped: 87753, 87751, 87852, 87857, 87924, 87927, 87928

Result: passed.
Fixture workers stopped: 87626, 87630.
