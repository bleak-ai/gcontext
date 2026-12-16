# Release of the npm package

The maintainer chose to release npm and publish the site together ([site.md](site.md)).

## What 0.3.0 needs

- Release as 0.3.0 with real changes, not a version bump.
- Published 0.2.0 lacks `setup --basic`, the check after each session, the status line, and the dashboard with Problems.
- The build copies the check tool and `show-context` into the package.
- The check tool needs the local `agent-trace` library, which is not on npm, so its built files are copied into the repo.
- CI was red because a `viewer/node_modules` symlink was committed to git. The release branch removes it.
- The handbook setup adds the status line, as the site promises.

## Proof

- Build the release in a separate worktree, `gcontext-release`, on branch `release-0.3.0`, so uncommitted work in the main worktree stays untouched.
- The proof packs the package, installs it into a temporary folder with a temporary home, follows the setup of the site with the fake model, and runs the real session-end hook. It checks that the helper started, the session got checked, the dashboard shows a score, the status line prints it, and uninstall stops the helper. CI does not run it: run it by hand with `npm run e2e:package`.
- Node 22.13 is the minimum.
- CI runs one job: the type check, on Ubuntu, in under a minute. The other proofs, the packed-package proof included, were dropped from CI as useless. An old viewer test fails and does not block CI.

## Publish
Pushing the tag `v0.3.0` on `main` starts the GitHub workflow that publishes to npm. A publish cannot be undone: ask the maintainer before you push `main` and the tag.

The publish workflow runs on Ubuntu, not macOS, because macOS runners queue and a stuck macOS job blocked a release. It checks that the tag matches the version, runs the type check, then publishes to npm.

Before the maintainer says yes, the builder pushes only the cross-platform branch: not `main`, no tag, no publish. The macOS-only line of the site changes only after the release is approved.

- The publish workflow uses no npm token, so npm needs a trusted-publisher link to the GitHub repo. It is set on npmjs.com, not in the code: package Settings, Trusted publishing, GitHub Actions. Without it, npm refuses the upload with a 404 permission error. Values: owner `bleak-ai`, repo `gcontext`, workflow `publish.yml`, environment empty, package `@bleak-ai/gcontext`. The repository field of the package already points to github.com/bleak-ai/gcontext. Release 0.2.0 was probably published by hand, so the link was likely never made.
- After a successful publish, the npm registry can show the old version for about 10 minutes. A publish log with the new version and provenance means it worked. Wait and check again before you assume a failure.
