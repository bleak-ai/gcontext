# Load lifecycle proof

Run: `node --import tsx tests/e2e/load-lifecycle.ts`.

Native CLI and hook processes. No model calls. No browser checks.

- PASS: Preview writes no settings.
- PASS: Tree enables through the CLI.
- PASS: Enable preserves hooks, permissions, and the existing status line.
- PASS: Installed shell command works with spaces, quotes, and dollar signs in paths.
- PASS: Installed shell command holds no path of Node or of this checkout.
- PASS: The command of an earlier installation works with spaces, quotes, and dollar signs in paths.
- PASS: --check passes for an earlier installation.
- PASS: Enabling over an earlier installation replaces each of its commands.
- PASS: Show finds a session with an encoded ID.
- PASS: Enabling twice keeps one owned hook.
- PASS: Switch to status installs the status command.
- PASS: Switch to focus keeps a status report and preserves the old command.
- PASS: Switch to tree restores the old status line.
- PASS: Mode switch keeps one owned hook.
- PASS: Disable keeps later user edits.
- PASS: Disable removes only owned hooks.
- PASS: Stale hook commands do nothing after disable.
- PASS: Parallel reads keep both records.
- PASS: An outside file cannot enter the record.
- PASS: A link outside the handbook cannot enter the record.
- PASS: A different project gets no context.
- PASS: Failed native reads add no evidence.
- PASS: Unknown read result formats add no evidence.
- PASS: Resume marks old reads earlier and supplies the index again.
- PASS: Bad hook input reports a failure without blocking.
- PASS: Malformed settings are not overwritten.
- PASS: A reader without load support gives a clear error.
- PASS: No handbook file changed.

Temporary run: /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-'$-GiSaUV
