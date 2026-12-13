# Contributing

Install the project dependencies:

```text
npm ci
```

Run the type check before you finish:

```text
npm run check
```

Run the E2E proof for every part you change. [The proof guide](handbook/development/checks/proofs/index.md) maps each part to its command. Do not add unit tests. Write documentation in plain English.

## Release

1. Set the new version in `package.json` and add it to `CHANGELOG.md`.
2. Commit, then push a tag with the same version: `git tag v0.3.0 && git push origin main v0.3.0`.
3. The Publish workflow publishes it to npm. npm trusts this workflow, so no token or login is needed.
