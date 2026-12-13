# Proofs that fail now

These proofs fail on main, not because of your change. Do not repair these by chance. Say that they failed before.

| Proof | State |
| --- | --- |
| `npm run e2e` (replay of recorded answers) | Fails at the capture step: the recorded answers are from before the change of the rules format. `-- --stub` runs the same flow with fixed answers and passes (not checked). `-- --record` makes new recorded answers with real model calls: only with a yes |
| `e2e:speed` | 2 of its checks fail, on the close mark of a session ("charlie starts open", "A close mark shows at once"), since before the speed work |
