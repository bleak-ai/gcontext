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

This session holds a key or a password, so gcontext did not capture it.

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

The session ended. The helper captures it soon.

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

gcontext saved this session but could not find it again. Try the capture again.

## setup-check-would-change-an-existing-file

Setup check would change an existing file: {{k}}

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

## capture-updated

updated in {{path}}: “{{sentence}}”

## capture-removed

removed from {{path}}: “{{sentence}}”

## capture-changes-header

Handbook changes since your last session:

## captures-address

Your project in gcontext: {{url}}

## captures-failed

Could not open the captures. Run gcontext doctor in this project.

## missing-project-tool

The project screen needs the check tool that comes with gcontext, and this install does not have it. Install gcontext again with npm install -g @bleak-ai/gcontext, then open the project again.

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

gcontext could not find the session record.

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

## worker-running

Helper: running (process {{pid}})

## worker-idle

Helper: not running now. It starts at the next session.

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

  setup [--basic]                            Set up a handbook, or use Basic without one.
  log [<name>]                               Show what captures changed.
  undo [<name>]                              Take a handbook change back.
  on [<name>]                                Resume capture and loading for Claude Code and Codex.
  off [<name>]                               Stop capture and loading for Claude Code and Codex.
  doctor                                     Check the setup on this machine.
  uninstall [--dry-run]                      Take gcontext off this computer.
  reset --project <root>                     Move the gcontext state of one project to a recoverable folder.
  restore <manifest>                         Put back the files that reset or uninstall moved.
  viewer [--port <n>]                        Open the viewer.
  show                                       Show what this Claude Code session read. /gcontext-show runs it.
  remember [<name>] --file <path> <line>     Add one line to the handbook.
  version                                    Show the installed version.

Server:
  serve [--port <n>]                         Serve handbooks and the viewer.
  connect <server> <name>                    Connect this project to a handbook on a server.

gcontext <command> --help shows one command.

## help-setup
Usage: gcontext setup --basic
       gcontext setup [yes|check|stop]

Basic checks this project's context in Claude Code without a handbook. Setup makes the first report without a model call and turns on checks after each session. Those checks use model calls. The first score comes after the next session ends. Type /gcontext in Claude Code to open the project.

For a handbook, run gcontext setup in the project and follow the steps. After yes, setup tests the signed-in agents with short model calls. Your agent then builds the handbook or connects an existing one.

## help-log
Usage: gcontext log [<name>]

Show the last 10 captures, or one capture by ID.

  --all            Show every capture.
  --capture <id>   Show one capture.
  --diff           With --capture, show the lines this session added and removed.

No model call.

## help-undo
Usage: gcontext undo [<name>] [--change <id>]

Take the newest handbook change back. The session stays captured.

  --change <id>   Take back one capture. Find its change ID in gcontext log.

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

Start the viewer on 127.0.0.1 and print its address. On a local desktop, the browser opens automatically unless GCONTEXT_NO_OPEN is set. Over SSH, the viewer stays in the terminal. Press Ctrl-C to stop it.

  --port <n>   Use this port. The default is 4320.

No model call.

## help-show
Usage: gcontext show

Open show-context for the Claude Code session that runs this command: what the agent read, turn by turn.
The command /gcontext-show in Claude Code runs it. show-context comes with gcontext.

No model call.

## show-open
The context of this session is open in your browser: {{url}}

## show-closed
No browser opened. Open the context of this session here: {{url}}

## show-no-session
gcontext found no Claude Code session here. Run /gcontext-show in a Claude Code session.

## show-missing
show-context is missing from this install of gcontext. Install gcontext again with npm install -g @bleak-ai/gcontext, then run /gcontext-show again.

## show-failed
show-context could not open this session: {{reason}}

## show-cannot-run
the show-context tool cannot run

## show-no-answer
it did not answer in 60 seconds

## show-no-output
it ended and printed nothing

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

## codex-missing

codex is not on the PATH: gcontext captures Codex sessions with it

## install-codex

Install Codex (npm install -g @openai/codex), then run codex login.

## codex-login

codex login

## codex-no-login

codex has no login: gcontext uses your Codex login

## sign-in-codex

Run codex login.

## sign-in-claude

Open Claude Code and sign in.

## retry-after-login

Then run gcontext on {{name}} to retry the saved session.

## retry-login-one

Queued {{n}} saved session for capture.

## retry-login-many

Queued {{n}} saved sessions for capture.

## codex-login-unknown

codex login could not be checked

## check-codex-login

Run codex login status, then sign in if needed.

## missing-data-folder

data folder {{root}} (missing: setup creates it)

## fix-settings

Edit {{path}}.

## fix-rules

Fix {{path}}.

## restore-book-folder

Restore the handbook folder or correct its path in settings.json.

## doctor-build-index

Build the fact index for {{name}} in the viewer. No model call.

## doctor-first-index

fact index: {{state}}. Build the fact index for {{name}} in the viewer before the first capture.

## keep-old-rules

Keep a copy of the old rules. Run gcontext setup in the project folder.

## no-handbooks

No handbook in {{root}}. A handbook is optional for Basic. If you want one, run gcontext setup in the project folder.

## session-not-found

No session {{wanted}} in the inbox of {{name}}. A session that starts before since of settings.json does not show. Open the viewer to find the session.

## session-ambiguous

{{wanted}} names {{count}} sessions. Use the session ID shown in the viewer.

## session-discarded

This session is discarded. Restore it in the viewer to capture it.

## review-in-viewer

Review this capture in the viewer.

## no-project-handbook

No handbook for this folder ({{path}}). Run gcontext setup in the project folder.

## missing-book

No handbook {{instance}} in {{folder}}. Run gcontext setup in the project folder.

## missing-book-settings

The handbook {{name}} has no settings.json ({{file}}). Run gcontext setup in the project folder.

## partial-first-index

The first build of the fact index of this handbook did not finish. Open the fact index for {{instance}} in the viewer and click Build. The build sends only the calls of the files that are missing. Then capture again.

## missing-first-index

This handbook has no fact index yet. Open the fact index for {{instance}} in the viewer and click Build. Then capture again.

## agent-absent

{{agent}} is absent.

## agent-signed-in

{{agent}} is signed in.

## agent-signed-out

{{agent}} is not signed in.

## agent-login-unknown

{{agent}} sign-in status is unknown.

## accept-changed-written

The handbook changed while you reviewed ({{files}}). Your proposal changes other files, so it was written as it was.

## accept-changed-remade

The handbook changed while you reviewed ({{files}}). Your proposal also changes {{same}}, so gcontext made the proposal again on the new files and wrote it.

## accept-changed-remade-marks

The handbook changed while you reviewed ({{files}}). Your proposal also changes {{same}}, so gcontext made the proposal again on the new files. Your marks were on the old proposal: review the new one.

## accept-changed-remade-failed

The handbook changed while you reviewed ({{files}}). gcontext made the proposal again on the new files, and it failed: {{error}} The handbook did not change.

## accept-changed-remade-nothing

The handbook changed while you reviewed ({{files}}). gcontext made the proposal again on the new files, and it changes nothing now. The handbook did not change.

## accept-index-later

The fact index did not update now ({{error}}). The next capture updates it.
