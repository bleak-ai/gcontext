## a-capture-is-running-in

A capture is running in {{state}}

## a-resumed-session-has-messages-without-a-time-inspect-the

A resumed session has messages without a time. Inspect the original end record.

## all-registered-projects

All registered projects

## already-in

Already in {{dest}}: {{text}}

## already-in-memory

{{id}} already in {{file}}

## an-existing-file-uses-move-it-aside-before-setup

An existing file uses {{path}}. Move it aside before setup.

## cannot-read-version-from

Cannot read {{host}} version from {{file}}

## capture-did-not-finish

Capture did not finish.

## capture-evidence-contains-sensitive-material

Capture evidence contains sensitive material.

## capture-needs-attention

Capture needs attention

## check-the-login-job

Check the login job.

## check-the-session-record

Check the session record.

## choose-a-backup-on-the-same-volume

Choose a backup on the same volume: {{path}}

## choose-a-path-outside-the-project

Choose a path outside the project: {{file}}

## choose-the-receipt-from-this-chat

Choose the receipt from this chat.

## choose-the-saved-restore-manifest

Choose the saved restore manifest.

## earlier-messages-changed-inspect-the-session-record

Earlier messages changed. Inspect the session record.

## enable-session-events-in

Enable session events in {{path}}

## enable-session-events-in-install

Enable Codex session events in {{settings}}.

## end-received

End received

## file-changed

File changed: {{path}}

## file-has-another-link

File has another link: {{file}}

## incomplete-local-comparison-for

Incomplete local comparison for {{id}}

## inspect-existing-gcontext-ownership-before-reset

Inspect existing gcontext ownership before reset: {{path}}

## installed-file-changed

Installed file changed: {{path}}

## invalid-relative-path

Invalid relative path: {{key}}

## kept-by-the-handbook-rules

Kept by the handbook rules.

## kept-the-existing-claude-settings-local-json-entry-in-the

Kept the existing .claude/settings.local.json entry in {{exclude}}. The earlier install has no record of who added this Git setting.

## left-out

Left out

## left-out-recent

{{value}}{{left}}

## local-text-comparison-failed-check-uv-and-the-model-cache

Local text comparison failed. Check uv and the model cache.

## memory-review-changed-before-capture

Memory review changed before capture.

## missing-original-sentence-for

Missing original sentence for {{file}}

## more-than-one-old-handbook-names-this-project-inspect

More than one old handbook names this project. Inspect {{state}}

## move-the-link-aside-first

Move the link aside first: {{file}}

## needs-your-decision

Needs your decision: {{reportPath}} ({{id}})

## no-verified-sentence-in-the-proposed-change

No verified sentence in the proposed change.

## open-a-git-project-first

Open a Git project first.

## restore-manifest

{{plan}}
Restore manifest
{{manifest}}

## restore-stopped-at

Restore stopped at {{path}}

## restore-the-entry-in

Restore the {{event}} entry in {{path}}

## restore-the-registered-handbook-path-capture-settings-and-file-exclusions

Restore the registered handbook path, capture settings and file exclusions in {{join}} and its settings.json before capture.

## run-gcontext-setup

Run gcontext setup.

## session-package-is-unavailable

Session package is unavailable.

## setup-check-would-change-an-existing-file

Setup check would change an existing file: {{k}}

## setup-needs-macos

Setup needs macOS.

## the-note-differs-from

The note differs from {{file}}

## the-note-differs-from-the-earlier-guidance-stays-in-place

The note differs from {{file}}. The earlier guidance stays in place.

## unknown-registered-handbook

Unknown registered handbook.

## use-the-exact-spelling-of

Use the exact spelling of {{join}}

## verify-ownership-of-the-earlier-installation

Verify ownership of the earlier installation: {{state}}

## verify-the-project-memory-location-before-capture

Verify the project memory location before capture.

## waiting-for-the-session-record-for

Waiting for the session record for {{host}} {{session}}

## work-is-running-in-retry-reset-when-it-ends

Work is running in {{p}}. Retry reset when it ends.

## capture-footer

See each capture and why: {{command}}

## nothing-added

nothing added

## display-block

--- show this to the person, word for word ---
{{text}}
--- end ---

## capture-row

{{number}}. {{title}}: {{result}}{{link}}

## capture-quote

added to {{path}}: “{{sentence}}”

## captures-address

Your captures: {{url}}

## captures-failed

Could not open the captures. Run gcontext doctor in this project.

## copy-marked

Copy only the text between the marker lines into your reply, word for word. Omit the markers. Add nothing of your own.

## host-version-detail

{{host}} {{version}} (entry {{entry}}, target {{target}}, profile {{profile}})

## restored-one

Restored 1 path.

## restored-many

Restored {{count}} paths.

## session-record-is-still-incomplete

Session record is still incomplete.

## check-the-command-with-help

Check the command with --help.

## name-the-project-with-project

Name the project with --project.

## unknown-or-repeated-option-see-help

Unknown or repeated option. See --help.

## name-the-project-root

Name the project root: {{project}}

## setup-program-moved

The helper program at {{file}} moved. Send the setup sentence again in this repo.

## problem-no-record

gcontext could not find the saved chat of this session.

## problem-sign-in

{{agent}} is not signed in for the helper.

## problem-no-answer

{{agent}} did not answer.

## problem-secret

This session holds a key or a password, so gcontext did not capture it.

## problem-other

The capture stopped with an error.

## door-address

Page address: {{url}}

## door-unavailable

Page address: not available (ports {{first}} to {{last}} are taken)

## session-at

Session of {{time}}

## capture-failed

not captured. {{what}}

## log-tokens

Tokens: {{n}}

## capture-header

Added to your handbook since your last session:

## recent-more-one

1 more change

## recent-more-many

{{n}} more changes

## recent-left

{{n}} left out

## help-main
Usage: gcontext <command> [options]

  setup                                      Set up gcontext in this project.
  log [<name>]                               Show what captures changed.
  undo [<name>]                              Take a handbook change back.
  on [<name>]                                Resume capture and loading for Claude Code and Codex.
  off [<name>]                               Stop capture and loading for Claude Code and Codex.
  doctor                                     Check the setup on this machine.
  uninstall [--dry-run]                      Take gcontext off this Mac.
  viewer [--port <n>]                        Open the viewer.
  remember [<name>] --file <path> <line>     Add one line to the handbook.
  version                                    Show the installed version.

Server:
  serve [--port <n>]                         Serve handbooks and the viewer.
  connect <server> <name>                    Connect this project to a handbook on a server.

gcontext <command> --help shows one command.

## help-setup
Usage: gcontext setup [yes|check|stop]

Set up or continue gcontext in this project. The command prints the next action.

No model call until setup tests the signed-in agents after yes.

## help-log
Usage: gcontext log [<name>]

Show the last 10 captures, or one capture by ID.

  --all            Show every capture.
  --capture <id>   Show one capture.

No model call.

## help-undo
Usage: gcontext undo [<name>]

Take the newest handbook change back. The session stays captured.

  --change <id>   Take one named change back.

No model call.

## help-on
Usage: gcontext on [<name>] [--status-line]

Resume session capture and handbook loading for this project in Claude Code and Codex.
Sessions from the time gcontext was off are not captured.

  --status-line   Install the status line for an older local Claude Code handbook.

No model call.

## help-off
Usage: gcontext off [<name>]

Stop session capture and handbook loading for this project in Claude Code and Codex.
The handbook and saved state stay in place.

No model call.

## help-doctor
Usage: gcontext doctor

Check the helper, data folder, handbook, local text comparison, and the installed and signed-in state of Claude Code and Codex.
The checks do not make a model call.

## help-uninstall
Usage: gcontext uninstall [--dry-run]

Move gcontext's helper, user rules, hooks, and local state to a recoverable folder.
Registered project handbooks stay unless you reset them with --with-handbook first.

  --dry-run   Show what would move.

No model call.

## help-viewer
Usage: gcontext viewer [--port <n>]

Start the viewer on 127.0.0.1 and open it in the browser. Ctrl-C stops it.

  --port <n>   Use this port. The default is 4320.

No model call.

## help-remember
Usage: gcontext remember [<name>] --file <path> <line>

Add one line to a Markdown file in the handbook. gcontext undo takes it back.

  --file <path>   The path inside the handbook.

No model call.

## help-version
Usage: gcontext version

Show the installed gcontext version.

No model call.

## help-reset
Usage: gcontext reset --project <root> [options]

Move the selected project's gcontext state to a recoverable folder.

  --project <root>       The project root.
  --with-handbook        Also move the handbook made by setup.
  --machine-if-unused    Also remove the helper and user rules when no other project uses them.
  --dry-run              Show what would move.

No model call.

## help-restore
Usage: gcontext restore <manifest>

Restore the files named by a restore.json manifest that reset or uninstall printed.

No model call.

## help-serve
Usage: gcontext serve [--port <n>]

Run the viewer and agent routes on 127.0.0.1.

  --port <n>   Use this port. The default is 4320.

No model call unless a capture asks for one.

## project-switch
Capture and handbook loading are {{state}} for Claude Code and Codex in {{project}}.
