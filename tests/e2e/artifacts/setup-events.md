# Setup events proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-events`.

Temporary home, fake agent executables, the real helper started on demand, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-oY0qvP

- Passed. Two open chats and compacting a turn create zero jobs
- Passed. A partial final line is retriable and two ends enqueue one job
- Passed. The log explains why the finished session is waiting and when it can retry
- Passed. The paused project keeps its earlier capture waiting
- Passed. A restarted helper reads the exact header ID and only user text
- Passed. The saved change replaces the waiting entry after recovery
- Passed. A resumed session produces just one new ended range
- Passed. The second open chat still has no capture
- Passed. A late transcript with no message times stays out of capture across a pause
- Passed. Handbook changes identifies the stopped session and gives both recovery commands
- Passed. The stopped login entry explains how to sign in and retry the saved session
- Passed. A signed-out agent stays stopped
- Passed. Recovery clears the stopped session from Handbook changes
- Passed. After sign-in the printed command recovers the original session and its source

Result: passed.
