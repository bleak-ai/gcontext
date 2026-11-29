# Proofs of the viewer

Run the proof of each part that you changed. No proof makes a model call.

| You change | Run |
| --- | --- |
| The speed of the viewer, the row cache | `e2e:speed` |
| The local Sessions list, state words and live updates | `e2e:sessions`. [The proof output](../../../../tests/e2e/artifacts/sessions.md) lists the rows at each stage. |
| The displays of the Handbook page | `e2e:displays` |
| Folder visuals | `e2e:visuals` |
| The steps of a session in the viewer | `viewer-inspection.ts` ([run it with node](other.md)) |
