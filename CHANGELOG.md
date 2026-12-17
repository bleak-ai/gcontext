# Changelog

## 0.5.0

- A new, plain look for the project page: one light theme and a sidebar with Home, Review, Problems, Relearning, Tests, Files, Versions, Rules and Agents.
- Home shows the score, what needs you, the check of your sessions, the problems that cost the most, and what happened lately.
- Problems is one table with a search box. Files opens on the map of the handbook, and a switch shows each file with its problems and its history.
- Many small fixes for phones, touch screens and the keyboard.
- Two versions saved in the same minute (the files before and after a fix) no longer get the same name: the later one ends in (2).
- The README says in a few lines what gcontext does.

## 0.4.0

- The helper starts on demand: a session, the setup test, `gcontext on`, or `/gcontext` starts it, and it stops when it has nothing to do. No launchd job any more. The first session after the upgrade takes the job of 0.3.0 off and keeps its plist in `~/.gcontext/.local/originals/`.
- Runs on Linux and Windows too. On Windows the hooks and the status line are written as `node "C:/.../gcontext.js" ...`, which Git Bash and PowerShell both run. On Windows only the check is tested so far.

## 0.3.0

- New: the dashboard. `/gcontext` opens the project with its score, Problems, fixes, Intents, Tests, Versions and Map.
- New: the check after each session. It finds where your notes failed the agent: a line out of date, a doc it never found, a rule it ignored, or something you had to explain. It is on for new projects, with a switch in Problems.
- New: the status line of Claude Code shows the score, the problems to fix, and a link to the dashboard. Basic setup and handbook setup both add it.
- New: `gcontext setup --basic` sets up the check with no handbook.
- The package now carries the check tool and the session page. No second install.
- New commands: show, reset, restore. A new handbook can start from a preset.
- Needs Node 22.13 or later.

## 0.2.0, 2026-11-29

- Setup shows every instruction it follows, and the Start message lists each file it writes on your Mac.
- The help shows only the commands you use: setup, log, undo, on, off, doctor, uninstall, viewer, remember.
- `gcontext off` and `gcontext on` apply to Claude Code and Codex.
- `gcontext doctor` checks Codex too.
- `gcontext` with no command shows the help. `gcontext viewer` opens the browser.
- New pages: How it works, Every day (with git), Cost and privacy, Words.
- Removed the old review commands (inbox, accept, reject, preanalyse, init, list, retry, remove, guide, relocate).

## 0.1.0, 2026-11-28

First public version.

- Set up gcontext from one sentence in Claude Code or Codex.
- Capture what matters after each finished session.
- Take back the latest capture with Undo.
- Read sessions and handbook changes in the viewer.
