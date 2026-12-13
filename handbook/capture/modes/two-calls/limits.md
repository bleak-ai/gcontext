# Known limits of two-calls

- A large group can lose a detail of a piece that has two parts ("old and new"). Read the proposal.
- It does not always find an old line that new information makes false.

Proofs: `e2e:repair` (the repair of the answers), `e2e:automatic` (fixed answers), `npm run e2e -- --stub` (the whole quickstart). `npm run e2e` is known to fail, because its recorded answers are old: see [development/checks/](../../../development/checks/index.md).
