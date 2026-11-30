# Proofs with no script, and what is not a proof

Two proofs have no script of their own in package.json: `node --import tsx tests/e2e/rules-format.ts`, and `node --import tsx tests/e2e/viewer-inspection.ts`. The second one needs a finished `npm run e2e -- --stub` and `npm run build -w viewer`. `tests/e2e/index-performance.ts` and `tests/e2e/index-workload.ts` measure the local cost of the fact index (no live call) and have no script either.

`node --import tsx tests/e2e/viewer-look.ts` is not a proof: it starts a viewer with sample data on port 4320, so that a person can look. Use it only when a person wants to look.
