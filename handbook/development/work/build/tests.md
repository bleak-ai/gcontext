# Tests

- The proof of a change is an E2E proof and the type check. No unit test. Before the code of a proof, write all the ways the part can fail, in the head of the proof file. Keep its output as an artifact ([checks](../../checks/index.md)).
- Before a build changes the setup code, check that the setups running on the same checkout have finished. Their later steps may behave differently otherwise.
- Use the smallest real input. Say the model calls and the time before a run that makes calls.
- No repeat runs for stability.
- Mock data by hand before a live call. Read saved traces before a new run.
- One process at a time for local embedding, with 2 threads (`GCONTEXT_EMBED_THREADS=2`). Several at once can overheat the machine.
- Nothing runs alone in a project where a person works, without a switch that stops it.
