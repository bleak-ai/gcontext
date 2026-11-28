# Product read status setup proof

Repeat: `node --import tsx tests/e2e/read-status-setup.ts`.

The CLI runs through a temporary command link from the project folder. Native hooks run with gcontext and Node on PATH and with GCONTEXT_DATA_DIR.
Doctor uses local version and login fixtures. No live model call or browser check ran.

- PASS: Setup with --no-load installs no hooks and writes no CLAUDE.md.
- PASS: Inspection reports an optional display as off without writing.
- PASS: Enable installs the hooks and leaves the status line of the project.
- PASS: Public preview explains the change without writing.
- PASS: Public enable selects observed reads from outside the checkout.
- PASS: Installation preserves unrelated hooks and permissions.
- PASS: Installed hooks work with gcontext on PATH, and hold no path.
- PASS: The installed status command shows a successful native Read.
- PASS: The installed display moves prior reads to Earlier.
- PASS: The setup check and doctor both report the installed display.
- PASS: Enabling again keeps one hook per event, one guard, and the original status command.
- PASS: A missing Read hook fails the check and re-enable repairs it.
- PASS: A moved installation is detected and re-enable replaces its old commands.
- PASS: Disabled project hooks fail inspection and enable makes no change.
- PASS: A second handbook adds its own hooks and guard and does not replace the status line of the first.
- PASS: The second handbook switches off alone.
- PASS: Display setup and use leave handbook text and rules unchanged, and write no CLAUDE.md.
- PASS: Disable restores the previous status command and keeps read history.
- PASS: A changed status command is detected and preserved on disable.
- PASS: Package handbooks get no Claude Code setup.
- PASS: Public help describes the display without requiring a trial mode.

## Installed display

```text
previous
demo
  This turn
    connections/sentry.md
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-read-status-'$-SGlYYf

The run keeps commands.json, the project settings, handbook, read records, and setup backups.
