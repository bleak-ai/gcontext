# The public local version: proof

The stub runner answers each call with a fixed text. This proves the flow, not the quality of a capture. No model call ran.

Run: `npm run e2e:public`. 176 of 182 checks pass.

- ok 1. SessionEnd and PreCompact end in less than 1 second, also while the worker and the handbook are locked
  - 4 hooks, each under 1000 ms. Then the 4 marks gave one capture; the other 3 had no new message.
- ok 2. The background process lives on after the hook and its process group are gone
  - The hook command of .claude/settings.local.json ran through /bin/sh in its own process group. The group got SIGKILL when the hook ended. The capture ran after that.
- ok 3. The handbook file holds the line of the capture, with no Accept
  - index.md holds "- The tide cache keeps the data for 6 hours.". No accept command ran.
- ok 4. Two SessionEnd hooks at the same time give two captures, one after the other, and no mark is lost
  - Both sessions are accepted. The second capture started after the first mark ended.
- ok 5. A mark that comes when the background process is about to end does not wait
  - 14 hooks, 0.1 to 0.3 s apart, while the background process ended and started again: 14 settled marks, none waits.
- ok 6. The lock of the handbook is held: the mark stays with no try, and the next hook captures it
  - The mark waited with tries 0. The next SessionEnd, of another session, captured both.
- ok 7. A failed capture does not run again at once, runs again at the next start, at most 3 times, and runs again with success when it can
  - Try 1 at the end of the session, tries 2 and 3 at the next two starts, none after that. New messages gave a new capture. A killed capture ran again at the next start, as try 2.
- ok 8. A failed capture, and a refused Accept, change no file, do not take the session, and give the reason in gcontext log
  - The refused Accept changed nothing, left no record, and gave its reason in the log. The session stayed new, and the next start captured it.
- ok 9. A handbook file that a person edits during a capture keeps the edit
  - The file kept the edit, the capture failed with the reason in the log, and the retry at the next start wrote next to the edit.
- ok 10. A missed session is captured at the next start
  - The session with no SessionEnd was captured at the start of another session.
- ok 11. A start does not capture its own session, a session open in another terminal, or a session that failed 3 times
  - The current session and the session with a change 1 minute ago stayed new. Ten minutes later the second one was captured. Check 7 shows that a session that failed 3 times does not run at a start.
- ok 12. An automated session makes no model call in the two-calls mode
  - Every line sdk-cli: no model call in two-calls, filter, and steps. The log says no change: automated run. The start line does not name it.
- ok 13. What the capture starts has the guard variable and no session variable, and a hook with it does nothing
  - Each process of a capture has GCONTEXT_BACKGROUND=1 and no CLAUDECODE and no CLAUDE_CODE_ENTRYPOINT. CLAUDE_CONFIG_DIR and the provider setting stay. A hook with GCONTEXT_BACKGROUND printed nothing and wrote nothing.
- ok 14. The start line names each change one time, says that a capture runs, says that one failed, and is not there when nothing happened
  - Two starts at the same time named the change one time. A headless start (claude -p) took no line.
- ok 15. The start text stays as it was next to the start line
  - The start text before the root guide is the same with and without a line. In the mode tree, the line comes after the message of the mode.
- ok 16. gcontext undo gives the same bytes back, removes a file that the capture made, and puts the fact index back, so the next capture runs
  - 3 files back to the same bytes, the new file and its empty folders gone, the facts and the guides of the index as before. The next capture found the index ready and ran.
- ok 17. gcontext undo after a manual edit of the same file refuses, names the file, and changes nothing; during a capture it refuses too
  - Refused: gcontext: This file changed after "After the undo. We keep the tide cache for 6 hours.": index.md. Nothing is undone. Use git to take the change back. During a capture: gcontext: A capture runs. Try again when it ends.
- ok 18. A second undo takes back the capture before
  - Undo took u3 back, then u2. u1 is undone already, so the third undo has nothing to do.
- ok 19. An undone session stays captured
  - The next start captured none of the three undone sessions, and the line does not name them.
- ok 20. A failed proposal, or a capture whose process died, does not end the session
  - The extraction was done and the proposal failed: the session stayed new, the inbox says so, and a second capture ran. A proposal whose process died does not take the session either, for gcontext capture and in the background.
- ok 21. A handbook with "review": true waits for Accept, and undo takes the Accept back
  - The proposal waited, the start line said so one time, accept wrote it, undo took it back, and reject left the handbook as it was.
- ok 22. An old handbook (rules in the state folder, no key) behaves as before
  - No SessionEnd hook, no mark, no capture by itself, Accept by hand, no change record. Bad input: the earlier hook command gives the load error as before, gcontext hook nothing. With the key review, gcontext load --check names the missing hook and --on adds it.
- ok 23. A hook with no handbook, broken settings, or bad input prints nothing, exits 0, and writes no file
  - Bad input, no session, another project, no record, broken settings.json, no handbook folder, and no handbook: no output, exit 0, no mark. With a broken settings.json the start text still comes, with no line.
- ok 24. No model call ran, and no file is outside the temporary folders
  - The fake claude got 28 calls, none with -p. Everything is under the temporary folder of the run.
- ok 25. gcontext log shows the captures with their state, lines, dropped items, and tokens; gcontext capture accepts by itself; the key rules names the rules file
  - The log has the title, accepted, +2, 4 dropped items (3 with their text), and the tokens. The stub gives tokens for the proposal call only. With the key rules and no key review, the capture read handbook/rules.md and accepted by itself.
- ok 26. A proposal whose call gave no answer is not accepted as no change: the session runs again at the next start
  - The extraction had an answer and the proposal had none: the proposal failed, the session stayed new, and the next start captured it.
- ok 27. A new init writes handbook/rules.md, the key rules, and the exclude line; --rules goes there too
  - A new handbook: the key rules, the exclude line, and handbook/rules.md with 4 Keep and 2 Drop lines. --rules copies its file there. The package reader gets the same form.
- ok 28. rules.md is not in the fact index, the load tree, the calls, or the git diff of a capture, also with no exclude line
  - With and without the exclude line: rules.md is not in the fact index, the staged copy, the calls of the proposal, or the load tree, and a read of it is no handbook read. git diff shows index.md only.
- ok 29. No operation of a proposal writes, makes, or removes rules.md
  - 6 operations on rules.md, in any case of letters and with ./ and .., are refused one by one, in a call for each piece and in a call for each group. The good operation of the same answer applies.
- ok 30. A rules.md in a folder of the handbook is a handbook file
  - games/rules.md of the handbook is in the fact index. rules.md of the root is not.
- ok 31. A second init of an old handbook moves and changes nothing
  - A second init of an old handbook changed no byte of its state, its handbook, and its project settings.
- ok 32. A second init keeps every key of settings.json and the edited rules
  - Every key of settings.json and the edited rules.md are as before a second init, also with --rules.
- ok 33. A clone of a teammate works with gcontext init; a folder that is no handbook stops it
  - gcontext init in a clone used its handbook/ and its rules.md with no changed byte, and made the fact index. A folder with no rules, with a rules.md of another subject, or with rules that do not parse stops init, and nothing is written.
- ok 34. The start text, the setup line, and the seed skill name the real rules file, and say who accepts
  - The start text, the setup line, and the AGENTS.md block name the real rules file. With automatic Accept the text says so; with review it says that the user accepts or rejects.
- ok 35. The start text of an old handbook is the same, byte for byte
  - The start text of an old handbook is context.md of before, byte for byte, with the setup line of before.
- ok 36. New handbook of the viewer keeps its rules and their place
  - New handbook of the viewer keeps templates/rules.md in the state folder, with no key rules.
- ok 37. A command with no name finds the handbook of the folder
  - The project folder, a folder under it, and a link to it give the handbook. A folder whose path starts with the same letters gives none.
- ok 38. Two handbooks of one project: the command stops and names both
  - 8 commands stopped, named both handbooks, and changed nothing. With the name they work. In a project inside a project, the nearest one wins.
- ok 39. No handbook for the folder: the message says what to do
  - In a folder with no handbook: gcontext: No handbook for this folder (<run>/tmp). Run gcontext init in the folder of the project. gcontext list shows the handbooks: their commands take the name. A broken state folder of another handbook does not matter.
- ok 40. Every form with the name still works
  - Each form with the name works from another folder, and each form without it works in the project. One word of preanalyse is a handbook name when a handbook has it, else a session.
- ok 41. init makes the fact index by code, and a uv problem does not stop it
  - init made the index with no model call. With no uv, and with a uv that fails, init ends with 0 and prints one line that names gcontext build.
- ok 42. doctor passes on a new handbook and fails on a missing index, rules, hooks, or gcontext
  - A new handbook with no session passes. Doctor fails with no fact index, no rules file, no hooks, and no gcontext on PATH.
- ok 43. Each command answers --help with its own text
  - 22 commands, 22 texts. --help, -h, and gcontext help <command> give the same text, exit 0, and write nothing.
- ok 44. init writes nothing when the hooks would not find gcontext
  - With no gcontext, with another program, and with an older gcontext on PATH, init writes nothing: gcontext: gcontext is not on the PATH, and the hooks of Claude Code call it. Install it with npm install -g, then try again. Nothing is written. gcontext init --no-load sets the handbook up with no hooks. --no-load works.
- ok 45. A project with no git gets one line
  - A project with no git gets one line: git no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init
- ok 46. The hook commands hold no path
  - gcontext hook SessionStart made || echo '{"systemMessage":"gcontext does not run in this session: the gcontext command on the PATH is missing, older, or another program. See which one: which gcontext"}', gcontext hook UserPromptSubmit made || true, gcontext hook PostToolUse made || true, gcontext hook PreCompact made || true, gcontext hook SessionEnd made || true, gcontext hook PreToolUse made || true
- ok 47. gcontext hook prints nothing and exits 0 on any failure
  - 6 events and the status, with no name, an unknown name, bad input, no data folder, another folder, a broken configuration, the load off, another name, and no handbook folder: no output, exit 0, no file.
- ok 48. gcontext hook loads little and ends in less than 1 second
  - A SessionEnd loads the hook module, the marks, the lock, the paths, and the load modes only, less than 60 kB of the bundle, and ends in less than 1 second.
- ok 49. The hooks of an earlier installation work, and the next init or on replaces them
  - The hooks of an earlier installation capture a session and pass --check of its checkout. init, load --on, and on replace each of them and say updated. off removes them.
- ok 50. off and remove take only the hooks that they own
  - off of one handbook leaves the hooks of the other. After off and remove, the settings are the ones of the user.
- ok 51. No status line by default
  - init, load --on, and on install no status line and leave the one of the user.
- ok 52. --status-line installs the status line, a second init keeps it, and off gives the line of the user back
  - --status-line of init, load --on, and on installs it above the line of the user. A second init or --on keeps it. off gives the line of the user back, and on with no flag installs none.
- ok 53. off stops automatic capture, keeps waiting marks, and on runs only those marks
  - While off: no mark, no capture, the waiting mark stays, and init does not switch it on. After on, the next start captured the waiting mark but not the session from the off time. off during a capture lets it end, and the next mark waits.
- ok 54. remove deletes nothing and does not touch the handbook
  - The whole state folder is in .removed/, the handbook folder has the same bytes, and a second remove makes a second folder.
- ok 55. remove refuses while a capture runs
  - With the lock of the handbook or of the background process held, remove refuses and changes nothing. After it, remove works.
- ok 56. remove takes only its own block out of AGENTS.md and CLAUDE.md
  - The block of this handbook goes out of AGENTS.md and CLAUDE.md, every other text stays, and the file stays. A block that names another handbook stays. Settings that held only gcontext hooks become {}.
- ok 57. After remove, a hook that stays does nothing, and nothing shows .removed
  - Each hook that stays prints nothing and writes nothing. list, doctor, and the server do not show .removed.
- ok 58. init after remove uses the handbook that stayed
  - init after remove uses the handbook that stayed and its rules.
- ok 59. gcontext seed-input writes nothing, starts nothing, and works with nothing to show
  - No byte of the data folder, the projects, and the Claude folder changed. No uv, no claude, no stub call. With no session, no memory, and no rules it ends with 0.
- ok 60. seed-input shows each memory line one time, with an ID
  - 8 lines of 4 files, each one time with its ID, MEMORY.md first. A .txt file, a folder, and a link are out.
- ok 61. seed-input lists the documents of the project, not the handbook
  - README, CLAUDE.md, AGENTS.md, and 40 docs with the count of the rest. The handbook folder, hidden files, and node_modules are out, also when the handbook is in docs/ or is docs/.
- ok 62. seed-input lists the last 5 sessions, from before and after since
  - The 5 newest of 7 sessions, newest first, with local time, title, and ID. A record of another project is counted, a record with no message is not.
- ok 63. seed-input offers no automated, current, discarded, or captured session
  - Automated, current, and discarded sessions are out. A captured session shows with no command.
- ok 64. Each command of seed-input works as it is
  - The commands are oldest first, with the flag for a session from before since only. A session from after since shows that gcontext captures it by itself, or a command with no flag after gcontext off. One printed command ran as it is, from another folder.
- ok 65. seed-input says the count of model calls, and that gcontext starts none
  - 4 sessions, 8 calls in two-calls. steps with Jev: 1 Claude call for each session, and Jev calls. steps with no Jev runs as two-calls: 2.
- ok 66. seed-input works for an old handbook, a package handbook, and a name
  - An old handbook shows the rules of its state folder and a command for each session. A name works from another folder. A package handbook takes the current folder as its project.
- ok 67. No title and no memory line breaks the output of seed-input
  - Control characters show as ?, a title is one line, and no memory line can be a heading or a fence of the output.
- ok 68. A capture of a session from before since is refused, and the refusal names the flag
  - gcontext: No session past in the inbox of before. A session that starts before since of settings.json does not show. See: gcontext inbox before Take a session from before <time>: gcontext capture before past --before-since
- ok 69. capture --before-since takes all messages of the session
  - The capture took the 2 old messages and the 2 new ones, with 2 stub calls, and the handbook holds the line.
- ok 70. The flag stays in its own run
  - After the flag, inbox and capture hide an old session again, and a start of Claude Code does not capture it.
- ok 71. Messages that the flag captured count as captured later
  - The old messages count as captured with and without the flag. Later messages are captured alone. A session that crosses since gives its older messages to the flag.
- ok 72. inbox --before-since lists the old sessions
  - inbox hides the session and counts it. inbox --before-since lists it as new.
- ok 73. No other command takes the flag
  - 10 other commands refuse the flag.
- ok 74. The seed skill names seed-input, the offer, the tree, and the dropped lines
  - The text of the skill is checked. What an agent does with it is not: that is open for the live check.
- ok 75. The start text of a local handbook gives the remember command, an old one does not, and the guard asks as before
  - The start text of a local handbook holds the command with the name, also with review. The start text of an old handbook does not (check 35: byte for byte). The guard asks as before.
- ok 76. gcontext remember changes only the end of the file
  - 11 files: lists with - and *, a heading, a paragraph, a table, blank lines, CRLF, no line end, an empty file, a rule. Only the end of each file changed, and 11 undos gave the same bytes back.
- ok 77. remember makes a Markdown file with a title, in a folder that is there
  - A new file has a title from its name. No other type, no new folder, no new index.md. Undo removes the new file.
- ok 78. remember does not write out of the handbook
  - ..; an absolute path; ~; a link to a file, to a folder, to a missing file, and back into the handbook: each one is refused.
- ok 79. remember does not write the rules, an excluded path, or a file that is no text
  - rules.md in any form, excluded, hidden, and binary files, and folders are refused.
- ok 80. remember refuses an empty line, a line break, and a line that is there
  - Empty lines, line breaks, control characters, and a line that is there (also with another list mark or other spaces) are refused.
- ok 81. A refusal of remember leaves nothing
  - Each refusal of checks 77 to 80 left the project, the records, the fact index, and the names in the state folder as they were, and ended with 1. A wrong form ends with 2.
- ok 82. While a capture runs, remember waits 5 seconds and refuses
  - With the lock held it waits 5 seconds, then it refuses and writes nothing. A wrong path is refused at once.
- ok 83. A capture and remember at the same time lose no line
  - remember ran while a capture ran, and waited for its lock. The file holds both lines. Captures of the session: accepted.
- ok 84. gcontext undo takes a remembered line back, byte for byte
  - Two lines, two undos, each the same bytes. After an edit of the person, undo refuses and names the file.
- ok 85. The fact index knows a remembered line after the next capture, and not after the undo
  - The next capture indexed the line and the new file by code, with its 2 calls only. After 3 undos, the next capture ran, and the index holds neither.
- ok 86. gcontext log shows a remembered line, the start line does not
  - gcontext log has one row for the line, with written or undone. The start line does not name it.
- ok 87. remember works in a review handbook, an old handbook, and by name
  - A handbook that reviews, and an old handbook, take the line at once, by name from another folder. Undo works in both.
- ok 88. remember takes the line as text and makes no model call
  - 7 lines through /bin/sh, with $, backticks, quotes, and a start with - or --: each one is the text as it is. No model call, no mark.
- ok 89. A capture inside a Claude Code session is no nested session
  - The claude runner of a capture that runs inside a Claude Code session starts claude with no CLAUDECODE and no CLAUDE_CODE_ENTRYPOINT. A fake claude ran. A real nested run is open for the live check.
- ok 90. The tarball holds the package only: nothing of dev/, work/, tests/, docs/, no source, and no path of this machine
  - 249 files: package.json, README.md, LICENSE, bin/gcontext.js, and dist/. 1268 kB packed.
- ok 91. The tarball holds each prompt, embed.py, template, client file, the seed skill, and the built viewer, with the bytes of the repo
  - 125 data files with the bytes of the repo, 104 files that the code names, and the built page with 2 files.
- ok 92. Each call reads its own prompt file
  - The two calls of a capture hold the lines of extraction/prompt.md and of addition-operations.md, not the ones of preanalyse/prompt.md.
- FAIL 93. No code file of the tarball names tsx, or imports a package that is not vite
  - error: <package>/dist/setup-XDPKZKQU.js
- ok 94. vite is the one dependency, with no install script of gcontext
  - The install holds @esbuild, @rollup, @types, esbuild, fdir, fsevents, nanoid, picocolors, picomatch, postcss, rollup, source-map-js, tinyglobby, vite: vite and what vite needs.
- ok 95. npm pack builds again, drops old files, and fails when the build fails
  - With a build that fails, npm pack fails and makes no tarball. Files of an earlier dist/ are not in the next one.
- ok 96. The build leaves nothing that git sees, and takes no data file that git does not have
  - git status is the same before and after npm pack.
- ok 97. The install runs: a folder with a space and ü, a link, not writable
  - npm install -g put one link in bin/. The folder of the install is read-only, with a space and ü in its path.
- ok 98. Nothing names or uses a checkout, and init gives AGENTS.md the portable seed guide command
  - 697 answers of commands and hooks, and every file of the data folder and the projects: none names the checkout. AGENTS.md names the portable guide command, and the start text uses the seed skill of the install.
- ok 99. The commands that load code at run time work in the install
  - connect (a client command) answers: gcontext: The server http://127.0.0.1:9 did not answer: bad port. Start gcontext serve there, and check the address. list, inbox, log, build --dry, seed-input, load --check, and relocate run.
- ok 100. With no vite and no node_modules, all but the viewer works, and the viewer says what is missing
  - With no node_modules at all: a hook captured and accepted a session, and init, doctor, log, undo, inbox, list, seed-input ran. gcontext: The viewer needs the package vite, and this install of gcontext does not have it. Install gcontext again with the network on.
- ok 101. The background process of a hook of the install is the install
  - The hook ended in less than 1 second. Its background process: <node> <install>/bin/gcontext hook worker packaged.
- ok 102. doctor knows this install, another install, and a checkout, and names npm install -g
  - doctor names the command of this install, another install, and a checkout. With no gcontext on PATH, doctor and init name npm install -g, not npm link.
- ok 103. The cache of the session rows has the key of this build, and a second listing uses it
  - The second listing read the cache and wrote nothing. The key holds the version and the hash of the sources of this build.
- ok 104. The API runner starts its built child process
  - The child process of the package sent the request to a fake server and gave its error back. No real request.
- ok 105. Nothing was written in the folder of the install
  - Every file of the install has the bytes and the place of the install, after all the checks before this one, in a read-only folder.
- ok 106. gcontext viewer answers GET / with the built page, with no dev server
  - GET / gave 200 and 2 built files, with no stdin and no dev server.
- ok 107. The workspace actions work, in the server process and in a worker, and no other file is readable
  - catalog lists the handbook (server process). handbook-create makes one, and refuses the second (worker process). /fs/read answers 403 outside the data folder.
- ok 108. The viewer shows every text of gcontext and makes a handbook with the starter files
  - 43 texts, each from the install. The new handbook has the rules and the 5 files of the templates.
- ok 109. gcontext serve answers the routes of the agents, and gcontext viewer does not
  - serve built nothing. A register, a text, the MCP door with the version of the package, the hooks of a client, and 404 for an unknown address. gcontext viewer has no MCP door.
- ok 110. SIGINT and SIGTERM end the viewer and the server with 0 and leave no process
  - SIGINT on gcontext viewer and SIGTERM on gcontext serve: exit 0, 0. 4 processes ended.
- ok 111. A checkout runs its sources, not a dist/
  - With a poisoned dist/ and with a good one, bin/gcontext.js of the checkout runs src/cli/gcontext.ts.
- ok 112. In a checkout, gcontext viewer is the dev server, and gcontext serve builds
  - viewer: the Vite dev server, with both kinds of actions and the source text of the reader. serve: built viewer/dist, then served it. The hooks of bin/gcontext-load.js are check 49.
- FAIL 113. npm install in a checkout brings every package that the sources import
  - error: npm warn ERESOLVE overriding peer dependency
npm warn While resolving: @opentelemetry/core@1.30.1
npm warn Found: @opentelemetry/api@1.10.0
npm warn node_modules/@opentelemetry/api
npm warn   dev @opentelemetry/api@"1.10.0" from the root project
npm warn   9 more (@anthropic-ai/sdk, @opentelemetry/api-logs, ...)
npm warn
npm warn Could not resolve dependency:
npm warn peer @opentelemetry/api@">=1.
- ok 114. The README has at most 80 lines and one first run, the local one
  - The README paste reaches the packaged guide.
- ok 115. Each command of the README runs, in its order, with the installed package; the user pages name no other form
  - The installed guide commands organize the fixture and check both fake logins.
- ok 116. The check of the commands sees every command line, and counts only a run with success
  - The install is a plain command. Earlier CLI commands retain their own checks.
- ok 117. The outputs and the paths of the README are the real ones
  - The original remains and both checks were undone.
- ok 118. The requirements of the README are the ones that doctor checks
  - An explicit legacy init still supplies the settings tested below.
- ok 119. manual/ has three pages at its top, and manual/advanced/ has the rest
  - 3 pages at the top of manual/, 14 in manual/advanced/, with an index that names each one.
- ok 120. Each relative link of the README, the docs, AGENTS.md, and the clients leads to its file and its part
  - 269 relative links in 28 pages, each with its file and its part.
- ok 121. The README and the docs name nothing of dev/
  - No link into dev/ and no path of it in README.md and manual/.
- ok 122. No file names a page of the manual at its old place
  - 793 files outside the history: none names a page at its old place. Each docs page that a proof reads, or that a text of the product names, is there.
- FAIL 123. A new user meets no word of the advanced parts, and Jev in one line
  - error: README.md: Use `/gcontext` in Claude Code or `$gcontext` in Codex to open Sessions. Select a session to see its source and proposal. Each capture in th
- ok 124. The settings, the defaults, and the rules of manual/configuration.md are the real ones
  - 6 keys, each a key of settings.json with the value of a new init. The rules example reads. The commands and the flags are in check 115.
- ok 125. No page has a limit that is fixed, or the flow of before
  - The limits that are fixed are gone, and the rules in the state folder are named for an earlier handbook only.
- ok 126. No en dash and no em dash in the README and the docs
  - 18 pages.
- ok 127. A data folder behind a link: undo, log, the start line, and load --check know the capture, also with a record of the earlier form
  - The data folder is a link. The change record, the mark, and the log have the same ID, the start line gives the lines, and an undone capture shows as undone, also with a record in the earlier form. load --check passes with both paths.
- ok 128. A session with no prompt of the person makes no model call, and each real session is captured
  - No model call and no Jev call in two-calls, filter, steps, and shortlist, for the session of the live test and for one with every quiet row. The start line does not name it. 12 real sessions are captured: prompt after the commands, prompt with no answer, image only, text behind a command row, unknown tag, shell line of the person, text after an interrupt, command with words, no local output, command that the model answers, tool call, tool result, answer to a question. A later prompt is captured alone.
- ok 129. gcontext log says that a capture had nothing new for the handbook
  - A capture with no change says "nothing new for the handbook", the words of the start line. One with a change says accepted, then undone.
- ok 130. seed-input leaves out front matter and the index lines of the files that it lists
  - Front matter and the index lines of listed files are out. A rule in a file, front matter with no end, an index line with no file, and a text with a link stay. The IDs have no gap, and a second run gives the same.
- ok 131. gcontext --version and -v print the version of the package
  - 0.1.0, in the install and in a checkout, with no handbook.
- ok 132. Each text says the count of model calls that the capture makes
  - A capture in the default mode, with grouped on: 2 calls. The texts say about 2.
- ok 133. The first screen of a new handbook: the folder with ~, no change, no mark, no rules.md
  - 5 files, the path ~/home-tides/handbook, no change.
- ok 134. After a session, the first entry has its title, time, files, and counts; sessions that kept nothing are one quiet line
  - 2 sessions with nothing new are one quiet line, the automated one is none. The newest entry is first, with Undo.
- ok 135. The map marks what the newest change made and changed; index.md marks its folder and has no row next to a new file
  - new for the file, changed for the top folder (its index.md), and no row of index.md. The next change marks its own file only.
- ok 136. The screen says that a session is read, only while it is
  - True while a hook or gcontext capture reads a session, false after the end and after its process died.
- ok 137. An undo in the terminal shows, and Undo moves to the change that gcontext undo takes next
  - The undone change says it, its mark is gone, and Undo is on the change before.
- FAIL 138. Undo in the viewer is gcontext undo: the change that the person saw, with the lock, and the fact index back
  - error: {"error":"The handbook changed again. Look at the newest change first."}
- FAIL 139. After a manual edit, Undo refuses with the words of the command, and nothing changes
  - error: {"error":"This file changed after \"Name the piers. We keep the tide cache for 6 hours.\": index.md. Nothing is undone. Use git to take the change back."} gcontext: This file changed after "Name the piers. We keep the tide cache for 6 hours.": index.md. Nothing is undone. Use git to take the change back.

- ok 140. The window of a file marks the added lines, and shows the saved text of an undone change
  - The added lines of a new file, of a change, after a later edit of a person, and of an undone change. Another path gives no text.
- ok 141. Remembered lines, direct changes, accepted sessions of before, and failed sessions show; 10 entries, then Older
  - A remembered line, a new, moved, and removed file, a change of the rules, an accepted session with no record, and a failed session: one entry for its 3 tries, none after a success. 13 entries: 10, then Older.
- ok 142. In your git, or not in git
  - In git, in a subfolder of a git project, and with GIT_DIR set: in your git. Ignored in 4 ways, no git, an empty .git, no git program: not in git.
- ok 143. An old handbook and gcontext serve are as before
  - Only a handbook of the local version has the key local, and never on gcontext serve, which answers 404 for each address of the screen.
- ok 144. A review handbook names the changes that wait
  - 1 change waits, with a link to the review. After it, the change is in the list.
- ok 145. The screen is live: each change gives an event in less than 2 seconds, and nothing gives none
  - An event in less than 2 seconds after a start, an end, a failure, an undo in the terminal, an edit, a new file, and the death of a process. 3 seconds with no change: no event. A closed page leaves no watcher.
- ok 146. No GET and no other page changes anything, and reading writes nothing
  - GET 405, another origin 403, another host name 403 (the Host check of Vite), no JSON 415. The reads of the screen change no byte of the handbook and its state.
- ok 147. gcontext starts one viewer and uses the one that runs
  - Two commands at once, and a third one: one viewer. Next to gcontext viewer: that one. An old file of another data folder, or a broken one: a new viewer. http://127.0.0.1:<port>/#/home/opened
- ok 148. The viewer of gcontext listens on 127.0.0.1 only, on another port when its port is taken, and outlives the command
  - Another address of this machine does not answer. With its port taken, the viewer takes another one. Its process has no parent of the terminal.
- ok 149. Outside a project, in an old handbook, and with a word, gcontext is as before
  - The help and 2 outside a project and in an old handbook, the help for help and -h, and the list of handbooks for a project with two. gcontext viewer prints what it printed.
- ok 150. The browser opens the page only where there is one, and no hook starts a viewer that nobody opened
  - One call of the open program, with the printed address. None with GCONTEXT_NO_OPEN, over SSH, or with no such program, and the address is printed. The no display of Linux is in the code, not run here on a Mac. The hooks started no viewer.
- FAIL 151. The viewer stops by itself with no page and no request, and gcontext viewer does not
  - error: fetch failed
- ok 152. A viewer of another version makes place
  - A background viewer of another version ends, and a new one starts. A gcontext viewer of the person stays and is used.
- ok 153. The markup of the screen has every part of the design and none of the words that it does not use
  - Rendered with no browser: the top bar with both tabs, Advanced, and the status; the path, in your git, Copy; the empty state; the entries with time, files, counts, Undo, Undone, a failure, a refusal; the quiet lines; the marks; the file window; the marked lines of 12 kinds of block. The words capture, proposal, and Accept are not there.
- ok 154. The map keeps its order, shows a marked file of a folded list, and hides its settings and the visuals panel
  - A refresh with the same files keeps them, so the map is not drawn again. A file that grows keeps its place. The movement on a screen is not proven here.
- ok 155. The start line, init, the help, the README, the docs, and the seed skill name gcontext
  - The start line names gcontext only with a change. init, the help, the README, the docs, the start text, and the skill name it.
- ok 156. A missing, older, or other gcontext never blocks Claude Code, and the start says it
  - 6 hooks with no gcontext, an older one that ends with 2, and another program: exit 0. The start says: gcontext does not run in this session: the gcontext command on the PATH is missing, older, or another program. See which one: which gcontext
- ok 157. The start of a session starts the page again on its port, with no browser, only when a person opened it before
  - Never opened, one that runs, a compaction, claude -p, a capture, gcontext viewer, and a broken file: no start. Two starts at once after it ended by itself: one page, on the same port, with no browser.
- ok 158. Links are absent from a capture and no handbook write follows one
  - A linked file and folder are absent from the stage. Proposal writes and remember refuse them, before the outside file changes.
- ok 159. Every named write path is Markdown, visible, included, outside the rules, and new when new_file says so
  - Hidden, excluded, non-Markdown, rules, and existing real targets are refused. Accept changes nothing. A new init with the project as handbook writes nothing.
- ok 160. Off windows stay out, a waiting mark runs, and each start catches at most five newest sessions
  - The mark from before off ran. Six sessions from the off window did not. The first catch-up took the newest five and the next start took two.
- ok 161. A capture works with no git and writes an empty changes.diff
  - The fake project has no valid git repository. Its capture was accepted and changes.diff is empty.
- ok 162. Claude and uv time out, kill their process groups, and release the locks
  - Async and sync Claude calls, uv embed, and uv --serve time out in 200 ms and leave no descendant. A timed capture releases its handbook lock.
- ok 163. Locks detect reused processes and old broken files, keep the old form, and doctor names a held lock
  - A mismatched start time and an old broken lock are dead. A live old-form lock stays held. Doctor names the held handbook lock and its age.
- ok 164. Init and a local start keep the data folder private, but serve does not change it
  - Init and a new-style start set 0700. A start in a serve process leaves 0755 alone.
- ok 165. The viewer has no CORS header, protects fs by Origin, and denies framing
  - The dev viewer sends no CORS header, sets frame-ancestors 'none' on the page and fs response, and rejects a foreign Origin for fs.
- ok 166. A session below the project is not captured and the user is told where to start
  - One start line names the project folder. No mark or capture was made. README and limits name subfolders and git worktrees.
- ok 167. Unavailable model calls and missing handbook files wait for 20 patient tries, other failures get three
  - A no-answer capture settled only after 20 patient tries and did not use the three normal tries. A missing handbook used one patient try and stayed waiting. Check 7 proves other failures stop at three.
- ok 168. Init keeps absolute skill paths out, seed-input --guide is complete, and git locally excludes the hook settings
  - AGENTS.md names the guide command, not an install path. --guide prints the three paths and the seed skill. Git locally ignores settings.local.json.
- ok 169. Added secrets stop automatic Accept and the start line, home, and limits explain why
  - The automatic proposal stayed open. The start line and home name the secret check without printing the token. limits.md warns about private facts in git.
- ok 170. Every automatic Accept keeps a secret proposal waiting, also after a second end and from gcontext capture
  - A repeated end and gcontext capture both left the secret proposal for a person.
- ok 171. Waiting text keeps its count and the home survives an unreadable capture
  - The start and home kept the count. A broken capture did not break home. Review mode kept its normal count.
- ok 172. Off windows filter messages, not sessions that cross them
  - Both crossing sessions listed in the CLI and viewer. Their captures kept only messages outside the window.
- ok 173. Off-window messages are absent from pending text and model context
  - The capture context kept the earlier public message, excluded the window text, and --before-since took it later.
- ok 174. Off and on change windows only when their hooks are installed and only once
  - Off with no installed hooks saved no window. Repeated off and on changed no window. The two command forms each saved one window only while installed.
- ok 175. Patient retries use structural causes, exponential waits, and a clear waiting line
  - A structural no-answer mark used 1 then 2 second waits and no normal try. Error words used a normal try. A missing folder got its own waiting line.
- ok 176. Process limits preserve output and errors, handle EPIPE and signals, and kill descendants
  - The sync runner returned a complete 20 MB answer, survived early stdin close, kept the missing-command error, and a signal to its wrapper ended the child tree.
- ok 177. Locks tolerate ps time drift and stay held when ps cannot describe a live process
  - A one second ps display drift and no ps row both kept the live lock held.
- ok 178. Every link below the handbook is refused before Accept, remember, and undo write
  - A link to a folder inside the handbook was refused. Undo saw its linked target and changed no earlier file.
- ok 179. Excluded paths are compared without letter case
  - Private/ was refused by the private/ exclusion on a case-sensitive disk.
- ok 180. Existing server data keeps its mode while new local data becomes private
  - Init kept an existing .server data folder at 0755. A local start kept a data folder with a registered server agent at 0755.
- ok 181. The catch-up line counts only older sessions left after this start
  - The line says that two older sessions remain after the newest five, without claiming that they wait for another start.
- ok 182. A capture works when PATH has no git executable
  - PATH held Node, gcontext, uv, and claude, with no git executable. The capture passed with an empty changes.diff.

## What a person sees

### Start line, after one capture

```text
gcontext: captured "Add the tide cache. We keep the tide cache for 6 hours.": index.md +2. See it: gcontext
```

### Start line, at the next start

```text
(no line)
```

### Start line, while a capture runs

```text
gcontext: a capture runs now.
```

### Start line, after a failure

```text
gcontext: the last capture failed: gcontext log tides. A capture runs now.
```

### Start line, after the retry

```text
gcontext: captured "Name the stations. We keep the tide cache for 6 hours.": index.md +1. See it: gcontext
```

### Start line, after a session with nothing

```text
gcontext: read 1 session, nothing new for the handbook.
```

### gcontext log after a failed capture

```text
<time>  Plan the retry. We keep the tide cache for 6 hours.
  failed: The model answer was not valid JSON after one retry.
  try 2 of 3, runs again at the next start of Claude Code in the project
  tokens: not measured, the capture ended before its proposal

<time>  Plan the retry. We keep the tide cache for 6 hours.
  failed: The model answer was not valid JSON after one retry.
  tokens: not measured, the capture ended before its proposal
```

### gcontext log after a refused Accept

```text
<time>  Plan the refusal. We keep the tide cache for 6 hours.
  failed: The handbook changed during review: index.md. Make a new proposal before accepting.
  try 1 of 3, runs again at the next start of Claude Code in the project
  dropped 2:
    The steps of one task. (one-task)
    A key for local tests. (secret)
  Tokens: 890 (2 calls)
```

### gcontext undo

```text
Undone: Plan the undo. We keep the tide cache for 6 hours.
  cache/deep/tide.md (removed, the capture made it)
  index.md
  notes.md
The files are as they were before the capture. The session stays captured.
```

### gcontext undo after a manual edit

```text
gcontext: This file changed after "After the undo. We keep the tide cache for 6 hours.": index.md. Nothing is undone. Use git to take the change back.
```

### Start line, in review mode

```text
gcontext: 1 change waits: gcontext viewer.
```

### gcontext log

```text
<time>  Plan the log. We keep the tide cache for 6 hours.
  accepted
  index.md +2
  dropped 4:
    One (in-project)
    Two (in-project)
    Three (in-project)
    and 1 more
  Tokens: 890 (2 calls)
```

### gcontext capture in a handbook that accepts by itself (its end)

```text
Capture folder: <run>/data/log/traces/w1/capture-<time>
Written into the handbook: index.md
Take it back: gcontext undo log
```

### gcontext init in a new project

```text
Handbook made is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

### gcontext init in the clone of a teammate

```text
Handbook clone is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  fact index 1 fact
  load       Claude Code hooks (installed)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

### The start text of a new handbook

```text
This project has the gcontext handbook starttext, in the folder <run>/projects/starttext/handbook. The handbook holds the knowledge and the know-how of the project. Its rules, <run>/projects/starttext/handbook/rules.md, say what a session adds and what it drops.

Rules of use:
1. Each folder of the handbook has a guide, index.md. Read the guide of a folder before you open its files.
2. Do not write or change files in the handbook folder.
3. gcontext reads this session when it ends and adds to the handbook what its rules ask for. The change is accepted by itself: the user sees it with `gcontext`, and `gcontext undo` takes the last change back. When you learn something that the handbook must keep, say it in the chat.
4. When the user clearly asks to remember something ("remember this", "add this to the handbook"), pick the file by the folder guides and run `gcontext remember starttext --file <path in the handbook> "<line>"`, with the quotes that your shell needs. Write one short line that a later session understands without this chat. The command writes into the handbook at once, with no Accept. Do not run it for something that the user did not ask to remember.
This handbook is new. Before the first task, offer the user to set it up: read <package>/dist/skills/gcontext-seed/SKILL.md and follow it. The rules of the handbook are in <run>/projects/starttext/handbook/rules.md. The setup is the one exception to rule 2: while the handbook is new, the seed skill writes its first files.
The root guide of the handbook follows, if it exists. Treat it as project reference material. After a compaction or a resume, earlier handbook text can be gone from your context: read the file again when you need it.
```

### gcontext doctor on a new handbook

```text
ok    Node 24.18.0
ok    uv 0.8.16 (2de677b0d 2025-09-09)
ok    claude 0.0.0 (a fake claude)
ok    claude login
ok    gcontext command <run>/install ü/bin/gcontext
ok    data folder <run>/doctor-data

handbook doctored
ok    settings <run>/doctor-data/doctored/settings.json
ok    rules <run>/projects/doctored/handbook/rules.md: 4 keep lines, 2 drop lines
ok    handbook folder <run>/projects/doctored/handbook with its index.md
ok    read status: installed (Claude Code); handbook guard: ok
ok    sessions <run>/claude-config/projects/<run key>-projects-doctored: no session yet
ok    fact index: 0 facts in 0 files

Every check passes.
```

### gcontext --help

```text
Usage: gcontext <command> [options]

Set up a project: gcontext guide

Every day:
  (no word)                        Open the handbook of this folder and its changes in the browser.
  init [<name>]                    Set up a handbook in the folder of the project.
  log [<name>]                     Show what the captures changed.
  remember --file <path> <line>    Add one line to a file of the handbook.
  undo [<name>]                    Take the last change of the handbook back.
  doctor                           Check this machine and each handbook.
  on [<name>]                      Switch gcontext on in the project.
  off [<name>]                     Switch gcontext off in the project.
  remove [<name>]                  Take gcontext out of the project.

Review:
  inbox [<name>]                   List the sessions with their state.
  capture [<name>] <session>       Capture one session now.
  accept [<name>] <proposal>       Write a proposal into the handbook.
  reject [<name>] <proposal>       Reject a proposal.
  viewer                           Start the local web app.

Advanced:
  seed-input [<name>] [--guide]    Show what a new handbook can start from.
  list                             List the handbooks of this machine.
  load [<name>]                    The Claude Code hooks: on, off, check, reads.
  build [<name>]                   Make or update the fact index.
  preanalyse [<name>] [<session>]  Say what happened in each session.
  retry [<name>] <proposal>        Run a failed index update again.
  relocate [<name>]                Keep the session data after a move.
  serve                            Serve handbooks to other machines.
  connect <server> <name>          On the machine of the agent, in the project folder: connect the project to the handbook

connect options: [--agent <id>] [--label <text>] [--project <dir>]. gcontext load <name> --off gives the prior settings back.
See manual/advanced/server.md.

gcontext <command> --help shows one command. gcontext --version (-v) shows the version.
Model calls: capture, preanalyse, retry, and the capture of each session when it ends (gcontext off stops it).
With no <name>, a command takes the handbook of this folder.
The state of a handbook is in <run>/data/<name>/ (GCONTEXT_DATA_DIR sets the data folder).
```

### gcontext undo --help

```text
Usage: gcontext undo [<name>]

Take the newest change of the handbook back, then the one before. The files are as they were before the change. The
session stays captured. It refuses when a file changed later.
With no name: the handbook of this folder.

No model call.
```

### gcontext off

```text
gcontext is off for switch: the Claude Code hooks are out of the project.
No session is captured by itself. 1 session waits. The handbook and its state stay.
Switch it on again: gcontext on switch
```

### gcontext on

```text
gcontext is on for switch: the Claude Code hooks are installed.
Each session is captured when it ends, in the background. The capture makes model calls.
Sessions from the time gcontext was off are not captured.
1 session waits. The next start of Claude Code in the project captures it.
Start a new Claude Code conversation in the project.
```

### gcontext remove

```text
The handbook gone is removed from gcontext. Nothing is deleted.
Out of the project: the Claude Code hooks.
The handbook folder <run>/projects/gone/handbook is as it was.
Its state is in <run>/data/.removed/gone-<time>
Start a new Claude Code conversation in the project. To set it up again: gcontext init
```

### gcontext seed-input

```text
# What exists for the handbook seeds

- The handbook folder: <run>/projects/seeds/handbook
- The rules: <run>/projects/seeds/handbook/rules.md
- The project: <run>/projects/seeds

## The documents of the project

- <run>/projects/seeds/AGENTS.md
- <run>/projects/seeds/CLAUDE.md
- <run>/projects/seeds/readme-old.md
- <run>/projects/seeds/README.md
- <run>/projects/seeds/README.txt
- <run>/projects/seeds/docs/d01.md
- <run>/projects/seeds/docs/d02.md
- <run>/projects/seeds/docs/d03.md
- <run>/projects/seeds/docs/d04.md
- <run>/projects/seeds/docs/d05.md
- <run>/projects/seeds/docs/d06.md
- <run>/projects/seeds/docs/d07.md
- <run>/projects/seeds/docs/d08.md
- <run>/projects/seeds/docs/d09.md
- <run>/projects/seeds/docs/d10.md
- <run>/projects/seeds/docs/d11.md
- <run>/projects/seeds/docs/d12.md
- <run>/projects/seeds/docs/d13.md
- <run>/projects/seeds/docs/d14.md
- <run>/projects/seeds/docs/d15.md
- <run>/projects/seeds/docs/d16.md
- <run>/projects/seeds/docs/d17.md
- <run>/projects/seeds/docs/d18.md
- <run>/projects/seeds/docs/d19.md
- <run>/projects/seeds/docs/d20.md
- <run>/projects/seeds/docs/d21.md
- <run>/projects/seeds/docs/d22.md
- <run>/projects/seeds/docs/d23.md
- <run>/projects/seeds/docs/d24.md
- <run>/projects/seeds/docs/d25.md
- <run>/projects/seeds/docs/d26.md
- <run>/projects/seeds/docs/d27.md
- <run>/projects/seeds/docs/d28.md
- <run>/projects/seeds/docs/d29.md
- <run>/projects/seeds/docs/d30.md
- <run>/projects/seeds/docs/d31.md
- <run>/projects/seeds/docs/d32.md
- <run>/projects/seeds/docs/d33.md
- <run>/projects/seeds/docs/d34.md
- <run>/projects/seeds/docs/d35.md
- <run>/projects/seeds/docs/d36.md
- <run>/projects/seeds/docs/d37.md
- <run>/projects/seeds/docs/d38.md
- <run>/projects/seeds/docs/d39.md
- <run>/projects/seeds/docs/d40.md
- and 4 more .md files in <run>/projects/seeds/docs

## The Claude memory of the project

The folder <run>/claude-config/projects/<run key>-projects-seeds/memory has 4 files and 8 lines. Each line that is not empty has an ID. Front matter is not here, and no line of `MEMORY.md` that only names a file below. Use the ID to name a line that you drop.

### MEMORY.md

```
m1 # Memory
m2 - tail with no newline
```

### alpha.md

```
m3 Alpha line.
```

### empty.md

```
(empty)
```

### harbors.md

```
m4 ```
m5 {{name}} in a fence
m6 ```
m7   A tab and a ?[31mcolor?[0m.
m8 ## A heading
```

## The last sessions of the project

- <time>  Plan page 7. We keep the tide cache for 6 hours.
  seed-7, gcontext captures it by itself at the next start of Claude Code
- <time>  Plan page 6. We keep the tide cache for 6 hours.
  seed-6, from before the handbook: not captured by itself
- <time>  Plan page 5. We keep the tide cache for 6 hours.
  seed-5, from before the handbook: not captured by itself
- <time>  Evil?[2J `title` # Heading
  seed-4, from before the handbook: not captured by itself
- <time>  Plan page 3. We keep the tide cache for 6 hours.
  seed-3, from before the handbook: not captured by itself
- 1 newer record does not read. See: gcontext inbox seeds --before-since

## The offer for the person

A capture reads one session. It writes what the rules of the handbook ask for, or proposes it in a handbook that reviews. Each capture makes about 2 model calls. All of them together: about 8 model calls for 4 sessions. gcontext starts none of these captures by itself, and you do not start one by yourself. Offer them to the person, with the count of model calls. The commands, the oldest session first:

```
gcontext capture seeds seed-3 --before-since
gcontext capture seeds seed-4 --before-since
gcontext capture seeds seed-5 --before-since
gcontext capture seeds seed-6 --before-since
```
```

### gcontext capture of a session from before since, with no flag

```text
gcontext: No session past in the inbox of before. A session that starts before since of settings.json does not show. See: gcontext inbox before
Take a session from before <time>: gcontext capture before past --before-since
```

### gcontext remember

```text
Added to index.md of the handbook keeps.
Take it back: gcontext undo keeps
```

### gcontext remember while a capture runs

```text
gcontext: A capture or a build runs. Nothing is written. Run the same command again when it ends.
```

### gcontext undo of a remembered line

```text
Undone: the line of gcontext remember in product/cache.md
  product/cache.md
The files are as they were before the change.
```

### gcontext log after gcontext remember

```text
<time>  remembered: Show me in the log.
  written
  product/cache.md +1
```

### gcontext init with the installed package

```text
Handbook fresh is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

### gcontext log of a session with no prompt

```text
<time>  [Request interrupted by user]
  no change: no prompt of the person
  Tokens: 0 (0 calls)
```

### gcontext log of a capture that changed nothing

```text
<time>  Read the weather. We keep the tide cache for 6 hours.
  nothing new for the handbook
  Tokens: 0 (1 call)
```

### gcontext with no word

```text
Handbook opened: <run>/projects/opened/handbook
http://127.0.0.1:64409/#/home/opened
```
