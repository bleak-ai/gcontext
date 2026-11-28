// The proof of the public local version: the local automatic
// capture, the automatic Accept, gcontext undo, the visible start line, and gcontext log. No gcontext serve runs.
//
// No model call: the stub runner answers each call with a fixed text. The stub proves the flow, not the quality of a
// capture. A fake claude is first on PATH and writes each of its calls to a file. The proof fails when that file holds a
// model call (-p). The real uv runs the local embedding.
//
// Since M4 the proof packs the repo (npm pack), installs the tarball in a scratch folder, makes that install read-only, and
// runs every check with its gcontext. Only the checks that name a checkout run the sources: the hooks of an earlier
// install (bin/gcontext-load.js), and the checks 111 to 113. The install takes vite from the npm cache or the registry.
//
// The ways it can fail, written before the code of each milestone. Each one is a check below.
//
// M1, the story: the hooks, the background process, the Accept, undo, the start line, log.
//  1. The SessionEnd or PreCompact hook waits for the capture, or for a lock: it takes 1 second or more.
//  2. The hook ends, and its background process ends with it (no detach, an inherited pipe): no capture runs.
//  3. The capture runs, but the handbook file does not hold the line until a person accepts.
//  4. Two SessionEnd hooks at the same time: one mark is lost, or the two captures run at the same time.
//  5. A mark that comes when the background process has read its marks and is about to end waits for ever.
//  6. The background process finds the lock of the handbook held, and it throws its mark away, or it uses up one of the
//     3 tries.
//  7. A mark whose capture fails runs again at once (a loop), or runs more than 3 times, or never runs again.
//  8. A capture that fails, or a refused Accept (a handbook file changed during the capture), changes a file, or takes
//     the session, or gives no reason in gcontext log.
//  9. A handbook file that a person edits during a capture loses the edit.
// 10. A lost SessionEnd (a killed terminal) is never captured.
// 11. The start captures the current session, or a session that is open in another terminal (its record changed in the
//     last 2 minutes), or a session that gave nothing again and again.
// 12. An automated session (claude -p, every line sdk-cli) makes a model call in the mode two-calls.
// 13. The calls of the capture itself start hooks and captures again: an endless chain.
// 14. The start line does not name the change, names it two times, or says nothing while a capture runs or after one
//     failed.
// 15. The start line of a hook breaks the start text (the rules of use and the root guide).
// 16. gcontext undo does not give back the same bytes, leaves a file that the capture made, or leaves the facts of the
//     capture in the fact index, so the next capture is refused or reads old facts.
// 17. gcontext undo after a manual edit of the same file takes the edit away.
// 18. A second undo takes back the same capture again, not the one before.
// 19. An undo makes the session new again, and the next start captures it again.
// 20. A failed proposal ends the session: gcontext refuses a new capture of it.
// 21. A handbook with "review": true changes with no Accept.
// 22. An old handbook (rules in the state folder, no review key) changes with no Accept, or starts a capture by itself.
// 23. A hook with no handbook, with a broken settings.json, or with input that is not JSON prints a text, exits with a
//     code that is not 0, or writes a file.
// 24. A model call runs, or a file is written outside the temporary folders.
// 25. The log hides a capture, its state, what was dropped, or its tokens, or a capture reads other rules than the file
//     of the key rules.
// 26. A proposal whose call gave no answer (a limit, no login) is accepted as "no change", and the session is lost.
//
// M2, the setup: the rules in the project, the commands without the name, no status line, on, off, remove.
//
// Rules in the project (item 5).
// 27. A new init writes no handbook/rules.md, or no key rules, or no exclude line, or the file does not parse, or
//     --rules <file> goes to another place.
// 28. rules.md of the handbook is in the fact index, in the load tree, in the files that a capture sends to the model, or
//     in the git diff of a capture. The same when the person removes the exclude line.
// 29. A proposal writes, makes, or removes rules.md (also as ./rules.md or RULES.md), and a capture changes its own rules.
// 30. A folder of the handbook that holds its own rules.md (a subject, not the rules) goes out of the index too.
// 31. A second init of an old handbook moves its rules, changes them, or adds the key rules: the handbook then captures and
//     accepts by itself.
// 32. A second init drops a key that the person wrote (rules, review, factIndex, start, capture, exclude, protect), or
//     writes over an edited handbook/rules.md.
// 33. A teammate clones the project: init refuses the folder handbook/, or writes over its rules.md or its files. Or init
//     takes a folder handbook/ that is no gcontext handbook.
// 34. The start text, the setup line, or the seed skill names a rules path that is not the real one, or the start text
//     says that a person accepts each change when the change is accepted by itself, or the other way.
// 35. The start text of an old handbook changes by one byte.
// 36. New handbook of the viewer (a server) gets the new short rules, or its rules go into the handbook folder.
//
// Commands without the name (item 4).
// 37. A command in the project folder, in a folder under it, or behind a link finds no handbook, or finds the handbook of
//     another project whose path starts with the same letters.
// 38. Two handbooks of one project: the command takes one of them. It must stop and name both, and change nothing.
// 39. No handbook: the message does not say what to do, or a state folder that is broken stops the command of a good one.
// 40. A present form with the name does another thing than before, or one word is read as a session when it is a name.
// 41. gcontext init makes no fact index, or fails with no uv, with no network, or with a failed embedding, or makes a
//     model call.
// 42. gcontext doctor fails on a new handbook with no session, or passes with no fact index, with no rules file, or with
//     hooks that find no gcontext.
// 43. A command answers --help with the main help, or runs, or ends with a code that is not 0, or two commands give the
//     same text.
// 44. Init with no gcontext on PATH writes a file before it stops, or stops with --no-load.
// 45. A project with no git gets no line, or more than one line, or init fails there.
//
// The hook command (decided point 2).
// 46. A hook command holds an absolute path of Node or of a checkout, so an update of Node or of gcontext breaks it.
// 47. gcontext hook prints a text, or exits with a code that is not 0, with no name, an unknown name, a missing or broken
//     state folder, the load off, a cwd outside the project, an unknown event, or input that is not JSON.
// 156. The gcontext that the installed hooks find is missing, older, or another program, and a hook ends with a code that is
//     not 0 (2 blocks the prompt or the tool call), or the start does not say that gcontext does not run. The installed
//     hooks of before, with no such end, stay after --on, or --check passes with them.
// 157. A start of a session does not start the page that a person opened before and that ended by itself, or on another
//      port, or opens a browser, or takes 1 second or more. Or it starts a page that no person opened, next to one that
//      runs, after gcontext viewer, after a compaction, or in claude -p. Or two starts at once start two.
// 158. A link in the handbook is read, staged, changed, removed, or followed by Accept or remember. A linked handbook
//      root is refused. A refusal comes after another file changed.
// 159. An operation names a hidden, excluded, non-Markdown, or rules path, or new_file replaces anything in the real
//      handbook. Init takes the project folder or one of its parents as the handbook and writes before it refuses.
// 160. Off forgets its time, on captures a session from the off window, or gives no warning. A waiting mark is lost.
//      One start takes more than five missed sessions, takes the oldest first, or does not say how many wait.
// 161. A capture with no git fails after its model answers, or changes.diff is not empty.
// 162. A claude or uv call runs past its limit, leaves its process group or a lock alive, or gives no clear timeout.
// 163. A reused PID keeps a lock. A broken lock younger than 10 seconds is taken, an older one is kept, or an old-form
//      live lock stops working. Doctor does not name a held lock and its age.
// 164. Init leaves the data folder readable by group or others. A new-style start hook does not repair its mode when the
//      user owns it, or a server process changes the mode.
// 165. The viewer sends a CORS header, lets another Origin use /fs, or omits frame-ancestors 'none'. GCONTEXT_HOSTS and
//      the dev and preview servers stop working.
// 166. A start below the project gives no line, gives more than one line, or starts a capture. README or limits says that
//      sessions from subfolders or git worktrees are captured.
// 167. A missing model answer or handbook waits less than 10 minutes, uses a try, or settles before 20 tries. Another
//      failure gets more than 3 tries.
// 168. Init writes an absolute seed-skill path in AGENTS.md. seed-input --guide misses the skill text or its needed paths.
//      A git project can commit settings.local.json because init did not add it to the local exclude.
// 169. An automatic Accept writes added secret shapes or a private key. The start line or home hides the waiting reason,
//      prints the secret, or limits.md does not warn that a capture can write private facts into git.
// 170. A secret proposal is accepted when the same session ends again, or by gcontext capture with automatic Accept.
// 171. Two waiting changes lose their count when one looks secret. A broken capture status or file breaks the home.
// 172. A session that crosses an off window is hidden because its start, end, or file time is inside the window.
// 173. A message from an off window goes to a capture as pending text or earlier context.
// 174. off without installed hooks opens a window, or repeated off and on save extra or open windows.
// 175. Patient retry is inferred from error words, has a fixed delay, treats timeout as patient, or gives the running line.
// 176. A timeout wrapper loses output, crashes on EPIPE, changes spawn errors, leaves descendants, or ignores a signal.
// 177. A live lock is stolen when ps gives no row, or its start time differs only by a small display drift.
// 178. A link below the handbook is followed when it points back inside, or undo changes one file before it refuses.
// 179. An excluded folder with another letter case is writable on a case-sensitive disk.
// 180. Init or a start changes the mode of an existing data folder used by gcontext serve.
// 181. The catch-up line counts sessions taken in this start, or says that they wait for a later start.
// 182. The no-git capture works only when a fake git executable answers 127, not when git is absent from PATH.
// 48. gcontext hook loads the whole command line, so SessionEnd takes 1 second or more.
// 49. The hooks of an earlier install (bin/gcontext-load.js --config ...) stop to work, or stay next to the new ones after
//     a second init, and each event runs two times.
// 50. Off or remove takes a hook of the user, or of another handbook of the same project, or leaves one of its own.
//
// The status line (item 8).
// 51. Init or on installs a status line with no flag, or replaces the status line of the user.
// 52. A second init takes the status line of a project that has it, or --status-line installs none, or off does not give
//     the line of the user back.
//
// on, off, remove (item 11).
// 53. After off, a session that ends is captured, a waiting mark starts a capture, or the marks are lost. After on, the
//     waiting mark does not run, or a session from the off time is captured.
// 54. Remove deletes a file, touches handbook/, leaves the state folder in place, or writes over an earlier .removed one.
// 55. Remove runs while a capture runs.
// 56. Remove takes a text of the user out of AGENTS.md or .claude/settings.local.json, or the block of another handbook,
//     or deletes one of the two files.
// 57. After remove, a hook that stays somewhere prints a text or makes a state folder, or list, doctor, or the server
//     shows the folder .removed.
// 58. A new init after remove refuses the handbook/ that stayed, or loses its rules.
//
// M3, the first handbook from what exists, and "remember this": seed-input, capture --before-since, remember.
//
// gcontext seed-input (item 7).
// 59. seed-input makes a model call, starts a process or a capture, or writes a file (also a cache, a mark, or a state
//     folder), or it fails before the first session, with no memory folder, with no docs, or with no rules file.
// 60. It leaves out a line of a memory file, shows an empty one, gives two lines one number, does not put MEMORY.md
//     first, or reads the memory of another project, a file that is not Markdown, or a link out of the memory folder.
// 61. It lists a file of the handbook folder (also when the handbook is docs/ or in it), a hidden file, or a file of
//     node_modules as a document, misses README, CLAUDE.md, or AGENTS.md, or lists hundreds of docs with no limit and no
//     count of the rest.
// 62. It does not list the last 5 sessions (of 7), newest first, from before and after since, with title, local time, and
//     session ID. Or one record that does not read, or a record with no message, stops the list or takes one place.
// 63. It offers an automated session (claude -p), the current session, a discarded one, or one that is captured already.
// 64. A command that it prints does not work as it is: no flag for a session from before since, the flag where it is not
//     needed, or a handbook name that the person did not choose.
// 65. The count of model calls is not the one of the capture mode of the handbook, or the text does not say that gcontext
//     starts none of these captures by itself.
// 66. An old handbook (rules in the state folder), a handbook with a package reader, a folder with no handbook, or a
//     handbook of another folder by its name: seed-input fails with no clear message or names wrong paths.
// 67. A title or a memory line with control characters or with Markdown fences breaks the output.
//
// The sessions from before since (decided point 6).
// 68. With no flag, gcontext capture takes a session from before since, or its refusal does not name the flag.
// 69. With the flag, the list shows the session but the capture sees no new message, or takes only the messages after
//     since, or is refused because its source changed.
// 70. The flag changes settings.json, or a later command, hook, or background process of the handbook (the flag stays on).
// 71. The old messages that the flag captured are new again later, with or without the flag, or the new messages of that
//     session are not captured after it.
// 72. gcontext inbox --before-since does not list the old sessions, or inbox with no flag lists them.
// 73. Another command takes the flag and ignores it in silence.
//
// The seed skill and the start text.
// 74. The skill does not name seed-input as the first step, the offer, the tree at the end, or the dropped memory lines
//     with their reasons, or it tells the agent to start a capture, or it names a step that an old handbook, or a gcontext
//     with no seed-input, does not have. Or it loses the way for a new project.
// 75. The start text of a local handbook does not give the command that works, or tells the agent to remember what the
//     person did not ask for. Or the start text of an old handbook changes, or the guard lets a write through.
//
// gcontext remember (item 9).
// 76. The line is not in the file, or is at another place, changes another byte, joins the last line of a file with no
//     newline at its end, the last paragraph, or the last table row, or mixes the line endings.
// 77. A new file has no title, is not Markdown, or goes into a folder that does not exist. A new index.md becomes the guide
//     of a folder.
// 78. It writes outside the handbook: .., an absolute path, ~, a link to a file or a folder, also one that leads back in.
// 79. It writes rules.md (also RULES.md or ./rules.md), an excluded path, a hidden path, a folder, or a file that is not
//     UTF-8 text.
// 80. An empty line, a line with a line break or a control character, or a line that the file has already is written.
// 81. A refusal writes a file, makes a record, leaves a temporary file or a lock, or ends with 0.
// 82. It writes while a capture or a build runs, waits with no limit, or throws the line away with no message.
// 83. A capture that runs loses the line, or the Accept of a proposal writes over it.
// 84. gcontext undo does not give the same bytes back, takes back another change first, leaves a new file, or takes away an
//     edit of the person after it. A second undo takes the line back again.
// 85. The fact index: the next capture does not know the line, is refused, or makes a model call for it, or after the undo
//     the index holds the line for ever.
// 86. gcontext log does not show it, or shows it as a capture, or not as undone. The start line names it.
// 87. A handbook with no change record (old style), a review handbook, or a handbook named on the command line: remember
//     does another thing, or it waits for Accept.
// 88. remember starts a capture, makes a model call, or takes a quote, a dollar sign, or a line that starts with "-" as
//     something else than text.
// 89. A capture that an agent runs inside its Claude Code session looks nested to claude -p, and fails.
//
// M4, the package: npm pack, the install of the tarball, and every check above with the gcontext of that install.
//
// The tarball (item 6).
// 90. The tarball holds a file of dev/, work/, tests/, or docs/, a TypeScript source, a test answer, a source map, an env
//     file, or a path of the machine that made it.
// 91. The tarball misses a prompt, embed.py, a template, the seed skill, a client file, or the built viewer, or one of
//     them has other bytes than the repo. Or a code file of the bundle asks for a file that is not there.
// 92. Two files with one name (prompt.md, context.md, index.md of two folders) are mixed up: a call reads the prompt of
//     another step.
// 93. A code file of the tarball imports or names tsx, or imports a package that the install does not have.
// 94. The package has a run-time dependency that is not vite, or an install script, or the workspace and the overrides
//     of the repo break its install or put the viewer packages in it.
// 95. npm pack packs an old build, or packs with a build that failed, or a file that is gone from the sources stays in
//     the package.
// 96. The build leaves a file that git sees, or needs a file that git does not have.
//
// The install.
// 97. The gcontext of the install does not run: not executable, a link of npm, a folder with a space or a letter such as
//     ü in its path, a folder that the user cannot write in.
// 98. A command, a hook, a background process, or a text that it prints or writes (settings, hooks, AGENTS.md, the start
//     text) uses or names a path of the checkout, or of another gcontext. The seed skill that init names is not in the
//     install, or is not the file of the repo.
// 99. A command of the install fails where the one of a checkout works: a module that loads at run time, a package in
//     CommonJS, a client command (connect), the version.
// 100. The commands and a capture need vite, tsx, or the network to run. A missing vite gives a stack trace, not a clear
//      message of gcontext viewer.
// 101. The SessionEnd hook of the install takes 1 second or more, or a hook loads the whole command line. The background
//      process of the hook starts the wrong file.
// 102. doctor, init, or --on says that the gcontext of the install is another program or another checkout, or names
//      npm link to a person with no checkout. Or a checkout next to the install is not seen as another one.
// 103. The cache of the session rows reads no source files in the bundle, so two versions share one key, or each process
//      has its own key and the cache is never used.
// 104. The API runner (a key, no claude) starts its child process with tsx, or a file that is not there.
// 105. The install writes into its own folder at run time: a cache, a Vite config, a build.
//
// The viewer and the server of the install.
// 106. gcontext viewer does not answer GET / with 200, gives no built script or style, or starts the Vite dev server, or
//      stops when its stdin ends.
// 107. A workspace action fails: the ones of the server process (catalog, the list of handbooks), and the ones of a
//      worker process (a write). A path outside the data folder is readable.
// 108. A text of the page gcontext, or a file of New handbook, is missing in the install.
// 109. gcontext serve builds, or fails, or misses a route of the agents (/agents, /text, /mcp, /hooks of a client, 404 for
//      an unknown address), or gcontext viewer has the routes of serve.
// 110. Ctrl-C or SIGTERM leaves a process, or ends with an error code.
//
// The checkout (a server service, or a developer).
// 111. In a checkout, bin/gcontext.js runs a dist/ that an earlier build left, not the sources. Or a change of the
//      sources is not seen.
// 112. In a checkout, the hooks of an earlier install (bin/gcontext-load.js), gcontext viewer (the dev server), or
//      gcontext serve (it builds, then serves) do another thing than before.
// 113. npm install in a checkout, as the service runs it, does not bring tsx or a package that the sources import.
//
// M5, the documents: the README, the three user pages, manual/advanced/, and each text that names one of them.
//
// The README (item 12).
// 114. The README has more than 80 lines, or more than one first run, or the first run is not the local one (a clone, a
//      server). Its first paragraph changes, or its second one says what is false for a new handbook (a person accepts
//      each change).
// 115. A code block of the README or of a user page holds a command that this proof did not run in that form: another
//      command, another flag, another count of words. Or the install line names another package than the tarball.
// 116. The check of 115 sees no command (no code block, a prompt sign, a comment, two commands on one line), or it takes
//      a command as run that only a refusal or --help ran.
// 117. The README shows an output that gcontext does not print, or a rules path, a settings path, or a start line that is
//      not the real one.
// 118. The README or a user page gives a requirement that is not one, leaves one out (Node, uv, Claude Code), or says
//      that the package is on npm, outside the install line.
//
// The pages of docs/ (item 12).
// 119. manual/ has more than three Markdown files at its top, a page is lost in the move, or a page of manual/advanced/ loses
//      a part that a text links to.
// 120. A relative link of the README, manual/, AGENTS.md, or a README of a client, or its #part, leads to nothing.
// 121. The README or a file of manual/ links into dev/, or names a path of dev/ to the reader.
// 122. A file outside the history (code, viewer, client, skill, template, test, plugin) still names a manual page at its
//      old place, or the curl proof of the conventions reads a file that is not there.
// 123. A new user meets a word that is not for a new user (Preanalyse, fact index, client, MCP, proposal, a word of
//      before) in the README or a user page, or Jev in more than one line, or Jev as a thing that gcontext needs.
// 124. A user page names a command, a flag, or a key of settings.json that gcontext does not have, or gives a default that
//      is not the one of a new init.
// 125. A limit that is fixed is still there (a failed proposal ends the session), or a page says that no capture runs by
//      itself, that a person must accept, or that the rules are in the state folder, with no word of an old handbook.
// 126. A page of manual/ or the README has an en dash or an em dash.
//
// The live test of 2026-11-24.
// 127. The data folder is behind a link (/tmp on a Mac): the change record names the capture by another ID than its mark
//      and its folder, so the start line says +0, names an undone capture, or gcontext log says accepted after an undo. A
//      record that has the earlier form (../../..) stays wrong. The other path of the same data folder makes
//      load --check or doctor fail.
// 128. A session with no prompt of the person (only slash commands, local command output, caveats, meta lines, interrupts,
//      and synthetic lines of Claude Code) makes a model call in a capture mode, or the start line names it, or the log
//      gives no reason, or it runs again at each start. Or a real session stops: a prompt, also with no answer, with an
//      image only, with a command row in front, or with an unknown tag; an answer to AskUserQuestion; a tool call; a text
//      of the model; a command with words that a model gets; a shell line of the person. Or the stop takes the messages
//      that come later, or the prompt that comes with the commands.
// 129. gcontext log says accepted for a capture that changed no file, or hides an Accept that changed one, or an undo.
// 130. seed-input lists front matter or an index line of a file that it lists, or it drops a rule (---) inside a file, a
//      file whose front matter has no end, an index line whose file is not there (or is not listed), or a text with a link.
//      The IDs have a gap, or two runs give two IDs to one line.
// 131. --version or -v fails, prints another version than the package, needs a handbook, or is taken out of a text of
//      remember. The help does not name it.
// 132. A text says another count of model calls than the capture makes, or the count of steps, shortlist, or filter.
//
// The first screen of the viewer, written before its code.
//
// What the screen says.
// 133. A new handbook shows a change, a mark, an Undo, or rules.md as a page. Or the path has no ~, or is not the folder
//      of the handbook.
// 134. After a capture, its entry is not there, or not the first, or has another title, time, file, or count. A session
//      that kept nothing, an automated one, or one with no prompt is an entry. The quiet line counts wrong.
// 135. The map does not mark the file that the newest change made as new, or one that it changed. The mark stays after an
//      undo, is on an older change, or index.md shows as a file and not as a mark of its folder. The row of index.md shows
//      when the same change made another file, or does not show when it is the one file.
// 136. While a capture runs the screen does not say it, or says it after the end, or after its process died.
// 137. An undo in the terminal does not show as undone, or Undo stays on the undone change, or is on two changes, or on
//      one that gcontext undo does not take.
// 138. Undo in the viewer takes another change than gcontext undo, or than the one that the person saw. It writes with no
//      lock, or while a capture runs, or keeps the fact index of the change.
// 139. After a manual edit, Undo takes the edit away, or gives no reason, or another reason than the command.
// 140. The window of a file of a change marks a line that the change did not add, or not one that it added (a list item, a
//      table row, a nested list, front matter, CRLF, a line that moved later), or shows an undone change as the file of
//      now. A path that the change does not have, or out of the handbook, is readable.
// 141. A line of gcontext remember, a direct change, a move, a removed file, an accepted capture of before the records, a
//      change of the rules, or a failed session is missing or wrong. A failed session that ran later with success still
//      shows. Its reason uses a word that a user does not know. The page has not 10 entries, or Older loses one.
// 142. "in your git" shows for an ignored folder, a folder with no git, or a .git that is none, or does not show in a
//      subfolder of a git project. A GIT_DIR of the environment changes the answer.
// 143. An old handbook gets the new screen, an action of it answers, or the catalog of an old handbook or of gcontext
//      serve has another key. Branches of the old page shows another thing.
// 144. A review handbook has no way to the review on the screen.
//
// Live, and safe.
// 145. A start, an end, a failure, an undo in the terminal, or an edit of a file shows later than 2 seconds, or an event
//      comes when nothing changed. A page that closed leaves a watcher.
// 146. A GET, or a page of another origin or host name, undoes a change or reads the events. A home action writes in the
//      handbook or in the state.
//
// gcontext with no word.
// 147. It starts a second server: for a second call, for two calls at once, next to a gcontext viewer, or from another
//      folder of the project. It takes the server of another data folder, or a process that has the port of before.
// 148. It listens on more than 127.0.0.1, or fails when its port is taken, or leaves the command open, or dies with it.
// 149. Outside a project, for an old handbook, or with a flag, it does another thing than before. gcontext viewer changes.
// 150. It opens a browser with GCONTEXT_NO_OPEN, over SSH, or with no display, or opens another address, or fails with no
//      program to open one. A hook or a capture starts it.
// 151. The server does not stop with no page, or stops with an open page or a request, or under a foreground viewer.
// 152. An old server of another version answers after an update.
//
// The screen as markup (no browser), and the texts.
// 153. The markup uses the words capture, proposal, or Accept, or an uppercase label. A part of the design is missing: the
//      tabs, Advanced, the path, the changes, the empty state, the marks, Undone, the status.
// 154. The map puts folders or files in another order when a file grows, folds the new file away, shows the settings row
//      open, or the panel of the visuals.
// 155. The start line does not end with "See it: gcontext" when it names a change, or does in another line. init, the
//      README, the help, the docs, or the seed skill name git diff as the only review, or do not name gcontext.
//
//   npm run e2e:public   writes tests/e2e/artifacts/public/public.md. Exit 0 only when every check passes.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer as httpServer, request as httpRequest } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, networkInterfaces, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";
import { hookLine, NOT_RUNNING } from "./hook-line.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { SettingsFile } from "../../src/gateway/state/settings.js";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-public-")));
const data = join(run, "data"), home = join(run, "home"), claudeConfig = join(run, "claude-config"), tmp = join(run, "tmp"), bin = join(run, "bin"), projects = join(run, "projects");
const claudeCalls = join(run, "claude-calls.txt"), uvCalls = join(run, "uv-calls.txt");
for (const folder of [data, home, claudeConfig, tmp, bin, projects]) mkdirSync(folder, { recursive: true });
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const list = (path: string) => existsSync(path) ? readdirSync(path).filter((name) => name.endsWith(".json")).sort() : [];
const files = (dir: string): string[] => existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort() : [];
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

// The fake claude writes each of its calls. uv is the real one, with a record of what says who started it.
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("fs").appendFileSync(${JSON.stringify(claudeCalls)}, process.argv.slice(2).join(" ") + "\\n");\nif (process.argv[2] === "--version") console.log("0.0.0 (a fake claude)");\nif (process.argv[2] === "auth") console.log('{"loggedIn": true}');\nprocess.exit(process.argv.includes("-p") ? 1 : 0);\n`, { mode: 0o755 });

// The package: npm pack in the repo, and the install of the tarball as npm install -g does it, in a scratch folder with a
// space and a letter outside ASCII in its path. A poisoned dist/ of an earlier build is there first.
const prefix = join(run, "install \u00fc"), pack = join(run, "pack"), installed = join(prefix, "lib/node_modules/@bleak-ai/gcontext"), gcontext = join(prefix, "bin/gcontext");
const inPackage = (path: string) => join(installed, "dist", path);
const main = dirname(spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim());
const npmEnv: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: home, TMPDIR: tmp, npm_config_cache: process.env.npm_config_cache ?? join(homedir(), ".npm"), npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" };
const npm = (cwd: string, extra: NodeJS.ProcessEnv, ...args: string[]) => { const result = spawnSync("npm", args, { cwd, env: { ...npmEnv, ...extra }, encoding: "utf8", timeout: 240000 }); return { code: result.status, out: `${result.stdout}${result.stderr}` }; };
const gitStatus = () => spawnSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" }).stdout;
const tarballs = () => existsSync(pack) ? readdirSync(pack).filter((name) => name.endsWith(".tgz")) : [];
mkdirSync(pack);
const statusBefore = gitStatus();
write(join(repo, "dist/cli.js"), 'console.log("STALE");\n'); write(join(repo, "dist/stale.js"), "\n"); write(join(repo, "dist/src/stale.md"), "\n");
const staleRun = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "--help"], { cwd: run, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, GCONTEXT_DATA_DIR: data } });
write(join(run, "fail.mjs"), 'if ((process.argv[1] ?? "").endsWith("build-package.mjs")) process.exit(3);\n');
const failedPack = { ...npm(repo, { NODE_OPTIONS: `--import=${join(run, "fail.mjs")}` }, "pack", "--pack-destination", pack), tarballs: tarballs().length };
const packed = npm(repo, {}, "pack", "--pack-destination", pack);
if (packed.code !== 0 || tarballs().length !== 1) { console.error(`npm pack: ${packed.out}`); process.exit(1); }
const statusAfter = gitStatus(), tarball = join(pack, tarballs()[0]!);
// No install script runs: none is needed (fsevents, an optional package of vite on a Mac, tries a build with node-gyp).
const put = npm(run, {}, "install", "-g", "--prefix", prefix, "--prefer-offline", "--ignore-scripts", tarball);
if (put.code !== 0 || !existsSync(gcontext)) { console.error(`npm install: ${put.out}`); process.exit(1); }
// A user who cannot write in the folder of the install: the commands of every check run so.
const everything = (dir: string): string[] => [dir, ...readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isSymbolicLink()).map((entry) => join(entry.parentPath, entry.name))];
const writable = (dir: string, on: boolean) => { for (const path of everything(dir)) { const mode = lstatSync(path).mode & 0o777; chmodSync(path, on ? mode | 0o200 : mode & ~0o222); } };
const treeOf = (dir: string) => files(dir).map((file) => `${file} ${createHash("sha256").update(readFileSync(file)).digest("hex")}`).join("\n");
const installedBefore = treeOf(prefix);
writable(prefix, false);
// What the commands and the hooks of the install printed: check 98 looks for a path of a checkout in it.
const said: string[] = [];
// The form of a command: its name, its flags, and the count of its other words. ran: the forms of the commands of the
// install that ended with 0, and not with --help. Check 115 compares the documents with them.
const formOf = (args: string[]) => { const flags = args.filter((arg) => arg.startsWith("--")), valued = flags.filter((flag) => ["--file", "--handbook", "--project", "--rules", "--since", "--reader", "--port", "--mode", "--session"].includes(flag)).length; return [args[0], ...flags.sort(), args.length - 1 - flags.length - valued].join(" "); };
const ran = new Set<string>();
const note0 = (args: string[], code: number | null) => { if (code === 0 && args.length && !args.includes("--help") && !args.includes("-h")) ran.add(formOf(args)); };
const keep = <T extends { out: string; err: string }>(result: T): T => { said.push(result.out, result.err); return result; };
// A program that opens a page writes its words, and opens nothing.
const openCalls = join(run, "open-calls.txt");
for (const name of ["open", "xdg-open"]) writeFileSync(join(bin, name), `#!${process.execPath}\nrequire("fs").appendFileSync(${JSON.stringify(openCalls)}, process.argv.slice(2).join(" ") + "\\n");\n`, { mode: 0o755 });
const realUv = spawnSync("/bin/sh", ["-c", "command -v uv"], { encoding: "utf8" }).stdout.trim();
writeFileSync(join(bin, "uv"), `#!${process.execPath}\nconst e = process.env;\nrequire("fs").appendFileSync(${JSON.stringify(uvCalls)}, JSON.stringify({ background: e.GCONTEXT_BACKGROUND ?? null, claudecode: e.CLAUDECODE ?? null, entrypoint: e.CLAUDE_CODE_ENTRYPOINT ?? null, vertex: e.CLAUDE_CODE_USE_VERTEX ?? null, config: e.CLAUDE_CONFIG_DIR ?? null, data: e.GCONTEXT_DATA_DIR ?? null }) + "\\n");\nconst c = require("child_process").spawn(${JSON.stringify(realUv)}, process.argv.slice(2), { stdio: "inherit" });\nc.on("exit", (code) => process.exit(code ?? 1));\nfor (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => c.kill(s));\n`, { mode: 0o755 });

const clean: NodeJS.ProcessEnv = {};
for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|JEV_|TYPESAFE_|OPENROUTER_|HOME$|TMPDIR$|PATH$|NO_COLOR$)/.test(key)) clean[key] = value;
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
const baseEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  // The gcontext of the install is first. No folder of the packages of a checkout is on the PATH (npm run adds them).
  PATH: [join(prefix, "bin"), bin, ...(process.env.PATH ?? "").split(delimiter).filter((folder) => !folder.endsWith("node_modules/.bin"))].join(delimiter),
  UV_CACHE_DIR: process.env.UV_CACHE_DIR ?? cache("uv"), FASTEMBED_CACHE_PATH: process.env.FASTEMBED_CACHE_PATH ?? cache("fastembed"), UV_PYTHON_INSTALL_DIR: process.env.UV_PYTHON_INSTALL_DIR ?? cache("python"),
  // No proof opens a browser. A viewer of the background ends by itself.
  GCONTEXT_NO_OPEN: "1", GCONTEXT_VIEWER_IDLE_MS: "20000", GCONTEXT_MODEL_PROVIDER: "stub" };
// What a Claude Code session sets around its hooks, and one provider setting that the capture needs.
const sessionEnv = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", CLAUDE_CODE_SSE_PORT: "1234", CLAUDE_CODE_USE_VERTEX: "1" };

// The fixed answers. The quote is in each session of this proof. The proposal adds one line to index.md.
const QUOTE = "We keep the tide cache for 6 hours.";
const ADDED = "- The tide cache keeps the data for 6 hours.";
const extractAnswer = (keep = "project-decision", drop = "one-task") => JSON.stringify({ pieces: [{ id: "tide-cache", text: "The tide cache keeps the data for 6 hours.", type: "decision", line: keep, from: [QUOTE] }], discards: [{ what: "The steps of one task.", line: drop, reason: null }, { what: "A key for local tests.", line: "secret", reason: null }] });
const addAnswer = (text = ADDED, more: object[] = []) => JSON.stringify({ operations: [{ op: "add", file: "index.md", text }, ...more], summary: "Adds the tide cache." });

type Style = "new" | "review" | "old";
const styles: Record<Style, object> = { new: {}, review: { review: true }, old: {} };
let uuid = 0;
// One handbook in its own project, made by the gcontext of the install as a user makes it. old: a handbook of before the local version,
// made by hand, with its rules in the state folder.
class Handbook {
  project: string; state: string; handbook: string; stub: string; keys: string;
  constructor(readonly name: string, style?: Style, readonly own: NodeJS.ProcessEnv = {}) {
    this.project = join(projects, name); this.state = join(data, name); this.handbook = join(this.project, "handbook");
    this.stub = join(run, "stub", name); this.keys = join(this.stub, "keys.txt");
    write(join(this.project, "README.md"), `# ${name}\n\nA page of tides.\n`);
    write(join(this.project, "CLAUDE.md"), "Use short sentences.\n");
    mkdirSync(join(this.project, ".git"), { recursive: true });
    if (style === undefined && existsSync(this.state)) return;
    style ??= "new";
    write(join(this.stub, "extract.txt"), style === "old" ? extractAnswer("technical-decision", "task-steps") : extractAnswer());
    write(join(this.stub, "extract.tokens.json"), JSON.stringify({ input: 2000, output: 200 }));
    write(join(this.stub, "operations.txt"), addAnswer());
    write(join(this.stub, "operations.tokens.json"), JSON.stringify({ input: 800, output: 90 }));
    // Sessions from yesterday on: the proof also makes sessions that ended some minutes ago.
    const since = new Date(Date.now() - 86400000).toISOString();
    if (style === "old") {
      for (const file of files(inPackage("templates/handbook"))) write(join(this.handbook, file.slice(inPackage("templates/handbook").length)), read(file).replaceAll("{{name}}", name));
      write(join(this.state, "settings.json"), JSON.stringify({ handbook: this.handbook, reader: { name: "claude-code", project: this.project }, since, model: "sonnet", grouped: false, exclude: [], protect: [] }, null, 2) + "\n");
      write(join(this.state, "rules.md"), read(inPackage("templates/rules.md")).replaceAll("{{name}}", name));
      this.must("load", name, "--on");
      return;
    }
    this.must("init");
    this.settings({ grouped: false, since, ...styles[style] });
  }
  settings(change: object) { const file = join(this.state, "settings.json"); write(file, `${JSON.stringify({ ...json(file), ...change }, null, 2)}\n`); }
  env(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv { return { ...baseEnv, GCONTEXT_STUB: this.stub, GCONTEXT_STUB_KEYS: this.keys, ...this.own, ...extra }; }
  cli(...args: string[]) {
    const result = spawnSync(process.execPath, [gcontext, ...args], { cwd: this.project, env: this.env(), encoding: "utf8", timeout: 60000 });
    note0(args, result.status);
    return keep({ code: result.status, out: result.stdout ?? "", err: result.stderr ?? "" });
  }
  must(...args: string[]) { const result = this.cli(...args); if (result.code !== 0) throw new Error(`gcontext ${args.join(" ")}: ${result.code} ${result.err} ${result.out}`); return result.out; }
  // The hook command of an event, as Claude Code reads it.
  command(event: string): string | undefined {
    return (json(join(this.project, ".claude/settings.local.json")).hooks?.[event] ?? []).flatMap((group: any) => group.hooks).map((item: any) => String(item.command)).find((item: string) => item.includes("gcontext"));
  }
  // One hook as Claude Code runs it. The process group of the hook dies with it, as in a terminal that closes.
  hook(event: string, session: string, extra: object = {}, env: NodeJS.ProcessEnv = {}, raw?: string): Promise<{ code: number | null; out: string; err: string; ms: number; json: any }> {
    const command = this.command(event) ?? this.command("SessionStart")!;
    const input = raw ?? JSON.stringify({ session_id: session, transcript_path: this.record(session), cwd: this.project, hook_event_name: event, ...(event === "SessionStart" ? { source: "startup" } : event === "SessionEnd" ? { reason: "prompt_input_exit" } : {}), ...extra });
    return new Promise((done) => {
      const started = performance.now();
      const child = spawn("/bin/sh", ["-c", command], { cwd: this.project, env: this.env({ ...sessionEnv, ...env }), stdio: ["pipe", "pipe", "pipe"], detached: true });
      let out = "", err = "";
      child.stdout.on("data", (part) => { out += part; });
      child.stderr.on("data", (part) => { err += part; });
      child.stdin.on("error", () => {});
      child.on("close", (code) => {
        const ms = performance.now() - started;
        try { process.kill(-child.pid!, "SIGKILL"); } catch { /* the group is gone */ }
        let value: any; try { value = JSON.parse(out); } catch { value = undefined; }
        done(keep({ code, out, err, ms, json: value }));
      });
      child.stdin.end(input);
    });
  }
  end(session: string) { return this.hook("SessionEnd", session); }
  // A start of another session, so it captures what waits. The answer: the start line.
  async start(session = `s-${++uuid}`): Promise<string> { const result = await this.hook("SessionStart", session); lines.push(result.json?.systemMessage ?? ""); return result.json?.systemMessage ?? ""; }
  record(session: string) { return join(claudeConfig, "projects", this.project.replace(/[^a-zA-Z0-9]/g, "-"), `${session}.jsonl`); }
  // The messages of a session, after the start time of the handbook. old: minutes since its last change.
  say(session: string, words: string, options: { old?: number; entrypoint?: string } = {}) {
    const at = () => new Date(Date.now() + ++uuid * 10).toISOString();
    const entry = (type: string, content: unknown) => `${JSON.stringify({ uuid: `u${++uuid}`, sessionId: session, type, cwd: this.project, timestamp: at(), gitBranch: "main", ...(options.entrypoint && { entrypoint: options.entrypoint }), message: { role: type, content } })}\n`;
    write(this.record(session), read(this.record(session)) + entry("user", `${words} ${QUOTE}`) + entry("assistant", [{ type: "text", text: `Done: ${words}` }]));
    const time = new Date(Date.now() - (options.old ?? 0) * 60000);
    utimesSync(this.record(session), time, time);
  }
  get index() { return read(join(this.handbook, "index.md")); }
  auto(...parts: string[]) { return join(this.state, "auto", ...parts); }
  waits() { return list(this.auto()).map((name) => json(this.auto(name))); }
  settled() { return list(this.auto("settled")).map((name) => json(this.auto("settled", name))); }
  ofSession(session: string) { return this.settled().filter((mark) => mark.session === session); }
  captures(session: string) { const folder = join(this.state, "traces", session); return existsSync(folder) ? readdirSync(folder).filter((name) => name.startsWith("capture-")).sort().map((name) => join(folder, name)) : []; }
  // none: the capture folder has no status file yet.
  status(session: string) { return this.captures(session).map((dir) => { try { return json(join(dir, "addition/status.json")).status; } catch { return "none"; } }); }
  calls() { return read(this.keys).split("\n").filter(Boolean).length; }
  row(session: string) { return this.must("inbox", this.name).split("\n").find((line) => line.trim().endsWith(session))?.trim().split(" ")[0]; }
  busy() { const lock = this.auto("lock"); if (!existsSync(lock)) return false; try { process.kill(json(lock).pid, 0); return true; } catch { return false; } }
  // Waits until the background process is done: no worker, no running mark, and no mark that no worker tried.
  async idle(ms = 60000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
      if (!this.busy() && !list(this.auto("running")).length && !list(this.auto("start")).length && !this.waits().some((mark) => !mark.tries && !mark.patientTries)) { await sleep(150); if (!this.busy()) return; }
    }
    throw new Error(`${this.name}: the background process is not done: ${JSON.stringify(this.waits())} ${read(this.auto("log.txt"))}`);
  }
  async until(what: string, test: () => boolean, ms = 30000) { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (test()) return; throw new Error(`${this.name}: not ${what} in ${ms} ms. ${read(this.auto("log.txt"))}`); }
  ledger() { return json(join(this.state, "fact-index/facts.json")); }
}
const lines: string[] = [];

const TITLES: Record<number, string> = {
  1: "SessionEnd and PreCompact end in less than 1 second, also while the worker and the handbook are locked",
  2: "The background process lives on after the hook and its process group are gone",
  3: "The handbook file holds the line of the capture, with no Accept",
  4: "Two SessionEnd hooks at the same time give two captures, one after the other, and no mark is lost",
  5: "A mark that comes when the background process is about to end does not wait",
  6: "The lock of the handbook is held: the mark stays with no try, and the next hook captures it",
  7: "A failed capture does not run again at once, runs again at the next start, at most 3 times, and runs again with success when it can",
  8: "A failed capture, and a refused Accept, change no file, do not take the session, and give the reason in gcontext log",
  9: "A handbook file that a person edits during a capture keeps the edit",
  10: "A missed session is captured at the next start",
  11: "A start does not capture its own session, a session open in another terminal, or a session that failed 3 times",
  12: "An automated session makes no model call in the two-calls mode",
  13: "What the capture starts has the guard variable and no session variable, and a hook with it does nothing",
  14: "The start line names each change one time, says that a capture runs, says that one failed, and is not there when nothing happened",
  15: "The start text stays as it was next to the start line",
  16: "gcontext undo gives the same bytes back, removes a file that the capture made, and puts the fact index back, so the next capture runs",
  17: "gcontext undo after a manual edit of the same file refuses, names the file, and changes nothing; during a capture it refuses too",
  18: "A second undo takes back the capture before",
  19: "An undone session stays captured",
  20: "A failed proposal, or a capture whose process died, does not end the session",
  21: "A handbook with \"review\": true waits for Accept, and undo takes the Accept back",
  22: "An old handbook (rules in the state folder, no key) behaves as before",
  23: "A hook with no handbook, broken settings, or bad input prints nothing, exits 0, and writes no file",
  24: "No model call ran, and no file is outside the temporary folders",
  25: "gcontext log shows the captures with their state, lines, dropped items, and tokens; gcontext capture accepts by itself; the key rules names the rules file",
};
TITLES[26] = "A proposal whose call gave no answer is not accepted as no change: the session runs again at the next start";
Object.assign(TITLES, {
  27: "A new init writes handbook/rules.md, the key rules, and the exclude line; --rules goes there too",
  28: "rules.md is not in the fact index, the load tree, the calls, or the git diff of a capture, also with no exclude line",
  29: "No operation of a proposal writes, makes, or removes rules.md",
  30: "A rules.md in a folder of the handbook is a handbook file",
  31: "A second init of an old handbook moves and changes nothing",
  32: "A second init keeps every key of settings.json and the edited rules",
  33: "A clone of a teammate works with gcontext init; a folder that is no handbook stops it",
  34: "The start text, the setup line, and the seed skill name the real rules file, and say who accepts",
  35: "The start text of an old handbook is the same, byte for byte",
  36: "New handbook of the viewer keeps its rules and their place",
  37: "A command with no name finds the handbook of the folder",
  38: "Two handbooks of one project: the command stops and names both",
  39: "No handbook for the folder: the message says what to do",
  40: "Every form with the name still works",
  41: "init makes the fact index by code, and a uv problem does not stop it",
  42: "doctor passes on a new handbook and fails on a missing index, rules, hooks, or gcontext",
  43: "Each command answers --help with its own text",
  44: "init writes nothing when the hooks would not find gcontext",
  45: "A project with no git gets one line",
  46: "The hook commands hold no path",
  47: "gcontext hook prints nothing and exits 0 on any failure",
  48: "gcontext hook loads little and ends in less than 1 second",
  49: "The hooks of an earlier installation work, and the next init or on replaces them",
  50: "off and remove take only the hooks that they own",
  51: "No status line by default",
  52: "--status-line installs the status line, a second init keeps it, and off gives the line of the user back",
  53: "off stops automatic capture, keeps waiting marks, and on runs only those marks",
  54: "remove deletes nothing and does not touch the handbook",
  55: "remove refuses while a capture runs",
  56: "remove takes only its own block out of AGENTS.md and CLAUDE.md",
  57: "After remove, a hook that stays does nothing, and nothing shows .removed",
  58: "init after remove uses the handbook that stayed",
  59: "gcontext seed-input writes nothing, starts nothing, and works with nothing to show",
  60: "seed-input shows each memory line one time, with an ID",
  61: "seed-input lists the documents of the project, not the handbook",
  62: "seed-input lists the last 5 sessions, from before and after since",
  63: "seed-input offers no automated, current, discarded, or captured session",
  64: "Each command of seed-input works as it is",
  65: "seed-input says the count of model calls, and that gcontext starts none",
  66: "seed-input works for an old handbook, a package handbook, and a name",
  67: "No title and no memory line breaks the output of seed-input",
  68: "A capture of a session from before since is refused, and the refusal names the flag",
  69: "capture --before-since takes all messages of the session",
  70: "The flag stays in its own run",
  71: "Messages that the flag captured count as captured later",
  72: "inbox --before-since lists the old sessions",
  73: "No other command takes the flag",
  74: "The seed skill names seed-input, the offer, the tree, and the dropped lines",
  75: "The start text of a local handbook gives the remember command, an old one does not, and the guard asks as before",
  76: "gcontext remember changes only the end of the file",
  77: "remember makes a Markdown file with a title, in a folder that is there",
  78: "remember does not write out of the handbook",
  79: "remember does not write the rules, an excluded path, or a file that is no text",
  80: "remember refuses an empty line, a line break, and a line that is there",
  81: "A refusal of remember leaves nothing",
  82: "While a capture runs, remember waits 5 seconds and refuses",
  83: "A capture and remember at the same time lose no line",
  84: "gcontext undo takes a remembered line back, byte for byte",
  85: "The fact index knows a remembered line after the next capture, and not after the undo",
  86: "gcontext log shows a remembered line, the start line does not",
  87: "remember works in a review handbook, an old handbook, and by name",
  88: "remember takes the line as text and makes no model call",
  89: "A capture inside a Claude Code session is no nested session",
  90: "The tarball holds the package only: nothing of dev/, work/, tests/, docs/, no source, and no path of this machine",
  91: "The tarball holds each prompt, embed.py, template, client file, the seed skill, and the built viewer, with the bytes of the repo",
  92: "Each call reads its own prompt file",
  93: "No code file of the tarball names tsx, or imports a package that is not vite",
  94: "vite is the one dependency, with no install script of gcontext",
  95: "npm pack builds again, drops old files, and fails when the build fails",
  96: "The build leaves nothing that git sees, and takes no data file that git does not have",
  97: "The install runs: a folder with a space and ü, a link, not writable",
  98: "Nothing names or uses a checkout, and init gives AGENTS.md the portable seed guide command",
  99: "The commands that load code at run time work in the install",
  100: "With no vite and no node_modules, all but the viewer works, and the viewer says what is missing",
  101: "The background process of a hook of the install is the install",
  102: "doctor knows this install, another install, and a checkout, and names npm install -g",
  103: "The cache of the session rows has the key of this build, and a second listing uses it",
  104: "The API runner starts its built child process",
  105: "Nothing was written in the folder of the install",
  106: "gcontext viewer answers GET / with the built page, with no dev server",
  107: "The workspace actions work, in the server process and in a worker, and no other file is readable",
  108: "The viewer shows every text of gcontext and makes a handbook with the starter files",
  109: "gcontext serve answers the routes of the agents, and gcontext viewer does not",
  110: "SIGINT and SIGTERM end the viewer and the server with 0 and leave no process",
  111: "A checkout runs its sources, not a dist/",
  112: "In a checkout, gcontext viewer is the dev server, and gcontext serve builds",
  113: "npm install in a checkout brings every package that the sources import",
  114: "The README has at most 80 lines and one first run, the local one",
  115: "Each command of the README runs, in its order, with the installed package; the user pages name no other form",
  116: "The check of the commands sees every command line, and counts only a run with success",
  117: "The outputs and the paths of the README are the real ones",
  118: "The requirements of the README are the ones that doctor checks",
  119: "manual/ has three pages at its top, and manual/advanced/ has the rest",
  120: "Each relative link of the README, the docs, AGENTS.md, and the clients leads to its file and its part",
  121: "The README and the docs name nothing of dev/",
  122: "No file names a page of the manual at its old place",
  123: "A new user meets no word of the advanced parts, and Jev in one line",
  124: "The settings, the defaults, and the rules of manual/configuration.md are the real ones",
  125: "No page has a limit that is fixed, or the flow of before",
  126: "No en dash and no em dash in the README and the docs",
  127: "A data folder behind a link: undo, log, the start line, and load --check know the capture, also with a record of the earlier form",
  128: "A session with no prompt of the person makes no model call, and each real session is captured",
  129: "gcontext log says that a capture had nothing new for the handbook",
  130: "seed-input leaves out front matter and the index lines of the files that it lists",
  131: "gcontext --version and -v print the version of the package",
  132: "Each text says the count of model calls that the capture makes",
  133: "The first screen of a new handbook: the folder with ~, no change, no mark, no rules.md",
  134: "After a session, the first entry has its title, time, files, and counts; sessions that kept nothing are one quiet line",
  135: "The map marks what the newest change made and changed; index.md marks its folder and has no row next to a new file",
  136: "The screen says that a session is read, only while it is",
  137: "An undo in the terminal shows, and Undo moves to the change that gcontext undo takes next",
  138: "Undo in the viewer is gcontext undo: the change that the person saw, with the lock, and the fact index back",
  139: "After a manual edit, Undo refuses with the words of the command, and nothing changes",
  140: "The window of a file marks the added lines, and shows the saved text of an undone change",
  141: "Remembered lines, direct changes, accepted sessions of before, and failed sessions show; 10 entries, then Older",
  142: "In your git, or not in git",
  143: "An old handbook and gcontext serve are as before",
  144: "A review handbook names the changes that wait",
  145: "The screen is live: each change gives an event in less than 2 seconds, and nothing gives none",
  146: "No GET and no other page changes anything, and reading writes nothing",
  147: "gcontext starts one viewer and uses the one that runs",
  148: "The viewer of gcontext listens on 127.0.0.1 only, on another port when its port is taken, and outlives the command",
  149: "Outside a project, in an old handbook, and with a word, gcontext is as before",
  150: "The browser opens the page only where there is one, and no hook starts a viewer that nobody opened",
  151: "The viewer stops by itself with no page and no request, and gcontext viewer does not",
  152: "A viewer of another version makes place",
  153: "The markup of the screen has every part of the design and none of the words that it does not use",
  154: "The map keeps its order, shows a marked file of a folded list, and hides its settings and the visuals panel",
  155: "The start line, init, the help, the README, the docs, and the seed skill name gcontext",
  156: "A missing, older, or other gcontext never blocks Claude Code, and the start says it",
  157: "The start of a session starts the page again on its port, with no browser, only when a person opened it before",
  158: "Links are absent from a capture and no handbook write follows one",
  159: "Every named write path is Markdown, visible, included, outside the rules, and new when new_file says so",
  160: "Off windows stay out, a waiting mark runs, and each start catches at most five newest sessions",
  161: "A capture works with no git and writes an empty changes.diff",
  162: "Claude and uv time out, kill their process groups, and release the locks",
  163: "Locks detect reused processes and old broken files, keep the old form, and doctor names a held lock",
  164: "Init and a local start keep the data folder private, but serve does not change it",
  165: "The viewer has no CORS header, protects fs by Origin, and denies framing",
  166: "A session below the project is not captured and the user is told where to start",
  167: "Unavailable model calls and missing handbook files wait for 20 patient tries, other failures get three",
  168: "Init keeps absolute skill paths out, seed-input --guide is complete, and git locally excludes the hook settings",
  169: "Added secrets stop automatic Accept and the start line, home, and limits explain why"
});
Object.assign(TITLES, {
  170: "Every automatic Accept keeps a secret proposal waiting, also after a second end and from gcontext capture",
  171: "Waiting text keeps its count and the home survives an unreadable capture",
  172: "Off windows filter messages, not sessions that cross them",
  173: "Off-window messages are absent from pending text and model context",
  174: "Off and on change windows only when their hooks are installed and only once",
  175: "Patient retries use structural causes, exponential waits, and a clear waiting line",
  176: "Process limits preserve output and errors, handle EPIPE and signals, and kill descendants",
  177: "Locks tolerate ps time drift and stay held when ps cannot describe a live process",
  178: "Every link below the handbook is refused before Accept, remember, and undo write",
  179: "Excluded paths are compared without letter case",
  180: "Existing server data keeps its mode while new local data becomes private",
  181: "The catch-up line counts only older sessions left after this start",
  182: "A capture works when PATH has no git executable"
});
type Result = { ok: boolean; notes: string[]; error?: string };
const results = new Map<number, Result>();
// GCONTEXT_CHECKS=133-157 runs these checks only, and writes no artifact. Some checks need the ones before them.
const [onlyFrom, onlyTo] = (process.env.GCONTEXT_CHECKS ?? "").split("-").map(Number);
async function check(n: number, body: (note: (text: string) => void) => Promise<void> | void) {
  if (onlyFrom && (n < onlyFrom || n > (onlyTo ?? onlyFrom))) return;
  const notes: string[] = [], started = Date.now();
  try { await body((text) => notes.push(text)); results.set(n, { ok: true, notes }); }
  catch (error) { results.set(n, { ok: false, notes, error: message(error) }); }
  console.log(`${results.get(n)!.ok ? "ok  " : "FAIL"} ${n}. ${TITLES[n]} (${((Date.now() - started) / 1000).toFixed(1)} s)${results.get(n)!.error ? `\n     ${results.get(n)!.error}` : ""}`);
}
const ensure = (ok: unknown, text: string) => { if (!ok) throw new Error(text); };
const outputs: Array<[string, string]> = [];

// A run of the command in a folder, with another environment.
const runIn = (cwd: string, env: NodeJS.ProcessEnv, ...args: string[]) => {
  const result = spawnSync(process.execPath, [gcontext, ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  note0(args, result.status);
  return keep({ code: result.status, out: result.stdout ?? "", err: result.stderr ?? "" });
};
// The sources of this checkout, for what an earlier install and the maintainer run.
const fromCheckout = (cwd: string, env: NodeJS.ProcessEnv, ...args: string[]) => {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  return { code: result.status, out: result.stdout ?? "", err: result.stderr ?? "" };
};
// The text of every file under a folder, by path.
const bytes = (...dirs: string[]) => JSON.stringify(dirs.flatMap(files).map((file) => [file, readFileSync(file).toString("base64")]));
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const folderOf = (name: string, git = true) => { const dir = join(projects, name); write(join(dir, "README.md"), `# ${name}\n`); if (git) mkdirSync(join(dir, ".git"), { recursive: true }); return dir; };
// A PATH with some of the commands of this proof, and Node.
const pathWith = (label: string, ...names: string[]) => {
  const dir = join(run, "paths", label); mkdirSync(dir, { recursive: true });
  symlinkSync(process.execPath, join(dir, "node"));
  for (const name of names) symlinkSync(name === "gcontext" ? gcontext : join(bin, name), join(dir, name));
  return `${dir}${delimiter}/usr/bin${delimiter}/bin`;
};
const hooksOf = (project: string): Array<[string, any]> => Object.entries(json(join(project, ".claude/settings.local.json")).hooks ?? {}).flatMap(([event, groups]) => (groups as any[]).flatMap((group) => group.hooks.map((item: any) => [event, item] as [string, any])));
const shell = (command: string, input: object | string, cwd: string, env: NodeJS.ProcessEnv = baseEnv) => {
  const result = spawnSync("/bin/sh", ["-c", command], { cwd, env, input: typeof input === "string" ? input : JSON.stringify(input), encoding: "utf8", timeout: 20000 });
  if (!command.includes(repo)) keep({ out: result.stdout, err: result.stderr });
  return { code: result.status, out: result.stdout, err: result.stderr };
};
const silentRun = (result: { code: number | null; out: string; err: string }, label: string) => ensure(result.code === 0 && result.out === "" && result.err === "", `${label}: ${result.code} ${result.out} ${result.err}`);
const word = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

const homeBefore = files(home);
const tides = new Handbook("tides");
const start0 = tides.index;

await check(2, async (note) => {
  ensure(tides.command("SessionEnd"), "no SessionEnd hook");
  const groups = json(join(tides.project, ".claude/settings.local.json")).hooks;
  const timeout = (event: string) => groups[event].at(-1).hooks[0].timeout;
  ensure(timeout("SessionEnd") === 10 && timeout("PreCompact") === 10 && timeout("SessionStart") === 15, `timeouts ${timeout("SessionEnd")} ${timeout("PreCompact")} ${timeout("SessionStart")}`);
  tides.say("t1", "Add the tide cache.");
  const end = await tides.end("t1");
  ensure(end.code === 0 && end.out === "" && end.err === "", `SessionEnd: ${end.code} ${end.out} ${end.err}`);
  await tides.until("a mark", () => tides.waits().length + list(tides.auto("running")).length + tides.settled().length === 1);
  await tides.idle();
  ensure(tides.captures("t1").length === 1, `${tides.captures("t1").length} captures of t1. ${read(tides.auto("log.txt"))}`);
  note("The hook command of .claude/settings.local.json ran through /bin/sh in its own process group. The group got SIGKILL when the hook ended. The capture ran after that.");
});
await check(3, (note) => {
  ensure(tides.status("t1").join() === "accepted", `status ${tides.status("t1")}`);
  ensure(tides.index === `${start0}${start0.endsWith("\n") ? "" : "\n"}${ADDED}\n` || tides.index.includes(ADDED), "the line is not in index.md");
  ensure(json(join(tides.captures("t1")[0]!, "automatic.json")).agent === "local", "no automatic.json");
  note(`index.md holds "${ADDED}". No accept command ran.`);
});
await check(14, async (note) => {
  const first = await tides.start(); await tides.idle();
  ensure(/^gcontext: captured "Add the tide cache\.[^"]*": index\.md \+2\. See it: gcontext$/.test(first), `the first line: ${first}`);
  const second = await tides.start(); await tides.idle();
  ensure(second === "", `the second line: ${second}`);
  write(join(tides.stub, "extract.delay.txt"), "2500");
  tides.say("t2", "Sort the harbors.");
  write(join(tides.stub, "operations.txt"), addAnswer("- Harbors sort by name."));
  await tides.end("t2");
  await tides.until("running", () => list(tides.auto("running")).length === 1);
  const during = await tides.start();
  ensure(during === "gcontext: a capture runs now.", `during: ${during}`);
  await tides.idle();
  write(join(tides.stub, "extract.delay.txt"), "0");
  // Two starts at once: the change is named one time in all.
  const pair = await Promise.all([tides.start(), tides.start()]);
  ensure(pair.filter((line) => line.includes("index.md +")).length === 1, `two starts: ${JSON.stringify(pair)}`);
  await tides.idle();
  const headless = await tides.hook("SessionStart", "h1", {}, { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" });
  ensure(headless.json?.systemMessage === undefined && !list(tides.auto("start")).length, "a headless run got a line or made a start");
  // A normal failure: the proposal answer is not valid JSON.
  renameSync(join(tides.stub, "operations.txt"), join(tides.stub, "kept.txt"));
  write(join(tides.stub, "operations.txt"), "not JSON\n");
  tides.say("t-fail", "Name the stations.");
  await tides.end("t-fail"); await tides.idle();
  const failed = await tides.start(); await tides.idle();
  ensure(/^gcontext: the last capture failed: gcontext log tides\. A capture runs now\.$/.test(failed), `failed: ${failed}`);
  renameSync(join(tides.stub, "operations.txt"), join(tides.stub, "bad.txt")); renameSync(join(tides.stub, "kept.txt"), join(tides.stub, "operations.txt"));
  await tides.start(); await tides.idle();
  ensure(tides.status("t-fail").at(-1) === "accepted", `t-fail: ${tides.status("t-fail")}`);
  const back = await tides.start(); await tides.idle();
  ensure(/index\.md \+\d/.test(back) && !/failed/.test(back), `after the retry: ${back}`);
  // Nothing new for the handbook.
  write(join(tides.stub, "extract.txt"), JSON.stringify({ pieces: [], discards: [] }));
  tides.say("t-empty", "Read the weather page.");
  await tides.end("t-empty"); await tides.idle();
  write(join(tides.stub, "extract.txt"), extractAnswer());
  const empty = await tides.start(); await tides.idle();
  ensure(empty === "gcontext: read 1 session, nothing new for the handbook.", `empty: ${empty}`);
  const compact = await tides.hook("SessionStart", "t1", { source: "compact" });
  ensure(compact.json?.systemMessage === undefined, "a start after a compaction gives a line");
  for (const [label, line] of [["after one capture", first], ["at the next start", second || "(no line)"], ["while a capture runs", during], ["after a failure", failed], ["after the retry", back], ["after a session with nothing", empty]]) outputs.push([`Start line, ${label}`, line!]);
  note("Two starts at the same time named the change one time. A headless start (claude -p) took no line.");
});
await check(15, async (note) => {
  const plain = await tides.hook("SessionStart", "p1"); await tides.idle();
  ensure(plain.json?.hookSpecificOutput?.hookEventName === "SessionStart" && plain.json.systemMessage === undefined, `plain: ${plain.out}`);
  tides.say("t3", "Write the moon page.");
  await tides.end("t3"); await tides.idle();
  const lined = await tides.hook("SessionStart", "p2"); await tides.idle();
  const text = (value: any) => value.hookSpecificOutput.additionalContext.split("### index.md")[0];
  ensure(lined.json?.systemMessage?.includes("index.md +"), `lined: ${lined.out}`);
  ensure(text(lined.json) === text(plain.json) && lined.json.hookSpecificOutput.additionalContext.includes(ADDED.slice(2)) , "the start text changed");
  const tree = tides.cli("load", "tides", "--mode", "tree");
  ensure(tree.code === 0, tree.err);
  tides.say("t4", "Write the sun page.");
  await tides.end("t4"); await tides.idle();
  const joined = await tides.hook("SessionStart", "p3"); await tides.idle();
  const parts = String(joined.json?.systemMessage).split("\n");
  ensure(parts.at(-1)!.startsWith("gcontext: captured") && parts.length > 1, `tree message: ${joined.json?.systemMessage}`);
  tides.must("load", "tides", "--on");
  note("The start text before the root guide is the same with and without a line. In the mode tree, the line comes after the message of the mode.");
});

await check(1, async (note) => {
  // The worker lock and the handbook lock are held by this proof.
  const held = JSON.stringify({ pid: process.pid, time: new Date().toISOString() });
  write(tides.auto("lock"), held); write(join(tides.state, "lock"), held);
  tides.say("t1", "One more word.");
  const times: number[] = [];
  for (const event of ["SessionEnd", "PreCompact", "SessionEnd", "PreCompact"]) { const result = await tides.hook(event, "t1"); ensure(result.code === 0 && result.err === "", `${event}: ${result.code} ${result.err}`); times.push(result.ms); }
  ensure(tides.waits().length === 4, `${tides.waits().length} marks`);
  ensure(times.every((ms) => ms < 1000), `times: ${times.map((ms) => ms.toFixed(0)).join(", ")} ms`);
  console.log(`     hook times: ${times.map((ms) => ms.toFixed(0)).join(", ")} ms`);
  renameSync(tides.auto("lock"), tides.auto("lock.proof")); renameSync(join(tides.state, "lock"), join(tides.state, "lock.proof"));
  await tides.start(); await tides.idle();
  ensure(tides.waits().length === 0, "the marks did not settle");
  ensure(tides.ofSession("t1").filter((mark) => mark.state === "nothing").length === 3, `t1: ${JSON.stringify(tides.ofSession("t1").map((mark) => mark.state))}`);
  note("4 hooks, each under 1000 ms. Then the 4 marks gave one capture; the other 3 had no new message.");
});

await check(4, async (note) => {
  const h = new Handbook("harbors");
  write(join(h.stub, "extract.delay.txt"), "800");
  h.say("a", "Plan the page."); h.say("b", "Draw the curve.");
  await Promise.all([h.end("a"), h.end("b")]);
  await h.idle();
  ensure(h.status("a").join() === "accepted" && h.status("b").join() === "accepted", `${h.status("a")} ${h.status("b")} ${read(h.auto("log.txt"))}`);
  const [first, second] = ["a", "b"].map((session) => ({ mark: h.ofSession(session)[0], start: json(join(h.captures(session)[0]!, "trace.json")).startedAt as string })).sort((x, y) => x.start.localeCompare(y.start));
  ensure(second!.start >= first!.mark.ended, `the second capture started at ${second!.start}, the first ended at ${first!.mark.ended}`);
  ensure(h.settled().length === 2 && h.index.split(ADDED).length === 3, "a mark is lost");
  note("Both sessions are accepted. The second capture started after the first mark ended.");
});
await check(5, async (note) => {
  const h = new Handbook("gaps");
  // Marks with no work: the background process is at its end again and again while new ones come.
  for (let i = 0; i < 14; i++) { h.say(`g${i}`, "x"); write(h.record(`g${i}`), `${JSON.stringify({ type: "summary", summary: "no message" })}\n`); }
  for (let i = 0; i < 14; i++) { void h.end(`g${i}`); await sleep(i < 6 ? 120 : 330); }
  await sleep(2500);
  await h.idle();
  ensure(h.settled().length === 14 && !h.waits().length, `${h.settled().length} settled, ${h.waits().length} wait`);
  note("14 hooks, 0.1 to 0.3 s apart, while the background process ended and started again: 14 settled marks, none waits.");
});
await check(6, async (note) => {
  const h = new Handbook("locked");
  h.say("l1", "Plan the lock.");
  write(join(h.state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  await h.end("l1");
  await h.until("the note of the held lock", () => read(h.auto("log.txt")).includes("the handbook is locked"));
  await h.until("the end of the worker", () => !h.busy());
  ensure(h.waits().length === 1 && h.waits()[0].tries === 0 && !h.captures("l1").length && h.calls() === 0, `mark: ${JSON.stringify(h.waits())}`);
  renameSync(join(h.state, "lock"), join(h.state, "lock.proof"));
  h.say("l2", "Open the lock.");
  await h.end("l2"); await h.idle();
  ensure(h.status("l1").join() === "accepted" && h.ofSession("l1")[0].tries === 1, `l1: ${h.status("l1")}`);
  note("The mark waited with tries 0. The next SessionEnd, of another session, captured both.");
});
await check(7, async (note) => {
  const h = new Handbook("retries");
  const fixedExtract = read(join(h.stub, "extract.txt"));
  write(join(h.stub, "extract.txt"), "A fixed answer that is not JSON.");
  h.say("r1", "Plan the retry.", { old: 10 });
  await h.end("r1"); await h.idle();
  ensure(h.waits().length === 1 && h.waits()[0].tries === 1, `after the end: ${JSON.stringify(h.waits())}`);
  const calls = h.calls();
  // Another end starts a worker. It does not touch the failed mark.
  await h.end("no-such-session"); h.say("r-none", "x"); write(h.record("r-none"), "{}\n"); await h.end("r-none"); await h.idle();
  ensure(h.calls() === calls && h.waits()[0].tries === 1, "the failed mark ran with no start");
  await h.start(); await h.idle(); ensure(h.waits()[0]?.tries === 2, `start 1: ${JSON.stringify(h.waits())}`);
  const log = h.must("log");
  ensure(/failed: .*\n {2}try 2 of 3, runs again at the next start/.test(log), `log: ${log}`);
  await h.start(); await h.idle(); ensure(!h.waits().length && h.ofSession("r1")[0]?.state === "failed" && h.ofSession("r1")[0].tries === 3, `start 2: ${JSON.stringify(h.settled())}`);
  const after = h.calls();
  await h.start(); await h.idle();
  ensure(h.calls() === after && h.captures("r1").length === 3, `a fourth try: ${h.calls()} calls, ${h.captures("r1").length} captures`);
  // New messages: the session gets a new mark at a start, and it works now.
  write(join(h.stub, "extract.txt"), fixedExtract);
  h.say("r1", "Now it works.", { old: 10 });
  await h.start(); await h.idle();
  ensure(h.status("r1").at(-1) === "accepted", `r1: ${h.status("r1")}`);
  // A mark whose process died is waiting again, and its try counts.
  h.say("r2", "Kill the capture.");
  write(join(h.stub, "extract.delay.txt"), "20000");
  await h.end("r2");
  await h.until("the capture runs", () => h.calls() >= 0 && list(h.auto("running")).length === 1 && h.captures("r2").length === 1);
  process.kill(json(h.auto("lock")).pid, "SIGKILL");
  write(join(h.stub, "extract.delay.txt"), "0");
  await sleep(300);
  await h.start(); await h.idle();
  ensure(h.status("r2").at(-1) === "accepted" && h.ofSession("r2")[0].tries === 2, `r2: ${h.status("r2")} ${JSON.stringify(h.ofSession("r2"))}`);
  note("Try 1 at the end of the session, tries 2 and 3 at the next two starts, none after that. New messages gave a new capture. A killed capture ran again at the next start, as try 2.");
  outputs.push(["gcontext log after a failed capture", log]);
});
await check(8, async (note) => {
  const h = new Handbook("refused", "review");
  h.say("f1", "Plan the refusal.");
  await h.end("f1"); await h.idle();
  ensure(h.status("f1").join() === "proposed", `f1: ${h.status("f1")}`);
  // The Accept of this proposal is left for the next mark, as after a crash, and a person edited the file in between.
  h.settings({ review: false });
  write(join(h.handbook, "index.md"), `${h.index}\nA line of a person.\n`);
  const edited = h.index, all = files(h.handbook).join();
  await h.end("f1"); await h.idle();
  ensure(h.index === edited && files(h.handbook).join() === all, "the refused Accept changed a file");
  ensure(h.status("f1").join() === "failed" && h.row("f1") === "new", `f1: ${h.status("f1")}, row ${h.row("f1")}`);
  ensure(!existsSync(join(h.state, "changes")) || !readdirSync(join(h.state, "changes")).length, "a refused Accept left a record");
  const log = h.must("log");
  ensure(/failed: The handbook changed during review: index\.md/.test(log), `log: ${log}`);
  await h.start(); await h.idle();
  ensure(h.status("f1").at(-1) === "accepted" && h.index.includes("A line of a person.") && h.index.includes(ADDED), `the retry: ${h.status("f1")}`);
  note("The refused Accept changed nothing, left no record, and gave its reason in the log. The session stayed new, and the next start captured it.");
  outputs.push(["gcontext log after a refused Accept", log]);
});
await check(9, async (note) => {
  const h = new Handbook("edited");
  write(join(h.stub, "operations.delay.txt"), "2500");
  h.say("e1", "Plan the edit.");
  await h.end("e1");
  await h.until("the proposal runs", () => h.status("e1")[0] === "running");
  await sleep(300);
  write(join(h.handbook, "index.md"), `${h.index}\nAn edit during the capture.\n`);
  const edited = h.index;
  await h.idle();
  ensure(h.index === edited, "the edit is lost, or the capture wrote");
  const log = h.must("log");
  ensure(h.status("e1").join() === "failed" && /failed: The handbook changed during review: index\.md/.test(log), `${h.status("e1")} ${log}`);
  write(join(h.stub, "operations.delay.txt"), "0");
  await h.start(); await h.idle();
  ensure(h.index.includes("An edit during the capture.") && h.index.includes(ADDED), "the retry lost the edit, or did not write");
  note("The file kept the edit, the capture failed with the reason in the log, and the retry at the next start wrote next to the edit.");
});
await check(10, async (note) => {
  const h = new Handbook("missed");
  h.say("m1", "The terminal was killed.", { old: 10 });
  h.say("m-live", "I work here.");
  h.say("m-open", "Open in another terminal.", { old: 1 });
  await h.start("m-live"); await h.idle();
  ensure(h.status("m1").join() === "accepted" && h.ofSession("m1")[0].reason === "start", `m1: ${h.status("m1")}`);
  ensure(!h.captures("m-live").length && !h.captures("m-open").length, "the start captured an open session");
  const line = await h.start("m-live"); await h.idle();
  ensure(line.includes("index.md +"), `line: ${line}`);
  note("The session with no SessionEnd was captured at the start of another session.");
});
await check(11, async (note) => {
  const h = new Handbook("missed");
  ensure(h.row("m-live") === "new" && h.row("m-open") === "new", `rows: ${h.row("m-live")} ${h.row("m-open")}`);
  const calls = h.calls();
  await h.start("m-live"); await h.idle();
  ensure(h.calls() === calls, "a start captured the current session or an open one");
  // The same session later: 10 minutes old now, so the start of another session captures it.
  const old = new Date(Date.now() - 600000); utimesSync(h.record("m-open"), old, old);
  await h.start("m-live"); await h.idle();
  ensure(h.status("m-open").join() === "accepted" && !h.captures("m-live").length, `m-open: ${h.status("m-open")}`);
  // A resumed session: the start of its own session does not capture it, also when it is old.
  utimesSync(h.record("m-live"), old, old);
  await h.start("m-live"); await h.idle();
  ensure(!h.captures("m-live").length, "the start captured its own session");
  note("The current session and the session with a change 1 minute ago stayed new. Ten minutes later the second one was captured. Check 7 shows that a session that failed 3 times does not run at a start.");
});
await check(12, async (note) => {
  const h = new Handbook("automated");
  ensure((json(join(h.state, "settings.json")).capture ?? "two-calls") === "two-calls", "not two-calls");
  h.say("c1", "A script asks.", { entrypoint: "sdk-cli" });
  await h.end("c1"); await h.idle();
  ensure(h.calls() === 0 && h.status("c1").join() === "no-change", `${h.calls()} calls, ${h.status("c1")}`);
  const status = json(join(h.captures("c1")[0]!, "addition/status.json"));
  ensure(status.stopReason === "automated run", `stop reason ${status.stopReason}`);
  const line = await h.start(); await h.idle();
  ensure(line === "" && h.calls() === 0 && h.captures("c1").length === 1, `line ${line}`);
  // The filter and the steps captures too.
  for (const capture of ["filter", "steps"]) {
    h.settings({ capture });
    h.say(`c-${capture}`, "A script asks again.", { entrypoint: "sdk-cli" });
    await h.end(`c-${capture}`); await h.idle();
    ensure(h.calls() === 0 && h.status(`c-${capture}`).join() === "no-change", `${capture}: ${h.calls()} calls, ${h.status(`c-${capture}`)}`);
  }
  note("Every line sdk-cli: no model call in two-calls, filter, and steps. The log says no change: automated run. The start line does not name it.");
});
await check(13, async (note) => {
  const calls = read(uvCalls).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const worker = calls.filter((call) => call.background === "1");
  ensure(worker.length > 5, `${worker.length} uv processes of the background`);
  ensure(worker.every((call) => call.claudecode === null && call.entrypoint === null && call.vertex === "1" && call.config === claudeConfig && call.data === data), `env: ${JSON.stringify(worker.find((call) => call.claudecode !== null || call.entrypoint !== null || call.vertex !== "1") ?? worker[0])}`);
  const before = files(tides.state).length;
  for (const event of ["SessionStart", "SessionEnd", "PreCompact", "UserPromptSubmit"]) {
    const result = await tides.hook(event, "t1", {}, { GCONTEXT_BACKGROUND: "1" });
    ensure(result.code === 0 && result.out === "" && result.err === "", `${event}: ${result.out}`);
  }
  ensure(files(tides.state).length === before, "a hook of the background wrote a file");
  note("Each process of a capture has GCONTEXT_BACKGROUND=1 and no CLAUDECODE and no CLAUDE_CODE_ENTRYPOINT. CLAUDE_CONFIG_DIR and the provider setting stay. A hook with GCONTEXT_BACKGROUND printed nothing and wrote nothing.");
});
await check(16, async (note) => {
  const h = new Handbook("undo");
  write(join(h.handbook, "notes.md"), "# Notes\n\n- An old note.  \n\n\n- Another note without a line end");
  h.must("build", "undo");
  const bytes = () => Object.fromEntries(files(h.handbook).map((file) => [file, readFileSync(file).toString("base64")]));
  const before = bytes(), ledger = h.ledger();
  write(join(h.stub, "operations.txt"), addAnswer(ADDED, [{ op: "new_file", file: "cache/deep/tide.md", text: "# Tide cache\n\n- 6 hours.\n" }, { op: "add", file: "notes.md", text: "- A new note." }]));
  h.say("u1", "Plan the undo.");
  await h.end("u1"); await h.idle();
  ensure(h.status("u1").join() === "accepted" && existsSync(join(h.handbook, "cache/deep/tide.md")) && read(join(h.handbook, "notes.md")).includes("A new note."), `u1: ${h.status("u1")} ${read(h.auto("log.txt"))}`);
  const line = await h.start(); await h.idle();
  ensure(/index\.md \+2/.test(line) && /cache\/deep\/tide\.md \+3/.test(line) && /notes\.md \+\d/.test(line), `line ${line}`);
  ensure(h.ledger().entries.some((entry: any) => entry.file === "cache/deep/tide.md"), "no fact of the new file");
  const undone = h.must("undo");
  ensure(JSON.stringify(bytes()) === JSON.stringify(before), "not the same bytes");
  ensure(!existsSync(join(h.handbook, "cache")), "the folder of the new file is there");
  const restored = h.ledger();
  ensure(JSON.stringify([restored.entries, restored.files, restored.preparation.guides]) === JSON.stringify([ledger.entries, ledger.files, ledger.preparation.guides]), "the fact index is not as it was");
  ensure(/undone/.test(h.must("log")), "the log does not say undone");
  // The next capture runs on the restored index, with no call for the index.
  write(join(h.stub, "operations.txt"), addAnswer("- A later line."));
  h.say("u2", "After the undo.");
  const calls = h.calls();
  await h.end("u2"); await h.idle();
  ensure(h.status("u2").join() === "accepted" && h.calls() === calls + 2, `u2: ${h.status("u2")}, ${h.calls() - calls} calls`);
  const preparation = json(join(h.captures("u2")[0]!, "addition/index-preparation.json"));
  ensure(preparation.status === "ready" && preparation.calls === 0, `preparation ${JSON.stringify(preparation)}`);
  note("3 files back to the same bytes, the new file and its empty folders gone, the facts and the guides of the index as before. The next capture found the index ready and ran.");
  outputs.push(["gcontext undo", undone]);
});
await check(17, async (note) => {
  const h = new Handbook("undo");
  const before = h.index;
  write(join(h.handbook, "index.md"), `${before}A manual edit.\n`);
  const refused = h.cli("undo");
  ensure(refused.code === 1 && refused.err.includes("index.md") && refused.err.includes("git") && h.index === `${before}A manual edit.\n`, `${refused.code} ${refused.err}`);
  write(join(h.handbook, "index.md"), before);
  write(join(h.state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  const busy = h.cli("undo");
  renameSync(join(h.state, "lock"), join(h.state, "lock.proof2"));
  ensure(busy.code === 1 && busy.err.includes("A capture runs. Try again when it ends.") && h.index === before, `${busy.code} ${busy.err}`);
  note(`Refused: ${refused.err.trim()} During a capture: ${busy.err.trim()}`);
  outputs.push(["gcontext undo after a manual edit", refused.err]);
});
await check(18, async (note) => {
  const h = new Handbook("undo");
  write(join(h.stub, "operations.txt"), addAnswer("- The third line."));
  h.say("u3", "One more.");
  await h.end("u3"); await h.idle();
  const first = h.must("undo");
  ensure(!h.index.includes("- The third line.") && h.index.includes("- A later line."), "the first undo");
  const second = h.must("undo");
  ensure(!h.index.includes("- A later line.") && first !== second, "the second undo");
  const third = h.must("undo");
  ensure(third.includes("Nothing to undo"), `third: ${third}`);
  note("Undo took u3 back, then u2. u1 is undone already, so the third undo has nothing to do.");
});
await check(19, async (note) => {
  const h = new Handbook("undo");
  const calls = h.calls(), old = new Date(Date.now() - 600000);
  for (const session of ["u1", "u2", "u3"]) utimesSync(h.record(session), old, old);
  const line = await h.start(); await h.idle();
  ensure(h.calls() === calls && ["u1", "u2", "u3"].every((session) => h.row(session) === "captured"), `rows ${["u1", "u2", "u3"].map((session) => h.row(session))}`);
  ensure(!/captured/.test(line), `the line names an undone capture: ${line}`);
  note("The next start captured none of the three undone sessions, and the line does not name them.");
});
await check(20, async (note) => {
  const h = new Handbook("failed");
  renameSync(join(h.stub, "operations.txt"), join(h.stub, "kept.txt"));
  h.say("p1", "Plan the failure.");
  const first = h.cli("capture", "p1");
  ensure(first.code === 1 && first.out.includes("The proposal changed nothing") && first.out.includes("The session stays new"), `${first.code} ${first.out} ${first.err}`);
  const units = json(join(h.captures("p1")[0]!, "units.json")).pieces.length;
  ensure(units === 1 && h.status("p1").join() === "failed" && h.row("p1") === "new", `units ${units}, ${h.status("p1")}, ${h.row("p1")}`);
  ensure(h.must("inbox", "failed").includes("last capture failed, no proposal"), "the inbox does not say failed");
  renameSync(join(h.stub, "kept.txt"), join(h.stub, "operations.txt"));
  const second = h.cli("capture", "p1");
  ensure(second.code === 0 && h.status("p1").at(-1) === "accepted", `${second.code} ${second.out} ${second.err}`);
  // A capture whose process died after its extraction: its proposal runs for ever.
  h.settings({ review: true });
  h.say("p2", "Kill the proposal.");
  ensure(h.cli("capture", "p2").code === 0, "p2");
  write(join(h.captures("p2")[0]!, "addition/status.json"), JSON.stringify({ status: "running", changed: [], before: {}, ledger: "", at: new Date().toISOString() }));
  ensure(h.row("p2") === "captured", `p2 row: ${h.row("p2")}`);
  const third = h.cli("capture", "p2");
  ensure(third.code === 0 && h.status("p2").join() === "failed,proposed", `${third.err} ${h.status("p2")}`);
  // The same in the background process.
  h.settings({ review: false });
  h.say("p4", "Kill it before the end.");
  write(join(h.stub, "operations.delay.txt"), "15000");
  await h.end("p4");
  await h.until("the proposal runs", () => h.status("p4")[0] === "running");
  process.kill(json(h.auto("lock")).pid, "SIGKILL");
  write(join(h.stub, "operations.delay.txt"), "0");
  await sleep(300);
  await h.start(); await h.idle();
  ensure(h.status("p4").join() === "failed,accepted", `p4: ${h.status("p4")} ${read(h.auto("log.txt"))}`);
  note("The extraction was done and the proposal failed: the session stayed new, the inbox says so, and a second capture ran. A proposal whose process died does not take the session either, for gcontext capture and in the background.");
});
await check(21, async (note) => {
  const h = new Handbook("review", "review");
  const before = h.index;
  h.say("v1", "Plan the review.");
  await h.end("v1"); await h.idle();
  ensure(h.index === before && h.status("v1").join() === "proposed", `${h.status("v1")}`);
  const line = await h.start(); await h.idle();
  ensure(line === "gcontext: 1 change waits: gcontext viewer.", `line: ${line}`);
  ensure((await h.start()) === "", "the line came two times"); await h.idle();
  await h.end("v1"); await h.idle();
  ensure(h.index === before && h.captures("v1").length === 1, "a second mark captured again or accepted");
  const log = h.must("log");
  ensure(log.includes("waits for Accept"), log);
  h.must("accept", "v1");
  ensure(h.index.includes(ADDED), "accept");
  h.must("undo");
  ensure(h.index === before, "undo");
  h.say("v2", "Reject me.");
  await h.end("v2"); await h.idle();
  h.must("reject", "v2");
  ensure(h.index === before && h.must("log").includes("rejected"), "reject");
  note("The proposal waited, the start line said so one time, accept wrote it, undo took it back, and reject left the handbook as it was.");
  outputs.push(["Start line, in review mode", line]);
});
await check(22, async (note) => {
  const h = new Handbook("old", "old");
  ensure(h.command("SessionEnd") === undefined, "an old handbook has a SessionEnd hook");
  const hooks = json(join(h.project, ".claude/settings.local.json")).hooks;
  ensure(Object.keys(hooks).sort().join() === "PostToolUse,PreCompact,PreToolUse,SessionStart,UserPromptSubmit" && hooks.PreCompact[0].hooks[0].timeout === 15, `hooks ${Object.keys(hooks)}`);
  h.say("o1", "An old session.", { old: 10 });
  const before = h.index;
  for (const event of ["SessionStart", "PreCompact", "SessionEnd"]) {
    const result = await h.hook(event, "o-now");
    ensure(result.code === 0 && result.json?.systemMessage === undefined, `${event}: ${result.out}`);
  }
  await sleep(2500);
  ensure(!existsSync(h.auto()) && !h.captures("o1").length && h.calls() === 0, "an old handbook started a capture");
  const capture = h.cli("capture", "o1");
  ensure(capture.code === 0 && capture.out.includes("Accept: gcontext accept old") && h.index === before, `${capture.out} ${capture.err}`);
  h.must("accept", "old", "o1");
  ensure(h.index.includes(ADDED) && !existsSync(join(h.state, "changes")), "accept, or a record");
  ensure(h.must("undo").includes("Nothing to undo"), "undo");
  const bad = await h.hook("SessionStart", "x", {}, {}, "not JSON");
  ensure(bad.code === 0 && bad.out === "" && bad.err === "", `bad input: ${bad.out}`);
  // The hook command of an earlier installation reports it, as before.
  const earlier = shell(`${word(process.execPath)} ${word(join(repo, "bin/gcontext-load.js"))} --config ${word(join(h.state, "load/config.json"))}`, "not JSON", h.project);
  ensure(earlier.code === 0 && JSON.parse(earlier.out).systemMessage.startsWith("gcontext load:"), `bad input, earlier command: ${earlier.out}`);
  // It gets the hooks of the local version when a person writes the key, and --on says updated.
  h.settings({ review: true });
  const doctor = h.cli("load", "old", "--check");
  ensure(doctor.code === 1 && doctor.err.includes("SessionEnd"), `check: ${doctor.err}`);
  h.must("load", "old", "--on");
  ensure(h.command("SessionEnd") && h.cli("load", "old", "--check").code === 0, "--on did not add SessionEnd");
  note("No SessionEnd hook, no mark, no capture by itself, Accept by hand, no change record. Bad input: the earlier hook command gives the load error as before, gcontext hook nothing. With the key review, gcontext load --check names the missing hook and --on adds it.");
});
await check(23, async (note) => {
  const h = new Handbook("broken");
  const silent = async (label: string, event: string, raw?: string) => {
    const before = files(h.state).join(), result = await h.hook(event, "b1", {}, {}, raw);
    ensure(result.code === 0 && result.out === "" && result.err === "", `${label}, ${event}: ${result.code} ${result.out} ${result.err}`);
    ensure(files(h.state).join() === before, `${label}, ${event}: a file was written`);
  };
  h.say("b1", "Plan the break.");
  for (const event of ["SessionStart", "SessionEnd", "PreCompact", "UserPromptSubmit", "PostToolUse"]) await silent("input that is not JSON", event, "not JSON");
  await silent("input with no session", "SessionEnd", JSON.stringify({ hook_event_name: "SessionEnd", cwd: h.project }));
  await silent("another project", "SessionEnd", JSON.stringify({ hook_event_name: "SessionEnd", session_id: "b1", transcript_path: h.record("b1"), cwd: run }));
  await silent("no record", "SessionEnd", JSON.stringify({ hook_event_name: "SessionEnd", session_id: "b9", transcript_path: h.record("b9"), cwd: h.project }));
  const settings = read(join(h.state, "settings.json"));
  write(join(h.state, "settings.json"), "{ broken");
  await silent("broken settings.json", "SessionEnd");
  const started = await h.hook("SessionStart", "b2");
  ensure(started.code === 0 && started.err === "" && started.json?.systemMessage === undefined && started.json?.hookSpecificOutput, `broken settings.json, SessionStart: ${started.out}`);
  write(join(h.state, "settings.json"), settings);
  renameSync(h.handbook, `${h.handbook}-away`);
  const gone = await h.hook("SessionStart", "b3"); // the start of a handbook whose folder is gone
  ensure(gone.code === 0 && gone.out === "" && gone.err === "", `no handbook folder: ${gone.out}`);
  renameSync(`${h.handbook}-away`, h.handbook);
  renameSync(join(h.state, "load/config.json"), join(h.state, "load/config.away"));
  for (const event of ["SessionStart", "SessionEnd", "PreCompact"]) await silent("no handbook", event);
  renameSync(join(h.state, "load/config.away"), join(h.state, "load/config.json"));
  ensure(!existsSync(h.auto()), "a mark was written");
  note("Bad input, no session, another project, no record, broken settings.json, no handbook folder, and no handbook: no output, exit 0, no mark. With a broken settings.json the start text still comes, with no line.");
});
await check(25, async (note) => {
  const h = new Handbook("log");
  // The rules in the project: every reader uses that file.
  const rules = join(h.handbook, "rules.md");
  write(rules, read(rules).replace("## Drop\n", "## Drop\n\n- in-project: The proof reads this file.\n"));
  write(join(h.stub, "extract.txt"), JSON.stringify({ ...JSON.parse(extractAnswer()), discards: ["One", "Two", "Three", "Four"].map((what) => ({ what, line: "in-project", reason: null })) }));
  h.say("w1", "Plan the log.");
  const out = h.must("capture", "log", "w1");
  ensure(out.includes("Written into the handbook: index.md") && out.includes("gcontext undo log") && h.index.includes(ADDED), `capture: ${out}`);
  ensure(read(join(h.captures("w1")[0]!, "before/rules.md")).includes("in-project"), "the capture read other rules");
  const log = h.must("log");
  ensure(/Plan the log\./.test(log) && /\n {2}accepted\n/.test(log) && /\n {2}index\.md \+2\n/.test(log) && /dropped 4:\n {4}One \(in-project\)\n {4}Two \(in-project\)\n {4}Three \(in-project\)\n {4}and 1 more/.test(log) && /Tokens: 890 \(2 calls\)/.test(log) && !log.includes("Jev"), `log: ${log}`);
  ensure(!read(rules).includes(ADDED), "a proposal wrote rules.md");
  // 11 captures: the log shows 10, and --all shows all.
  const many = tides.must("log", "tides"), all = tides.must("log", "tides", "--all");
  const count = (text: string) => text.split("\n\n").filter((part) => /^\d{4}-/.test(part)).length;
  ensure(count(all) <= 10 || count(many) === 10 && many.includes("gcontext log tides --all"), `${count(many)} of ${count(all)}`);
  const doctor = h.cli("doctor");
  ensure(doctor.out.includes(rules), "doctor does not read the rules of the project");
  note("The log has the title, accepted, +2, 4 dropped items (3 with their text), and the tokens. The stub gives tokens for the proposal call only. With the key rules and no key review, the capture read handbook/rules.md and accepted by itself.");
  outputs.push(["gcontext log", log], ["gcontext capture in a handbook that accepts by itself (its end)", out.split("\n").slice(-4).join("\n")]);
});
await check(26, async (note) => {
  const h = new Handbook("limit", undefined, { GCONTEXT_RETRY_DELAY_MS: "0" });
  renameSync(join(h.stub, "operations.txt"), join(h.stub, "kept.txt"));
  const before = h.index;
  h.say("n1", "Plan the limit.");
  await h.end("n1"); await h.idle();
  ensure(h.status("n1").join() === "failed" && h.row("n1") === "new" && h.index === before, `${h.status("n1")} ${h.row("n1")}`);
  // The same with one call for each group, the default of a new handbook.
  h.settings({ grouped: true });
  h.say("n2", "Plan the second limit.");
  await h.end("n2"); await h.idle();
  ensure(h.status("n2").join() === "failed", `grouped: ${h.status("n2")}`);
  h.settings({ grouped: false });
  renameSync(join(h.stub, "kept.txt"), join(h.stub, "operations.txt"));
  await h.start(); await h.idle();
  ensure(h.status("n1").at(-1) === "accepted" && h.status("n2").at(-1) === "accepted" && h.index.includes(ADDED), `the retry: ${h.status("n1")} ${h.status("n2")}`);
  note("The extraction had an answer and the proposal had none: the proposal failed, the session stayed new, and the next start captured it.");
});
// ---------- M2: the setup ----------
await check(27, (note) => {
  const project = folderOf("made"), out = runIn(project, baseEnv, "init");
  ensure(out.code === 0, out.err);
  const settings = json(join(data, "made/settings.json")), rules = read(join(project, "handbook/rules.md"));
  ensure(settings.rules === join(project, "handbook/rules.md") && JSON.stringify(settings.exclude) === '["rules.md"]' && settings.review === undefined, JSON.stringify(settings));
  ensure(!existsSync(join(data, "made/rules.md")), "rules in the state folder too");
  const parsed = parseRules(rules);
  ensure(parsed.purpose.includes("Purpose:") && parsed.keep.length === 4 && parsed.ban.length === 2 && rules.startsWith("# Rules of the handbook made\n") && !rules.includes("{{"), rules);
  const other = folderOf("made-rules"), mine = join(run, "projects", "mine.md");
  write(mine, "# Mine\n\nPurpose: my own.\n\n## Keep\n\n- mine: My line.\n");
  ensure(runIn(other, baseEnv, "init", "--rules", mine).code === 0 && read(join(other, "handbook/rules.md")) === read(mine), "--rules");
  const packages = folderOf("made-package"), made = runIn(packages, baseEnv, "init", "--reader", "package");
  ensure(made.code === 0 && json(join(data, "made-package/settings.json")).rules === join(packages, "handbook/rules.md"), made.err);
  note("A new handbook: the key rules, the exclude line, and handbook/rules.md with 4 Keep and 2 Drop lines. --rules copies its file there. The package reader gets the same form.");
  outputs.push(["gcontext init in a new project", out.out]);
});
await check(28, async (note) => {
  const h = new Handbook("rulesout");
  const git = (...args: string[]) => spawnSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=a", ...args], { cwd: h.project, env: baseEnv, encoding: "utf8" });
  mkdirSync(h.project, { recursive: true });
  // The .git of the class is an empty folder: a real repository here.
  ensure(git("init", "-q").status === 0 && git("add", ".").status === 0 && git("commit", "-qm", "one").status === 0, "git");
  for (const exclude of [["rules.md"], []]) {
    h.settings({ exclude });
    write(join(h.handbook, "facts.md"), `# Facts\n\n- A fact ${exclude.length}.\n`);
    h.must("build");
    ensure(!JSON.stringify(h.ledger()).includes("rules.md") && h.ledger().files["facts.md"], `index: ${Object.keys(h.ledger().files)}`);
    const session = `x${exclude.length}`;
    h.say(session, "Plan the tree.");
    write(join(h.stub, "operations.txt"), addAnswer(`- Line ${exclude.length}.`));
    await h.end(session); await h.idle();
    ensure(h.status(session).join() === "accepted", `${h.status(session)} ${read(h.auto("log.txt"))}`);
    const dir = h.captures(session)[0]!;
    ensure(existsSync(join(dir, "addition/before/facts.md")) && !files(join(dir, "addition")).some((file) => file.endsWith("/rules.md")), "rules.md is in the staged copy");
    const calls = files(join(dir, "addition")).filter((file) => /calls|view|prompt/.test(file)).map(read).join("\n");
    ensure(!calls.includes('path="rules.md"') && !calls.includes("handbook/rules.md"), "rules.md is in a proposal call");
  }
  h.must("load", "--mode", "tree");
  const rules = join(h.handbook, "rules.md"), text = read(rules);
  const count = text.split("\n").length;
  await h.hook("SessionStart", "tree-1"); await h.idle();
  const result = await h.hook("PostToolUse", "tree-1", { tool_name: "Read", tool_input: { file_path: rules }, tool_response: { type: "text", file: { filePath: rules, content: text, startLine: 1, numLines: count, totalLines: count } } });
  const shown = h.must("load", "--show", "--session", "tree-1");
  ensure(shown.includes("facts.md") && !shown.includes("rules.md") && result.out === "", `tree: ${shown} ${result.out}`);
  const changed = git("diff", "--name-only").stdout.trim().split("\n").join();
  ensure(changed === "handbook/index.md", `git diff: ${changed}`);
  note("With and without the exclude line: rules.md is not in the fact index, the staged copy, the calls of the proposal, or the load tree, and a read of it is no handbook read. git diff shows index.md only.");
});
await check(29, async (note) => {
  const h = new Handbook("ruleswrite");
  const before = read(join(h.handbook, "rules.md"));
  const tries = [{ op: "new_file", file: "rules.md", text: "# No\n" }, { op: "new_file", file: "RULES.md", text: "# No\n" }, { op: "new_file", file: "./Rules.md", text: "# No\n" },
    { op: "add", file: "a/../rules.md", text: "- No." }, { op: "update", file: "rules.md", span: "Purpose:", new_text: "No:" }, { op: "remove_file", file: "rules.md" }];
  for (const [label, grouped] of [["one", false], ["group", true]] as const) {
    h.settings({ grouped });
    write(join(h.stub, "operations.txt"), addAnswer(`- The ${label} line.`, tries));
    h.say(`rw-${label}`, "Change the rules.");
    if (grouped) write(join(h.stub, "group.txt"), JSON.stringify({ operations: [{ op: "add", file: "index.md", text: `- The ${label} line.`, pieces: ["tide-cache"] }, ...tries.map((item) => ({ ...item, pieces: ["tide-cache"] }))], pieces: { "tide-cache": "Adds a line." } }));
    await h.end(`rw-${label}`); await h.idle();
    ensure(h.status(`rw-${label}`).join() === "accepted" && h.index.includes(`- The ${label} line.`), `${label}: ${h.status(`rw-${label}`)} ${read(h.auto("log.txt"))}`);
    ensure(read(join(h.handbook, "rules.md")) === before && readdirSync(h.handbook).filter((name) => /^rules\.md$/i.test(name)).join() === "rules.md", `${label}: the rules changed`);
    const refused = read(join(h.captures(`rw-${label}`)[0]!, "addition/operations.json")).split("holds the rules of the handbook").length - 1;
    ensure(refused >= tries.length, `${label}: ${refused} refused`);
  }
  note("6 operations on rules.md, in any case of letters and with ./ and .., are refused one by one, in a call for each piece and in a call for each group. The good operation of the same answer applies.");
});
await check(30, (note) => {
  const h = new Handbook("subject");
  write(join(h.handbook, "games/rules.md"), "# Rules of chess\n\n- The king moves one square.\n");
  h.must("build");
  ensure(h.ledger().files["games/rules.md"] && !h.ledger().files["rules.md"], Object.keys(h.ledger().files).join());
  note("games/rules.md of the handbook is in the fact index. rules.md of the root is not.");
});
await check(31, (note) => {
  const h = new Handbook("oldinit", "old");
  const before = bytes(h.state, h.handbook), settings = read(join(h.project, ".claude/settings.local.json"));
  const again = h.cli("init");
  ensure(again.code === 0 && again.out.includes("/oldinit/rules.md (kept)") && again.out.includes("Claude Code hooks (unchanged)"), `${again.out} ${again.err}`);
  ensure(bytes(h.state, h.handbook) === before && read(join(h.project, ".claude/settings.local.json")) === settings, "a file changed");
  ensure(!existsSync(join(h.handbook, "rules.md")) && h.command("SessionEnd") === undefined && again.out.includes("Next: "), "a new form");
  // A state folder with rules.md and no settings.json is an old handbook too.
  renameSync(join(h.state, "settings.json"), join(h.state, "settings.away"));
  ensure(h.cli("init", "--handbook", "handbook").code === 0 && json(join(h.state, "settings.json")).rules === undefined && !existsSync(join(h.handbook, "rules.md")), "rules.md only");
  note("A second init of an old handbook changed no byte of its state, its handbook, and its project settings.");
});
await check(32, (note) => {
  const h = new Handbook("keeps");
  h.settings({ review: true, factIndex: "code", start: "empty", capture: "filter", protect: ["^KEEP"], exclude: ["rules.md", "private/"], effort: "low", clients: ["curl"] });
  const file = join(h.state, "settings.json"), settings = read(file), rules = join(h.handbook, "rules.md");
  write(rules, `${read(rules)}- mine: A line of the person.\n`);
  const text = read(rules), again = h.cli("init", "--rules", inPackage("templates/rules.md"));
  ensure(again.code === 0 && JSON.stringify(json(file)) === JSON.stringify(JSON.parse(settings)) && read(rules) === text && again.out.includes("--rules is not used"), `${again.out} ${read(file)}`);
  note("Every key of settings.json and the edited rules.md are as before a second init, also with --rules.");
});
await check(33, async (note) => {
  const h = new Handbook("teammate");
  write(join(h.handbook, "facts.md"), "# Facts\n\n- The tide turns twice a day.\n");
  const clone = join(projects, "clone"); cpSync(h.handbook, join(clone, "handbook"), { recursive: true });
  const before = read(join(clone, "handbook/rules.md")), all = files(join(clone, "handbook")).length;
  const bytesBefore = bytes(join(clone, "handbook"));
  const out = runIn(clone, baseEnv, "init");
  ensure(out.code === 0 && out.out.includes("rules      ./handbook/rules.md (kept)") && out.out.includes("fact index 1 fact\n"), `${out.code} ${out.out} ${out.err}`);
  ensure(bytes(join(clone, "handbook")) === bytesBefore && read(join(clone, "handbook/rules.md")) === before && files(join(clone, "handbook")).length === all, "init changed the handbook of the clone");
  ensure(json(join(data, "clone/settings.json")).rules === join(clone, "handbook/rules.md") && json(join(data, "clone/fact-index/facts.json")).entries.length === 1, "settings or index");
  const refuses = (label: string, fill: (dir: string) => void, words: string, ...args: string[]) => {
    const dir = join(projects, label); mkdirSync(dir, { recursive: true }); fill(join(dir, "handbook"));
    const was = bytes(dir, data), result = runIn(dir, baseEnv, "init", ...args);
    ensure(result.code === 1 && result.err.includes(words) && bytes(dir, data) === was, `${label}: ${result.code} ${result.err}`);
  };
  refuses("no-rules", (dir) => write(join(dir, "index.md"), "# Notes\n"), "--handbook handbook");
  refuses("chess", (dir) => { write(join(dir, "index.md"), "# Chess\n"); write(join(dir, "rules.md"), "# Rules of chess\n\nThe king moves one square.\n"); }, "--handbook handbook");
  refuses("chess-named", (dir) => { write(join(dir, "index.md"), "# Chess\n"); write(join(dir, "rules.md"), "# Rules of chess\n\nThe king moves one square.\n"); }, "is not the rules of a handbook", "--handbook", "handbook");
  refuses("bad-rules", (dir) => { write(join(dir, "index.md"), "# Notes\n"); write(join(dir, "rules.md"), "# R\n\nPurpose: p.\n\n## Ban\n\n- a: b\n"); }, "Rename it to ## Drop.");
  note("gcontext init in a clone used its handbook/ and its rules.md with no changed byte, and made the fact index. A folder with no rules, with a rules.md of another subject, or with rules that do not parse stops init, and nothing is written.");
  outputs.push(["gcontext init in the clone of a teammate", out.out]);
});
await check(34, async (note) => {
  const h = new Handbook("starttext");
  write(join(h.project, "AGENTS.md"), "Use pnpm.\n"); h.must("init");
  const rules = join(h.handbook, "rules.md");
  const start = async () => { const result = await h.hook("SessionStart", `st-${++uuid}`); await h.idle(); return String(result.json?.hookSpecificOutput?.additionalContext); };
  const fresh = await start();
  const line = `The rules of the handbook are in ${rules}.`;
  ensure(fresh.includes(`Its rules, ${rules}, say`) && fresh.includes(line) && fresh.includes("accepted by itself") && fresh.includes("`gcontext`") && fresh.includes("gcontext undo") && !fresh.includes("accepts or rejects"), fresh);
  ensure(read(join(h.project, "AGENTS.md")).includes("The rules of the handbook are in handbook/rules.md."), "AGENTS.md");
  h.settings({ review: true });
  const review = await start();
  ensure(review.includes("accepts or rejects each change") && !review.includes("accepted by itself") && !review.includes("gcontext undo"), review);
  const old = new Handbook("starttext-old", "old");
  old.settings({ review: true });
  const oldReview = (await old.hook("SessionStart", "o")).json.hookSpecificOutput.additionalContext; await old.idle();
  ensure(oldReview.includes(`Its rules, ${join(old.state, "rules.md")}, say`), oldReview);
  const skill = read(inPackage("skills/gcontext-seed/SKILL.md"));
  ensure(skill.includes("By default it is `rules.md` in the handbook folder. An older handbook has it in `~/.gcontext/<name>/rules.md`."), "skill");
  note("The start text, the setup line, and the AGENTS.md block name the real rules file. With automatic Accept the text says so; with review it says that the user accepts or rejects.");
  outputs.push(["The start text of a new handbook", fresh.split("### index.md")[0]!]);
});
await check(35, async (note) => {
  ensure(sha(read(join(repo, "src/readers/claude-code/load/context.md"))) === "db8b6a484211fd34d697b079bfa0897f7f56bfeed131c6e8a46a15a234459219"
    && sha(read(join(repo, "src/cli/load-setup.md"))) === "3a7af8f111ce9bf2388c5064c6e22bdc4d1ad289e41d75ecd1bc0d058ec1f3ee", "context.md or load-setup.md changed: an old handbook reads them");
  const h = new Handbook("oldtext", "old");
  const context = (await h.hook("SessionStart", "o")).json.hookSpecificOutput.additionalContext as string;
  const setup = `This handbook is new. Before the first task, offer the user to set it up: read ${inPackage("skills/gcontext-seed/SKILL.md")} and follow it. The setup is the one exception to rule 2: while the handbook is new, the seed skill writes its first files.`;
  const expected = read(join(repo, "src/readers/claude-code/load/context.md")).replace(/\n$/, "").replace("{{name}}", "oldtext").replace("{{handbook}}", h.handbook).replace("{{setup}}", setup).replace("{{snippets}}", "");
  ensure(context.startsWith(expected) && context.slice(expected.length).startsWith("### index.md"), context);
  note("The start text of an old handbook is context.md of before, byte for byte, with the setup line of before.");
});
await check(36, async (note) => {
  ensure(sha(read(join(repo, "templates/rules.md"))) === "169b57718d3548253993929e83bf7d1517794c2cfff4ff527f3b118063993be6", "templates/rules.md changed");
  process.env.GCONTEXT_DATA_DIR = join(run, "server-data"); process.env.GCONTEXT_HANDBOOKS_DIR = join(run, "server-handbooks");
  const { createHandbook } = await import("../../viewer/server/create.js");
  createHandbook({ name: "made-on-server", start: "coding", clients: ["claude-code"] });
  const settings = json(join(run, "server-data/made-on-server/settings.json"));
  ensure(settings.rules === undefined && read(join(run, "server-data/made-on-server/rules.md")) === read(join(repo, "templates/rules.md")).replaceAll("{{name}}", "made-on-server") && !existsSync(join(run, "server-handbooks/made-on-server/rules.md")), JSON.stringify(settings));
  note("New handbook of the viewer keeps templates/rules.md in the state folder, with no key rules.");
});
await check(37, (note) => {
  const h = new Handbook("here");
  const deep = join(h.project, "src/deep"); mkdirSync(deep, { recursive: true });
  symlinkSync(h.project, join(projects, "here-link"));
  for (const cwd of [h.project, deep, join(projects, "here-link/src")]) { const result = runIn(cwd, h.env(), "log"); ensure(result.code === 0 && result.out.includes("No capture in here yet"), `${cwd}: ${result.out} ${result.err}`); }
  const sibling = folderOf("here-2"), none = runIn(sibling, baseEnv, "log");
  ensure(none.code === 1 && none.err.includes("No handbook for this folder"), none.err);
  note("The project folder, a folder under it, and a link to it give the handbook. A folder whose path starts with the same letters gives none.");
});
await check(38, (note) => {
  const h = new Handbook("pair");
  h.must("init", "pair-docs", "--handbook", "docs-handbook");
  const before = bytes(h.state, join(data, "pair-docs"), h.project);
  for (const args of [["log"], ["undo"], ["off"], ["remove"], ["build"], ["inbox"], ["capture", "s1"], ["load", "--off"]]) {
    const result = h.cli(...args);
    ensure(result.code === 1 && result.err.includes("pair and pair-docs"), `${args.join(" ")}: ${result.code} ${result.err}`);
  }
  ensure(bytes(h.state, join(data, "pair-docs"), h.project) === before, "a file changed");
  ensure(h.cli("log", "pair-docs").out.includes("No capture in pair-docs yet"), "with the name");
  const inner = join(h.project, "packages/inner"); mkdirSync(inner, { recursive: true });
  ensure(runIn(inner, baseEnv, "init").code === 0 && runIn(inner, baseEnv, "log").out.includes("No capture in inner yet"), "the nearest project");
  note("8 commands stopped, named both handbooks, and changed nothing. With the name they work. In a project inside a project, the nearest one wins.");
});
await check(39, (note) => {
  const h = new Handbook("good");
  write(join(data, "broken-state/settings.json"), "{ broken");
  write(join(data, "a-file"), "x");
  ensure(h.cli("log").out.includes("No capture in good yet"), "a broken state folder stops the command");
  const result = runIn(tmp, baseEnv, "undo");
  ensure(result.code === 1 && result.err.includes("No handbook for this folder") && result.err.includes("gcontext init") && result.err.includes("gcontext list"), result.err);
  renameSync(join(data, "broken-state"), join(run, "projects", "broken-state"));
  note(`In a folder with no handbook: ${result.err.trim()} A broken state folder of another handbook does not matter.`);
});
await check(40, async (note) => {
  const h = new Handbook("forms", "review"), from = (...args: string[]) => runIn(tmp, h.env(), ...args);
  h.say("f1", "Plan the forms."); h.say("f2", "Plan them again."); h.say("f3", "Plan a third time.");
  const ok = (label: string, result: { code: number | null; out: string; err: string }, words: string) => ensure(result.code === 0 && result.out.includes(words), `${label}: ${result.code} ${result.out} ${result.err}`);
  ok("inbox", from("inbox", "forms"), "3 sessions of forms"); ok("inbox", h.cli("inbox"), "3 sessions of forms");
  ok("build", from("build", "forms"), "current"); ok("build --dry", h.cli("build", "--dry"), "current");
  ok("capture", from("capture", "forms", "f1"), "Accept: gcontext accept forms"); ok("capture", h.cli("capture", "f2"), "Accept: gcontext accept forms"); ok("capture", h.cli("capture", "f3"), "Accept:");
  ok("accept", from("accept", "forms", "f1"), "Accepted"); ok("reject", h.cli("reject", "f2", "--reason", "no"), "Rejected"); ok("reject", from("reject", "forms", "f3"), "Rejected");
  ok("log", from("log", "forms", "--all"), "Plan the forms"); ok("undo", from("undo", "forms"), "Undone"); ok("undo", h.cli("undo"), "Nothing to undo");
  ok("load --check", from("load", "forms"), "read status: installed"); ok("load --check", h.cli("load", "--check"), "read status: installed");
  for (const result of [from("relocate", "forms", "--dry"), h.cli("relocate", "--dry")]) ensure(result.code === 0, `relocate: ${result.err}`);
  for (const result of [from("retry", "forms", "nothing"), h.cli("retry", "nothing")]) ensure(result.code === 1 && /No proposal nothing to review in forms/.test(result.err), `retry: ${result.err}`);
  cpSync(join(repo, "tests/e2e/stub/preanalyse.txt"), join(h.stub, "preanalyse.txt"));
  ok("preanalyse of a session", h.cli("preanalyse", "f1"), "1 done"); ok("preanalyse with a name", from("preanalyse", "forms"), "2 done"); ok("preanalyse", h.cli("preanalyse"), "Nothing to preanalyse in forms");
  ok("preanalyse, both", from("preanalyse", "forms", "f2"), "1 done");
  const unknown = h.cli("preanalyse", "no-such");
  ensure(unknown.code === 1 && unknown.err.includes("No session no-such in the inbox of forms"), unknown.err);
  ok("off", from("off", "forms"), "gcontext is off"); ok("on", from("on", "forms"), "gcontext is on");
  const many = h.cli("log", "forms", "more");
  ensure(many.code === 2, `two words: ${many.code}`);
  note("Each form with the name works from another folder, and each form without it works in the project. One word of preanalyse is a handbook name when a handbook has it, else a session.");
});
await check(41, (note) => {
  ensure(json(join(data, "made/fact-index/facts.json")).firstBuild === "done", "no fact index");
  const noUv = folderOf("no-uv"), out = runIn(noUv, { ...baseEnv, PATH: pathWith("no-uv", "claude", "gcontext") }, "init");
  ensure(out.code === 0 && out.out.includes("uv is not on the PATH") && out.out.includes("gcontext build no-uv") && existsSync(join(data, "no-uv/fact-index/facts.json")), `${out.out} ${out.err}`);
  // A clone with facts: the embedding fails.
  const bad = join(run, "paths/bad-uv"); mkdirSync(bad, { recursive: true });
  writeFileSync(join(bad, "uv"), `#!${process.execPath}\nprocess.stderr.write("no network\\n"); process.exit(1);\n`, { mode: 0o755 });
  const clone = join(projects, "uv-clone"); cpSync(join(projects, "clone/handbook"), join(clone, "handbook"), { recursive: true });
  const failed = runIn(clone, { ...baseEnv, PATH: `${bad}${delimiter}${baseEnv.PATH}` }, "init");
  ensure(failed.code === 0 && /\n {2}fact index not built: .*Run gcontext build uv-clone\n/.test(failed.out) && !hooksOf(clone).some(([, item]) => !item.command), `${failed.out} ${failed.err}`);
  ensure(runIn(clone, baseEnv, "build").code === 0 && json(join(data, "uv-clone/fact-index/facts.json")).entries.length === 1, "the build after it");
  ensure(!/(^| )-p( |$)/m.test(read(claudeCalls)), "a model call");
  note("init made the index with no model call. With no uv, and with a uv that fails, init ends with 0 and prints one line that names gcontext build.");
});
await check(42, (note) => {
  const env = { ...baseEnv, GCONTEXT_DATA_DIR: join(run, "doctor-data") }, project = folderOf("doctored");
  ensure(runIn(project, env, "init").code === 0, "init");
  const state = join(run, "doctor-data/doctored"), good = runIn(project, env, "doctor");
  ensure(good.code === 0 && good.out.includes("no session yet") && good.out.includes(`rules ${join(project, "handbook/rules.md")}: 4 keep lines`) && good.out.includes(`gcontext command ${gcontext}`) && good.out.includes("Every check passes."), good.out);
  const fails = (label: string, words: string, from: string, change: NodeJS.ProcessEnv = {}) => {
    if (from) renameSync(from, `${from}.away`);
    const result = runIn(project, { ...env, ...change }, "doctor");
    if (from) renameSync(`${from}.away`, from);
    ensure(result.code === 1 && new RegExp(`FAIL  .*${words}`).test(result.out), `${label}: ${result.out}`);
  };
  fails("no fact index", "fact index: not built yet", join(state, "fact-index"));
  fails("no rules file", "rules: ", join(project, "handbook/rules.md"));
  fails("no hooks", "SessionStart hook is missing", join(project, ".claude/settings.local.json"));
  fails("no gcontext", "the hooks do not find gcontext", "", { PATH: pathWith("no-gcontext", "claude", "uv") });
  note("A new handbook with no session passes. Doctor fails with no fact index, no rules file, no hooks, and no gcontext on PATH.");
  outputs.push(["gcontext doctor on a new handbook", good.out]);
});
await check(43, (note) => {
  const commands = ["init", "log", "undo", "doctor", "on", "off", "remove", "inbox", "capture", "accept", "reject", "viewer", "list", "load", "build", "preanalyse", "retry", "relocate", "serve", "connect", "seed-input", "remember"];
  const before = files(data).length, main = runIn(tmp, baseEnv, "--help");
  const texts = commands.map((command) => {
    const result = runIn(tmp, baseEnv, command, "--help");
    ensure(result.code === 0 && result.err === "" && result.out.startsWith(`Usage: gcontext ${command}`) && result.out !== main.out, `${command}: ${result.code} ${result.out} ${result.err}`);
    ensure(/model call/i.test(result.out), `${command}: no word on model calls`);
    ensure(runIn(tmp, baseEnv, command, "-h").out === result.out && runIn(tmp, baseEnv, "help", command).out === result.out, `${command}: -h or help`);
    return result.out;
  });
  ensure(new Set(texts).size === commands.length && files(data).length === before, "two texts are the same, or a file was written");
  ensure(main.code === 0 && commands.every((command) => main.out.includes(`  ${command} `)) && main.out.indexOf("  init ") < main.out.indexOf("  capture ") && main.out.indexOf("  capture ") < main.out.indexOf("  serve "), main.out);
  ensure(!/[\u2013\u2014]/.test(texts.join() + main.out), "a dash");
  ensure(runIn(tmp, baseEnv, "nothing", "--help").code === 2, "an unknown command");
  note(`${commands.length} commands, ${commands.length} texts. --help, -h, and gcontext help <command> give the same text, exit 0, and write nothing.`);
  outputs.push(["gcontext --help", main.out], ["gcontext undo --help", texts[2]!]);
});
await check(44, (note) => {
  const project = folderOf("no-command");
  const refused = (label: string, PATH: string, words: string) => {
    const before = bytes(project, data), result = runIn(project, { ...baseEnv, PATH }, "init");
    ensure(result.code === 1 && result.err.includes(words) && result.err.includes("Nothing is written") && bytes(project, data) === before, `${label}: ${result.code} ${result.err}`);
    return result.err;
  };
  const err = refused("missing", pathWith("none", "claude", "uv"), "gcontext is not on the PATH");
  const other = join(run, "paths/other"); mkdirSync(other, { recursive: true });
  writeFileSync(join(other, "gcontext"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  refused("another program", `${other}${delimiter}${baseEnv.PATH}`, "another program");
  // An older gcontext answers "gcontext hook" as an unknown command.
  const older = join(run, "paths/older"); mkdirSync(join(older, "checkout/bin"), { recursive: true });
  writeFileSync(join(older, "checkout/bin/gcontext.js"), `#!${process.execPath}\nprocess.stderr.write("gcontext has no command hook.\\n"); process.exit(2);\n`, { mode: 0o755 });
  symlinkSync(join(older, "checkout/bin/gcontext.js"), join(older, "gcontext"));
  refused("an older gcontext", `${older}${delimiter}${baseEnv.PATH}`, "no hook command");
  const noLoad = runIn(project, { ...baseEnv, PATH: pathWith("none-2", "claude", "uv") }, "init", "--no-load");
  ensure(noLoad.code === 0 && !existsSync(join(project, ".claude")), noLoad.err);
  note(`With no gcontext, with another program, and with an older gcontext on PATH, init writes nothing: ${err.trim()} --no-load works.`);
});
await check(45, (note) => {
  const lines = (project: string) => runIn(project, baseEnv, "init").out.split("\n").filter((line) => /^ {2}git /.test(line));
  const none = lines(folderOf("no-git", false));
  ensure(none.length === 1 && none[0]!.includes("git init") && none[0]!.includes("gcontext shows and undoes"), none.join());
  ensure(lines(folderOf("with-git")).length === 0, "a line with git");
  mkdirSync(join(projects, "mono/.git"), { recursive: true });
  ensure(lines(folderOf("mono/app", false)).length === 0, "a line in a folder of a repository");
  note(`A project with no git gets one line: ${none[0]!.trim()}`);
});
await check(46, (note) => {
  const hooks = hooksOf(join(projects, "made"));
  ensure(hooks.length === 6 && hooks.every(([event, item]) => item.command === hookLine(event, "made")), hooks.map(([, item]) => item.command).join());
  ensure(!read(join(projects, "made/.claude/settings.local.json")).includes("/"), "a path in the settings");
  note(hooks.map(([, item]) => item.command).join(", "));
});
await check(47, (note) => {
  const h = new Handbook("quiet");
  const start = { session_id: "q", cwd: h.project, source: "startup", transcript_path: h.record("q") };
  const quiet = (label: string, command: string, input: object | string = start, cwd = h.project, env = baseEnv) => { const before = bytes(data); silentRun(shell(command, input, cwd, env), label); ensure(bytes(data) === before, `${label}: a file was written`); };
  const events = ["SessionStart", "SessionEnd", "PreCompact", "UserPromptSubmit", "PostToolUse", "PreToolUse", "status"];
  quiet("no words", "gcontext hook"); quiet("no name", "gcontext hook SessionStart"); quiet("an unknown event", "gcontext hook Nothing quiet"); quiet("a bad name", "gcontext hook SessionStart ../quiet"); quiet("--help", "gcontext hook --help");
  for (const event of events) {
    quiet(`${event}, unknown name`, `gcontext hook ${event} nobody`);
    quiet(`${event}, not JSON`, `gcontext hook ${event} quiet`, "not JSON");
    quiet(`${event}, no data folder`, `gcontext hook ${event} quiet`, start, h.project, { ...baseEnv, GCONTEXT_DATA_DIR: join(run, "projects", "no-data") });
    if (event !== "status") quiet(`${event}, another folder`, `gcontext hook ${event} quiet`, { ...start, cwd: tmp }, tmp);
  }
  const config = join(h.state, "load/config.json"), text = read(config);
  const broken = (label: string, value: string) => { write(config, value); for (const event of events) quiet(`${event}, ${label}`, `gcontext hook ${event} quiet`); write(config, text); };
  broken("broken configuration", "{ broken"); broken("load off", JSON.stringify({ ...JSON.parse(text), enabled: false })); broken("a name that is not this one", JSON.stringify({ ...JSON.parse(text), name: "other" }));
  renameSync(h.handbook, `${h.handbook}-away`);
  for (const event of events) quiet(`${event}, no handbook folder`, `gcontext hook ${event} quiet`, { ...start, transcript_path: "/none" });
  renameSync(`${h.handbook}-away`, h.handbook);
  ensure(!existsSync(h.auto()), "a mark");
  const good = shell("gcontext hook SessionStart quiet", { ...start, source: "compact" }, h.project);
  ensure(JSON.parse(good.out).hookSpecificOutput.hookEventName === "SessionStart", good.out);
  note("6 events and the status, with no name, an unknown name, bad input, no data folder, another folder, a broken configuration, the load off, another name, and no handbook folder: no output, exit 0, no file.");
});
await check(156, (note) => {
  const project = join(projects, "made"), start = { session_id: "w", cwd: project, source: "startup", transcript_path: "/none" };
  const lines = hooksOf(project).map(([event, item]) => [event, item.command as string] as const);
  const program = (name: string, code: number) => {
    const folder = join(run, "paths", name); mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "gcontext"), `#!/bin/sh\necho "gcontext has no command hook." >&2\nexit ${code}\n`, { mode: 0o755 });
    return `${folder}${delimiter}${baseEnv.PATH}`;
  };
  for (const [label, PATH] of [["missing", pathWith("none-3", "claude", "uv")], ["older", program("wrong-2", 2)], ["another program", program("wrong-1", 1)]] as const) {
    for (const [event, line] of lines) {
      const result = shell(line, start, project, { ...baseEnv, PATH });
      ensure(result.code === 0, `${label}, ${event}: ${result.code}`);
      if (event === "SessionStart") ensure(JSON.parse(result.out).systemMessage === NOT_RUNNING, `${label}: ${result.out}`);
      else ensure(result.out === "", `${label}, ${event}: ${result.out}`);
    }
  }
  // The right gcontext: the fallback prints nothing.
  ensure(!shell(lines.find(([event]) => event === "SessionStart")![1], start, project).out.includes(NOT_RUNNING), "the line with the right gcontext");
  // The hooks of before are replaced, and nothing else.
  const h = new Handbook("hooks-before"), file = join(h.project, ".claude/settings.local.json"), settings = json(file);
  for (const [event, groups] of Object.entries(settings.hooks) as Array<[string, any[]]>) for (const group of groups) for (const item of group.hooks) item.command = `gcontext hook ${event} hooks-before`;
  for (const again of [["init"], ["load", "--on"], ["on"]]) {
    write(file, JSON.stringify(settings));
    ensure(h.cli("load", "hooks-before", "--check").code !== 0, "--check passes with the hooks of before");
    h.must(...again);
    const hooks = hooksOf(h.project);
    ensure(hooks.length === 6 && hooks.every(([event, item]) => item.command === hookLine(event, "hooks-before")), hooks.map(([, item]) => item.command).join());
  }
  write(file, JSON.stringify(settings)); h.must("load", "--off");
  ensure(!read(file).includes("gcontext hook"), "--off keeps the hooks of before");
  note(`6 hooks with no gcontext, an older one that ends with 2, and another program: exit 0. The start says: ${NOT_RUNNING}`);
});
await check(48, (note) => {
  const coverage = join(run, "projects", "coverage");
  const result = shell("gcontext hook SessionEnd made", { session_id: "c", cwd: join(projects, "made"), transcript_path: "/none" }, join(projects, "made"), { ...baseEnv, NODE_V8_COVERAGE: coverage });
  silentRun(result, "SessionEnd");
  const loaded = files(coverage).flatMap((file) => json(file).result.map((item: any) => String(item.url))).filter((url) => url.startsWith("file:") && url.includes("/@bleak-ai/")).map((url) => fileURLToPath(url));
  const sources = new Set(loaded.flatMap((file) => [...read(file).matchAll(/^\/\/ ((?:src|clients|viewer|node_modules)\/\S+)$/gm)].map((match) => match[1]!))), size = loaded.reduce((sum, file) => sum + read(file).length, 0);
  ensure(loaded.includes(inPackage("hook.js")) && sources.size > 3 && sources.size < 25 && size < 60_000 && ![...sources].some((path) => /^src\/cli\/|^node_modules|native|capture|facts|settings\.ts/.test(path)), `${size} bytes, ${loaded.join()} ${[...sources].join()}`);
  const times = [1, 2, 3].map(() => { const at = performance.now(); shell("gcontext hook SessionEnd made", "{}", join(projects, "made")); return performance.now() - at; });
  ensure(times.every((ms) => ms < 1000), times.join());
  note("A SessionEnd loads the hook module, the marks, the lock, the paths, and the load modes only, less than 60 kB of the bundle, and ends in less than 1 second.");
});
await check(49, async (note) => {
  const h = new Handbook("earlier");
  const file = join(h.project, ".claude/settings.local.json"), config = join(h.state, "load/config.json");
  const older = `${word(process.execPath)} ${word(join(repo, "bin/gcontext-load.js"))} --config ${word(config)}`;
  const settings = json(file);
  for (const [event, groups] of Object.entries(settings.hooks) as Array<[string, any[]]>) for (const group of groups) for (const item of group.hooks) item.command = event === "PreToolUse" ? `${older} --guard` : older;
  const install = () => { write(file, JSON.stringify(settings)); write(config, JSON.stringify({ ...json(config), installedHookCommand: older, enabled: true })); };
  install();
  // The checkout of that install passes --check. The package is another install, so it says that the path changed.
  const checked = fromCheckout(h.project, h.env(), "load", "--check");
  ensure(checked.code === 0, `--check of an earlier install: ${checked.err}`);
  ensure(h.cli("load", "--check").err.includes("the installation path has changed"), "--check of the package");
  // It works: no GCONTEXT_DATA_DIR and no gcontext on PATH.
  h.say("e1", "Plan the earlier hooks.");
  const ended = shell(older, { hook_event_name: "SessionEnd", session_id: "e1", cwd: h.project, transcript_path: h.record("e1") }, h.project, h.env());
  silentRun(ended, "the earlier SessionEnd"); await h.idle();
  ensure(h.status("e1").join() === "accepted", `e1: ${h.status("e1")}`);
  for (const replace of [() => h.must("init"), () => h.must("load", "--on"), () => h.must("on")]) {
    install();
    const said = replace();
    ensure(/\(updated\)|Enabled|hooks are updated/.test(said), said);
    const hooks = hooksOf(h.project);
    ensure(hooks.length === 6 && hooks.every(([event, item]) => item.command === hookLine(event, "earlier")), hooks.map(([, item]) => item.command).join());
  }
  // Another Node and another checkout, and a lost configuration.
  const moved = older.replace(process.execPath, "/old/node").replace(repo, "/old/checkout");
  for (const [event, groups] of Object.entries(settings.hooks) as Array<[string, any[]]>) for (const group of groups) for (const item of group.hooks) item.command = event === "PreToolUse" ? `${moved} --guard` : moved;
  write(file, JSON.stringify(settings)); renameSync(config, `${config}.away`);
  h.must("load", "--on");
  ensure(hooksOf(h.project).length === 6 && !read(file).includes("/old/"), read(file));
  install(); h.must("off");
  ensure(!read(file).includes("gcontext"), read(file));
  note("The hooks of an earlier installation capture a session and pass --check of its checkout. init, load --on, and on replace each of them and say updated. off removes them.");
});
await check(50, (note) => {
  const project = folderOf("shared"), file = join(project, ".claude/settings.local.json");
  const user = { permissions: { allow: ["Read"] }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo mine" }] }], Stop: [{ hooks: [{ type: "command", command: "echo stop" }] }] } };
  write(file, JSON.stringify(user));
  ensure(runIn(project, baseEnv, "init").code === 0 && runIn(project, baseEnv, "init", "shared-2", "--handbook", "other").code === 0, "init");
  const of = (name: string) => hooksOf(project).filter(([, item]) => item.command.includes(` ${name} || `)).length;
  ensure(of("shared") === 6 && of("shared-2") === 6, `${of("shared")} ${of("shared-2")}`);
  ensure(runIn(project, baseEnv, "off", "shared").code === 0 && of("shared") === 0 && of("shared-2") === 6, "off of one");
  ensure(runIn(project, baseEnv, "remove", "shared-2").code === 0, "remove");
  ensure(JSON.stringify(json(file)) === JSON.stringify(user), `left: ${read(file)}`);
  note("off of one handbook leaves the hooks of the other. After off and remove, the settings are the ones of the user.");
});
await check(51, (note) => {
  ensure(json(join(projects, "made/.claude/settings.local.json")).statusLine === undefined, "a status line by default");
  const project = folderOf("status-user"), file = join(project, ".claude/settings.local.json"), mine = { type: "command", command: "echo mine" };
  write(file, JSON.stringify({ statusLine: mine }));
  for (const args of [["init"], ["load", "--on"], ["on"], ["init"]]) { const result = runIn(project, baseEnv, ...args); ensure(result.code === 0 && JSON.stringify(json(file).statusLine) === JSON.stringify(mine), `${args.join(" ")}: ${read(file)} ${result.err}`); }
  note("init, load --on, and on install no status line and leave the one of the user.");
});
await check(52, (note) => {
  const file = (project: string) => json(join(project, ".claude/settings.local.json")).statusLine;
  for (const [label, first] of [["status-init", ["init", "--status-line"]], ["status-load", ["load", "--on", "--status-line"]], ["status-on", ["on", "--status-line"]]] as const) {
    const project = folderOf(label), mine = { type: "command", command: "echo mine" };
    write(join(project, ".claude/settings.local.json"), JSON.stringify({ statusLine: mine }));
    if (first[0] !== "init") ensure(runIn(project, baseEnv, "init").code === 0, "init");
    ensure(runIn(project, baseEnv, ...first).code === 0 && file(project).command === `gcontext hook status ${label}`, `${label}: ${JSON.stringify(file(project))}`);
    const shown = shell(file(project).command, { session_id: "s", cwd: project }, project);
    ensure(shown.code === 0 && shown.out.startsWith("mine\n") && shown.out.includes(label), `the status: ${shown.out}`);
    for (const again of [["init"], ["load", "--on"], ["on"]]) ensure(runIn(project, baseEnv, ...again).code === 0 && file(project).command === `gcontext hook status ${label}`, `${label}, ${again.join(" ")}`);
    ensure(runIn(project, baseEnv, "off").code === 0 && JSON.stringify(file(project)) === JSON.stringify(mine), "off");
    ensure(runIn(project, baseEnv, "on").code === 0 && JSON.stringify(file(project)) === JSON.stringify(mine), "on with no flag");
  }
  note("--status-line of init, load --on, and on installs it above the line of the user. A second init or --on keeps it. off gives the line of the user back, and on with no flag installs none.");
});
await check(53, async (note) => {
  const h = new Handbook("switch");
  h.say("s1", "Plan the switch.", { old: 10 });
  write(join(h.state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  const ended = h.command("SessionEnd")!, started = h.command("SessionStart")!;
  await h.end("s1"); await h.until("the note of the held lock", () => read(h.auto("log.txt")).includes("the handbook is locked")); await h.until("the end of the worker", () => !h.busy());
  const off = h.must("off");
  ensure(off.includes("1 session waits") && !read(join(h.project, ".claude/settings.local.json")).includes("gcontext"), off);
  renameSync(join(h.state, "lock"), join(h.state, "lock.proof"));
  // The hooks that a running Claude Code still has.
  h.say("s2", "Plan while off.");
  for (const [command, event, session] of [[ended, "SessionEnd", "s2"], [started, "SessionStart", "s3"]] as const) silentRun(shell(command, { hook_event_name: event, session_id: session, cwd: h.project, transcript_path: h.record(session), source: "startup" }, h.project, h.env()), event);
  silentRun(shell("gcontext hook worker switch", "", h.project, { ...h.env(), GCONTEXT_BACKGROUND: "1" }), "the worker");
  await sleep(500);
  ensure(h.waits().length === 1 && !h.captures("s1").length && !h.captures("s2").length && h.calls() === 0, `marks ${h.waits().length}, calls ${h.calls()}`);
  ensure(h.must("init").includes("Claude Code hooks (off. To switch them on: gcontext load switch --on)"), "init switched it on");
  const on = h.must("on");
  ensure(on.includes("1 session waits") && h.command("SessionEnd"), on);
  const window = json(join(h.state, "settings.json")).offWindows.at(-1), stamp = (session: string, at: string) => write(h.record(session), read(h.record(session)).trim().split("\n").map((line) => JSON.stringify({ ...JSON.parse(line), timestamp: at })).join("\n") + "\n");
  stamp("s1", new Date(Date.parse(window.from) - 1000).toISOString());
  stamp("s2", new Date((Date.parse(window.from) + Date.parse(window.to)) / 2).toISOString());
  const old = new Date(Date.now() - 600000); utimesSync(h.record("s2"), old, old);
  await h.start(); await h.idle();
  ensure(h.status("s1").join() === "accepted" && !h.captures("s2").length, `after on: ${h.status("s1")} ${h.status("s2")}`);
  // off while a capture runs: that one ends, the next one waits.
  write(join(h.stub, "extract.delay.txt"), "1500");
  h.say("s4", "One more."); h.say("s5", "And one.");
  await h.end("s4"); await h.until("running", () => list(h.auto("running")).length === 1);
  await h.end("s5"); h.must("off");
  await h.until("the end of the worker", () => !h.busy(), 30000);
  ensure(h.status("s4").join() === "accepted" && !h.captures("s5").length && h.waits().length === 1, `s4 ${h.status("s4")}, s5 ${h.status("s5")}`);
  note("While off: no mark, no capture, the waiting mark stays, and init does not switch it on. After on, the next start captured the waiting mark but not the session from the off time. off during a capture lets it end, and the next mark waits.");
  outputs.push(["gcontext off", off], ["gcontext on", on]);
});
await check(54, (note) => {
  const h = new Handbook("gone"), removed = join(data, ".removed"), count = () => existsSync(removed) ? readdirSync(removed).filter((name) => name.startsWith("gone-")).length : 0;
  const handbook = bytes(h.handbook), state = files(h.state).map((file) => file.slice(h.state.length));
  const out = h.must("remove");
  ensure(!existsSync(h.state) && count() === 1 && bytes(h.handbook) === handbook, "the folders");
  const moved = join(removed, readdirSync(removed).find((name) => name.startsWith("gone-"))!);
  ensure(state.every((file) => existsSync(join(moved, file))) && out.includes(moved), "a file of the state is gone");
  h.must("init"); h.must("remove");
  ensure(count() === 2 && existsSync(moved), "the second remove");
  const again = h.cli("remove");
  ensure(again.code === 1 && again.err.includes("No handbook for this folder"), again.err);
  note("The whole state folder is in .removed/, the handbook folder has the same bytes, and a second remove makes a second folder.");
  outputs.push(["gcontext remove", out]);
});
await check(55, async (note) => {
  const h = new Handbook("working");
  h.say("w1", "Plan."); await h.end("w1"); await h.idle();
  for (const lock of [join(h.state, "lock"), h.auto("lock")]) {
    write(lock, JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
    // The lock files aside: remove takes the one that is free and gives it back.
    const now = () => bytes(h.handbook) + read(join(h.project, ".claude/settings.local.json")) + JSON.stringify(files(h.state).filter((file) => !/lock/.test(file)).map((file) => [file, read(file)]));
    const before = now(), result = h.cli("remove");
    ensure(result.code === 1 && result.err.includes("A capture or a build runs.") && now() === before, `${lock}: ${result.code} ${result.err}`);
    ensure(h.command("SessionEnd") !== undefined && existsSync(h.state), "it removed a part");
    renameSync(lock, `${lock}.proof`);
  }
  ensure(h.cli("remove").code === 0, "after the capture");
  note("With the lock of the handbook or of the background process held, remove refuses and changes nothing. After it, remove works.");
});
await check(56, (note) => {
  const project = folderOf("blocks"), agents = join(project, "AGENTS.md"), claude = join(project, "CLAUDE.md");
  const otherBlock = "<!-- gcontext:begin -->\n## Handbook\n\nThis project has a handbook: /somewhere/else/index.md\n<!-- gcontext:end -->\n";
  write(agents, "Use pnpm.\n\nMore text.\n"); write(claude, `# C\n\n<!-- gcontext:begin -->\n## Handbook\n\nThis project has a handbook: @handbook/index.md\n<!-- gcontext:end -->\n`);
  ensure(runIn(project, baseEnv, "init").code === 0 && read(agents).includes("gcontext:begin"), "init");
  ensure(runIn(project, baseEnv, "remove").code === 0, "remove");
  ensure(read(agents) === "Use pnpm.\n\nMore text.\n" && read(claude) === "# C\n", `${JSON.stringify(read(agents))} ${JSON.stringify(read(claude))}`);
  ensure(read(join(project, ".claude/settings.local.json")).trim() === "{}", read(join(project, ".claude/settings.local.json")));
  write(agents, `Top.\n\n${otherBlock}Bottom.\n`);
  ensure(runIn(project, baseEnv, "init", "--no-load").code === 0 && runIn(project, baseEnv, "remove").code === 0 && read(agents) === `Top.\n\n${otherBlock}Bottom.\n`, "the block of another handbook");
  note("The block of this handbook goes out of AGENTS.md and CLAUDE.md, every other text stays, and the file stays. A block that names another handbook stays. Settings that held only gcontext hooks become {}.");
});
await check(57, async (note) => {
  const h = new Handbook("ghost");
  const commands = hooksOf(h.project).map(([event, item]) => [event, item.command as string] as const);
  h.must("remove");
  const before = files(data).length;
  for (const [event, command] of commands) silentRun(shell(command, { hook_event_name: event, session_id: "g", cwd: h.project, transcript_path: h.record("g"), source: "startup" }, h.project), event);
  silentRun(shell(`${word(process.execPath)} ${word(join(repo, "bin/gcontext-load.js"))} --config ${word(join(h.state, "load/config.json"))}`, { hook_event_name: "SessionEnd", session_id: "g", cwd: h.project }, h.project), "the earlier command");
  ensure(files(data).length === before && !existsSync(h.state), "a hook wrote");
  ensure(!runIn(tmp, baseEnv, "list").out.includes("removed") && !runIn(tmp, baseEnv, "doctor").out.includes(".removed"), "list or doctor");
  process.env.GCONTEXT_DATA_DIR = data;
  const { handbookNames } = await import("../../src/gateway/agents/projects.js");
  ensure(handbookNames().includes("made") && !handbookNames().some((name) => name.includes("removed")), "the server");
  note("Each hook that stays prints nothing and writes nothing. list, doctor, and the server do not show .removed.");
});
await check(58, (note) => {
  const h = new Handbook("again");
  write(join(h.handbook, "rules.md"), `${read(join(h.handbook, "rules.md"))}- mine: A line of the person.\n`);
  h.must("remove");
  const before = bytes(h.handbook), out = h.must("init");
  ensure(out.includes("rules      ./handbook/rules.md (kept)") && bytes(h.handbook) === before && h.command("SessionEnd"), out);
  note("init after remove uses the handbook that stayed and its rules.");
});

// M3. A session of some days ago, with its record as old as its last message.
const DAY = 86400000;
function oldSession(h: Handbook, session: string, words: string, days: number, options: { entrypoint?: string; title?: string } = {}) {
  const at = Date.now() - days * DAY, entry = (type: string, content: unknown, ms: number) => ({ uuid: `u${++uuid}`, sessionId: session, type, cwd: h.project, timestamp: new Date(at + ms).toISOString(), gitBranch: "main", ...(options.entrypoint && { entrypoint: options.entrypoint }), message: { role: type, content } });
  const rows: object[] = [...(options.title ? [{ type: "custom-title", customTitle: options.title, sessionId: session }] : []), entry("user", `${words} ${QUOTE}`, 0), entry("assistant", [{ type: "text", text: `Done: ${words}` }], 60000)];
  write(h.record(session), read(h.record(session)) + rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
  utimesSync(h.record(session), new Date(at + 60000), new Date(at + 60000));
}
const callCounts = () => [read(claudeCalls).length, read(uvCalls).length].join();
const localTime = (ms: number) => { const at = new Date(ms), two = (n: number) => String(n).padStart(2, "0"); return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`; };
const memoryOf = (h: Handbook) => join(dirname(h.record("x")), "memory");
const seeds = new Handbook("seeds");
write(join(seeds.project, "AGENTS.md"), "Use pnpm.\n");
write(join(memoryOf(seeds), "MEMORY.md"), "# Memory\n\n- [Harbors](harbors.md): use the LOCAL time\n\n\n- tail with no newline");
write(join(memoryOf(seeds), "harbors.md"), "---\nname: harbors\n---\r\n\r\n```\n{{name}} in a fence\n```\n\tA tab and a \x1b[31mcolor\x1b[0m.\n   \n## A heading\n");
write(join(memoryOf(seeds), "alpha.md"), "Alpha line.\n");
write(join(memoryOf(seeds), "empty.md"), "\n \n");
write(join(memoryOf(seeds), "notes.txt"), "NOT MARKDOWN\n"); write(join(memoryOf(seeds), "sub/deep.md"), "DEEP FILE\n");
write(join(tmp, "outside.md"), "OUTSIDE LINE\n"); symlinkSync(join(tmp, "outside.md"), join(memoryOf(seeds), "link.md"));
for (let n = 1; n <= 43; n += 1) write(join(seeds.project, `docs/d${String(n).padStart(2, "0")}.md`), "# D\n");
for (const path of ["docs/deep/inner.md", "docs/.hidden.md", "docs/node_modules/pack.md", "docs/note.txt", "README.txt", "readme-old.md", "OTHER.md"]) write(join(seeds.project, path), "x\n");
for (let n = 1; n <= 6; n += 1) oldSession(seeds, `seed-${n}`, `Plan page ${n}.`, 10 - n, n === 4 ? { title: "Evil\u001b[2J `title`\n# Heading" } : {});
seeds.say("seed-7", "Plan page 7.", { old: 10 });
oldSession(seeds, "auto-1", "An automated run.", 2, { entrypoint: "sdk-cli" });
seeds.say("current-1", "The setup session.");
write(seeds.record("no-message"), `${JSON.stringify({ type: "summary", summary: "x" })}\n`);
write(seeds.record("broken"), `${JSON.stringify({ uuid: "b1", sessionId: "broken", type: "user", cwd: "/somewhere/else", timestamp: new Date().toISOString(), message: { role: "user", content: "Other project." } })}\n`);
const seedRun = (h: Handbook, env: NodeJS.ProcessEnv = {}, ...args: string[]) => runIn(h.project, h.env({ CLAUDE_CODE_SESSION_ID: "current-1", ...env }), "seed-input", ...args);
const seedText = seedRun(seeds).out;
const part = (text: string, title: string) => text.split(`## ${title}\n`)[1]?.split("\n## ")[0] ?? "";

await check(59, (note) => {
  const before = bytes(data, projects, claudeConfig), calls = callCounts();
  const result = seedRun(seeds);
  ensure(result.code === 0 && result.err === "" && result.out === seedText, `${result.code} ${result.err}`);
  ensure(bytes(data, projects, claudeConfig) === before && callCounts() === calls && !existsSync(seeds.keys), "it wrote, or it started something");
  const bare = new Handbook("seed-bare"), was = bytes(data, projects, claudeConfig);
  const first = seedRun(bare);
  ensure(first.code === 0 && /None: no \.md file in /.test(first.out) && part(first.out, "The last sessions of the project").includes("None.") && first.out.includes("No session to offer."), `${first.out} ${first.err}`);
  renameSync(join(bare.handbook, "rules.md"), join(bare.project, "rules.away"));
  const noRules = seedRun(bare);
  ensure(noRules.code === 0 && noRules.out.includes(`${join(bare.handbook, "rules.md")} (not there yet)`), `${noRules.out} ${noRules.err}`);
  renameSync(join(bare.project, "rules.away"), join(bare.handbook, "rules.md"));
  ensure(bytes(data, projects, claudeConfig) === was, "the bare handbook changed");
  note("No byte of the data folder, the projects, and the Claude folder changed. No uv, no claude, no stub call. With no session, no memory, and no rules it ends with 0.");
  outputs.push(["gcontext seed-input", seedText]);
});
await check(60, (note) => {
  const text = part(seedText, "The Claude memory of the project"), ids = [...text.matchAll(/^m(\d+) /gm)].map((match) => Number(match[1]));
  for (const line of ["m1 # Memory", "m2 - tail with no newline", "m3 Alpha line.", "m4 ```", "m5 {{name}} in a fence", "m6 ```", "m8 ## A heading"]) ensure(text.includes(`\n${line}\n`), `no line ${line}: ${text}`);
  ensure(/\nm7 {3}A tab and a \?\[31mcolor\?\[0m\.\n/.test(text), text);
  ensure(ids.join() === Array.from({ length: 8 }, (_, i) => i + 1).join() && text.includes("4 files and 8 lines"), `IDs ${ids}`);
  ensure(text.indexOf("### MEMORY.md") > 0 && text.indexOf("### MEMORY.md") < text.indexOf("### alpha.md") && !/NOT MARKDOWN|DEEP FILE|OUTSIDE LINE/.test(text), "order, or a line of another file");
  note("8 lines of 4 files, each one time with its ID, MEMORY.md first. A .txt file, a folder, and a link are out.");
});
await check(61, (note) => {
  const list = part(seedText, "The documents of the project");
  for (const path of ["README.md", "README.txt", "readme-old.md", "CLAUDE.md", "AGENTS.md", "docs/d01.md", "docs/d40.md"]) ensure(list.includes(`- ${join(seeds.project, path)}\n`), `no ${path}: ${list}`);
  ensure(!/d41|inner|hidden|node_modules|note\.txt|OTHER|handbook\//.test(list) && list.includes("- and 4 more .md files in "), list);
  ensure(seedText.includes(`- The rules: ${join(seeds.handbook, "rules.md")}`) && seedText.includes(`- The handbook folder: ${seeds.handbook}`), seedText.slice(0, 300));
  // The handbook in docs/, and as docs/.
  for (const folder of ["docs/handbook", "docs"]) {
    const project = folderOf(`docs-${folder.length}`); write(join(project, "docs/own.md"), "# Own\n");
    if (folder === "docs") { cpSync(seeds.handbook, join(project, "docs"), { recursive: true }); }
    const made = runIn(project, baseEnv, "init", "--handbook", folder); ensure(made.code === 0, made.err);
    const out = part(runIn(project, baseEnv, "seed-input").out, "The documents of the project");
    ensure(out.includes("README.md") && out.includes("own.md") === (folder !== "docs") && !out.includes("index.md"), `${folder}: ${out}`);
  }
  note("README, CLAUDE.md, AGENTS.md, and 40 docs with the count of the rest. The handbook folder, hidden files, and node_modules are out, also when the handbook is in docs/ or is docs/.");
});
await check(62, (note) => {
  const list = part(seedText, "The last sessions of the project");
  const order = [...list.matchAll(/^ {2}(seed-\d), /gm)].map((match) => match[1]);
  ensure(order.join() === "seed-7,seed-6,seed-5,seed-4,seed-3", `sessions ${order}: ${list}`);
  const first = Date.parse(JSON.parse(read(seeds.record("seed-6")).split("\n")[0]!).timestamp);
  ensure(list.includes(`- ${localTime(first)}  Plan page 6. ${QUOTE}\n  seed-6, from before the handbook`), list);
  ensure(list.includes("1 newer record does not read. See: gcontext inbox seeds --before-since") && !list.includes("no-message"), list);
  note("The 5 newest of 7 sessions, newest first, with local time, title, and ID. A record of another project is counted, a record with no message is not.");
});
await check(63, async (note) => {
  ensure(!/auto-1|current-1/.test(seedText), "an automated or the current session");
  const h = new Handbook("seed-states");
  for (const [n, name] of ["done", "dropped", "fresh"].entries()) oldSession(h, name, `Plan ${name}.`, 5 + n);
  ensure(h.cli("capture", "done", "--before-since").code === 0, "capture");
  const input = (process.env.GCONTEXT_DATA_DIR = data, process.env.CLAUDE_CONFIG_DIR = claudeConfig, (await (await import("../../src/readers/inputs.js")).readInputs("seed-states"))[0]!);
  write(join(h.state, "capture-inputs.json"), JSON.stringify([{ id: input.id, discarded: ["dropped.jsonl"] }]));
  const out = seedRun(h).out;
  ensure(out.includes("  done, captured already") && !out.includes("dropped") && !out.includes("capture seed-states done") && out.includes("gcontext capture seed-states fresh --before-since") && out.includes("about 2 model calls for 1 session"), out);
  ensure(seedRun(seeds, { CLAUDE_CODE_SESSION_ID: "" }).out.includes("current-1"), "with no known current session");
  note("Automated, current, and discarded sessions are out. A captured session shows with no command.");
});
await check(64, async (note) => {
  const commands = [...seedText.matchAll(/^gcontext capture (\S+) (\S+)( --before-since)?$/gm)].map((match) => [match[1], match[2], !!match[3]].join());
  ensure(commands.join(" ") === "seeds,seed-3,true seeds,seed-4,true seeds,seed-5,true seeds,seed-6,true", `commands ${commands.join(" ")}`);
  ensure(/seed-7, gcontext captures it by itself at the next start/.test(seedText), "seed-7");
  seeds.must("off");
  const off = seedRun(seeds).out;
  ensure(/^gcontext capture seeds seed-7$/m.test(off) && off.includes("seed-7, not captured"), off);
  seeds.must("on");
  const line = /^gcontext (capture seeds seed-3 --before-since)$/m.exec(seedText)![1]!.split(" ");
  const ran = runIn(tmp, seeds.env(), ...line);
  ensure(ran.code === 0 && ran.out.includes("Written into the handbook: index.md"), `${ran.code} ${ran.out} ${ran.err}`);
  note("The commands are oldest first, with the flag for a session from before since only. A session from after since shows that gcontext captures it by itself, or a command with no flag after gcontext off. One printed command ran as it is, from another folder.");
});
await check(65, (note) => {
  ensure(seedText.includes("Each capture makes about 2 model calls. All of them together: about 8 model calls for 4 sessions. gcontext starts none of these captures by itself"), seedText);
  seeds.settings({ capture: "steps" });
  write(join(tmp, "jev.json"), JSON.stringify({ rules: [] }));
  const steps = seedRun(seeds, { GCONTEXT_JEV_PROVIDER: "stub", GCONTEXT_JEV_STUB: join(tmp, "jev.json") }).out, noKey = seedRun(seeds).out;
  ensure(steps.includes("Each capture makes about 1 model call and some Jev calls. All of them together: about 3 model calls for 3 sessions.") && noKey.includes("Each capture makes about 2 model calls."), `${steps.slice(-600)} ${noKey.slice(-600)}`);
  seeds.settings({ capture: undefined });
  note("4 sessions, 8 calls in two-calls. steps with Jev: 1 Claude call for each session, and Jev calls. steps with no Jev runs as two-calls: 2.");
});
await check(66, (note) => {
  const old = new Handbook("seed-old", "old");
  oldSession(old, "o1", "Plan the old one.", 4); old.say("o2", "After since.", { old: 10 });
  const out = seedRun(old).out;
  ensure(out.includes(`- The rules: ${join(old.state, "rules.md")}`) && /^gcontext capture seed-old o1 --before-since\ngcontext capture seed-old o2$/m.test(out), out);
  const other = runIn(tmp, baseEnv, "seed-input", "seed-old");
  ensure(other.code === 0 && other.out.includes(`- The project: ${old.project}`), other.err);
  const none = runIn(tmp, baseEnv, "seed-input");
  ensure(none.code === 1 && none.err.includes("No handbook for this folder"), none.err);
  const pack = folderOf("seed-pack"); write(join(pack, "docs/one.md"), "# One\n");
  ensure(runIn(pack, baseEnv, "init", "seed-pack", "--reader", "package").code === 0, "init package");
  const packed = runIn(pack, baseEnv, "seed-input", "seed-pack");
  ensure(packed.code === 0 && packed.out.includes(`- The project: ${pack}`) && packed.out.includes("docs/one.md") && packed.out.includes("reads session packages"), `${packed.out} ${packed.err}`);
  note("An old handbook shows the rules of its state folder and a command for each session. A name works from another folder. A package handbook takes the current folder as its project.");
});
await check(67, (note) => {
  ensure(!/[\x00-\x09\x0b-\x1f\x7f]/.test(seedText), "a control character");
  ensure(/^- \S+ \S+ {2}Evil\?\[2J `title` # Heading$/m.test(seedText), part(seedText, "The last sessions of the project"));
  ensure([...seedText.matchAll(/^## .*/gm)].map((match) => match[0]).join() === "## The documents of the project,## The Claude memory of the project,## The last sessions of the project,## The offer for the person", "another heading");
  ensure((seedText.match(/^```$/gm)?.length ?? 0) % 2 === 0, "a fence is open");
  note("Control characters show as ?, a title is one line, and no memory line can be a heading or a fence of the output.");
});

const before = new Handbook("before");
oldSession(before, "past", "Plan the past.", 3);
await check(68, (note) => {
  const was = bytes(before.handbook), settings = read(join(before.state, "settings.json"));
  const refused = before.cli("capture", "past");
  ensure(refused.code === 1 && refused.err.includes("No session past") && refused.err.includes("gcontext capture before past --before-since") && bytes(before.handbook) === was && before.calls() === 0, `${refused.code} ${refused.err}`);
  ensure(read(join(before.state, "settings.json")) === settings, "settings.json");
  note(refused.err.trim());
  outputs.push(["gcontext capture of a session from before since, with no flag", refused.err]);
});
await check(72, (note) => {
  ensure(!before.must("inbox").includes("past") && before.must("inbox").includes("1 session starts before"), "inbox");
  const all = before.must("inbox", "--before-since");
  ensure(/^new .*past$/m.test(all) && all.includes("gcontext capture before <session> --before-since") && runIn(tmp, baseEnv, "inbox", "before", "--before-since").out === all, all);
  note("inbox hides the session and counts it. inbox --before-since lists it as new.");
});
await check(69, (note) => {
  const settings = read(join(before.state, "settings.json"));
  // One message from after since: the flag takes the whole session.
  before.say("past", "Plan it again today.", { old: 10 });
  const result = before.cli("capture", "past", "--before-since");
  ensure(result.code === 0 && result.out.includes("Written into the handbook: index.md") && before.index.includes(ADDED), `${result.code} ${result.out} ${result.err}`);
  const source = read(join(before.captures("past")[0]!, "source.json"));
  ensure(source.includes("Plan the past.") && source.includes("Plan it again today.") && before.calls() === 2, "not all messages");
  ensure(read(join(before.state, "settings.json")) === settings, "settings.json changed");
  note("The capture took the 2 old messages and the 2 new ones, with 2 stub calls, and the handbook holds the line.");
});
await check(70, async (note) => {
  oldSession(before, "past-2", "Plan another past.", 2);
  const settings = json(join(before.state, "settings.json"));
  ensure(Number.isFinite(Date.parse(settings.since)) && !before.must("inbox").includes("past-2") && before.cli("capture", "past-2").code === 1, "the flag stayed on");
  await before.start(); await before.idle();
  ensure(before.captures("past-2").length === 0 && !before.waits().length, "the background process took an old session");
  note("After the flag, inbox and capture hide an old session again, and a start of Claude Code does not capture it.");
});
await check(71, async (note) => {
  ensure(before.row("past") === "captured" && /^captured .*past$/m.test(before.must("inbox", "--before-since")), "past is new again");
  const again = before.cli("capture", "past", "--before-since");
  ensure(again.code === 1 && again.err.includes("captured already"), again.err);
  write(join(before.stub, "operations.txt"), addAnswer("- A line of the later messages."));
  before.say("past", "A later word.");
  await before.end("past"); await before.idle();
  const later = read(join(before.captures("past")[1]!, "source.json"));
  const paragraphs = JSON.parse(later).paragraphs.map((item: any) => item.text).join("\n");
  ensure(before.status("past").join() === "accepted,accepted" && paragraphs.includes("A later word.") && !paragraphs.includes("Plan the past."), `${before.status("past")} ${paragraphs}`);
  // A session that crosses since, captured with no flag: its older messages stay, and the refusal names the flag.
  oldSession(before, "cross", "The old half.", 3); before.say("cross", "The new half.", { old: 10 });
  write(join(before.stub, "operations.txt"), addAnswer("- A line of the new half."));
  ensure(before.cli("capture", "cross").code === 0, "cross");
  const half = before.cli("capture", "cross");
  ensure(half.code === 1 && half.err.includes("gcontext capture before cross --before-since"), half.err);
  write(join(before.stub, "operations.txt"), addAnswer("- A line of the old half."));
  ensure(before.cli("capture", "cross", "--before-since").code === 0 && before.status("cross").join() === "accepted,accepted", "the old half");
  const halves = before.captures("cross").map((dir) => JSON.parse(read(join(dir, "source.json"))).paragraphs.map((item: any) => item.text).join("\n"));
  ensure(!halves[0]!.includes("old half") && halves[1]!.includes("old half") && !halves[1]!.includes("new half"), JSON.stringify(halves));
  note("The old messages count as captured with and without the flag. Later messages are captured alone. A session that crosses since gives its older messages to the flag.");
});
await check(73, (note) => {
  for (const args of [["log"], ["undo"], ["accept", "x"], ["reject", "x"], ["preanalyse"], ["build"], ["seed-input"], ["retry", "x"], ["on"], ["init"]]) {
    const result = before.cli(...args, "--before-since");
    ensure(result.code === 2 && result.err.includes(`gcontext ${args[0]} has no option --before-since`), `${args[0]}: ${result.code} ${result.err}`);
  }
  note("10 other commands refuse the flag.");
});

await check(74, (note) => {
  const skill = read(inPackage("skills/gcontext-seed/SKILL.md")), steps = skill.split("## Steps")[1]!.split("\n## ")[0]!;
  ensure(/^\s*1\. Run `gcontext seed-input`/.test(steps) && steps.includes("If `gcontext` has no such command, read the project files yourself"), "step 1");
  ensure(steps.includes("the count of model calls that it prints") && steps.includes("Do not run them, and do not start a capture in another way"), "the offer");
  ensure(steps.includes("The tree of the handbook") && steps.includes("each with its ID, its text, and the reason"), "the end");
  ensure(steps.includes("An older handbook, with its rules in `~/.gcontext/<name>/`: build the fact index once") && skill.includes("## The way for a new project") && skill.includes("Ask at most five questions."), "an old handbook, or a new project");
  const numbers = [...steps.matchAll(/^(\d+)\. /gm)].map((match) => Number(match[1]));
  ensure(numbers.join() === numbers.map((_, i) => i + 1).join() && steps.includes("step 8 fills it") && /^8\. Fill the/m.test(steps) && steps.includes("your reason for step 11") && /^11\. Print the result/m.test(steps), `steps ${numbers}`);
  note("The text of the skill is checked. What an agent does with it is not: that is open for the live check.");
});
const keeps = new Handbook("keeps");
await check(75, async (note) => {
  const start = async (h: Handbook) => { const result = await h.hook("SessionStart", `k-${++uuid}`); await h.idle(); return String(result.json.hookSpecificOutput.additionalContext); };
  const text = await start(keeps), form = "gcontext remember keeps --file <path in the handbook> \"<line>\"";
  ensure(text.includes(`\`${form}\``) && text.includes("Do not run it for something that the user did not ask to remember.") && text.includes("2. Do not write or change files in the handbook folder."), text);
  keeps.settings({ review: true }); ensure((await start(keeps)).includes(form), "review"); keeps.settings({ review: undefined });
  const old = new Handbook("keeps-old", "old");
  ensure(!(await start(old)).includes("gcontext remember"), "old");
  const guard = await keeps.hook("PreToolUse", "g", { tool_name: "Write", tool_input: { file_path: join(keeps.handbook, "product/x.md"), content: "x" } });
  const filled = keeps.index.replace(/\{\{[^}]*\}\}/g, "A page of tides.");
  write(join(keeps.handbook, "index.md"), filled);
  const asks = await keeps.hook("PreToolUse", "g", { tool_name: "Write", tool_input: { file_path: join(keeps.handbook, "product/x.md"), content: "x" } });
  ensure(guard.out === "" && asks.json?.hookSpecificOutput?.permissionDecision === "ask", `${guard.out} ${asks.out}`);
  note("The start text of a local handbook holds the command with the name, also with review. The start text of an old handbook does not (check 35: byte for byte). The guard asks as before.");
});
const told = (h: Handbook, ...args: string[]) => h.cli("remember", ...args);
const LINE = "The tide cache keeps the data for 6 hours.";
await check(76, (note) => {
  const at = (path: string) => join(keeps.handbook, path);
  const cases: Array<[string, string, string]> = [
    ["list.md", "# List\n\n- One.\n", `- ${LINE}\n`],
    ["star.md", "# List\n\n* One.\n  * Two.\n", `* ${LINE}\n`],
    ["no-newline.md", "- One.", `\n- ${LINE}\n`],
    ["heading.md", "# Top\n\n## Cache\n", `\n- ${LINE}\n`],
    ["paragraph.md", "# Top\n\nA text.", `\n\n${LINE}\n`],
    ["table.md", "| a | b |\n| - | - |\n| 1 | 2 |\n", `\n${LINE}\n`],
    ["blank.md", "A text.  \n\n\n", `${LINE}\n`],
    ["crlf.md", "# Top\r\n\r\nA text.\r\n", `\r\n${LINE}\r\n`],
    ["empty.md", "", `- ${LINE}\n`],
    ["spaces.md", "- One.\n\n\n", `- ${LINE}\n`],
    ["rule.md", "A text.\n\n---\n", `\n${LINE}\n`],
  ];
  for (const [path, text, end] of cases) {
    write(at(`product/${path}`), text);
    const result = told(keeps, "--file", `product/${path}`, LINE);
    ensure(result.code === 0 && result.out.includes(`Added to product/${path} of the handbook keeps.`) && result.out.includes("gcontext undo keeps") && read(at(`product/${path}`)) === text + end, `${path}: ${result.err} ${JSON.stringify(read(at(`product/${path}`)))}`);
  }
  for (let i = 0; i < cases.length; i += 1) keeps.must("undo");
  ensure(cases.every(([path, text]) => read(at(`product/${path}`)) === text), "undo of each one");
  const guide = keeps.index, root = told(keeps, "--file", "index.md", LINE);
  ensure(root.code === 0 && keeps.index.startsWith(guide) && keeps.index.trimEnd().endsWith(LINE), root.err); keeps.must("undo");
  note(`${cases.length} files: lists with - and *, a heading, a paragraph, a table, blank lines, CRLF, no line end, an empty file, a rule. Only the end of each file changed, and ${cases.length} undos gave the same bytes back.`);
  outputs.push(["gcontext remember", root.out]);
});
await check(77, (note) => {
  const made = told(keeps, "--file", "product/tide-cache_rules.md", LINE), file = join(keeps.handbook, "product/tide-cache_rules.md");
  ensure(made.code === 0 && made.out.includes("Made product/tide-cache_rules.md") && read(file) === `# Tide cache rules\n\n- ${LINE}\n`, `${made.err} ${read(file)}`);
  const second = told(keeps, "--file", "product/tide-cache_rules.md", "Another line.");
  ensure(second.code === 0 && read(file) === `# Tide cache rules\n\n- ${LINE}\n- Another line.\n`, read(file));
  keeps.must("undo"); keeps.must("undo");
  ensure(!existsSync(file) && existsSync(join(keeps.handbook, "product")), "undo");
  const was = bytes(keeps.handbook);
  for (const [path, words] of [["product/notes.txt", "is not a Markdown file"], ["product/none", "is not a Markdown file"], ["fresh/notes.md", "fresh/ is not a folder of the handbook keeps"], ["product/Index.md", ""], ["product/---.md", "a word in it"]] as const) {
    if (!words) { renameSync(join(keeps.handbook, "product/index.md"), join(keeps.project, "guide.away")); }
    const result = told(keeps, "--file", path, LINE);
    if (!words) renameSync(join(keeps.project, "guide.away"), join(keeps.handbook, "product/index.md"));
    ensure(result.code === 1 && result.err.includes(words || "does not make one"), `${path}: ${result.code} ${result.err}`);
  }
  ensure(bytes(keeps.handbook) === was, "a refusal wrote");
  note("A new file has a title from its name. No other type, no new folder, no new index.md. Undo removes the new file.");
});
// What a refusal must leave as it was: the handbook, the records, the lock files, and the fact index.
const stateOf = (h: Handbook) => bytes(h.project, join(h.state, "changes"), join(h.state, "fact-index")) + readdirSync(h.state).sort().join();
const refuses = (h: Handbook, path: string, line: string, words: string, code = 1) => {
  const was = stateOf(h), result = told(h, "--file", path, line);
  ensure(result.code === code && result.err.includes(words) && result.out === "", `${path} ${JSON.stringify(line)}: ${result.code} ${result.err} ${result.out}`);
  ensure(stateOf(h) === was, `${path}: the refusal left something`);
};
await check(78, (note) => {
  write(join(keeps.project, "out.md"), "# Out\n"); mkdirSync(join(keeps.project, "out"), { recursive: true });
  symlinkSync(join(keeps.project, "out.md"), join(keeps.handbook, "product/link.md")); symlinkSync(join(keeps.project, "out"), join(keeps.handbook, "linked"));
  symlinkSync(join(keeps.handbook, "index.md"), join(keeps.handbook, "product/back.md")); symlinkSync(join(keeps.project, "gone.md"), join(keeps.handbook, "product/gone.md"));
  for (const [path, words] of [["../out.md", ".."], ["product/../../out.md", ".."], [join(keeps.handbook, "index.md"), "inside the handbook"], ["~/out.md", "inside the handbook"], ["product/link.md", "is a link. gcontext does not change"], ["linked/x.md", "is a link"], ["product/back.md", "is a link"], ["product/gone.md", "is a link"], ["", "--file"], [".", "not the root"]] as const) refuses(keeps, path, LINE, words, path === "" ? 2 : 1);
  ensure(read(join(keeps.project, "out.md")) === "# Out\n" && !existsSync(join(keeps.project, "gone.md")), "out");
  note("..; an absolute path; ~; a link to a file, to a folder, to a missing file, and back into the handbook: each one is refused.");
});
await check(79, (note) => {
  keeps.settings({ exclude: ["rules.md", "private/", "*.tmp.md"] });
  write(join(keeps.handbook, "private/a.md"), "# A\n"); write(join(keeps.handbook, "product/.hidden.md"), "# H\n"); writeFileSync(join(keeps.handbook, "product/binary.md"), Buffer.from([0x23, 0xff, 0xfe, 0x0a]));
  mkdirSync(join(keeps.handbook, "product/folder.md"), { recursive: true });
  for (const [path, words] of [["rules.md", "is the rules of the handbook"], ["./rules.md", "is the rules of the handbook"], ["RULES.md", "is the rules of the handbook"], ["private/a.md", "excluded"], ["private/b.md", "excluded"], ["product/x.tmp.md", "excluded"], ["product/.hidden.md", "hidden"], ["product", "not a Markdown file"], ["product/folder.md", "is a folder"], ["product/binary.md", "not a text file"], ["product/a\nb.md", "not valid"]] as const) refuses(keeps, path, LINE, words);
  // Another case of letters: on a disk that ignores it, the real path decides.
  if (existsSync(join(keeps.handbook, "PRIVATE/a.md"))) { refuses(keeps, "PRIVATE/a.md", LINE, "excluded"); refuses(keeps, "Private/new.md", LINE, "excluded");
    write(join(keeps.handbook, "product/case.md"), "- One.\n"); const result = told(keeps, "--file", "PRODUCT/Case.md", LINE); ensure(result.code === 0 && result.out.includes("Added to product/case.md"), result.err + result.out); keeps.must("undo"); }
  note("rules.md in any form, excluded, hidden, and binary files, and folders are refused.");
});
await check(80, (note) => {
  write(join(keeps.handbook, "product/has.md"), `# Has\n\n*   ${LINE}  \n\nA paragraph.\n`);
  for (const line of ["", "   ", "-", "- ", "* "]) refuses(keeps, "product/has.md", line, "The line is empty.");
  for (const line of ["One\nTwo", "One\r\nTwo", "One\u2028Two", "One\u0007Two", "One\u001b[31mTwo"]) refuses(keeps, "product/has.md", line, "one line");
  for (const line of [LINE, `- ${LINE}`, `  ${LINE} `, LINE.replace("cache", "cache ")]) refuses(keeps, "product/has.md", line, "has this line already");
  note("Empty lines, line breaks, control characters, and a line that is there (also with another list mark or other spaces) are refused.");
});
await check(81, (note) => {
  ensure(!files(keeps.handbook).some((file) => file.includes(".gcontext-")) && !files(keeps.state).some((file) => /change\.json\.next$/.test(file)) && !existsSync(join(keeps.state, "lock")), "a temporary file or a lock");
  for (const [args, code] of [[["--file", "product/has.md"], 2], [["x"], 2], [["keeps", "--file", "product/has.md", "a", "b"], 2], [["--file", "product/has.md", "a", "--all"], 2], [["nobody", "--file", "product/has.md", "a"], 1]] as const) {
    const was = stateOf(keeps), result = told(keeps, ...args);
    ensure(result.code === code && result.err !== "" && stateOf(keeps) === was, `${args}: ${result.code} ${result.err}`);
  }
  note("Each refusal of checks 77 to 80 left the project, the records, the fact index, and the names in the state folder as they were, and ended with 1. A wrong form ends with 2.");
});
await check(82, (note) => {
  const lock = join(keeps.state, "lock"); write(lock, JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  const was = bytes(keeps.handbook), started = Date.now(), result = told(keeps, "--file", "product/list.md", LINE), ms = Date.now() - started;
  ensure(result.code === 1 && result.err.includes("A capture or a build runs. Nothing is written. Run the same command again when it ends.") && bytes(keeps.handbook) === was && ms > 4900 && ms < 9000, `${result.code} ${result.err} ${ms}`);
  const quick = Date.now(), bad = told(keeps, "--file", "../x.md", LINE);
  ensure(bad.code === 1 && bad.err.includes("..") && Date.now() - quick < 4000, "a refusal waits for the lock");
  renameSync(lock, `${lock}.proof`);
  ensure(told(keeps, "--file", "product/list.md", LINE).code === 0, "after the lock"); keeps.must("undo");
  note("With the lock held it waits 5 seconds, then it refuses and writes nothing. A wrong path is refused at once.");
  outputs.push(["gcontext remember while a capture runs", result.err]);
});
const recalls = new Handbook("recalls");
write(join(recalls.handbook, "product/cache.md"), "# Cache\n\n- An old fact.\n"); recalls.must("build");
await check(83, async (note) => {
  write(join(recalls.stub, "extract.delay.txt"), "1500");
  write(join(recalls.stub, "operations.txt"), addAnswer("- A line of the capture.", [{ op: "add", file: "product/cache.md", text: "- A fact of the capture." }]));
  recalls.say("r1", "Plan the recall."); await recalls.end("r1");
  await recalls.until("running", () => list(recalls.auto("running")).length === 1);
  await recalls.until("locked", () => existsSync(join(recalls.state, "lock")));
  const result = told(recalls, "--file", "product/cache.md", LINE);
  ensure(result.code === 0, result.err);
  await recalls.idle(); write(join(recalls.stub, "extract.delay.txt"), "0");
  if (recalls.status("r1").at(-1) !== "accepted") { await recalls.start(); await recalls.idle(); }
  const text = read(join(recalls.handbook, "product/cache.md"));
  ensure(text.includes(LINE) && text.includes("A fact of the capture.") && text.includes("An old fact.") && recalls.status("r1").at(-1) === "accepted", `${recalls.status("r1")} ${text}`);
  note(`remember ran while a capture ran, and waited for its lock. The file holds both lines. Captures of the session: ${recalls.status("r1").join(", ")}.`);
});
await check(84, (note) => {
  const file = join(recalls.handbook, "product/cache.md");
  const states = [read(file)];
  for (const line of ["First line.", "Second line."]) { ensure(told(recalls, "--file", "product/cache.md", line).code === 0, line); states.push(read(file)); }
  const second = recalls.must("undo");
  ensure(read(file) === states[1] && second.includes("Undone: the line of gcontext remember in product/cache.md"), second);
  // An edit of the person after it.
  write(file, `${states[1]}My edit.\n`);
  const refused = recalls.cli("undo");
  ensure(refused.code === 1 && refused.err.includes("product/cache.md") && refused.err.includes("git") && read(file) === `${states[1]}My edit.\n`, refused.err);
  write(file, states[1]!); ensure(recalls.cli("undo").code === 0 && read(file) === states[0], "the first");
  note("Two lines, two undos, each the same bytes. After an edit of the person, undo refuses and names the file.");
  outputs.push(["gcontext undo of a remembered line", second]);
});
await check(85, async (note) => {
  const calls = recalls.calls();
  ensure(told(recalls, "--file", "product/cache.md", "The index gets this line.").code === 0 && told(recalls, "--file", "product/new-facts.md", "The index gets this file.").code === 0, "remember");
  ensure(recalls.calls() === calls, "a model call");
  write(join(recalls.stub, "operations.txt"), addAnswer("- A line after the remember."));
  recalls.say("r2", "After the remember."); await recalls.end("r2"); await recalls.idle();
  const has = (words: string) => recalls.ledger().entries.some((entry: any) => JSON.stringify(entry).includes(words));
  ensure(recalls.status("r2").join() === "accepted" && recalls.calls() === calls + 2 && has("The index gets this line.") && has("The index gets this file."), `${recalls.status("r2")} ${recalls.calls() - calls}`);
  // The capture, then the file, then the line.
  recalls.must("undo"); recalls.must("undo"); recalls.must("undo");
  ensure(!existsSync(join(recalls.handbook, "product/new-facts.md")) && !has("The index gets this file."), "the facts of the new file");
  write(join(recalls.stub, "operations.txt"), addAnswer("- A line after the undo."));
  recalls.say("r3", "After the undo."); await recalls.end("r3"); await recalls.idle();
  ensure(recalls.status("r3").join() === "accepted" && recalls.calls() === calls + 4 && !has("The index gets this line."), `${recalls.status("r3")} ${recalls.calls() - calls}`);
  ensure(json(join(recalls.captures("r3")[0]!, "addition/index-preparation.json")).calls === 0, "a call for the index");
  note("The next capture indexed the line and the new file by code, with its 2 calls only. After 3 undos, the next capture ran, and the index holds neither.");
});
await check(86, async (note) => {
  await recalls.start(); await recalls.idle();
  ensure(told(recalls, "--file", "product/cache.md", "Show me in the log.").code === 0, "remember");
  const line = await recalls.start(); await recalls.idle();
  ensure(line === "", `start line: ${line}`);
  const log = recalls.must("log"), row = log.split("\n\n")[0]!;
  ensure(/^\S+ \S+ {2}remembered: Show me in the log\.\n {2}written\n {2}product\/cache\.md \+1$/.test(row), log);
  recalls.must("undo");
  ensure(/remembered: Show me in the log\.\n {2}undone\n/.test(recalls.must("log")), recalls.must("log"));
  note("gcontext log has one row for the line, with written or undone. The start line does not name it.");
  outputs.push(["gcontext log after gcontext remember", row]);
});
await check(87, (note) => {
  const review = new Handbook("recall-review", "review"), old = new Handbook("recall-old", "old");
  for (const h of [review, old]) {
    const was = bytes(h.handbook);
    const result = runIn(tmp, h.env(), "remember", h.name, "--file", "product/decisions.md", LINE);
    ensure(result.code === 0 && read(join(h.handbook, "product/decisions.md")).includes(LINE) && !h.captures("x").length, `${h.name}: ${result.err}`);
    ensure(runIn(tmp, h.env(), "log", h.name).out.includes(`remembered: ${LINE}`), "log");
    h.must("undo", h.name);
    ensure(bytes(h.handbook) === was, `${h.name}: undo`);
  }
  ensure(!existsSync(old.auto()), "an old handbook has auto/");
  const none = runIn(tmp, baseEnv, "remember", "--file", "a.md", "x");
  ensure(none.code === 1 && none.err.includes("No handbook for this folder"), none.err);
  note("A handbook that reviews, and an old handbook, take the line at once, by name from another folder. Undo works in both.");
});
await check(88, (note) => {
  const h = new Handbook("recall-text"), file = join(h.handbook, "product/text.md"), calls = callCounts();
  write(file, "# Text\n");
  const said: string[] = [];
  for (const line of ["It costs $5 & `x` in 'quotes' and \"quotes\".", "--watch starts the server", "-v is the flag", "1. not a number", "# not a heading", "ümläut \u{1f30a}"]) {
    // As the agent does it, through the shell.
    const result = shell(`gcontext remember --file product/text.md ${word(line)}`, "", h.project, h.env());
    ensure(result.code === 0, `${line}: ${result.err}`); said.push(line);
  }
  ensure(shell("gcontext remember --file=product/text.md -- --dry", "", h.project, h.env()).code === 0, "--"); said.push("--dry");
  ensure(read(file) === `# Text\n\n${said.map((line) => `- ${line}\n`).join("")}`, read(file));
  ensure(callCounts() === calls && !existsSync(h.keys) && !list(h.auto()).length, "a call or a mark");
  note(`${said.length} lines through /bin/sh, with $, backticks, quotes, and a start with - or --: each one is the text as it is. No model call, no mark.`);
});
await check(89, (note) => {
  // Another fake claude, which writes its environment. It is not the real one, and no model call runs.
  const dir = join(run, "paths/nested"), seen = join(dir, "seen.json"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "claude"), `#!${process.execPath}\nrequire("fs").writeFileSync(${JSON.stringify(seen)}, JSON.stringify(process.env)); console.log(JSON.stringify({ result: "ok" }));\n`, { mode: 0o755 });
  const script = join(dir, "call.ts");
  write(script, `import { claudeRunner } from ${JSON.stringify(join(repo, "src/models/claude.ts"))};\nconst reply = claudeRunner.runSync({ prompt: "x", cwd: ${JSON.stringify(dir)}, model: "sonnet", format: "json", tools: [], label: "x" } as any);\nif (reply.answer !== "ok") { console.error(reply.error); process.exit(1); }\n`);
  const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), script], { cwd: repo, env: { ...baseEnv, ...sessionEnv, ANTHROPIC_API_KEY: "x", PATH: `${dir}${delimiter}${baseEnv.PATH}` }, encoding: "utf8" });
  const env = result.status === 0 ? json(seen) : {};
  ensure(result.status === 0 && env.CLAUDECODE === undefined && env.CLAUDE_CODE_ENTRYPOINT === undefined && env.ANTHROPIC_API_KEY === undefined && env.CLAUDE_CODE_USE_VERTEX === "1" && env.PATH.startsWith(dir), `${result.stderr} ${JSON.stringify(env)}`);
  note("The claude runner of a capture that runs inside a Claude Code session starts claude with no CLAUDECODE and no CLAUDE_CODE_ENTRYPOINT. A fake claude ran. A real nested run is open for the live check.");
});

// M4: the package.
const tarList = spawnSync("tar", ["-tzf", tarball], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map((path) => path.replace(/^package\//, ""));
const tracked = spawnSync("git", ["ls-files"], { cwd: repo, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
const dataFiles = tracked.filter((path) => /^(src|clients|viewer\/server|templates|skills\/gcontext-seed)\//.test(path) && !path.endsWith(".ts") && !path.startsWith("clients/claude-code/plugin/"));
const code = files(join(installed, "dist")).filter((file) => dirname(file) === join(installed, "dist") && file.endsWith(".js"));
const buildId = /GCONTEXT_BUILD|"(0\.1\.0-[0-9a-f]{16})"/.exec(code.map(read).join("\n"))?.[1];
const freePort = () => new Promise<number>((done) => { const open = netServer(); open.listen(0, "127.0.0.1", () => { const { port } = open.address() as { port: number }; open.close(() => done(port)); }); });
// A server of gcontext with no stdin, as a service starts it.
type Running = { url: string; out: () => string; ms: number; stop: (signal: NodeJS.Signals) => Promise<number | null>; tree: () => string[] };
async function running(file: string, command: string, env: NodeJS.ProcessEnv): Promise<Running> {
  const port = await freePort(), started = performance.now();
  const child = spawn(process.execPath, [file, command, "--port", String(port)], { cwd: tmp, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; child.stdout.on("data", (part) => { out += part; }); child.stderr.on("data", (part) => { out += part; });
  const ended = new Promise<number | null>((done) => child.on("close", done));
  const url = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 30000; ; await sleep(50)) {
    if (child.exitCode !== null || Date.now() > end) { child.kill("SIGKILL"); throw new Error(`gcontext ${command} does not answer: ${out}`); }
    try { await fetch(`${url}/`); break; } catch { /* not yet */ }
  }
  if (file === gcontext) ran.add(formOf([command]));
  return { url, out: () => out, ms: performance.now() - started, stop: (signal) => { child.kill(signal); return ended; }, tree: () => processes().filter((line) => line.includes(`--port ${port}`)) };
}
const processes = () => spawnSync("ps", ["-axww", "-o", "pid=,command="], { encoding: "utf8" }).stdout.split("\n");
try {
const ask = async (url: string, method = "GET", body?: object, headers: Record<string, string> = {}) => {
  const answer = await fetch(url, { method, ...(body && { body: JSON.stringify(body) }), headers: { ...(body && { "content-type": "application/json" }), ...headers } });
  const text = await answer.text();
  let value: any; try { value = JSON.parse(text); } catch { value = undefined; }
  return { code: answer.status, text, json: value, headers: answer.headers };
};

await check(90, (note) => {
  ensure(tarList.length > 100 && tarList.every((path) => path.startsWith("node_modules/") || /^(package\.json|README\.md|LICENSE|bin\/gcontext\.js|dist\/[^/]+\.(js|json)|dist\/(src|clients|templates|skills\/gcontext(?:-seed)?|viewer\/server|viewer\/dist)\/.+)$/.test(path)), tarList.filter((path) => !/^(dist|bin)\//.test(path)).join());
  const bad = tarList.filter(path=>!path.startsWith("node_modules/")).filter((path) => /^(dev|work|tests|docs|manual)\//.test(path) || /\.(ts|tsx|map|env)$|(^|\/)\.env|__pycache__|\.DS_Store/.test(path));
  ensure(!bad.length, bad.join());
  const named = files(installed).filter((file) => !file.includes("/node_modules/vite/") && !file.startsWith(join(installed, "node_modules"))).filter((file) => [repo, main, homedir()].some((path) => readFileSync(file).includes(path)));
  ensure(!named.length, named.join());
  note(`${tarList.length} files: package.json, README.md, LICENSE, bin/gcontext.js, and dist/. ${Math.round(readFileSync(tarball).length / 1024)} kB packed.`);
});
await check(91, (note) => {
  const missing = dataFiles.filter((path) => !tarList.includes(`dist/${path}`)), other = dataFiles.filter((path) => !missing.includes(path) && !readFileSync(join(repo, path)).equals(readFileSync(inPackage(path))));
  ensure(!missing.length && !other.length, `missing: ${missing.join()}, other: ${other.join()}`);
  for (const path of ["src/gateway/facts/embed.py", "src/gateway/extraction/prompt.md", "templates/rules-project.md", "skills/gcontext-seed/SKILL.md", "clients/claude-code/client.json"]) ensure(dataFiles.includes(path), path);
  const page = read(inPackage("viewer/dist/index.html")), refs = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]!);
  ensure(refs.length >= 2 && refs.every((path) => existsSync(inPackage(`viewer/dist${path}`))), refs.join());
  const asked = code.flatMap((file) => [...read(file).matchAll(/new URL\("([^"]+\.(?:md|py|html|json))", new URL\("([^"]+)", import\.meta\.url\)/g)].map((match) => join(dirname(inPackage(match[2]!)), match[1]!)));
  ensure(asked.length > 60 && asked.every((file) => existsSync(file)), asked.filter((file) => !existsSync(file)).join());
  note(`${dataFiles.length} data files with the bytes of the repo, ${asked.length} files that the code names, and the built page with ${refs.length} files.`);
});
const pk = new Handbook("packaged");
await check(92, async (note) => {
  pk.say("p1", "Plan the package."); await pk.end("p1"); await pk.idle();
  ensure(pk.status("p1").join() === "accepted" && pk.index.includes(ADDED), `${pk.status("p1")}`);
  const prompts = files(join(pk.captures("p1")[0]!, "ai-calls")).map((file) => json(file).request.prompt as string);
  const linesOf = (path: string) => read(join(repo, path)).split("\n").filter((line) => line.length > 60 && !line.includes("{{"));
  const holds = (prompt: string, path: string) => linesOf(path).length > 1 && linesOf(path).every((line) => prompt.includes(line));
  const extract = prompts.find((prompt) => holds(prompt, "src/gateway/extraction/prompt.md")), add = prompts.find((prompt) => holds(prompt, "src/gateway/proposal/addition-operations.md"));
  ensure(prompts.length === 2 && extract && add && extract !== add, `${prompts.length} prompts, extract ${!!extract}, add ${!!add}`);
  ensure(!prompts.some((prompt) => linesOf("src/gateway/preanalyse/prompt.md").some((line) => prompt.includes(line))), "the Preanalyse prompt in a capture");
  cpSync(join(repo, "tests/e2e/stub/preanalyse.txt"), join(pk.stub, "preanalyse.txt"));
  ensure(pk.must("preanalyse", "packaged", "p1").includes("1 done"), "preanalyse");
  note("The two calls of a capture hold the lines of extraction/prompt.md and of addition-operations.md, not the ones of preanalyse/prompt.md.");
});
await check(93, (note) => {
  const texts = [join(installed, "bin/gcontext.js"), ...code].map((file) => [file, read(file)] as const);
  const tsx = texts.filter(([, text]) => /\btsx\b/.test(text)).map(([file]) => file);
  ensure(!tsx.length, tsx.join());
  const { builtinModules } = process.getBuiltinModule("node:module");
  const imports = new Set(texts.flatMap(([, text]) => [...text.matchAll(/^(?:import|export)[^"'()]*?["']([^"']+)["'];?$|\bimport\(["']([^"']+)["']\)|^\} from ["']([^"']+)["'];?$/gm)].map((match) => (match[1] ?? match[2] ?? match[3])!)));
  const others = [...imports].filter((name) => !name.startsWith("node:") && !builtinModules.includes(name) && !name.startsWith("."));
  ensure(imports.size > 20 && others.every((name) => name === "vite"), others.join());
  for (const [file, text] of texts) for (const match of text.matchAll(/["'](\.\/[\w.-]+\.js)["']/g)) if (match[1] !== "./dev.js" && /^import|from|import\(/.test(text.slice(Math.max(0, match.index - 8), match.index))) ensure(existsSync(join(dirname(file), match[1]!)), `${file} ${match[1]}`);
  note(`${texts.length} code files. Their imports: modules of Node, files of the package, and ${others.join() || "no package"}.`);
});
await check(94, (note) => {
  const own = json(join(installed, "package.json")), modules = readdirSync(join(installed, "node_modules"));
  ensure(JSON.stringify(own.dependencies) === JSON.stringify({ vite: json(join(repo, "viewer/package.json")).devDependencies.vite }) && !own.optionalDependencies && !own.peerDependencies, JSON.stringify(own.dependencies));
  ensure(!["preinstall", "install", "postinstall", "prepare"].some((name) => own.scripts[name]), "an install script");
  ensure(modules.includes("vite") && !modules.some((name) => ["tsx", "zod", "react", "gcontext-viewer", "@modelcontextprotocol", "@anthropic-ai", "@opentelemetry", "tailwindcss"].includes(name)), modules.join());
  ensure(own.engines.node === ">=22" && own.private === true && own.name === "@bleak-ai/gcontext", "package.json");
  note(`The install holds ${modules.filter((name) => !name.startsWith(".")).join(", ")}: vite and what vite needs.`);
});
await check(95, (note) => {
  ensure(failedPack.code !== 0 && failedPack.tarballs === 0, `a failed build packed: ${failedPack.out}`);
  ensure(!tarList.some((path) => path.includes("stale")) && !read(inPackage("cli.js")).includes("STALE"), "a file of an old build");
  note("With a build that fails, npm pack fails and makes no tarball. Files of an earlier dist/ are not in the next one.");
});
await check(96, (note) => {
  ensure(statusBefore === statusAfter, `before: ${statusBefore} after: ${statusAfter}`);
  const untracked = tarList.filter((path) => /^dist\/(src|clients|templates|skills|viewer\/server)\//.test(path) && !tracked.includes(path.slice("dist/".length)));
  ensure(!untracked.length, untracked.join());
  note("git status is the same before and after npm pack.");
});
await check(97, (note) => {
  ensure(lstatSync(gcontext).isSymbolicLink() && realpathSync(gcontext) === join(installed, "bin/gcontext.js"), realpathSync(gcontext));
  const found = shell("command -v gcontext && gcontext --help", "", tmp);
  ensure(found.code === 0 && found.out.startsWith(`${gcontext}\nUsage: gcontext`), found.out);
  ensure(spawnSync("/bin/sh", ["-c", `: > ${word(inPackage("probe.txt"))}`]).status !== 0 && !existsSync(inPackage("probe.txt")), "the install is writable");
  note("npm install -g put one link in bin/. The folder of the install is read-only, with a space and ü in its path.");
});
await check(98, (note) => {
  const project = folderOf("fresh"), skill = inPackage("skills/gcontext-seed/SKILL.md");
  write(join(project, "AGENTS.md"), "# Rules\n");
  const out = runIn(project, baseEnv, "init"), noLoad = runIn(folderOf("fresh-2"), baseEnv, "init", "--no-load");
  const start = shell("gcontext hook SessionStart fresh", { session_id: "s", cwd: project, source: "startup", transcript_path: "/none" }, project);
  ensure(read(skill) === read(join(repo, "skills/gcontext-seed/SKILL.md")), "the skill");
  ensure(noLoad.out.includes("gcontext seed-input --guide") && read(join(project, "AGENTS.md")).includes("gcontext seed-input --guide") && !read(join(project, "AGENTS.md")).includes(skill) && start.out.includes(skill), `${noLoad.out} ${start.out}`);
  // earlier: the handbook of check 49, with the hooks of a checkout.
  const paths = [repo, main], named = (text: string) => paths.some((path) => text.includes(path));
  const texts = said.filter(named);
  ensure(!texts.length, `${texts.length} texts name a checkout, for example ${texts[0]?.slice(0, 400)}`);
  const written = [...files(data), ...files(projects)].filter((file) => /\.(json|md|txt|jsonl)$/.test(file) && !/\/(earlier|coverage)\//.test(file) && named(read(file)));
  ensure(!written.length, written.slice(0, 5).join());
  note(`${said.length / 2} answers of commands and hooks, and every file of the data folder and the projects: none names the checkout. AGENTS.md names the portable guide command, and the start text uses the seed skill of the install.`);
  outputs.push(["gcontext init with the installed package", out.out]);
});
await check(99, async (note) => {
  const connect = runIn(tmp, baseEnv, "connect", "http://127.0.0.1:9", "packaged");
  ensure(connect.code === 1 && !/Cannot find|ERR_MODULE|is not a function|    at /.test(connect.err) && connect.err.startsWith("gcontext: "), connect.err);
  for (const args of [["list"], ["inbox"], ["log"], ["build", "--dry"], ["seed-input"], ["load", "--check"], ["relocate", "packaged", "--dry"], ["retry", "--help"]]) {
    const result = pk.cli(...args);
    ensure(result.code === 0 && !/Cannot find module|ERR_MODULE|    at /.test(result.err), `${args.join(" ")}: ${result.code} ${result.err}`);
  }
  note(`connect (a client command) answers: ${connect.err.trim()} list, inbox, log, build --dry, seed-input, load --check, and relocate run.`);
});
await check(100, async (note) => {
  const bare = join(run, "paths/bare/gcontext-package"), dir = join(run, "paths/bare/bin"), file = join(bare, "bin/gcontext.js");
  cpSync(installed, bare, { recursive: true, filter: (source) => !source.includes(join(installed, "node_modules")) });
  writable(bare, true); mkdirSync(dir); symlinkSync(file, join(dir, "gcontext"));
  ensure(!existsSync(join(bare, "node_modules")), "node_modules");
  const env = { PATH: `${dir}${delimiter}${baseEnv.PATH}` }, h = new Handbook("bare");
  h.say("b1", "Plan with no vite."); await h.hook("SessionEnd", "b1", {}, env); await h.idle();
  ensure(h.status("b1").join() === "accepted", `b1: ${h.status("b1")}`);
  const args = ["init", "doctor", "log", "undo", "inbox", "list", "seed-input"].map((command) => {
    // doctor looks at every handbook of the data folder, and some checks of this proof leave a broken one.
    const result = spawnSync(process.execPath, [file, command], { cwd: h.project, env: { ...h.env(), ...env, ...(command === "doctor" && { GCONTEXT_DATA_DIR: join(run, "doctor-data") }) }, encoding: "utf8" });
    ensure(result.status === 0, `${command}: ${result.stderr} ${result.stdout}`);
    return command;
  });
  const viewer = spawnSync(process.execPath, [file, "viewer", "--port", "1"], { cwd: h.project, env: { ...h.env(), ...env }, encoding: "utf8", timeout: 20000 });
  ensure(viewer.status === 1 && viewer.stderr === "gcontext: The viewer needs the package vite, and this install of gcontext does not have it. Install gcontext again with the network on.\n", viewer.stderr);
  note(`With no node_modules at all: a hook captured and accepted a session, and ${args.join(", ")} ran. ${viewer.stderr.trim()}`);
});
await check(101, async (note) => {
  write(join(pk.stub, "extract.delay.txt"), "1500");
  pk.say("p2", "Look at the process."); const ended = await pk.end("p2");
  await pk.until("a worker", () => pk.busy());
  const pid = json(pk.auto("lock")).pid, line = processes().find((item) => item.trim().startsWith(`${pid} `)) ?? "";
  ensure(ended.ms < 1000 && line.includes(`${gcontext} hook worker packaged`) && !line.includes(repo) && !line.includes(main) && !line.includes("tsx"), `${ended.ms} ${line}`);
  await pk.idle(); write(join(pk.stub, "extract.delay.txt"), "0");
  ensure(pk.status("p2").join() === "accepted", pk.status("p2").join());
  note("The hook ended in less than 1 second. Its background process: <node> <install>/bin/gcontext hook worker packaged.");
});
await check(102, (note) => {
  const other = join(run, "paths/other-install"); cpSync(join(run, "paths/bare/gcontext-package"), join(other, "gcontext-package"), { recursive: true }); symlinkSync(join(other, "gcontext-package/bin/gcontext.js"), join(other, "gcontext"));
  const checkout = join(run, "paths/checkout"); mkdirSync(checkout); symlinkSync(join(repo, "bin/gcontext.js"), join(checkout, "gcontext"));
  // Not through runIn: this check names a checkout.
  const doctor = (PATH: string, file = gcontext) => spawnSync(process.execPath, [file, "doctor"], { cwd: tmp, env: { ...baseEnv, PATH, GCONTEXT_DATA_DIR: join(run, "doctor-data") }, encoding: "utf8" }).stdout;
  const text = [doctor(baseEnv.PATH!), doctor(`${other}${delimiter}${baseEnv.PATH}`), doctor(`${checkout}${delimiter}${baseEnv.PATH}`), doctor(baseEnv.PATH!, join(repo, "bin/gcontext.js")), doctor(pathWith("doctor-none", "claude", "uv"))];
  ensure(text[0]!.includes(`ok    gcontext command ${gcontext}\n`), text[0]!);
  ensure(text[1]!.includes(`another install, ${join(other, "gcontext-package")}\n`) && text[2]!.includes(`another checkout, ${repo}\n`) && text[3]!.includes(`another install, ${installed}\n`), text.slice(1, 4).join("\n"));
  ensure(text[4]!.includes("gcontext is not on the PATH: npm install -g adds it") && !text.slice(0, 3).join().includes("npm link"), text[4]!);
  const init = runIn(folderOf("no-gcontext"), { ...baseEnv, PATH: pathWith("init-none", "claude", "uv") }, "init");
  ensure(init.code === 1 && init.err.includes("npm install -g") && !init.err.includes("npm link"), init.err);
  note("doctor names the command of this install, another install, and a checkout. With no gcontext on PATH, doctor and init name npm install -g, not npm link.");
});
await check(103, (note) => {
  const rows = () => files(join(pk.state, "cache")).map((file) => `${file} ${lstatSync(file).mtimeMs} ${read(file)}`).join("\n");
  pk.must("inbox"); const first = rows(); pk.must("inbox");
  ensure(buildId && first.length > 0 && rows() === first, `${buildId} ${first.length}`);
  const key = createHash("sha256").update("cache/1").update(buildId!).digest("hex").slice(0, 16);
  ensure(first.includes(`\\"code\\":\\"${key}\\"`), first.slice(0, 400));
  note("The second listing read the cache and wrote nothing. The key holds the version and the hash of the sources of this build.");
});
await check(104, async (note) => {
  let asked = 0;
  const fake = httpServer((req, res) => { asked += 1; res.writeHead(401, { "content-type": "application/json" }); res.end('{"type":"error","error":{"type":"authentication_error","message":"a fake server"}}'); });
  await new Promise<void>((done) => fake.listen(0, "127.0.0.1", done));
  const { port } = fake.address() as { port: number };
  const request = { prompt: "x", cwd: tmp, model: "sonnet", format: "text", tools: [], label: "x" };
  const child = spawn(process.execPath, [inPackage("api-child.js")], { env: { ...baseEnv, ANTHROPIC_API_KEY: "fake", GCONTEXT_ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}` }, stdio: ["pipe", "pipe", "pipe"] });
  let out = "", err = ""; child.stdout.on("data", (part) => { out += part; }); child.stderr.on("data", (part) => { err += part; });
  const closed = new Promise((done) => child.on("close", done)); child.stdin.end(JSON.stringify({ provider: "anthropic", request })); await closed;
  fake.close(); fake.closeAllConnections();
  ensure(asked > 0 && JSON.parse(out).reply.error.includes("a fake server"), `${asked} ${out} ${err}`);
  const runner = code.map(read).find((text) => text.includes("the child process gave no reply"))!;
  ensure(/spawnSync\(process\.execPath, nodeArgs\(new URL\("\.\/api-child\.ts", .*\), "api-child"\)/.test(runner) && !code.some((file) => read(file).includes('"--import"')), "the spawn of the runner");
  note("The child process of the package sent the request to a fake server and gave its error back. No real request.");
});
const viewerEnv: NodeJS.ProcessEnv = { ...baseEnv, GCONTEXT_DATA_DIR: join(run, "viewer-data"), GCONTEXT_HANDBOOKS_DIR: join(run, "viewer-handbooks") };
ensure(runIn(folderOf("seen"), viewerEnv, "init").code === 0, "init");
let page: Running | undefined, host: Running | undefined;
await check(106, async (note) => {
  page = await running(gcontext, "viewer", viewerEnv);
  const root = await ask(`${page.url}/`), refs = [...root.text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]!);
  ensure(root.code === 200 && refs.length >= 2 && !root.text.includes("/@vite/client") && root.headers.get("cache-control") === "no-store", root.text);
  for (const ref of refs) { const asset = await ask(`${page.url}${ref}`); ensure(asset.code === 200 && asset.headers.get("cache-control")?.includes("immutable") && asset.text.length > 1000, ref); }
  await sleep(500);
  ensure((await ask(`${page.url}/`)).code === 200 && page.tree().length >= 1 && page.tree().every((line) => line.includes("install ü")) && page.tree().some((line) => line.includes(" preview ")), page.tree().join("\n"));
  note(`GET / gave 200 and ${refs.length} built files, with no stdin and no dev server.`);
});
await check(107, async (note) => {
  const catalog = await ask(`${page!.url}/workspace/catalog`, "POST", {});
  ensure(catalog.code === 200 && JSON.stringify(catalog.json.instances).includes('"seen"'), catalog.text.slice(0, 400));
  const made = await ask(`${page!.url}/workspace/handbook-create`, "POST", { name: "made-here", start: "coding", clients: ["claude-code"] });
  ensure(made.code === 200 && made.json.name === "made-here" && existsSync(join(run, "viewer-handbooks/made-here/index.md")), made.text);
  const refused = await ask(`${page!.url}/workspace/handbook-create`, "POST", { name: "made-here", start: "coding", clients: ["claude-code"] });
  ensure(refused.json.error.includes("is taken"), refused.text);
  for (const path of ["/etc/hosts", join(installed, "package.json")]) ensure((await ask(`${page!.url}/fs/read?path=${encodeURIComponent(path)}`)).code === 403, path);
  ensure((await ask(`${page!.url}/fs/read?path=${encodeURIComponent(join(run, "viewer-data/seen/settings.json"))}`)).code === 200, "the data folder");
  note("catalog lists the handbook (server process). handbook-create makes one, and refuses the second (worker process). /fs/read answers 403 outside the data folder.");
});
await check(108, async (note) => {
  const { entries } = (await ask(`${page!.url}/workspace/gcontext-texts`, "POST", {})).json, lost = entries.filter((entry: any) => entry.missing || !entry.text);
  ensure(entries.length > 40 && !lost.length && entries.every((entry: any) => entry.path.startsWith(installed)), JSON.stringify(lost.map((entry: any) => entry.id)));
  ensure((await ask(`${page!.url}/workspace/clients`, "POST", {})).json.clients.length === 4, "clients");
  ensure(read(join(run, "viewer-data/made-here/rules.md")) === read(join(repo, "templates/rules.md")).replaceAll("{{name}}", "made-here"), "rules");
  const starter = files(inPackage("templates/handbook")).map((file) => file.slice(inPackage("templates/handbook").length));
  ensure(starter.length === 5 && starter.every((file) => existsSync(join(run, `viewer-handbooks/made-here${file}`))), starter.join());
  note(`${entries.length} texts, each from the install. The new handbook has the rules and the ${starter.length} files of the templates.`);
});
await check(109, async (note) => {
  host = await running(gcontext, "serve", { ...viewerEnv, GCONTEXT_HOSTS: "handbook.test" });
  ensure(!host.out().includes("viewer is built"), host.out());
  const root = await ask(`${host.url}/`); ensure(root.code === 200 && root.text.includes("/assets/"), root.text);
  const added = await ask(`${host.url}/agents/made-here`, "POST", { id: "notes", label: "Notes", client: "curl", does: "both" });
  ensure([200, 201].includes(added.code) && existsSync(join(run, "viewer-data/made-here/agents/notes.json")), added.text);
  const sent = await fetch(`${host.url}/text/made-here/notes`, { method: "POST", body: "A note.", headers: { "content-type": "text/plain" } });
  ensure(sent.ok && files(join(run, "viewer-data/made-here/text")).length > 0, await sent.text());
  const door = await ask(`${host.url}/mcp/made-here/notes`, "POST", { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "proof", version: "1" } } }, { accept: "application/json, text/event-stream" });
  ensure(door.code === 200 && door.text.includes(`"version":"${json(join(repo, "package.json")).version}"`), door.text);
  const hooks = await ask(`${host.url}/hooks/made-here/nobody`, "POST", {});
  ensure(hooks.code === 404 && hooks.text !== '{"error":"Unknown address."}', `/hooks: ${hooks.code} ${hooks.text}`);
  const unknown = await ask(`${host.url}/nope`);
  ensure(unknown.code === 404 && unknown.json.error === "Unknown address.", unknown.text);
  const closed = await ask(`${page!.url}/mcp/made-here/notes`, "POST", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  ensure(!closed.text.includes("jsonrpc"), closed.text);
  note("serve built nothing. A register, a text, the MCP door with the version of the package, the hooks of a client, and 404 for an unknown address. gcontext viewer has no MCP door.");
});
await check(110, async (note) => {
  const trees = [...page!.tree(), ...host!.tree()].map((line) => line.trim().split(" ")[0]!);
  const codes = [await page!.stop("SIGINT"), await host!.stop("SIGTERM")];
  await sleep(300);
  const left = processes().filter((line) => trees.includes(line.trim().split(" ")[0]!));
  ensure(codes.join() === "0,0" && trees.length >= 4 && !left.length, `${codes} ${trees.length} ${left.join("\n")}`);
  note(`SIGINT on gcontext viewer and SIGTERM on gcontext serve: exit 0, 0. ${trees.length} processes ended.`);
});
await check(105, (note) => {
  ensure(treeOf(prefix) === installedBefore, "a file of the install changed");
  note("Every file of the install has the bytes and the place of the install, after all the checks before this one, in a read-only folder.");
});
await check(111, (note) => {
  ensure(staleRun.status === 0 && staleRun.stdout.startsWith("Usage: gcontext") && !staleRun.stdout.includes("STALE"), staleRun.stdout);
  const coverage = join(run, "paths/coverage-checkout");
  ensure(existsSync(join(repo, "dist/cli.js")) && fromCheckout(tmp, { ...baseEnv, NODE_V8_COVERAGE: coverage }, "--help").code === 0, "--help");
  const urls = files(coverage).flatMap((file) => json(file).result.map((item: any) => String(item.url))).join("\n");
  ensure(urls.includes("/src/cli/gcontext.ts") && !urls.includes("/dist/cli.js"), "the checkout ran dist/");
  note("With a poisoned dist/ and with a good one, bin/gcontext.js of the checkout runs src/cli/gcontext.ts.");
});
await check(112, async (note) => {
  const dev = await running(join(repo, "bin/gcontext.js"), "viewer", viewerEnv);
  const root = await ask(`${dev.url}/`), catalog = await ask(`${dev.url}/workspace/catalog`, "POST", {}), worker = await ask(`${dev.url}/workspace/handbook-create`, "POST", { name: "made-here", start: "coding", clients: ["claude-code"] });
  const texts = await ask(`${dev.url}/workspace/gcontext-texts`, "POST", {});
  ensure(root.text.includes("/@vite/client") && catalog.code === 200 && worker.json.error?.includes("is taken") && JSON.stringify(texts.json).includes('"reader-claude-code"'), `${root.text.slice(0, 200)} ${worker.text}`);
  ensure(await dev.stop("SIGTERM") === 0, "viewer");
  const serve = await running(join(repo, "bin/gcontext.js"), "serve", viewerEnv);
  ensure(serve.out().includes("the viewer is built in") && (await ask(`${serve.url}/`)).text.includes("/assets/") && await serve.stop("SIGTERM") === 0, serve.out());
  note("viewer: the Vite dev server, with both kinds of actions and the source text of the reader. serve: built viewer/dist, then served it. The hooks of bin/gcontext-load.js are check 49.");
});
await check(113, (note) => {
  const own = json(join(repo, "package.json")), lock = json(join(repo, "package-lock.json")).packages, has = { ...own.dependencies, ...own.devDependencies, ...json(join(repo, "viewer/package.json")).dependencies, ...json(join(repo, "viewer/package.json")).devDependencies };
  const imports = new Set(tracked.filter((path) => /^(src|clients|viewer|bin|scripts)\/(?!\.design-sync).*\.(ts|tsx|js|mjs)$/.test(path)).concat("bin/dev.js", "scripts/build-package.mjs").flatMap((path) => [...read(join(repo, path)).matchAll(/(?:^import\b[^;]*?from |^import |\bimport\()"([^".\n][^"\n]*)"/gm)].map((match) => match[1]!))
    .filter((name) => !name.startsWith("node:")).map((name) => name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/")));
  const lost = [...imports].filter((name) => !has[name] && name !== "@");
  ensure(imports.size > 10 && imports.has("tsx") && imports.has("esbuild") && !lost.length, lost.join());
  ensure(JSON.stringify(lock[""].dependencies) === JSON.stringify(own.dependencies) && JSON.stringify(lock[""].devDependencies) === JSON.stringify(own.devDependencies), "package-lock.json");
  const dry = npm(repo, {}, "install", "--dry-run", "--offline", "--ignore-scripts");
  ensure(dry.code === 0 && !/^(add|remove|change) /m.test(dry.out), dry.out);
  note(`${imports.size} packages, each in package.json. npm install has nothing to change. It brings the devDependencies, so a service that sets NODE_ENV=production would miss them.`);
});

// M5, the documents.
const DOCS = { user: ["manual/configuration.md", "manual/how-it-works.md", "manual/limits.md"], moved: ["agents", "configuration", "conventions", "how-it-works", "limits", "load", "load-focus", "load-status", "load-tree", "read-status", "server", "setup"].map((name) => `manual/advanced/${name}.md`) };
const doc = (path: string) => read(join(repo, path));
const docPages = files(join(repo, "manual")).map((file) => file.slice(repo.length + 1)).filter((path) => path.endsWith(".md"));
const readme = doc("README.md"), newUser = ["README.md", ...DOCS.user];
const blocksOf = (text: string) => [...text.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)].map((match) => ({ kind: match[1]!, text: match[2]! }));
// The command lines of a page: each line of a block with no language, or of a shell. A line that is no plain command
// (a prompt sign, a comment, two commands) is in "strange".
const commandsOf = (text: string) => blocksOf(text).filter((block) => ["", "sh", "bash", "shell", "console", "zsh"].includes(block.kind)).map((block) => block.text.split("\n").filter((line) => line.trim()));
const plain = (line: string) => line === "gcontext" || /^(gcontext|npm|cd|git) [^#|;&$`]+$/.test(line);
// The gcontext commands of a page: its blocks, and the code of a sentence.
const inlineOf = (text: string) => [...text.replace(/^```\w*\n[\s\S]*?^```$/gm, "").matchAll(/`(gcontext [a-z][^`]*)`/g)].map((match) => match[1]!);
const wordsOf = (line: string) => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => match[1] ?? match[2]!).slice(1);

// The guide conversation replaces the earlier README walkthrough. Explicit init is still covered.
const {fixture}=await import("./setup-fixture.js");
const {dailyProject}=await import("./setup-fixture.js");
const trial=fixture();trial.env.GCONTEXT_PROOF_CLI=gcontext;
let readmeSettings:Record<string,unknown>={};
await check(114,note=>{
  ensure(readme.includes("npm install -g "+json(join(installed,"package.json")).name)&&readme.includes("Set up gcontext in this repo using /path/to/release/gcontext-setup.md"),"README install and paste");
  ensure(trial.run("guide")===read(inPackage("src/cli/setup/guide.md")),"installed guide");note("The README paste reaches the packaged guide.");
});
await check(115,note=>{
  const h=dailyProject(trial);ensure(existsSync(join(h.book,"references/setup-report.md")),"setup report");
  ensure(trial.run("setup").includes("Test with Codex: passed."),"installed capture and Undo");note("The installed guide commands organize the fixture and check both fake logins.");
});
await check(116,note=>{
  const actual=commandsOf(readme).flat();ensure(actual.length>0&&actual.every(plain),"invalid README command");ensure(ran.size>20,"explicit legacy command checks");note("The install is a plain command. Earlier CLI commands retain their own checks.");
});
await check(117,note=>{
  ensure(trial.run("setup").includes("Capture is on.") && read(join(trial.project,"README.md")).startsWith("# Test project"),"original README and Undo receipts");note("The original remains and both checks were undone.");
});
await check(118,note=>{
  const needed=["Node 22","[uv]","[Claude Code]","Codex CLI","macOS"];ensure(needed.every(n=>readme.includes(n)),"requirements");
  const dir=join(projects,"legacy-readme");write(join(dir,"README.md"),"# Legacy setup\n");const result=runIn(dir,baseEnv,"init");
  ensure(result.code===0,result.err);readmeSettings=json(join(data,"legacy-readme/settings.json"));note("An explicit legacy init still supplies the settings tested below.");
});
await check(119, (note) => {
  const top = readdirSync(join(repo, "manual")).filter((name) => name.endsWith(".md")).map((name) => `manual/${name}`).sort();
  ensure(JSON.stringify(top) === JSON.stringify(DOCS.user), top.join());
  const lost = DOCS.moved.filter((path) => !docPages.includes(path)), index = doc("manual/advanced/index.md");
  ensure(!lost.length && DOCS.moved.every((path) => index.includes(path.split("/").at(-1)!)), lost.join());
  ensure(docPages.every((path) => DOCS.user.includes(path) || path.startsWith("manual/advanced/")), docPages.join());
  note(`3 pages at the top of manual/, ${docPages.length - 3} in manual/advanced/, with an index that names each one.`);
});
// The #parts of a page, as GitHub makes them.
const partsOf = (text: string) => { const seen = new Map<string, number>(); return text.replace(/^```[\s\S]*?^```$/gm, "").split("\n").filter((line) => /^#{1,6} /.test(line)).map((line) => { const slug = line.replace(/^#+ /, "").trim().toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N}_\- ]/gu, "").replaceAll(" ", "-"), count = seen.get(slug) ?? 0; seen.set(slug, count + 1); return count ? `${slug}-${count}` : slug; }); };
const linksOf = (path: string) => [...doc(path).replace(/^ *```[\s\S]*?^ *```$/gm, "").replace(/`[^`\n]*`(?!\])/g, (code) => code.includes("](") ? "" : code).matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!).filter((to) => !/^[a-z]+:/.test(to));
const linkTarget = (path: string, to: string) => to.startsWith("#") ? path : join(dirname(path), to.split("#")[0]!);
await check(120, (note) => {
  const pages = ["README.md", "AGENTS.md", ...docPages, ...tracked.filter((path) => /^(clients\/[^/]+\/README|dev\/index|dev\/now\/[^/]+|src\/.*\/index|viewer\/index)\.md$/.test(path) && existsSync(join(repo, path)))];
  const links = pages.flatMap((path) => linksOf(path).map((to) => ({ path, to })));
  const bad = links.filter(({ path, to }) => { const target = linkTarget(path, to), part = to.split("#")[1]; return !existsSync(join(repo, target)) || part !== undefined && target.endsWith(".md") && !partsOf(doc(target)).includes(part); });
  ensure(links.length > 100 && !bad.length, bad.map(({ path, to }) => `${path}: ${to}`).join("\n"));
  note(`${links.length} relative links in ${pages.length} pages, each with its file and its part.`);
});
await check(121, (note) => {
  const bad = ["README.md", ...docPages].flatMap((path) => [...linksOf(path).filter((to) => linkTarget(path, to).startsWith("dev/")), ...(doc(path).match(/\bdev\/(now|history|index|trials|mockups|plan)\S*/g) ?? [])].map((to) => `${path}: ${to}`));
  ensure(!bad.length, bad.join("\n"));
  note("No link into dev/ and no path of it in README.md and manual/.");
});
await check(122, (note) => {
  const old = new RegExp(`(^|[^a-z/])docs/(advanced/)?(${DOCS.moved.map((path) => path.split("/").at(-1)!.slice(0, -3)).join("|")})\\.md`);
  const named = tracked.filter((path) => !/^(dev\/history|tests\/e2e\/(artifacts|runs)|tests\/bench)\//.test(path) && /\.(md|ts|tsx|js|mjs|json|css|html)$/.test(path) && existsSync(join(repo, path)));
  const bad = named.flatMap((path) => doc(path).split("\n").map((line, index) => ({ line, at: `${path}:${index + 1}` })).filter(({ line }) => old.test(line)));
  ensure(named.length > 200 && !bad.length, bad.map(({ at, line }) => `${at} ${line.trim().slice(0, 120)}`).join("\n"));
  const paths = ["tests/e2e/text-send.ts", "tests/e2e/plugin.ts", "clients/claude-code/client.json", "clients/connector/client.json", "src/cli/doctor.ts", "src/cli/gcontext.ts", "viewer/src/client-steps.tsx"].flatMap((path) => (doc(path).match(/(?:docs|manual)\/[a-z/-]+\.md/g) ?? []).map((to) => `${path}: ${to}`));
  ensure(paths.length >= 7 && paths.every((item) => existsSync(join(repo, item.split(": ")[1]!))), paths.join("\n"));
  note(`${named.length} files outside the history: none names a page at its old place. Each docs page that a proof reads, or that a text of the product names, is there.`);
});
await check(123, (note) => {
  const banned = /preanalys|fact index|\bMCP\b|\bclients?\b|\bproposals?\b|\bextraction\b|\binstance|\bcontext tree|\bunits?\b|\bdomain|\bledger|\badapter|\bengine\b|trace viewer|\bpreset|model runner|session package/i;
  const bad = newUser.flatMap((path) => doc(path).split("\n").filter((line, index) => banned.test(line) && !(path === "README.md" && index === 4)).map((line) => `${path}: ${line.slice(0, 140)}`));
  ensure(!bad.length, bad.join("\n"));
  ensure(newUser.every((path) => !/\bJev\b/i.test(doc(path))), "A registered project uses the signed-in agent.");
  const jev = doc("manual/advanced/local-settings.md").split("\n").filter((line) => /jev/i.test(line));
  ensure(jev.length === 1 && jev[0]!.includes("optional"), jev.join("\n"));
  for (const word of ["handbook", "rules", "undo"]) ensure(new RegExp(`\\b${word}\\b`).test(readme), word);
  note("The first-run pages use the words of the local guide. The earlier settings reference identifies Jev as optional.");
});
await check(124, (note) => {
  const page = doc("manual/advanced/local-settings.md"), rows = [...page.matchAll(/^\| `(\w+)` \|[^\n]*\| ([^|\n]+) \|$/gm)].map((match) => [match[1]!, match[2]!] as const);
  ensure(rows.length >= 6, `${rows.length} rows`);
  for (const [key, cell] of rows) {
    ensure(key in SettingsFile.shape, `no key ${key}`);
    const value = readmeSettings[key];
    if (cell.startsWith("not there")) ensure(value === undefined, `${key} is ${JSON.stringify(value)}`);
    else if (key === "since") ensure(Number.isFinite(Date.parse(String(value))), String(value));
    else ensure(cell.includes(`\`${JSON.stringify(value)}\``), `${key}: ${cell} is not ${JSON.stringify(value)}`);
  }
  const modes = SettingsFile.shape.capture.unwrap().options as string[], row = page.split("\n").find((line) => line.startsWith("| `capture`"))!;
  ensure(modes.every((mode) => row.includes(`\`${mode}\``)) && row.includes("not there: `two-calls`"), row);
  const rules = parseRules(blocksOf(page).find((block) => block.kind === "markdown")!.text);
  ensure(rules.keep.length === 2 && rules.ban.length === 1, JSON.stringify(rules));
  const help = ["init", "on", "inbox", "capture"].map((command) => runIn(tmp, baseEnv, command, "--help").out).join("\n");
  ensure(["--handbook", "--status-line", "--before-since"].every((flag) => page.includes(flag) && help.includes(flag)), "a flag");
  note(`${rows.length} keys, each a key of settings.json with the value of a new init. The rules example reads. The commands and the flags are in check 115.`);
});
await check(125, (note) => {
  const all = ["README.md", ...docPages], text = all.map(doc).join("\n");
  for (const stale of ["must use the existing retry action", "You accept or reject each proposal.", "through the proposals that you accept", "its summary is part of the next session", "A person reviews each proposal, unless", "failed proposal ends"]) ensure(!text.includes(stale), stale);
  const state = all.flatMap((path) => doc(path).split("\n").filter((line) => line.includes(".gcontext/<name>/rules.md") && !/earlier|older|viewer/.test(line)).map((line) => `${path}: ${line.slice(0, 120)}`));
  ensure(!state.length, state.join("\n"));
  for (const path of DOCS.user) ensure(!/you must accept|gcontext build|no capture runs/i.test(doc(path)), path);
  ensure(doc("manual/limits.md").includes("Undo stops") && doc("manual/limits.md").includes("without an end stays pending"), "limits.md");
  note("The limits that are fixed are gone, and the rules in the state folder are named for an earlier handbook only.");
});
await check(126, (note) => {
  const bad = ["README.md", ...docPages].flatMap((path) => doc(path).split("\n").filter((line) => /[\u2013\u2014]/.test(line)).map((line) => `${path}: ${line.slice(0, 100)}`));
  ensure(!bad.length, bad.join("\n"));
  note(`${docPages.length + 1} pages.`);
});

// The live test of 2026-11-24.
const linked = join(tmp, "data link"); symlinkSync(data, linked);
await check(127, async (note) => {
  const h = new Handbook("linked", "new", { GCONTEXT_DATA_DIR: linked });
  h.say("l1", "Add the tide cache."); await h.end("l1"); await h.idle();
  const id = `l1/${h.captures("l1")[0]!.split("/").at(-1)}`, record = () => join(h.state, "changes", readdirSync(join(h.state, "changes")).sort().at(-1)!, "change.json");
  ensure(json(record()).capture === id && h.ofSession("l1")[0].dir === id, `${json(record()).capture} ${h.ofSession("l1")[0].dir}`);
  const line = await h.start(); await h.idle();
  ensure(/^gcontext: captured "[^"]*": index\.md \+[1-9]/.test(line), line);
  ensure(h.must("undo").includes("Undone") && /\n  undone\n/.test(h.must("log")) && !/\n  accepted\n/.test(h.must("log")), h.must("log"));
  // The earlier form, as the live test left it: relative() of one path of the data folder and the other one.
  const bad = { ...json(record()), capture: `../../../../..${join(h.state, "traces", id)}` };
  write(record(), JSON.stringify(bad));
  ensure(/\n  undone\n/.test(h.must("log")), `the earlier form: ${h.must("log")}`);
  // An undone capture whose result no start showed yet is no news, in both forms.
  for (const form of ["new", "earlier"]) {
    h.say(`l-${form}`, `Sort the ${form} page.`); write(join(h.stub, "operations.txt"), addAnswer(`- The ${form} page.`));
    await h.end(`l-${form}`); await h.idle(); h.must("undo");
    if (form === "earlier") write(record(), JSON.stringify({ ...json(record()), capture: `../../../../..${join(h.state, "traces", json(record()).capture)}` }));
    const silent = await h.start(); await h.idle();
    ensure(silent === "", `${form}: ${silent}`);
  }
  // gcontext capture accepts with the link too, and the other path of the folder is the same folder.
  h.say("l2", "Name the moons.", { old: 10 }); write(join(h.stub, "operations.txt"), addAnswer("- The moons have names."));
  h.must("capture", "l2"); h.must("undo");
  const real = runIn(h.project, h.env({ GCONTEXT_DATA_DIR: data }), "log");
  ensure(real.code === 0 && (real.out.match(/\n  undone\n/g) ?? []).length === 4, real.out);
  for (const folder of [linked, data]) { const result = runIn(h.project, h.env({ GCONTEXT_DATA_DIR: folder }), "load", "linked", "--check"); ensure(result.code === 0 && !/changed/.test(result.out), `${folder}: ${result.code} ${result.out} ${result.err}`); }
  note("The data folder is a link. The change record, the mark, and the log have the same ID, the start line gives the lines, and an undone capture shows as undone, also with a record in the earlier form. load --check passes with both paths.");
});
await check(128, async (note) => {
  const h = new Handbook("no-prompt");
  // Rows as Claude Code writes them. A row of the type system is no message.
  const row = (session: string, type: string, content: unknown, more: object = {}, inner: object = {}) => write(h.record(session), read(h.record(session)) + `${JSON.stringify({ uuid: `u${++uuid}`, sessionId: session, type, cwd: h.project, timestamp: new Date(Date.now() + uuid).toISOString(), gitBranch: "main", entrypoint: "cli", ...more, ...(type === "system" ? { subtype: "local_command", content } : { message: { role: type, content, ...inner } }) })}\n`);
  const user = (session: string, content: unknown, more: object = {}) => row(session, "user", content, more);
  const answer = (session: string, content: string) => row(session, "assistant", [{ type: "text", text: content }], {}, { model: "claude-opus-5-5" });
  const quiet = (session: string) => row(session, "assistant", [{ type: "text", text: "No response requested." }], {}, { model: "<synthetic>" });
  const command = (session: string, name: string, args = "") => user(session, `<command-name>/${name}</command-name>\n            <command-message>${name}</command-message>\n            <command-args>${args}</command-args>`);
  const printed = (session: string, text: string) => user(session, `<local-command-stdout>${text}</local-command-stdout>`);
  const caveat = (session: string) => user(session, "<local-command-caveat>The command below was run directly.</local-command-caveat>", { isMeta: true });
  const ends = async (session: string) => { await h.end(session); await h.idle(); };
  // The session of the live test, and one with every quiet row.
  const live = (session: string) => { row(session, "system", "<command-name>/gcontext</command-name>"); row(session, "system", "<local-command-stdout>gcontext: the handbook is in x</local-command-stdout>"); quiet(session); };
  const all = (session: string) => { caveat(session); command(session, "tui"); printed(session, "Fullscreen on."); command(session, "model", "opus"); printed(session, "Set model to opus."); user(session, [{ type: "text", text: "[Request interrupted by user]" }]); user(session, [{ type: "text", text: "[Request interrupted by user for tool use]" }]); user(session, "Skill text that Claude Code loads.", { isMeta: true }); user(session, "<local-command-caveat>An older caveat.</local-command-caveat>"); command(session, "exit"); printed(session, "Bye!"); quiet(session); };
  const jevCalls = join(tmp, "jev-quiet-calls.txt");
  write(join(tmp, "jev-quiet.json"), JSON.stringify({ rules: [], requests: jevCalls }));
  const jev = { GCONTEXT_JEV_PROVIDER: "stub", GCONTEXT_JEV_STUB: join(tmp, "jev-quiet.json") };
  for (const mode of ["two-calls", "filter", "steps", "shortlist"]) for (const [label, make] of [["live", live], ["all", all]] as const) {
    h.settings({ capture: mode });
    const session = `q-${mode}-${label}`; make(session);
    if (mode === "two-calls") await ends(session);
    else ensure(runIn(h.project, h.env(jev), "capture", session).code === 0, `capture ${mode} ${label}`);
    const dir = h.captures(session)[0]!, status = json(join(dir, "addition/status.json"));
    ensure(status.status === "no-change" && status.stopReason === "no prompt of the person" && json(join(dir, "capture-mode.json")).mode === mode && h.calls() === 0 && !read(jevCalls), `${session}: ${JSON.stringify(status)} ${h.calls()} calls`);
  }
  h.settings({ capture: undefined });
  const line = await h.start(); await h.idle();
  ensure(line === "" && h.must("log").includes("  no change: no prompt of the person") && h.ofSession("q-two-calls-live")[0].state === "nothing" && h.captures("q-two-calls-live").length === 1, `"${line}" ${h.must("log")}`);
  outputs.push(["gcontext log of a session with no prompt", h.must("log").split("\n\n")[0]!]);
  // A later prompt of the same session: captured, and only it.
  const texts = (session: string) => h.captures(session).map((dir) => json(join(dir, "source.json")).paragraphs.map((item: any) => item.text).join("\n"));
  user("q-two-calls-all", `Add the tide cache. ${QUOTE}`); answer("q-two-calls-all", "Added."); await ends("q-two-calls-all");
  ensure(h.status("q-two-calls-all").join() === "no-change,accepted" && texts("q-two-calls-all")[1]!.includes("Add the tide cache.") && !texts("q-two-calls-all")[1]!.includes("/tui") && h.calls() === 2, `${h.status("q-two-calls-all")} ${h.calls()}`);
  // Each of these is a real session: its capture makes the extraction call.
  const real: Array<[string, (session: string) => void]> = [
    ["prompt after the commands", (s) => { all(s); user(s, `Sort the harbors. ${QUOTE}`); answer(s, "Sorted."); }],
    ["prompt with no answer", (s) => user(s, `Sort the harbors. ${QUOTE}`)],
    ["image only", (s) => { command(s, "tui"); printed(s, "On."); user(s, [{ type: "image", source: {} }]); quiet(s); }],
    ["text behind a command row", (s) => user(s, `<command-name>/tui</command-name> ${QUOTE}`)],
    ["unknown tag", (s) => user(s, `<pasted_content>${QUOTE}</pasted_content>`)],
    ["shell line of the person", (s) => { user(s, "<bash-input>npm test</bash-input>"); user(s, "<bash-stdout>ok</bash-stdout><bash-stderr></bash-stderr>"); }],
    ["text after an interrupt", (s) => user(s, `[Request interrupted by user] ${QUOTE}`)],
    ["command with words, no local output", (s) => command(s, "decide", QUOTE)],
    ["command that the model answers", (s) => { command(s, "explain"); answer(s, QUOTE); }],
    ["tool call", (s) => { command(s, "fix"); row(s, "assistant", [{ type: "tool_use", id: `t-${uuid}`, name: "Bash", input: { command: "ls" } }]); }],
    ["tool result", (s) => user(s, [{ type: "tool_result", tool_use_id: "t-x", content: "ok" }])],
    ["answer to a question", (s) => { row(s, "assistant", [{ type: "tool_use", id: "ask", name: "AskUserQuestion", input: { questions: [{ question: "Which?", options: [{ label: "JSON", description: "A file." }] }] } }]); user(s, [{ type: "tool_result", tool_use_id: "ask", content: "x" }], { toolUseResult: { answers: { "Which?": "JSON" } } }); }],
  ];
  for (const [n, [label, make]] of real.entries()) {
    const session = `r-${n}`, calls = h.calls(); make(session); await ends(session);
    const status = h.captures(session).length ? json(join(h.captures(session)[0]!, "addition/status.json")) : {};
    ensure(h.calls() > calls && status.stopReason === undefined, `${label}: ${h.calls() - calls} calls ${JSON.stringify(status)} ${read(h.auto("log.txt")).split("\n").slice(-3).join(" ")}`);
  }
  // An old handbook has the stop too.
  const old = new Handbook("no-prompt-old", "old");
  const copy = read(h.record("q-two-calls-live")).replaceAll(h.project, old.project); write(old.record("q-two-calls-live"), copy);
  ensure(old.cli("capture", "q-two-calls-live").code === 0 && old.calls() === 0 && old.status("q-two-calls-live").join() === "no-change", `old: ${old.status("q-two-calls-live")} ${old.calls()}`);
  note(`No model call and no Jev call in two-calls, filter, steps, and shortlist, for the session of the live test and for one with every quiet row. The start line does not name it. ${real.length} real sessions are captured: ${real.map(([label]) => label).join(", ")}. A later prompt is captured alone.`);
});
await check(129, async (note) => {
  const h = new Handbook("log-empty");
  h.say("e1", "Read the weather."); write(join(h.stub, "extract.txt"), JSON.stringify({ pieces: [], discards: [] })); await h.end("e1"); await h.idle();
  ensure(h.status("e1").join() === "accepted" && /\n  nothing new for the handbook\n/.test(h.must("log")) && !/\n  accepted\n/.test(h.must("log")), h.must("log"));
  outputs.push(["gcontext log of a capture that changed nothing", h.must("log")]);
  write(join(h.stub, "extract.txt"), extractAnswer()); h.say("e2", "Add the tide cache."); await h.end("e2"); await h.idle();
  ensure(/\n  accepted\n/.test(h.must("log")) && /\n  nothing new for the handbook\n/.test(h.must("log")), h.must("log"));
  h.must("undo"); ensure(/\n  undone\n/.test(h.must("log")) && !/\n  accepted\n/.test(h.must("log")), h.must("log"));
  note("A capture with no change says \"nothing new for the handbook\", the words of the start line. One with a change says accepted, then undone.");
});
await check(130, (note) => {
  const h = new Handbook("seed-memory"), folder = memoryOf(h);
  write(join(folder, "MEMORY.md"), "- [One file](one.md): no dependencies\n* [Dot](./two.md) - a hook\n- [Space](a%20b.md#top)\n- [Gone](gone.md): the file is not there\n- [Deep](sub/deep.md): not listed\n- See [one](one.md) for the rule.\n[one](one.md)\n");
  write(join(folder, "one.md"), "---\nname: one\ndescription: \"x\"\nmetadata:\n  node_type: memory\n  originSessionId: abc\n---\n\nNever add dependencies.\n\n---\n\nAfter a rule.\n");
  write(join(folder, "two.md"), "---\nname: no end\nText.\n"); write(join(folder, "a b.md"), "Spaces.\r\n"); write(join(folder, "sub/deep.md"), "x\n");
  const text = part(seedRun(h).out, "The Claude memory of the project"), rows = [...text.matchAll(/^m\d+ .*$/gm)].map((match) => match[0]);
  ensure(rows.join("|") === ["m1 - [Gone](gone.md): the file is not there", "m2 - [Deep](sub/deep.md): not listed", "m3 - See [one](one.md) for the rule.", "m4 [one](one.md)", "m5 Spaces.", "m6 Never add dependencies.", "m7 ---", "m8 After a rule.", "m9 ---", "m10 name: no end", "m11 Text."].join("|"), rows.join("|"));
  ensure(text.includes("4 files and 11 lines") && part(seedRun(h).out, "The Claude memory of the project") === text, text);
  write(join(folder, "MEMORY.md"), "- [One file](one.md): no dependencies\n");
  const only = part(seedRun(h).out, "The Claude memory of the project");
  ensure(only.includes("(only the names of the files below)") && only.includes("\nm1 Spaces."), only);
  note("Front matter and the index lines of listed files are out. A rule in a file, front matter with no end, an index line with no file, and a text with a link stay. The IDs have no gap, and a second run gives the same.");
});
await check(131, (note) => {
  const version = json(join(repo, "package.json")).version;
  for (const flag of ["--version", "-v"]) { const result = runIn(tmp, baseEnv, flag), checkout = fromCheckout(tmp, baseEnv, flag); ensure(result.code === 0 && result.out === `${version}\n` && result.err === "" && checkout.out === result.out, `${flag}: ${result.code} ${result.out} ${result.err} ${checkout.out} ${checkout.err}`); }
  ensure(json(join(installed, "package.json")).version === version && runIn(tmp, baseEnv, "--help").out.includes("gcontext --version (-v)"), "the help");
  ensure(runIn(tmp, baseEnv, "list", "--version").code === 2, "a command with --version");
  const h = new Handbook("version"), told = h.cli("remember", "--file", "product/notes.md", "-v");
  ensure(told.code === 0 && read(join(h.handbook, "product/notes.md")).includes("- -v\n"), `${told.out} ${told.err}`);
  note(`${version}, in the install and in a checkout, with no handbook.`);
});
await check(132, async (note) => {
  // The default settings of a new handbook: one call for the group of pieces. The answer names the piece.
  const h = new Handbook("count"); h.settings({ grouped: true });
  write(join(h.stub, "group.txt"), JSON.stringify({ operations: [{ op: "add", file: "index.md", text: ADDED, pieces: ["tide-cache"] }], pieces: { "tide-cache": "Added." }, summary: "Adds the tide cache." }));
  h.say("c1", "Add the tide cache.", { old: 10 });
  const result = h.cli("capture", "c1");
  ensure(result.code === 0 && h.calls() === 2 && result.err.includes("About 2 model calls.") && h.must("log").includes("(2 calls)"), `${h.calls()} ${result.err}`);
  ensure(runIn(tmp, baseEnv, "capture", "--help").out.includes("about 2, more for a long session"), "help");
  for (const path of ["README.md", "manual/configuration.md", "manual/limits.md", "manual/advanced/how-it-works.md"]) ensure(!/about 3 model calls/.test(doc(path)) && /\b2 model calls/.test(doc(path)), path);
  const { callsOf } = await import("../../src/gateway/steps/mode.js");
  ensure((["two-calls", "filter", "steps", "shortlist"] as const).map((mode) => callsOf(mode).claude).join() === "2,2,1,1" && !callsOf("two-calls").jev && callsOf("shortlist").jev, "callsOf");
  note("A capture in the default mode, with grouped on: 2 calls. The texts say about 2.");
});

// The first screen of the viewer.
const site = await running(gcontext, "viewer", { ...baseEnv, GCONTEXT_STUB: "" });
const act = (action: string, body: object, headers: Record<string, string> = {}) => ask(`${site.url}/workspace/${action}`, "POST", body, headers);
const homeOf = async (h: { name: string }, more: object = {}) => { const answer = await act("home", { instance: h.name, ...more }); if (answer.code !== 200) throw new Error(`home ${h.name}: ${answer.code} ${answer.text}`); return answer.json; };
const guideOps = (text: string, more: object[] = []) => addAnswer(text, more);
const newFile = (file: string, text: string) => ({ op: "new_file", file, text });
// The actions in this process, for another environment.
const { homeView, homeFile, addedLines, pairs } = await import("../../viewer/server/home.js");
const inEnv = async <T>(env: NodeJS.ProcessEnv, run: () => Promise<T> | T): Promise<T> => { const before = { ...process.env }; Object.assign(process.env, { GCONTEXT_DATA_DIR: data, ...env }); try { return await run(); } finally { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); } };
// The events of one handbook, with the time of each.
async function stream(url: string, name: string) {
  const stop = new AbortController(), events: Array<{ at: number; data: string }> = [];
  const answer = await fetch(`${url}/workspace/events?instance=${name}`, { signal: stop.signal });
  const type = answer.headers.get("content-type") ?? "";
  void (async () => { try { for await (const part of answer.body!.pipeThrough(new TextDecoderStream())) for (const line of part.split("\n")) if (line.startsWith("data: ")) events.push({ at: Date.now(), data: line.slice(6) }); } catch { /* closed */ } })();
  return { code: answer.status, type, events, close: () => stop.abort() };
}
const hm = new Handbook("home-tides");
await check(133, async (note) => {
  const view = await homeOf(hm);
  ensure(view.name === "home-tides" && view.handbook === hm.handbook && !view.running && !view.changes.length && !view.quiet.length && view.older === 0 && !Object.keys(view.marks).length, JSON.stringify(view));
  ensure(view.files.length === 5 && view.files.every((file: any) => existsSync(join(hm.handbook, file.path)) && file.path !== "rules.md"), JSON.stringify(view.files.map((file: any) => file.path)));
  const tilde = await inEnv({ HOME: projects }, () => homeView({ instance: "home-tides" }));
  ensure(tilde.path === "~/home-tides/handbook" && tilde.handbook === hm.handbook, tilde.path);
  note(`${view.files.length} files, the path ${tilde.path}, no change.`);
});
await check(134, async (note) => {
  hm.say("h1", "Add the tide cache."); await hm.end("h1"); await hm.idle();
  let view = await homeOf(hm), first = view.changes[0];
  ensure(view.changes.length === 1 && first.kind === "session" && first.title.startsWith("Add the tide cache.") && Math.abs(Date.parse(first.time) - Date.now()) < 60000 && first.undo === true && !first.undone, JSON.stringify(view.changes));
  ensure(JSON.stringify(first.files) === JSON.stringify([{ path: "index.md", added: 2, removed: 0, state: "changed" }]), JSON.stringify(first.files));
  write(join(hm.stub, "extract.txt"), JSON.stringify({ pieces: [], discards: [] }));
  for (const session of ["h2", "h3"]) { hm.say(session, "Read the weather."); await hm.end(session); await hm.idle(); }
  hm.say("h4", "An automated run.", { entrypoint: "sdk-cli" }); await hm.end("h4"); await hm.idle();
  write(join(hm.stub, "extract.txt"), extractAnswer());
  view = await homeOf(hm);
  ensure(view.changes.length === 1 && view.quiet.length === 1 && view.quiet[0].sessions === 2 && view.quiet[0].after === "", JSON.stringify(view.quiet));
  write(join(hm.stub, "operations.txt"), guideOps("- See cache/deep/tide.md.", [newFile("cache/deep/tide.md", "# Tide cache\n\n- 6 hours.\n")]));
  hm.say("h5", "Write the cache page."); await hm.end("h5"); await hm.idle();
  view = await homeOf(hm);
  ensure(view.changes.length === 2 && view.changes[0].title.startsWith("Write the cache page.") && view.changes[0].undo && !view.changes[1].undo && view.quiet[0].after === view.changes[0].id, JSON.stringify(view));
  note("2 sessions with nothing new are one quiet line, the automated one is none. The newest entry is first, with Undo.");
});
await check(135, async (note) => {
  const view = await homeOf(hm);
  ensure(view.changes[0].files.map((file: any) => `${file.path} ${file.state} +${file.added}`).join() === "cache/deep/tide.md new +3", JSON.stringify(view.changes[0].files));
  ensure(JSON.stringify(view.marks) === JSON.stringify({ "cache/deep/tide.md": "new", "/": "changed" }) || JSON.stringify(view.marks) === JSON.stringify({ "/": "changed", "cache/deep/tide.md": "new" }), JSON.stringify(view.marks));
  write(join(hm.stub, "operations.txt"), JSON.stringify({ operations: [{ op: "add", file: "cache/deep/tide.md", text: "- It is a file." }], summary: "x" }));
  hm.say("h6", "Say where the cache is."); await hm.end("h6"); await hm.idle();
  const next = await homeOf(hm);
  ensure(JSON.stringify(next.marks) === '{"cache/deep/tide.md":"changed"}', JSON.stringify(next.marks));
  note("new for the file, changed for the top folder (its index.md), and no row of index.md. The next change marks its own file only.");
});
await check(137, async (note) => {
  hm.must("undo");
  const view = await homeOf(hm), undoable = view.changes.filter((change: any) => change.undo);
  ensure(view.changes[0].undone && !view.changes[0].undo && view.changes[0].title.startsWith("Say where") && undoable.length === 1 && undoable[0].id === view.changes[1].id, JSON.stringify(view.changes.map((change: any) => [change.title, change.undone, change.undo])));
  ensure(view.marks["cache/deep/tide.md"] === "new" && view.marks["/"] === "changed", JSON.stringify(view.marks));
  note("The undone change says it, its mark is gone, and Undo is on the change before.");
});
await check(136, async (note) => {
  write(join(hm.stub, "extract.delay.txt"), "2500"); write(join(hm.stub, "operations.txt"), addAnswer("- Harbors sort by name."));
  hm.say("h7", "Sort the harbors."); await hm.end("h7");
  await hm.until("running", () => list(hm.auto("running")).length === 1);
  ensure((await homeOf(hm)).running === true, "not running during a capture");
  await hm.idle();
  ensure((await homeOf(hm)).running === false, "running after the end");
  // A capture of the command, and one whose process died.
  hm.say("h8", "Name the piers.", { old: 10 });
  const child = spawn(process.execPath, [gcontext, "capture", "h8"], { cwd: hm.project, env: hm.env(), stdio: "ignore" }), closed = new Promise((done) => child.on("close", done));
  await hm.until("a capture folder", () => { try { return !!json(join(hm.state, "lock")).trace; } catch { return false; } });
  ensure((await homeOf(hm)).running === true, "not running during gcontext capture");
  child.kill("SIGKILL"); await closed;
  const dead = await homeOf(hm);
  ensure(dead.running === false && dead.changes[0].kind === "failed" && dead.changes[0].title.startsWith("Name the piers."), JSON.stringify(dead.changes[0]));
  write(join(hm.stub, "extract.delay.txt"), "0");
  hm.must("capture", "h8");
  ensure(!(await homeOf(hm)).changes.some((change: any) => change.kind === "failed"), "the failure stays after a success");
  note("True while a hook or gcontext capture reads a session, false after the end and after its process died.");
});
await check(138, async (note) => {
  const before = await homeOf(hm), index = hm.index, top = before.changes[0];
  // Another change came in between.
  const stale = await act("home-undo", { instance: hm.name, id: before.changes[1].id });
  ensure(stale.code === 400 && stale.json.error === "Undo did not work. Try again." && hm.index === index, stale.text);
  write(join(hm.state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
  const busy = await act("home-undo", { instance: hm.name, id: top.id });
  renameSync(join(hm.state, "lock"), join(hm.state, "lock.proof"));
  ensure(busy.code === 400 && busy.json.error === "A capture is running. Try again in a moment." && hm.index === index, busy.text);
  const copy = new Handbook("home-copy");
  for (const path of ["state", "handbook"] as const) cpSync(hm[path], copy[path], { recursive: true });
  copy.settings({ handbook: copy.handbook, reader: { name: "claude-code", project: copy.project }, rules: join(copy.handbook, "rules.md") });
  const done = await act("home-undo", { instance: hm.name, id: top.id });
  ensure(done.code === 200 && done.json.undone === top.id && hm.index !== index, done.text);
  ensure(copy.must("undo").includes("Undone") && copy.index === hm.index && JSON.stringify(copy.ledger().entries) === JSON.stringify(hm.ledger().entries), "not the state of gcontext undo");
  const after = await homeOf(hm);
  ensure(after.changes[0].undone && !after.changes[0].undo && hm.must("log").includes("  undone"), JSON.stringify(after.changes[0]));
  const twice = await Promise.all([1, 2].map(() => act("home-undo", { instance: hm.name, id: after.changes.find((change: any) => change.undo).id })));
  ensure(twice.filter((answer) => answer.code === 200).length === 1, twice.map((answer) => answer.text).join());
  note("A stale page and a held lock change nothing. The Undo gives the handbook and the fact index of gcontext undo on a copy. Of two at once, one runs.");
});
await check(139, async (note) => {
  const top = (await homeOf(hm)).changes.find((change: any) => change.undo), path = top.files[0].path, file = join(hm.handbook, path), text = read(file);
  write(file, `${text}A manual edit.\n`);
  const refused = await act("home-undo", { instance: hm.name, id: top.id }), command = hm.cli("undo");
  ensure(refused.code === 400 && command.err.includes(path) && refused.json.error === `Undo is not possible: ${path} changed after this capture. Change the file by hand.` && read(file) === `${text}A manual edit.\n`, `${refused.text} ${command.err}`);
  write(file, text);
  note(refused.json.error);
});
await check(140, async (note) => {
  const view = await homeOf(hm), tide = view.changes.find((change: any) => change.title.startsWith("Write the cache")), file = await act("home-file", { instance: hm.name, id: tide.id, path: "cache/deep/tide.md" });
  ensure(file.code === 200 && file.json.word === undefined && file.json.text === read(join(hm.handbook, "cache/deep/tide.md")) && file.json.added.join() === "1,3", file.text);
  const undone = view.changes.find((change: any) => change.undone && change.title.startsWith("Say where")), saved = await act("home-file", { instance: hm.name, id: undone.id, path: "cache/deep/tide.md" });
  ensure(saved.json.word === "Undone" && saved.json.text.includes("- It is a file.") && saved.json.added.join() === "4", saved.text);
  const old = read(join(hm.handbook, "cache/deep/tide.md"));
  write(join(hm.handbook, "cache/deep/tide.md"), old.replace("# Tide cache\n", "# Tide cache\n\nA line of a person.\n"));
  ensure((await act("home-file", { instance: hm.name, id: tide.id, path: "cache/deep/tide.md" })).json.added.join() === "1,5", "after an edit");
  write(join(hm.handbook, "cache/deep/tide.md"), old);
  for (const path of ["../home-tides/state", "rules.md", "/etc/hosts", "cache/deep/../deep/tide.md"]) { const answer = await act("home-file", { instance: hm.name, id: tide.id, path }); ensure(answer.code === 400 && answer.json.error === "This change has no such file.", `${path} ${answer.text}`); }
  const rules = read(join(hm.handbook, "rules.md")); write(join(hm.handbook, "rules.md"), "# Not rules\n");
  ensure((await act("home-file", { instance: hm.name, path: "index.md" })).json.text === hm.index && (await homeOf(hm)).files.length > 0, "a file while the rules do not parse");
  write(join(hm.handbook, "rules.md"), rules);
  for (const path of ["rules.md", "../../README.md", "/etc/hosts", "nope.md"]) ensure((await act("home-file", { instance: hm.name, path })).json.error === "This file is not in the handbook now.", path);
  for (const id of ["../../x", "accepted:../../../etc", "failed:x"]) ensure((await act("home-file", { instance: hm.name, id, path: "index.md" })).code === 400, id);
  ensure(addedLines("a\r\nb\r\n", "a\nx\nb\n").join() === "2" && addedLines(null, "a\n\nb\n").join() === "1,3" && addedLines("a\na\nb", "b\na\na\nc").join() === "1,4" && pairs("", "").length === 1, "lines");
  const big = Array.from({ length: 20000 }, (_, n) => `line ${n}`), started = Date.now();
  ensure(addedLines(big.join("\n"), [...big.slice(0, 9000), "new", ...big.slice(9000)].join("\n")).join() === "9001" && Date.now() - started < 1000, "a large file");
  note("The added lines of a new file, of a change, after a later edit of a person, and of an undone change. Another path gives no text.");
});
await check(141, async (note) => {
  const h = new Handbook("home-kinds");
  h.must("remember", "--file", "product/notes.md", "The tide is high.");
  const { recordChange } = await import("../../src/gateway/edit/changes.js");
  await inEnv({}, async () => {
    const at = (path: string) => join(h.handbook, path);
    await recordChange(h.name, "codex", { kind: "new", path: "plans/next.md" }, () => write(at("plans/next.md"), "# Next\n"));
    await recordChange(h.name, "codex", { kind: "moved", from: "plans/next.md", to: "plans/later.md" }, () => renameSync(at("plans/next.md"), at("plans/later.md")));
    await recordChange(h.name, "codex", { kind: "removed", path: "plans/later.md" }, () => renameSync(at("plans/later.md"), join(run, "stub", "later.md")));
    await recordChange(h.name, "codex", { kind: "rules", path: "rules.md" }, () => write(at("rules.md"), `${read(at("rules.md"))}- A line.\n`));
  });
  const view = await homeOf(h), shown = view.changes.map((change: any) => [change.kind, change.title, change.files.map((file: any) => `${file.path}${file.to ? ` > ${file.to}` : ` +${file.added} -${file.removed}`}`).join(), !!change.undo].join(" | "));
  ensure(JSON.stringify(shown) === JSON.stringify(["direct | codex changed the rules | rules.md +1 -0 | false", "direct | codex removed a file | plans/later.md +0 -1 | true", "direct | codex moved a file | plans/next.md > plans/later.md +0 -0 | false".replace(" +0 -0", ""), "direct | codex made a file | plans/next.md +1 -0 | false", "remembered | Remembered: The tide is high. | product/notes.md +3 -0 | false"]), shown.join("\n"));
  const gone = await act("home-file", { instance: h.name, id: view.changes[1].id, path: "plans/later.md" });
  ensure(gone.json.word === "Removed" && gone.json.text === "# Next\n", gone.text);
  // Accepted before there were records.
  const old = new Handbook("home-before", "old");
  old.say("o1", "Add the tide cache.", { old: 10 }); old.must("build"); old.must("capture", "o1"); old.must("accept", "o1");
  old.settings({ review: true });
  const before = await homeOf(old);
  ensure(before.changes.length === 1 && before.changes[0].id.startsWith("accepted:") && before.changes[0].files[0].path === "index.md" && !before.changes[0].undo, JSON.stringify(before.changes));
  const file = await act("home-file", { instance: old.name, id: before.changes[0].id, path: "index.md" });
  ensure(file.code === 200 && file.json.added.length > 0 && file.json.text.split("\n")[file.json.added.at(-1) - 1] === ADDED, file.text);
  // Failed, and failed with a later success.
  const f = new Handbook("home-failed");
  renameSync(join(f.stub, "operations.txt"), join(f.stub, "kept.txt")); write(join(f.stub, "operations.txt"), "not JSON\n");
  f.say("f1", "Name the stations."); await f.end("f1"); await f.idle();
  let failed = (await homeOf(f)).changes;
  ensure(failed.length === 1 && failed[0].kind === "failed" && failed[0].title.startsWith("Name the stations.") && failed[0].again === "gcontext tries again at the next start of Claude Code." && failed[0].reason && !/capture|proposal|accept/i.test(failed[0].reason) && existsSync(failed[0].dir), JSON.stringify(failed));
  for (let i = 0; i < 2; i++) { await f.start(); await f.idle(); }
  failed = (await homeOf(f)).changes;
  ensure(failed.length === 1 && f.captures("f1").length === 3, `${failed.length} entries of ${f.captures("f1").length} tries`);
  renameSync(join(f.stub, "operations.txt"), join(f.stub, "bad.txt")); renameSync(join(f.stub, "kept.txt"), join(f.stub, "operations.txt"));
  f.say("f1", "Name them again."); await f.end("f1"); await f.idle();
  failed = (await homeOf(f)).changes;
  ensure(failed.length === 1 && failed[0].kind === "session", JSON.stringify(failed));
  for (let i = 0; i < 12; i++) f.must("remember", "--file", "product/notes.md", `Line ${i}.`);
  const ten = await homeOf(f), all = await homeOf(f, { limit: 20 });
  ensure(ten.changes.length === 10 && ten.older === 3 && all.changes.length === 13 && all.older === 0 && ten.changes[0].title === "Remembered: Line 11." && all.changes.at(-1).kind === "session", `${ten.changes.length} ${ten.older}`);
  note("A remembered line, a new, moved, and removed file, a change of the rules, an accepted session with no record, and a failed session: one entry for its 3 tries, none after a success. 13 entries: 10, then Older.");
});
await check(142, async (note) => {
  const git = (dir: string, ...args: string[]) => ensure(spawnSync("git", args, { cwd: dir, env: baseEnv }).status === 0, args.join(" "));
  const of = (name: string, env: NodeJS.ProcessEnv = {}) => inEnv(env, async () => (await homeView({ instance: name })).git);
  ensure(!await of("home-tides"), "an empty .git");
  const g = new Handbook("home-git"); renameSync(join(g.project, ".git"), join(run, "stub", "git-empty")); ensure(!await of(g.name), "no git");
  git(g.project, "init", "-q"); ensure(await of(g.name), "in git");
  ensure(await of(g.name, { GIT_DIR: "/nowhere", GIT_WORK_TREE: "/" }), "GIT_DIR");
  for (const line of ["handbook/", "handbook/*", "/handbook", "*.md"]) { write(join(g.project, ".gitignore"), `${line}\n`); ensure(!await of(g.name), `ignored by ${line}`); }
  write(join(g.project, ".gitignore"), "node_modules\n"); ensure(await of(g.name), "not ignored");
  const sub = join(projects, "mono/packages/tool"); write(join(sub, "README.md"), "# tool\n"); git(join(projects, "mono"), "init", "-q");
  ensure(runIn(sub, baseEnv, "init", "home-sub").code === 0 && await of("home-sub"), "a subfolder");
  ensure(!await of(g.name, { PATH: "/nowhere" }), "no git program");
  note("In git, in a subfolder of a git project, and with GIT_DIR set: in your git. Ignored in 4 ways, no git, an empty .git, no git program: not in git.");
});
await check(143, async (note) => {
  const old = new Handbook("home-old", "old");
  const catalog = (await act("catalog", {})).json.instances, row = (name: string) => catalog.find((item: any) => item.name === name);
  ensure(row("home-tides").local === true && !("local" in row("home-old")), JSON.stringify(row("home-old")));
  for (const action of ["home", "home-stamp", "home-file", "home-undo"]) { const answer = await act(action, { instance: old.name, id: "x", path: "index.md" }); ensure(answer.code === 400 && answer.json.error === "This handbook has no such page.", `${action} ${answer.text}`); }
  ensure((await stream(site.url, old.name)).code === 404, "events");
  const server = await running(gcontext, "serve", baseEnv);
  const served = (await ask(`${server.url}/workspace/catalog`, "POST", {})).json.instances;
  ensure(served.length && !JSON.stringify(served).includes('"local"'), "the catalog of serve");
  for (const action of ["home", "home-stamp", "home-file", "home-undo"]) { const answer = await ask(`${server.url}/workspace/${action}`, "POST", { instance: "home-tides", id: "x", path: "index.md" }); ensure(answer.code === 404 && answer.json.error === "Unknown workspace action.", `${action} ${answer.text}`); }
  for (const action of ["alive", "events?instance=home-tides"]) ensure((await ask(`${server.url}/workspace/${action}`)).code === 404, action);
  ensure(await server.stop("SIGTERM") === 0 && json(join(data, ".viewer.json")).port === Number(site.url.split(":").at(-1)), "serve in .viewer.json");
  note("Only a handbook of the local version has the key local, and never on gcontext serve, which answers 404 for each address of the screen.");
});
await check(144, async (note) => {
  const h = new Handbook("home-review", "review");
  h.say("v1", "Plan the review."); await h.end("v1"); await h.idle();
  let view = await homeOf(h); ensure(view.waits === 1 && !view.changes.length && !view.quiet.length, JSON.stringify(view));
  h.must("accept", "v1"); view = await homeOf(h); ensure(view.waits === 0 && view.changes.length === 1 && view.changes[0].undo, JSON.stringify(view));
  note("1 change waits, with a link to the review. After it, the change is in the list.");
});
await check(145, async (note) => {
  const h = new Handbook("home-live"), times: string[] = [];
  h.say("w0", "Warm up."); await h.end("w0"); await h.idle();
  const live = await stream(site.url, h.name);
  ensure(live.code === 200 && live.type.startsWith("text/event-stream"), `${live.code} ${live.type}`);
  for (const end = Date.now() + 3000; !live.events.length && Date.now() < end;) await sleep(20);
  ensure(live.events[0]?.data === (await homeOf(h)).stamp, "the first event is not the stamp of the screen");
  // From the moment that from sees, the next event, and the screen after it.
  const shows = async (what: string, from: number, test: (view: any) => boolean) => {
    for (const end = from + 2000; Date.now() < end; await sleep(25)) {
      const event = live.events.findLast((item) => item.at >= from - 100);
      if (event && test(await homeOf(h))) { times.push(`${what} ${Math.max(0, event.at - from)} ms`); return; }
    }
    throw new Error(`${what}: not in 2 seconds. ${JSON.stringify(live.events.slice(-3))}`);
  };
  write(join(h.stub, "extract.delay.txt"), "3000"); write(join(h.stub, "operations.txt"), addAnswer("- The moon pulls."));
  h.say("w1", "Write the moon page."); await h.end("w1"); await shows("start", Date.now(), (view) => view.running);
  await h.until("settled", () => h.ofSession("w1").length === 1); await shows("end", Date.now(), (view) => !view.running && view.changes[0].title.startsWith("Write the moon"));
  await h.idle(); await sleep(1500);
  const still = live.events.length; await sleep(3000);
  ensure(live.events.length === still, `${live.events.length - still} events with no change`);
  h.must("undo"); await shows("undo in the terminal", Date.now(), (view) => !!view.changes[0].undone);
  write(join(h.handbook, "product/index.md"), `${read(join(h.handbook, "product/index.md"))}\nEdited.\n`); await shows("edit", Date.now(), (view) => view.files.some((file: any) => file.path === "product/index.md" && file.size === lstatSync(join(h.handbook, "product/index.md")).size));
  write(join(h.handbook, "fresh/page.md"), "# Page\n"); await shows("new file", Date.now(), (view) => view.files.some((file: any) => file.path === "fresh/page.md"));
  write(join(h.stub, "extract.delay.txt"), "0"); renameSync(join(h.stub, "operations.txt"), join(h.stub, "kept.txt"));
  h.say("w2", "Fail this one."); await h.end("w2"); await h.until("a failure", () => h.waits().some((mark) => mark.error)); await shows("failure", Date.now(), (view) => view.changes[0].kind === "failed");
  await h.idle();
  // The process of a capture dies: no file says it.
  renameSync(join(h.stub, "kept.txt"), join(h.stub, "operations.txt")); write(join(h.stub, "extract.delay.txt"), "8000");
  h.say("w3", "Stop in the middle."); await h.end("w3"); await h.until("running", () => list(h.auto("running")).length === 1); await sleep(600);
  ensure((await homeOf(h)).running, "not running");
  process.kill(json(h.auto("lock")).pid, "SIGKILL"); await shows("a process that died", Date.now(), (view) => !view.running);
  live.close();
  // The route in this process: no watcher stays.
  await inEnv({}, async () => {
    const { workspaceRoute } = await import("../../viewer/server/route.js");
    const route = workspaceRoute(repo), server = httpServer((req, res) => { void route(req, res); });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`, pages = [await stream(url, h.name), await stream(url, h.name)];
    ensure(route.events.pages === 2 && route.events.watched === 1 && !route.busy(), "two pages");
    pages.forEach((item) => item.close());
    for (const end = Date.now() + 3000; route.events.watched && Date.now() < end;) await sleep(20);
    ensure(route.events.pages === 0 && route.events.watched === 0 && !route.busy(), "a watcher stays");
    server.close(); server.closeAllConnections();
  });
  console.log(`     ${times.join(", ")}`);
  note("An event in less than 2 seconds after a start, an end, a failure, an undo in the terminal, an edit, a new file, and the death of a process. 3 seconds with no change: no event. A closed page leaves no watcher.");
});
await check(146, async (note) => {
  const all = () => bytes(hm.state, hm.handbook), before = all(), top = (await homeOf(hm)).changes.find((change: any) => change.undo);
  const raw = (path: string, method: string, headers: Record<string, string>, body = "") => new Promise<{ code: number; text: string }>((done, fail) => { const { port } = new URL(site.url); const req = httpRequest({ host: "127.0.0.1", port, path, method, headers }, (res) => { let text = ""; res.on("data", (part) => { text += part; if (path.includes("events")) res.destroy(); }); res.on("close", () => done({ code: res.statusCode!, text })); }); req.on("error", fail); req.end(body); });
  const body = JSON.stringify({ instance: hm.name, id: top.id }), host = new URL(site.url).host, kind = { "content-type": "application/json" };
  ensure((await raw("/workspace/home-undo", "GET", { host })).code === 405, "GET");
  ensure((await raw("/workspace/home-undo", "POST", { host, ...kind, origin: "http://evil.test" }, body)).code === 403, "another origin");
  ensure((await raw("/workspace/home-undo", "POST", { host, ...kind, origin: "null" }, body)).code === 403, "the origin null");
  ensure((await raw("/workspace/home-undo", "POST", { host: "evil.test", ...kind, origin: "http://evil.test" }, body)).code === 403, "another host name");
  ensure((await raw("/workspace/home-undo", "POST", { host, "content-type": "text/plain" }, body)).code === 415, "no JSON");
  ensure((await raw(`/workspace/events?instance=${hm.name}`, "GET", { host, origin: "http://evil.test" })).code === 403 && (await raw(`/workspace/events?instance=${hm.name}`, "GET", { host: "evil.test" })).code === 403, "events");
  for (const name of ["..", "nobody", ""]) ensure([400, 404].includes((await raw(`/workspace/events?instance=${name}`, "GET", { host })).code), `events of "${name}"`);
  await homeOf(hm); await act("home-stamp", { instance: hm.name }); await act("home-file", { instance: hm.name, id: top.id, path: top.files[0].path });
  ensure(all() === before, "a read wrote a file");
  note("GET 405, another origin 403, another host name 403 (the Host check of Vite), no JSON 415. The reads of the screen change no byte of the handbook and its state.");
});
const openData = join(run, "open-data"), openEnv: NodeJS.ProcessEnv = { ...baseEnv, GCONTEXT_DATA_DIR: openData };
const openDir = folderOf("opened"); let openPort = 0;
const portOf = (out: string) => Number(/127\.0\.0\.1:(\d+)\//.exec(out)?.[1]);
const alive = async (port: number) => { try { return (await ask(`http://127.0.0.1:${port}/workspace/alive`)).json; } catch { return undefined; } };
const bare = (cwd: string, env: NodeJS.ProcessEnv = openEnv) => runIn(cwd, env);
const bareAsync = (cwd: string, env: NodeJS.ProcessEnv) => new Promise<{ code: number | null; out: string }>((done) => { const child = spawn(process.execPath, [gcontext], { cwd, env, stdio: ["ignore", "pipe", "pipe"] }); let out = ""; child.stdout.on("data", (part) => { out += part; }); child.stderr.on("data", (part) => { out += part; }); child.on("close", (code) => done({ code, out })); });
const viewers = () => processes().filter((line) => line.includes("gcontext") && / viewer --port /.test(line)).length;
await check(147, async (note) => {
  ensure(runIn(openDir, openEnv, "init").code === 0, "init");
  const blocks = viewers(), two = await Promise.all([bareAsync(openDir, openEnv), bareAsync(join(openDir, "handbook"), openEnv)]);
  ensure(two.every((item) => item.code === 0) && two[0]!.out === two[1]!.out && viewers() === blocks + 1, two.map((item) => item.out).join());
  openPort = portOf(two[0]!.out);
  const again = bare(openDir), known = json(join(openData, ".viewer.json"));
  ensure(again.out === `Handbook opened: ${join(openDir, "handbook")}\nhttp://127.0.0.1:${openPort}/#/home/opened\n` && known.port === openPort && (await alive(openPort)).pid === known.pid && viewers() === blocks + 1, again.out);
  ensure((await alive(openPort)).data === openData && (await ask(`http://127.0.0.1:${openPort}/workspace/home`, "POST", { instance: "opened" })).json.name === "opened" && (await ask(`http://127.0.0.1:${openPort}/`)).text.includes("/assets/"), "the page");
  outputs.push(["gcontext with no word", again.out]);
  // The viewer of the person: the data folder of the other checks.
  ensure(portOf(bare(hm.project, baseEnv).out) === Number(new URL(site.url).port), "not the viewer that runs");
  // The port of an old file answers for another data folder.
  const other = join(run, "open-data/other"), dir = folderOf("opened-other"), env = { ...openEnv, GCONTEXT_DATA_DIR: other };
  ensure(runIn(dir, env, "init").code === 0, "init"); write(join(other, ".viewer.json"), JSON.stringify({ pid: known.pid, port: openPort, started: "" }));
  const own = bare(dir, env);
  ensure(own.code === 0 && portOf(own.out) !== openPort && (await alive(portOf(own.out))).data === other, own.out);
  for (const text of ["", "{", '{"pid":1,"port":"x"}']) { write(join(other, ".viewer.json"), text); const broken = bare(dir, { ...env, GCONTEXT_VIEWER_IDLE_MS: "2000" }); ensure(broken.code === 0, broken.err); }
  note(`Two commands at once, and a third one: one viewer. Next to gcontext viewer: that one. An old file of another data folder, or a broken one: a new viewer. ${again.out.trim().split("\n")[1]!.replace(/\d{4,5}/, "<port>")}`);
});
await check(148, async (note) => {
  const addresses = Object.values(networkInterfaces()).flat().filter((item) => item && !item.internal).map((item) => item!.family === "IPv6" ? `[${item!.address}]` : item!.address).filter((item) => !item.startsWith("[fe80"));
  for (const address of [...addresses, "[::1]"]) { let open = true; try { await fetch(`http://${address}:${openPort}/workspace/alive`, { signal: AbortSignal.timeout(1500) }); } catch { open = false; } ensure(!open, `${address} answers`); }
  const info = processes().filter((line) => line.includes(`--port ${openPort}`));
  ensure(info.length === 2 && info.every((line) => line.includes("install ü")) && info.some((line) => line.includes("--host 127.0.0.1")), info.join("\n"));
  const parent = spawnSync("ps", ["-o", "ppid=", "-p", info.find((line) => / viewer --port /.test(line))!.trim().split(" ")[0]!], { encoding: "utf8" }).stdout.trim();
  ensure(parent === "1", `the parent is ${parent}`);
  const hold = netServer(); const held = await new Promise<boolean>((done) => { hold.once("error", () => done(false)); hold.listen(4321, "127.0.0.1", () => done(true)); });
  const dir = folderOf("opened-port"), env = { ...openEnv, GCONTEXT_DATA_DIR: join(run, "open-data/port"), GCONTEXT_VIEWER_IDLE_MS: "3000" };
  ensure(runIn(dir, env, "init").code === 0, "init"); const out = bare(dir, env); if (held) hold.close();
  ensure(out.code === 0 && portOf(out.out) !== 4321 && (await alive(portOf(out.out)))?.data === env.GCONTEXT_DATA_DIR, `${out.out} ${out.err}`);
  note(`Another address of this machine does not answer. With its port taken, the viewer takes another one. Its process has no parent of the terminal.`);
});
await check(149, async (note) => {
  const outside = runIn(tmp, openEnv), help = runIn(tmp, openEnv, "--help");
  ensure(outside.code === 2 && outside.out === "" && outside.err === help.out, `${outside.code} ${outside.err}`);
  const old = new Handbook("home-bare-old", "old"), none = runIn(old.project, old.env());
  ensure(none.code === 2 && none.err === help.out.replaceAll(openData, data), none.err);
  const flag = runIn(openDir, openEnv, "--nope"); ensure(flag.code === 2, `${flag.code} ${flag.out}`);
  for (const word of ["help", "-h"]) ensure(runIn(openDir, openEnv, word).out === help.out, word);
  // Two handbooks of one project.
  ensure(runIn(openDir, openEnv, "init", "opened-2", "--handbook", join(openDir, "second")).code === 0, "a second handbook");
  const two = bare(openDir);
  ensure(two.code === 0 && two.out.includes("Handbook opened: ") && two.out.includes("Handbook opened-2: ") && two.out.endsWith("/#/instances\n"), `${two.out} ${two.err}`);
  ensure(site.out().startsWith(`The viewer: ${site.url}/  (data folder ${data}). Ctrl-C stops it.`), site.out());
  note("The help and 2 outside a project and in an old handbook, the help for help and -h, and the list of handbooks for a project with two. gcontext viewer prints what it printed.");
});
await check(150, async (note) => {
  const calls = () => read(openCalls).split("\n").filter(Boolean), dir = folderOf("opened-open"), env = { ...openEnv, GCONTEXT_DATA_DIR: join(run, "open-data/open"), DISPLAY: ":0" };
  ensure(calls().length === 0, `a browser before: ${calls()}`);
  ensure(runIn(dir, env, "init").code === 0, "init");
  const shellEnv = { session_id: "o1", cwd: dir, transcript_path: "/none", source: "startup", reason: "other" };
  for (const event of ["SessionStart", "SessionEnd", "PreCompact"]) shell(`gcontext hook ${event} opened-open`, shellEnv, dir, env);
  await sleep(500); ensure(!existsSync(join(env.GCONTEXT_DATA_DIR!, ".viewer.json")), "a hook started the viewer");
  const opens: NodeJS.ProcessEnv = { ...env, GCONTEXT_NO_OPEN: "" };
  const open = bare(dir, opens);
  for (const end = Date.now() + 3000; !calls().length && Date.now() < end;) await sleep(20);
  ensure(open.code === 0 && calls().join() === open.out.trim().split("\n")[1], `${calls()} ${open.out}`);
  for (const no of [{ GCONTEXT_NO_OPEN: "1" }, { SSH_CONNECTION: "10.0.0.1 1 10.0.0.2 22" }]) ensure(bare(dir, { ...opens, ...no }).out === open.out, JSON.stringify(no));
  // Only Node is on this PATH: no program that opens a page.
  const nodeOnly = join(run, "paths/node-only"); mkdirSync(nodeOnly, { recursive: true }); symlinkSync(process.execPath, join(nodeOnly, "node"));
  const alone = spawnSync(process.execPath, [gcontext], { cwd: dir, env: { ...opens, PATH: nodeOnly }, encoding: "utf8" });
  ensure(alone.status === 0 && alone.stdout === open.out, `${alone.status} ${alone.stdout} ${alone.stderr}`);
  await sleep(500); ensure(calls().length === 1, calls().join());
  note("One call of the open program, with the printed address. None with GCONTEXT_NO_OPEN, over SSH, or with no such program, and the address is printed. The no display of Linux is in the code, not run here on a Mac. The hooks started no viewer.");
});
await check(151, async (note) => {
  const dir = folderOf("opened-idle"), env = { ...openEnv, GCONTEXT_DATA_DIR: join(run, "open-data/idle"), GCONTEXT_VIEWER_IDLE_MS: "1500" };
  ensure(runIn(dir, env, "init").code === 0, "init");
  const port = portOf(bare(dir, env).out), tree = () => processes().filter((line) => line.includes(`--port ${port}`)).length;
  const page = await stream(`http://127.0.0.1:${port}`, "opened-idle");
  try { await sleep(4000); ensure(tree() === 0, "an idle event stream kept the viewer alive"); }
  finally { page.close(); }
  ensure(bare(dir, env).code === 0, "restart the idle viewer");
  for (let i = 0; i < 6; i++) { await sleep(700); ensure(await alive(port), "it stopped with requests"); }
  for (const end = Date.now() + 6000; tree() && Date.now() < end;) await sleep(50);
  ensure(tree() === 0, processes().filter((line) => line.includes(`--port ${port}`)).join("\n"));
  const again = bare(dir, env); ensure(again.code === 0 && (await alive(portOf(again.out)))?.data === env.GCONTEXT_DATA_DIR, again.err);
  const front = await running(gcontext, "viewer", { ...env, GCONTEXT_DATA_DIR: join(run, "open-data/front") });
  await sleep(4000); ensure((await ask(`${front.url}/`)).code === 200 && await front.stop("SIGINT") === 0, "gcontext viewer stopped");
  note("With 1.5 seconds in place of 30 minutes: it stops with only a stream and stays with requests, then both processes end. The next gcontext starts a new one. gcontext viewer stays.");
});
await check(157, async (note) => {
  const dir = folderOf("opened-wake"), folder = join(run, "open-data/wake"), env: NodeJS.ProcessEnv = { ...openEnv, GCONTEXT_DATA_DIR: folder, GCONTEXT_NO_OPEN: "", DISPLAY: ":0" }, opened = () => read(openCalls).split("\n").filter(Boolean).length;
  ensure(runIn(dir, env, "init").code === 0, "init");
  const start = (extra: object = {}, more: NodeJS.ProcessEnv = {}) => { const at = performance.now(), result = shell("gcontext hook SessionStart opened-wake", { session_id: "w", cwd: dir, transcript_path: "/none", source: "startup", ...extra }, dir, { ...env, ...more }); ensure(result.code === 0 && result.err === "" && performance.now() - at < 1500, `${result.code} ${result.err} ${performance.now() - at}`); };
  // A request keeps the page alive, so this asks the process, not the page.
  const lives = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const ended = async (pid: number) => { for (const end = Date.now() + 15000; Date.now() < end && lives(pid);) await sleep(100); ensure(!lives(pid), "it did not end"); };
  start(); await sleep(1500); ensure(!existsSync(join(folder, ".viewer.json")), "a page that no person opened");
  const short = { GCONTEXT_VIEWER_IDLE_MS: "1500" }, port = portOf(bare(dir, { ...env, ...short, GCONTEXT_NO_OPEN: "1" }).out), count = opened();
  const first = (await alive(port)).pid; start({}, short); await sleep(500); ensure((await alive(port))?.pid === first, "a second one next to one that runs");
  await ended(first);
  start({ source: "compact" }); start({}, { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }); start({}, { GCONTEXT_BACKGROUND: "1" }); await sleep(1500); ensure(!await alive(port), "a compaction, claude -p, or a capture started it");
  const before = viewers();
  start(); start(); for (const end = Date.now() + 15000; Date.now() < end && !await alive(port);) await sleep(100);
  await sleep(1500);
  const again = await alive(port); ensure(again && again.pid !== first && again.background && again.data === folder && json(join(folder, ".viewer.json")).port === port && viewers() === before + 1, JSON.stringify(again));
  ensure((await ask(`http://127.0.0.1:${port}/workspace/home`, "POST", { instance: "opened-wake" })).json.name === "opened-wake" && opened() === count, "the page or a browser");
  process.kill(again.pid, "SIGTERM"); await ended(again.pid);
  write(join(folder, ".viewer.json"), JSON.stringify({ ...json(join(folder, ".viewer.json")), background: false })); start(); await sleep(1500); ensure(!await alive(port), "after gcontext viewer");
  write(join(folder, ".viewer.json"), "{ broken"); start(); await sleep(500); ensure(!await alive(port), "a broken file");
  note("Never opened, one that runs, a compaction, claude -p, a capture, gcontext viewer, and a broken file: no start. Two starts at once after it ended by itself: one page, on the same port, with no browser.");
});
await check(152, async (note) => {
  const dir = folderOf("opened-version"), folder = join(run, "open-data/version"), env = { ...openEnv, GCONTEXT_DATA_DIR: folder };
  ensure(runIn(dir, env, "init").code === 0, "init");
  const fake = async (background: boolean) => {
    const port = await freePort(), child = spawn(process.execPath, ["-e", `require("http").createServer((q, s) => { s.setHeader("content-type", "application/json"); s.end(JSON.stringify({ viewer: "gcontext", pid: process.pid, data: ${JSON.stringify(folder)}, version: "0.0.0", background: ${background} })); }).listen(${port}, "127.0.0.1")`], { stdio: "ignore" });
    for (const end = Date.now() + 5000; !await alive(port) && Date.now() < end;) await sleep(30);
    write(join(folder, ".viewer.json"), JSON.stringify({ pid: child.pid, port, started: "" }));
    return { port, child };
  };
  const front = await fake(false); ensure(portOf(bare(dir, env).out) === front.port && front.child.exitCode === null, "the viewer of the person"); front.child.kill();
  const back = await fake(true), out = bare(dir, env); await sleep(200);
  ensure(portOf(out.out) !== back.port && back.child.signalCode === "SIGTERM" && (await alive(portOf(out.out))).version !== "0.0.0", out.out);
  note("A background viewer of another version ends, and a new one starts. A gcontext viewer of the person stays and is used.");
});
const pages = onlyFrom && onlyTo! < 153 ? undefined : await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
// The text that a person sees or hears.
const visible = (html: string) => `${[...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((match) => match[1]).join(" ")} ${html.replace(/<[^>]+>/g, " ")}`.replaceAll("&#x27;", "'").replace(/\s+/g, " ");
const entry = (more: object) => ({ id: "20261125T100000000Z-01", kind: "session", title: "Tide results local file cache", time: "2026-11-25T10:00:00.000Z", files: [{ path: "architecture/cache.md", added: 19, removed: 0, state: "new" }], ...more });
const sample = (more: object = {}) => ({ name: "tides", traces: "/d/tides/traces", handbook: "/h/code/tides/handbook", path: "~/code/tides/handbook", home: "/h", git: true, running: false, reader: "claude-code", older: 0, quiet: [], waits: 0, stamp: "x", marks: {},
  files: ["index.md", "product/overview.md", "architecture/cli.md", "architecture/cache.md"].map((path, n) => ({ path, size: 900 - n * 100, date: "2026-11-25", title: "", lead: "", sections: 0, pending: [] })), changes: [], ...more });
await check(153, async (note) => {
  const { HomePage, HomeTop, whenLabel } = await pages!.ssrLoadModule("/src/home.tsx"), { parseRoute, routeHash } = await pages!.ssrLoadModule("/src/common.tsx");
  const now = new Date("2026-11-25T23:00:00"), none = () => undefined;
  const page = (more: object, props: object = {}) => renderToStaticMarkup(React.createElement(HomePage, { view: sample(more), now, onFile: none, onOpen: none, onUndo: none, onOlder: none, ...props }));
  const top = (props: object) => renderToStaticMarkup(React.createElement(HomeTop, { name: "tides", traces: "/d/tides/traces", running: false, ...props }));
  const head = top({}), rules = top({ tab: "rules" }), busy = top({ running: true });
  ensure(/aria-current="page"[^>]*>Handbook</.test(head) && /aria-current="page"[^>]*>Rules</.test(rules) && head.includes(">Advanced<") && head.includes('href="#/home/tides/rules"') && head.includes('href="#/instance?instance=%2Fd%2Ftides%2Ftraces"') && head.includes("tides"), head);
  ensure(busy.includes('role="status"><i aria-hidden="true"></i>Reading your last session') && !head.includes("Reading your last"), busy);
  const empty = page({}), full = page({ older: 3, waits: 2, quiet: [{ after: "", time: "", sessions: 1 }, { after: "b", time: "", sessions: 3 }], marks: { "architecture/cache.md": "new", "architecture/": "changed" },
    changes: [entry({ undo: true, time: new Date("2026-11-25T22:18:00").toISOString() }), entry({ id: "b", undone: "x", title: "Undone one", time: new Date("2026-11-24T09:05:00").toISOString() }), entry({ id: "c", kind: "failed", title: "Broken", files: [], reason: "Not logged in.", again: "gcontext tries again at the next start of Claude Code.", dir: "/d/tides/traces/s/capture-1" }), entry({ id: "d", files: [{ path: "a.md", added: 0, removed: 2, state: "changed" }, { path: "b.md", to: "c.md", added: 0, removed: 0, state: "changed" }] })] }, { problem: { id: "20261125T100000000Z-01", text: "This file changed after." } });
  ensure(empty.includes("The first change comes when a Claude Code session ends.") && empty.includes("<code>~/code/tides/handbook</code>") && empty.includes("in your git") && empty.includes('data-copy-path="/h/code/tides/handbook"') && page({ git: false }).includes("not in git"), empty);
  const seen = visible(full);
  for (const words of ["Changes", "Tide results local file cache", "22:18", "24 Nov, 09:05", "architecture/cache.md", "+19", "Undone", "1 session, nothing new to keep", "3 sessions, nothing new to keep", "gcontext could not read it. Not logged in. gcontext tries again at the next start of Claude Code.", "2 changes wait for your review", "Older", "-2", "This file changed after.", "Copy"]) ensure(seen.includes(words), `${words} is not in ${seen}`);
  ensure((full.match(/data-undo=""/g) ?? []).length === 1 && full.indexOf("1 session, nothing") < full.indexOf("Tide results") && full.indexOf("Undone one") < full.indexOf("3 sessions, nothing") && full.indexOf("3 sessions, nothing") < full.indexOf("Broken"), "the order");
  ensure(/data-display-file="architecture\/cache\.md".*?data-branches-mark="new">new</.test(full) && /data-branches-folder="architecture".*?data-branches-mark="changed">changed</.test(full) && !empty.includes("data-branches-mark"), "the marks");
  ensure(!/\b(captur|proposal|accept)/i.test(`${seen} ${visible(empty)} ${visible(head)} ${visible(busy)}`), (/.{30}\b(captur|proposal|accept).{10}/i.exec(`${seen} ${visible(empty)}`) ?? [""])[0]);
  const css = read(join(repo, "viewer/src/inspection.css")).split("/* The first screen of a handbook")[1]!;
  ensure(!/uppercase|border-left: [2-9]px|var\(--ring\)/.test(css) && /prefers-reduced-motion: reduce\) \{ \.home-now i \{ animation: none/.test(css) && /@media \(max-width: 900px\) \{\s+\.home-two \{ grid-template-columns: minmax\(0, 1fr\)/.test(css) && !/#[0-9a-f]{3,6}\b/.test(css), "the styles");
  ensure(whenLabel("2025-01-02T03:04:00", now) === "2 Jan 2025, 03:04" && whenLabel("x", now) === "", "the time");
  for (const hash of ["#/home/tides", "#/home/tides/rules", "#/instances", "#/instance?instance=%2Fd"]) ensure(routeHash(parseRoute(hash)) === hash, hash);
  ensure(parseRoute("#/home/..%2Fx").screen === "instances", "a bad name");
  const { FileView } = await pages!.ssrLoadModule("/src/handbook-mode.tsx"), { Markdown } = await pages!.ssrLoadModule("/src/markdown.tsx");
  const window = renderToStaticMarkup(React.createElement(FileView, { path: "a.md", text: "# A\n", raw: false, onRaw: none, traces: "", pending: [], added: [1], word: "Undone", onClose: none }));
  ensure(window.includes(">Undone<") && window.includes(">Close<") && !window.includes("esc") && window.includes('class="md-added"'), window);
  const plainWindow = renderToStaticMarkup(React.createElement(FileView, { path: "a.md", text: "# A\n", raw: false, onRaw: none, traces: "", pending: [] }));
  ensure(plainWindow.includes("data-esc-hint") && !plainWindow.includes("md-added") && !plainWindow.includes(">Close<"), "the window of the old page");
  const md = "---\nkind: x\n---\n\n# Title\n\nFirst.\n\nSecond,\nstill second.\n\n- one\n- two\n  - deep a\n  - deep b\n- three\n\n| A | B |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n\n```\ncode\n```\n";
  const marked = (added: number[]) => [...renderToStaticMarkup(React.createElement(Markdown, { text: md, added })).matchAll(/<(div|li|tr|pre) class="(?:md-front )?md-added"[^>]*>(.*?)<\/\1>/gs)].map((match) => match[2]!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 14).trim()).join("|");
  for (const [lines, want] of [[[5], "Title"], [[7], "First."], [[10], "Second, still"], [[12], "one"], [[13], "two deep a"], [[15], "deep b"], [[16], "three"], [[20], "1 2"], [[21], "3 4"], [[24], "code"], [[2], "kind: x"], [[12, 16], "one|three"], [[], ""]] as Array<[number[], string]>) ensure(marked(lines) === want, `${lines}: ${marked(lines)} is not ${want}`);
  ensure(renderToStaticMarkup(React.createElement(Markdown, { text: md })) === renderToStaticMarkup(React.createElement(Markdown, { text: md, added: [] })), "no added line");
  note("Rendered with no browser: the top bar with both tabs, Advanced, and the status; the path, in your git, Copy; the empty state; the entries with time, files, counts, Undo, Undone, a failure, a refusal; the quiet lines; the marks; the file window; the marked lines of 12 kinds of block. The words capture, proposal, and Accept are not there.");
});
await check(154, async (note) => {
  const { branches } = await pages!.ssrLoadModule("/src/displays/branches.tsx"), { keptView } = await pages!.ssrLoadModule("/src/home.tsx"), { keepOrder } = await pages!.ssrLoadModule("/src/displays/branches.tsx");
  const many = Array.from({ length: 9 }, (_, n) => ({ path: `plans/p${n}.md`, size: 900 - n, date: "2026-11-25", title: "", lead: "", sections: 0, pending: [] }));
  const draw = (props: object) => renderToStaticMarkup(React.createElement(branches.Component, { files: many, all: many, filter: "", clearFilter: () => undefined, shown: null, openFile: () => undefined, name: "tides", ...props }));
  const calm = draw({ calm: true, marks: { "plans/p8.md": "new" } }), before = draw({});
  ensure(calm.includes('data-display-file="plans/p8.md"') && calm.includes("+3 more files") && !calm.includes("data-branches-settings=") && calm.includes("Map settings") && !calm.includes("Generate"), calm.slice(0, 600));
  ensure(before.includes("data-branches-settings=") && !before.includes("Map settings") && before.includes("+4 more files") && before.includes("Generate all"), "the map of the old page");
  const order = keepOrder(["b", "a"], ["a", "c", "b"], (item: string) => item);
  ensure(order.items.join() === "b,a,c" && order.known.join() === "b,a,c" && keepOrder(["b", "a", "c"], ["c", "a"], (item: string) => item).items.join() === "a,c" && keepOrder([], ["x", "y"], (item: string) => item).items.join() === "x,y", JSON.stringify(order));
  const first = sample(), same = keptView(first, JSON.parse(JSON.stringify(first))), other = keptView(first, sample({ files: [] }));
  ensure(same.files === (first as any).files && same.marks === (first as any).marks && other.files.length === 0, "a refresh with the same files draws again");
  note("A refresh with the same files keeps them, so the map is not drawn again. A file that grows keeps its place. The movement on a screen is not proven here.");
});

await check(158, async (note) => {
  const h = new Handbook("safe-links"), outside = join(h.project, "outside.md");
  write(outside, "# Outside\n"); mkdirSync(join(h.project, "outside"));
  symlinkSync(outside, join(h.handbook, "linked.md")); symlinkSync(join(h.project, "outside"), join(h.handbook, "linked-folder"));
  write(join(h.stub, "operations.txt"), addAnswer("- Safe line.", [
    { op: "add", file: "linked.md", text: "- Escaped." },
    { op: "new_file", file: "linked-folder/new.md", text: "# Escaped\n" },
  ]));
  h.say("links", "Update linked files."); await h.end("links"); await h.idle();
  const dir = h.captures("links")[0]!;
  ensure(h.status("links").join() === "accepted" && read(outside) === "# Outside\n" && !existsSync(join(h.project, "outside/new.md")), `${h.status("links")} ${read(outside)}`);
  ensure(!files(join(dir, "addition/before")).some((file) => file.endsWith("linked.md")) && read(join(dir, "addition/operations.json")).includes("linked.md") && read(join(dir, "addition/operations.json")).includes("refused"), "a link reached the stage or was not refused");
  const remembered = h.cli("remember", "--file", "linked.md", "No.");
  ensure(remembered.code === 1 && read(outside) === "# Outside\n", remembered.err);
  note("A linked file and folder are absent from the stage. Proposal writes and remember refuse them, before the outside file changes.");
});

await check(159, async (note) => {
  const h = new Handbook("safe-paths", "review"); h.settings({ exclude: ["rules.md", "private/"] });
  write(join(h.handbook, "private/notes.md"), "# Private\n"); write(join(h.handbook, "data.csv"), "mine\n"); write(join(h.handbook, ".hidden/settings.md"), "# Hidden\n");
  write(join(h.stub, "operations.txt"), addAnswer("- Safe before race.", [
    { op: "new_file", file: "private/notes.md", text: "# Replaced\n" }, { op: "new_file", file: "data.csv", text: "bad" },
    { op: "new_file", file: ".hidden/settings.md", text: "# Bad\n" }, { op: "new_file", file: "rules.md", text: "# Bad\n" },
    { op: "new_file", file: "race.md", text: "# Proposed\n" },
  ]));
  h.say("paths", "Try unsafe paths."); await h.end("paths"); await h.idle();
  ensure(read(join(h.handbook, "private/notes.md")) === "# Private\n" && read(join(h.handbook, "data.csv")) === "mine\n" && read(join(h.handbook, ".hidden/settings.md")) === "# Hidden\n", "proposal changed an unsafe file");
  write(join(h.handbook, "race.md"), "# Person\n");
  const before = h.index, accept = h.cli("accept", "paths");
  ensure(accept.code === 1 && h.index === before && read(join(h.handbook, "race.md")) === "# Person\n", `${accept.out} ${accept.err}`);
  const project = folderOf("bad-handbook"), ownData = join(run, "bad-handbook-data"), refused = runIn(project, { ...baseEnv, GCONTEXT_DATA_DIR: ownData }, "init", "bad-handbook", "--handbook", project);
  ensure(refused.code === 1 && refused.err.includes("cannot be the project folder or a parent") && !existsSync(ownData), `${refused.out} ${refused.err}`);
  note("Hidden, excluded, non-Markdown, rules, and existing real targets are refused. Accept changes nothing. A new init with the project as handbook writes nothing.");
});

await check(160, async (note) => {
  const h = new Handbook("off-window");
  h.say("waiting-before", "A mark from before off."); await sleep(1000);
  const { addMark } = await import("../../src/gateway/auto/marks.js");
  addMark(h.state, { session: "waiting-before", file: realpathSync(h.record("waiting-before")), reason: "ended" });
  const off = h.cli("off");
  for (let n = 1; n <= 6; n++) h.say(`private-${n}`, `Private work ${n}.`);
  await sleep(1000);
  const on = h.cli("on"); ensure(off.code === 0 && on.out.includes("Sessions from the time gcontext was off are not captured."), `${off.err} ${on.out}`);
  await h.start("after-off"); await h.idle();
  ensure(h.status("waiting-before").at(-1) === "accepted" && Array.from({ length: 6 }, (_, n) => h.captures(`private-${n + 1}`).length).every((n) => n === 0), read(h.auto("log.txt")));
  for (let n = 1; n <= 7; n++) h.say(`missed-${n}`, `Missed work ${n}.`, { old: 3 });
  await h.start("catch-one"); await h.idle();
  const first = Array.from({ length: 7 }, (_, n) => `missed-${n + 1}`).filter((id) => h.captures(id).length);
  const line = await h.start("catch-two"); await h.idle();
  ensure(first.join() === "missed-3,missed-4,missed-5,missed-6,missed-7" && line.includes("2 older sessions still to catch up") && Array.from({ length: 7 }, (_, n) => h.captures(`missed-${n + 1}`).length).every(Boolean), `${first} ${line}`);
  note("The mark from before off ran. Six sessions from the off window did not. The first catch-up took the newest five and the next start took two.");
});

await check(161, async (note) => {
  const noGit = pathWith("capture-no-git", "gcontext", "uv", "claude"), fakeGit = noGit.split(delimiter)[0]!;
  writeFileSync(join(fakeGit, "git"), `#!${process.execPath}\nprocess.exit(127);\n`, { mode: 0o755 });
  const h = new Handbook("no-git-capture", undefined, { PATH: noGit });
  h.say("nogit", "Capture with no git."); await h.end("nogit"); await h.idle();
  const dir = h.captures("nogit")[0]!;
  ensure(h.status("nogit").join() === "accepted" && read(join(dir, "addition/changes.diff")) === "", `${h.status("nogit")} ${read(join(dir, "addition/changes.diff"))}`);
  note("The fake project has no valid git repository. Its capture was accepted and changes.diff is empty.");
});

await check(162, async (note) => {
  const timeoutBin = join(run, "paths/timeouts"); mkdirSync(timeoutBin, { recursive: true });
  const pidsFile = join(timeoutBin, "started.pids");
  const sleeper = `#!${process.execPath}
const { spawn } = require("node:child_process");
const fs = require("node:fs"), path = require("node:path");
const pids = ${JSON.stringify(pidsFile)};
fs.appendFileSync(pids, process.pid + "\\n");
const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
fs.appendFileSync(pids, child.pid + "\\n");
const kind = path.basename(process.argv[1]) + "-" + (process.argv.includes("--serve") ? "serve" : "call");
fs.writeFileSync(path.join(${JSON.stringify(timeoutBin)}, kind + ".pid"), String(child.pid));
setTimeout(() => process.exit(0), 60000);
`;
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const dead = async (pid: number) => {
    for (const end = Date.now() + 2000; alive(pid) && Date.now() < end;) await sleep(25);
    return !alive(pid);
  };
  for (const name of ["claude", "uv"]) writeFileSync(join(timeoutBin, name), sleeper, { mode: 0o755 });
  const old = { ...process.env }; Object.assign(process.env, { PATH: `${timeoutBin}${delimiter}${old.PATH}`, GCONTEXT_CLAUDE_TIMEOUT_MS: "200", GCONTEXT_UV_TIMEOUT_MS: "200" });
  try {
    const { claudeRunner } = await import("../../src/models/claude.js"), { embed, semanticScores } = await import("../../src/gateway/facts/embeddings.js"), { lockHolder } = await import("../../src/gateway/state/lock.js");
    const reply = await claudeRunner.run({ label: "timeout", prompt: "x", cwd: run, model: "sonnet", tools: [], format: "json" });
    ensure(reply.answer === null && reply.error?.includes("timed out after 200 ms") && await dead(Number(read(join(timeoutBin, "claude-call.pid")))), JSON.stringify(reply));
    const sync = claudeRunner.runSync({ label: "timeout-sync", prompt: "x", cwd: run, model: "sonnet", tools: [], format: "json" });
    ensure(sync.answer === null && sync.error?.includes("timed out after 200 ms") && await dead(Number(read(join(timeoutBin, "claude-call.pid")))), JSON.stringify(sync));
    let uv = ""; try { embed([], [], false, join(run, "vectors")); } catch (error) { uv = message(error); }
    ensure(uv.includes("timed out after 200 ms") && await dead(Number(read(join(timeoutBin, "uv-call.pid")))), uv);
    let served = ""; try { await semanticScores([], ["x"], join(run, "serve-vectors")); } catch (error) { served = message(error); }
    ensure(served.includes("timed out after 200 ms") && await dead(Number(read(join(timeoutBin, "uv-serve.pid")))), served);
    const h = new Handbook("timeout-lock", undefined, { PATH: `${timeoutBin}${delimiter}${baseEnv.PATH}`, GCONTEXT_MODEL_PROVIDER: "claude", GCONTEXT_CLAUDE_TIMEOUT_MS: "200" });
    h.say("hung", "A timed capture."); await h.end("hung"); await h.idle();
    ensure(lockHolder(join(h.state, "lock")) === null, "the timed capture kept the handbook lock");
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
    Object.assign(process.env, old);
    const pids = existsSync(pidsFile) ? read(pidsFile).trim().split("\n").filter(Boolean).map(Number) : [];
    for (const pid of pids) {
      try { process.kill(pid, "SIGTERM"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
    }
    const stopped = await Promise.all(pids.map(dead));
    ensure(stopped.every(Boolean), "Timeout proof process still running: " + pids.filter((_, i) => !stopped[i]).join(", "));
  }
  note("Async and sync Claude calls, uv embed, and uv --serve time out in 200 ms and leave no descendant. A timed capture releases its handbook lock.");
});

await check(163, async (note) => {
  const { lockHolder, takeLock } = await import("../../src/gateway/state/lock.js"), folder = join(run, "stub/lock-proof"); mkdirSync(folder);
  const reused = join(folder, "reused"), old = join(folder, "old"), broken = join(folder, "broken");
  write(reused, JSON.stringify({ pid: process.pid, time: new Date().toISOString(), start: "another process" }));
  write(old, JSON.stringify({ pid: process.pid, time: new Date(Date.now() - 1500).toISOString() }));
  write(broken, "{"); const stale = new Date(Date.now() - 11000); utimesSync(broken, stale, stale);
  ensure(lockHolder(reused) === null && lockHolder(old)?.pid === process.pid && lockHolder(broken) === null, JSON.stringify([lockHolder(reused), lockHolder(old), lockHolder(broken)]));
  const taken = await takeLock(broken, 100); await taken.release();
  const h = new Handbook("doctor-lock"), held = await takeLock(join(h.state, "lock"), 100);
  const doctor = h.cli("doctor"); await held.release();
  ensure(doctor.out.includes("handbook lock is held") && /age \d+ s/.test(doctor.out), doctor.out);
  note("A mismatched start time and an old broken lock are dead. A live old-form lock stays held. Doctor names the held handbook lock and its age.");
});

await check(164, async (note) => {
  const privateData = join(run, "stub/private-data"), project = folderOf("private-mode"); mkdirSync(privateData, { mode: 0o777 }); chmodSync(privateData, 0o777);
  ensure(runIn(project, { ...baseEnv, GCONTEXT_DATA_DIR: privateData }, "init").code === 0 && (statSync(privateData).mode & 0o777) === 0o700, (statSync(privateData).mode & 0o777).toString(8));
  chmodSync(privateData, 0o755);
  const input = JSON.stringify({ session_id: "mode", transcript_path: join(claudeConfig, "none"), cwd: project, source: "startup", hook_event_name: "SessionStart" });
  spawnSync("/bin/sh", ["-c", "gcontext hook SessionStart private-mode"], { cwd: project, env: { ...baseEnv, GCONTEXT_DATA_DIR: privateData }, input, encoding: "utf8" });
  ensure((statSync(privateData).mode & 0o777) === 0o700, "start did not repair mode");
  chmodSync(privateData, 0o755);
  mkdirSync(join(privateData, ".server")); write(join(privateData, ".server/oauth-key.json"), "{}\n");
  spawnSync("/bin/sh", ["-c", "gcontext hook SessionStart private-mode"], { cwd: project, env: { ...baseEnv, GCONTEXT_DATA_DIR: privateData, GCONTEXT_SERVE: "1" }, input, encoding: "utf8" });
  ensure((statSync(privateData).mode & 0o777) === 0o755, "serve changed mode");
  note("Init and a new-style start set 0700. A start in a serve process leaves 0755 alone.");
});

await check(165, async (note) => {
  const page = await ask(`${site.url}/`), same = await ask(`${site.url}/fs/read?path=${encodeURIComponent(join(hm.handbook, "index.md"))}`), foreign = await ask(`${site.url}/fs/read?path=${encodeURIComponent(join(hm.handbook, "index.md"))}`, "GET", undefined, { Origin: "http://localhost:9" });
  ensure(!page.headers.get("access-control-allow-origin") && !same.headers.get("access-control-allow-origin") && page.headers.get("content-security-policy") === "frame-ancestors 'none'" && same.headers.get("content-security-policy") === "frame-ancestors 'none'" && foreign.code === 403, `${page.headers.get("access-control-allow-origin")} ${page.headers.get("content-security-policy")} ${foreign.code}`);
  note("The dev viewer sends no CORS header, sets frame-ancestors 'none' on the page and fs response, and rejects a foreign Origin for fs.");
});

await check(166, async (note) => {
  const h = new Handbook("project-root"), sub = join(h.project, "sub"); mkdirSync(sub); h.say("below", "Work below the project.");
  const result = await h.hook("SessionStart", "below", { cwd: sub }); await sleep(300);
  ensure(result.json?.systemMessage?.includes(`this session is not captured, open Claude Code in ${h.project}`) && !h.captures("below").length && !h.waits().length, result.out);
  ensure(read(join(repo, "manual/advanced/limits.md")).includes("A session started in a subfolder or a git worktree is not captured") && read(join(repo, "manual/limits.md")).includes("Each Git worktree or clone needs its own setup"), "documents");
  note("One start line names the project folder. No mark or capture was made. README and limits name subfolders and git worktrees.");
});

await check(167, async (note) => {
  const h = new Handbook("patient", undefined, { GCONTEXT_RETRY_DELAY_MS: "0" }); renameSync(join(h.stub, "operations.txt"), join(h.stub, "no-answer.txt")); h.say("patient", "Wait for service.");
  await h.end("patient"); await h.idle();
  for (let n = 1; n <= 22 && h.waits().some((item) => item.session === "patient"); n++) { await h.start(`retry-${n}`); await h.idle(); }
  const settled = h.ofSession("patient").at(-1), mark = h.waits().find((item) => item.session === "patient");
  ensure(!mark && settled?.state === "failed" && settled.patientTries === 20 && settled.tries <= 1, JSON.stringify({ mark, settled }));
  const missing = new Handbook("patient-missing", undefined, { GCONTEXT_RETRY_DELAY_MS: "0" }); missing.say("missing", "Missing folder."); renameSync(missing.handbook, join(missing.project, "handbook-away")); await missing.end("missing"); await missing.idle();
  const waiting = missing.waits().find((item) => item.session === "missing"); ensure(waiting?.patientTries === 1 && waiting.tries === 0, JSON.stringify(waiting));
  note("A no-answer capture settled only after 20 patient tries and did not use the three normal tries. A missing handbook used one patient try and stayed waiting. Check 7 proves other failures stop at three.");
});

await check(168, (note) => {
  const project = folderOf("guide-init"); write(join(project, "AGENTS.md"), "# Agent\n");
  const git = (...args: string[]) => spawnSync("git", args, { cwd: project, encoding: "utf8" }); ensure(git("init", "-q").status === 0, "git init");
  const out = runIn(project, baseEnv, "init"); ensure(out.code === 0, out.err);
  const agents = read(join(project, "AGENTS.md")), guide = runIn(project, baseEnv, "seed-input", "--guide");
  ensure(!agents.includes(repo) && !agents.includes("/skills/gcontext-seed/") && agents.includes("gcontext seed-input --guide"), `agents: ${agents}`);
  ensure(guide.code === 0 && guide.out.includes("# Paths for this handbook") && guide.out.includes(`- Project: ${project}`) && guide.out.includes("# Set up a new handbook"), `guide ${guide.code}: ${guide.out.slice(0, 500)} ${guide.err}`);
  ensure(git("check-ignore", "-q", ".claude/settings.local.json").status === 0 && out.out.includes("added to the local git exclude"), `exclude: ${out.out}`);
  note("AGENTS.md names the guide command, not an install path. --guide prints the three paths and the seed skill. Git locally ignores settings.local.json.");
});

await check(169, async (note) => {
  const h = new Handbook("secret-wait"), secret = "sk-test_1234567890SECRET";
  write(join(h.stub, "operations.txt"), addAnswer(`- Token ${secret}.`)); h.say("secret", "Keep the credential shape."); await h.end("secret"); await h.idle();
  ensure(h.status("secret").join() === "proposed" && !h.index.includes(secret), `${h.status("secret")} ${h.index}`);
  const line = await h.start("secret-line"); await h.idle(); const view = await homeOf(h);
  ensure(line.includes("looks like it holds a secret") && !line.includes(secret) && view.secretWait === true && !JSON.stringify(view).includes(secret), `${line} ${JSON.stringify(view)}`);
  const { HomePage } = await pages!.ssrLoadModule("/src/home.tsx"), html = renderToStaticMarkup(React.createElement(HomePage, { view, onFile: () => undefined, onOpen: () => undefined, onUndo: () => undefined, onOlder: () => undefined }));
  ensure(html.includes("1 change waits, one looks like it holds a secret") && read(join(repo, "manual/limits.md")).includes("A capture can write private facts into the handbook folder of git"), html);
  note("The automatic proposal stayed open. The start line and home name the secret check without printing the token. limits.md warns about private facts in git.");
});
await check(170, async (note) => {
  const secret = "ghp_1234567890SECRET";
  const h = new Handbook("secret-again");
  write(join(h.stub, "operations.txt"), addAnswer(`- Token ${secret}.`)); h.say("twice", "Keep the credential shape.");
  await h.end("twice"); await h.idle(); await h.end("twice"); await h.idle();
  ensure(h.status("twice").join() === "proposed" && !h.index.includes(secret), `${h.status("twice")} ${h.index}`);
  const manual = new Handbook("secret-command");
  write(join(manual.stub, "operations.txt"), addAnswer(`- Token ${secret}.`)); manual.say("manual", "Keep the credential shape.");
  const result = manual.cli("capture", "manual");
  ensure(result.code === 0 && manual.status("manual").join() === "proposed" && result.out.includes("looks like it holds a secret") && !manual.index.includes(secret), `${result.code} ${manual.status("manual")} ${result.out} ${result.err}`);
  note("A repeated end and gcontext capture both left the secret proposal for a person.");
});
await check(171, async (note) => {
  const h = new Handbook("secret-count", "review"), secret = "xoxb-1234567890SECRET";
  write(join(h.stub, "operations.txt"), addAnswer("- A normal waiting line.")); h.say("normal", "Keep a normal fact."); await h.end("normal"); await h.idle();
  write(join(h.stub, "operations.txt"), addAnswer(`- Token ${secret}.`)); h.say("secret", "Keep the credential shape."); await h.end("secret"); await h.idle();
  const line = await h.start("count-line"); await h.idle();
  let view = await homeOf(h);
  ensure(line.includes("2 changes wait, one looks like it holds a secret") && view.waits === 2 && view.secretWait === true, `${line} ${JSON.stringify(view)}`);
  const broken = join(h.state, "traces", "broken", "capture-broken", "addition"); mkdirSync(broken, { recursive: true });
  write(join(dirname(broken), "trace.json"), "{"); write(join(broken, "status.json"), "{");
  view = await homeOf(h);
  ensure(view.waits === 2 && view.secretWait === true, JSON.stringify(view));
  const normal = new Handbook("review-count", "review");
  for (const id of ["one", "two"]) { normal.say(id, `Normal ${id}.`); await normal.end(id); await normal.idle(); }
  const normalLine = await normal.start("normal-line"); await normal.idle();
  ensure(normalLine.includes("2 changes wait") && !normalLine.includes("secret"), normalLine);
  note("The start and home kept the count. A broken capture did not break home. Review mode kept its normal count.");
});
await check(172, async (note) => {
  const h = new Handbook("window-cross"), now = Date.now();
  const times = { before: new Date(now - 600000).toISOString(), from: new Date(now - 300000).toISOString(), inside: new Date(now - 240000).toISOString(), to: new Date(now - 180000).toISOString(), after: new Date(now - 60000).toISOString() };
  const timed = (session: string, values: string[]) => {
    const rows = read(h.record(session)).trimEnd().split("\n").map((line, index) => ({ ...JSON.parse(line), timestamp: values[Math.floor(index / 2)] }));
    write(h.record(session), rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
  };
  h.say("ends-inside", "Before the window."); h.say("ends-inside", "Inside the window."); timed("ends-inside", [times.before, times.inside]);
  h.say("starts-inside", "Inside first."); h.say("starts-inside", "After the window."); timed("starts-inside", [times.inside, times.after]);
  h.settings({ offWindows: [{ from: times.from, to: times.to }] });
  const insideDate = new Date(times.inside); utimesSync(h.record("ends-inside"), insideDate, insideDate);
  const inbox = h.must("inbox");
  const listedRows = (await act("records", { instance: h.name })).json as any[];
  ensure(inbox.includes("ends-inside") && inbox.includes("starts-inside") && listedRows.some((row) => row.name === "ends-inside") && listedRows.some((row) => row.name === "starts-inside"), `${inbox} ${JSON.stringify(listedRows)}`);
  for (const session of ["ends-inside", "starts-inside"]) ensure(h.cli("capture", session).code === 0, session);
  const first = JSON.parse(read(join(h.captures("ends-inside")[0]!, "source.json"))), second = JSON.parse(read(join(h.captures("starts-inside")[0]!, "source.json")));
  ensure(JSON.stringify(first).includes("Before the window") && !JSON.stringify(first).includes("Inside the window") && JSON.stringify(second).includes("After the window") && !JSON.stringify(second).includes("Inside first"), `${JSON.stringify(first)} ${JSON.stringify(second)}`);
  note("Both crossing sessions listed in the CLI and viewer. Their captures kept only messages outside the window.");
});
await check(173, (note) => {
  const h = new Handbook("window-context"), now = Date.now(), from = new Date(now - 300000).toISOString(), inside = new Date(now - 240000).toISOString(), to = new Date(now - 180000).toISOString(), after = new Date(now - 60000).toISOString();
  h.say("mixed", "Before window context.");
  const firstRows = read(h.record("mixed")).trimEnd().split("\n").map((line) => ({ ...JSON.parse(line), timestamp: new Date(now - 600000).toISOString() }));
  write(h.record("mixed"), firstRows.map((row) => JSON.stringify(row)).join("\n") + "\n");
  ensure(h.cli("capture", "mixed").code === 0, "first capture");
  h.say("mixed", "Private window text."); h.say("mixed", "After window pending.");
  const rows = read(h.record("mixed")).trimEnd().split("\n").map((line, index) => ({ ...JSON.parse(line), timestamp: index < 2 ? new Date(now - 600000).toISOString() : index < 4 ? inside : after }));
  write(h.record("mixed"), rows.map((row) => JSON.stringify(row)).join("\n") + "\n"); h.settings({ offWindows: [{ from, to }] });
  ensure(h.cli("capture", "mixed").code === 0, "second capture");
  const source = read(join(h.captures("mixed")[1]!, "source.json"));
  ensure(source.includes("Before window context") && source.includes("After window pending") && !source.includes("Private window text"), source);
  const old = h.cli("capture", "mixed", "--before-since");
  ensure(old.code === 0 && read(join(h.captures("mixed")[2]!, "source.json")).includes("Private window text"), `${old.out} ${old.err}`);
  note("The capture context kept the earlier public message, excluded the window text, and --before-since took it later.");
});
await check(174, (note) => {
  const h = new Handbook("window-switches");
  const windows = () => json(join(h.state, "settings.json")).offWindows ?? [];
  ensure(h.cli("off").code === 0, "first off"); const one = windows();
  ensure(h.cli("off").code === 0 && JSON.stringify(windows()) === JSON.stringify(one), JSON.stringify(windows()));
  ensure(h.cli("on").code === 0, "first on"); const closed = windows();
  ensure(closed.length === 1 && closed[0].to && h.cli("on").code === 0 && JSON.stringify(windows()) === JSON.stringify(closed), JSON.stringify(windows()));
  ensure(h.cli("load", "--off").code === 0, "load off"); const two = windows();
  ensure(two.length === 2 && !two[1].to && h.cli("load", "--off").code === 0 && JSON.stringify(windows()) === JSON.stringify(two), JSON.stringify(windows()));
  const none = folderOf("window-no-load"), noneData = join(run, "stub/no-load-data"), env = { ...baseEnv, GCONTEXT_DATA_DIR: noneData };
  ensure(runIn(none, env, "init", "--no-load").code === 0 && runIn(none, env, "off").code === 0 && json(join(noneData, "window-no-load/settings.json")).offWindows === undefined, "off with no hooks opened a window");
  note("Off with no installed hooks saved no window. Repeated off and on changed no window. The two command forms each saved one window only while installed.");
});
await check(175, async (note) => {
  const h = new Handbook("patient-structural", undefined, { GCONTEXT_RETRY_DELAY_MS: "1000" });
  renameSync(join(h.stub, "operations.txt"), join(h.stub, "no-answer.txt")); h.say("none", "Wait for Claude."); await h.end("none"); await h.idle();
  let mark = h.waits().find((item) => item.session === "none");
  ensure(mark?.patientTries === 1 && mark.tries === 0 && Date.parse(mark.retryAfter) - Date.now() > 500, JSON.stringify(mark));
  const line = await h.start("too-soon"); await h.idle();
  ensure(line.includes("1 capture waits: Claude gave no answer. It is tried again later") && !line.includes("runs now") && h.captures("none").length === 1, line);
  write(h.auto(`${mark.id}.json`), JSON.stringify({ ...mark, retryAfter: new Date(Date.now() - 1).toISOString() })); await h.start("retry"); await h.idle();
  mark = h.waits().find((item) => item.session === "none");
  ensure(mark?.patientTries === 2 && mark.tries === 0 && Date.parse(mark.retryAfter) - Date.now() > 1200, JSON.stringify(mark));
  const words = new Handbook("patient-words", undefined, { GCONTEXT_RETRY_DELAY_MS: "0" });
  write(join(words.stub, "extract.txt"), "A normal login network ENOENT sentence that is not JSON."); words.say("words", "Fail normally."); await words.end("words"); await words.idle();
  const ordinary = words.waits().find((item) => item.session === "words");
  ensure(ordinary?.tries === 1 && !ordinary.patientTries && !ordinary.retryAfter, JSON.stringify(ordinary));
  const missing = new Handbook("patient-folder", undefined, { GCONTEXT_RETRY_DELAY_MS: "1000" }); missing.say("gone", "Missing folder."); renameSync(missing.handbook, join(missing.project, "handbook-away")); await missing.end("gone"); await missing.idle();
  const missingMark = missing.waits().find((item) => item.session === "gone"), missingLine = await missing.start("missing-line"); await missing.idle();
  ensure(missingMark?.patientTries === 1 && missingLine.includes("1 capture waits: The handbook folder is missing. It is tried again later"), `${JSON.stringify(missingMark)} ${missingLine}`);
  note("A structural no-answer mark used 1 then 2 second waits and no normal try. Error words used a normal try. A missing folder got its own waiting line.");
});
await check(176, async (note) => {
  const folder = join(run, "paths/process-wrapper"), old = { ...process.env }; mkdirSync(folder, { recursive: true });
  const program = join(folder, "claude"), large = 20 * 1024 * 1024;
  writeFileSync(program, `#!${process.execPath}\nprocess.stdin.on("error",()=>{});process.stdin.resume();process.stdin.on("end",()=>process.stdout.write(JSON.stringify({result:"x".repeat(${large}),num_turns:1,usage:{}})));\n`, { mode: 0o755 });
  Object.assign(process.env, { PATH: `${folder}${delimiter}${old.PATH}`, GCONTEXT_CLAUDE_TIMEOUT_MS: "1000" });
  try {
    const { claudeRunner } = await import("../../src/models/claude.js");
    const request = { label: "large", prompt: "x", cwd: run, model: "sonnet", tools: [], format: "json" as const };
    const answer = claudeRunner.runSync(request);
    ensure(answer.answer?.length === large, `large output ${answer.answer?.length} ${answer.error}`);
    writeFileSync(program, `#!${process.execPath}\nprocess.exit(3);\n`, { mode: 0o755 });
    const early = claudeRunner.runSync({ ...request, prompt: "x".repeat(1024 * 1024) });
    ensure(early.answer === null && early.error?.includes("claude -p failed"), JSON.stringify(early));
    process.env.PATH = folderOf("empty-path");
    const absent = claudeRunner.runSync(request);
    ensure(absent.answer === null && absent.error?.includes("claude did not start") && absent.error.includes("ENOENT"), JSON.stringify(absent));
    process.env.PATH = `${folder}${delimiter}${old.PATH}`;
    const signalPid = join(folder, "signal.pid"), signalChild = join(folder, "signal-child.pid"), caller = join(folder, "caller.ts");
    writeFileSync(program, `#!${process.execPath}\nconst {spawn}=require("child_process"),fs=require("fs");fs.writeFileSync(${JSON.stringify(signalPid)},String(process.pid));const c=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});fs.writeFileSync(${JSON.stringify(signalChild)},String(c.pid));setInterval(()=>{},1000);\n`, { mode: 0o755 });
    write(caller, `import { spawnSyncWithGroupTimeout } from ${JSON.stringify(join(repo, "src/process-timeout.ts"))};\nspawnSyncWithGroupTimeout(${JSON.stringify(program)}, [], { maxBuffer: 1024, timeout: 30000 });\n`);
    const outer = spawn(process.execPath, ["--import", "tsx", caller], { cwd: repo, env: process.env, stdio: "ignore" });
    for (const until = Date.now() + 5000; !existsSync(signalChild) && Date.now() < until;) await sleep(20);
    const ps = spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).stdout;
    const rows = ps.trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number)), wrapper = rows.find(([pid]) => pid === Number(read(signalPid)))?.[1];
    ensure(wrapper && existsSync(signalPid), `no wrapper for ${outer.pid}`); if (!wrapper) throw new Error("wrapper is missing"); process.kill(wrapper, "SIGTERM");
    await new Promise<void>((done) => outer.on("close", () => done())); await sleep(100);
    for (const path of [signalPid, signalChild]) { const pid = Number(read(path)); let lives = true; try { process.kill(pid, 0); } catch { lives = false; } ensure(!lives, `signalled wrapper left ${pid}`); }
  } finally { for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key]; Object.assign(process.env, old); }
  note("The sync runner returned a complete 20 MB answer, survived early stdin close, kept the missing-command error, and a signal to its wrapper ended the child tree.");
});
await check(177, async (note) => {
  const { lockHolder } = await import("../../src/gateway/state/lock.js"), folder = join(run, "stub/lock-time"), lock = join(folder, "lock"), fake = join(folder, "bin"); mkdirSync(fake, { recursive: true });
  const actual = spawnSync("ps", ["-o", "lstart=", "-p", String(process.pid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).stdout.trim();
  write(lock, JSON.stringify({ pid: process.pid, time: new Date().toISOString(), start: new Date(Date.parse(actual) + 1000).toISOString() }));
  const prior = process.env.PATH;
  try {
    writeFileSync(join(fake, "ps"), `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(actual + "\n")});\n`, { mode: 0o755 }); process.env.PATH = fake;
    ensure(lockHolder(lock)?.pid === process.pid, "one second drift freed the lock");
    writeFileSync(join(fake, "ps"), `#!${process.execPath}\n`, { mode: 0o755 });
    ensure(lockHolder(lock)?.pid === process.pid, "no ps row freed a live lock");
  } finally { process.env.PATH = prior; }
  note("A one second ps display drift and no ps row both kept the live lock held.");
});
await check(178, async (note) => {
  const h = new Handbook("inside-link"), realFolder = join(h.handbook, "product/real"); mkdirSync(realFolder); write(join(realFolder, "notes.md"), "# Notes\n");
  symlinkSync(realFolder, join(h.handbook, "product/linked"));
  const remember = h.cli("remember", "--file", "product/linked/notes.md", "No link write.");
  ensure(remember.code === 1 && read(join(realFolder, "notes.md")) === "# Notes\n" && remember.err.includes("link"), `${remember.code} ${remember.err}`);
  write(join(h.stub, "operations.txt"), addAnswer("- Undo link proof.", [{ op: "new_file", file: "product/undo-link.md", text: "# Made\n" }])); h.say("undo-link", "Make two changes."); await h.end("undo-link"); await h.idle();
  const before = h.index, target = join(h.handbook, "product/undo-link.md"), same = join(h.handbook, "product/same.md"); write(same, read(target)); renameSync(target, join(h.project, "undo-link-away.md")); symlinkSync(same, target);
  const undo = h.cli("undo");
  ensure(undo.code === 1 && h.index === before && lstatSync(target).isSymbolicLink(), `${undo.code} ${undo.out} ${undo.err}`);
  note("A link to a folder inside the handbook was refused. Undo saw its linked target and changed no earlier file.");
});
await check(179, (note) => {
  const h = new Handbook("exclude-case"); h.settings({ exclude: ["private/"] }); mkdirSync(join(h.handbook, "Private")); write(join(h.handbook, "Private/notes.md"), "# Notes\n");
  const result = h.cli("remember", "--file", "Private/notes.md", "Must stay excluded.");
  ensure(result.code === 1 && result.err.includes("excluded") && read(join(h.handbook, "Private/notes.md")) === "# Notes\n", `${result.code} ${result.err}`);
  note("Private/ was refused by the private/ exclusion on a case-sensitive disk.");
});
await check(180, async (note) => {
  const serverData = join(run, "server-mode-data"), project = folderOf("server-mode-init"); mkdirSync(join(serverData, ".server"), { recursive: true }); write(join(serverData, ".server/oauth-key.json"), "{}\n"); chmodSync(serverData, 0o755);
  const init = runIn(project, { ...baseEnv, GCONTEXT_DATA_DIR: serverData }, "init");
  ensure(init.code === 0 && (statSync(serverData).mode & 0o777) === 0o755, `${init.err} ${(statSync(serverData).mode & 0o777).toString(8)}`);
  const h = new Handbook("server-mode-hook"); mkdirSync(join(h.state, "agents")); write(join(h.state, "agents/server.json"), "{}\n"); chmodSync(data, 0o755);
  await h.start("mode-line"); await h.idle(); const mode = statSync(data).mode & 0o777; chmodSync(data, 0o700);
  ensure(mode === 0o755, mode.toString(8));
  note("Init kept an existing .server data folder at 0755. A local start kept a data folder with a registered server agent at 0755.");
});
await check(181, async (note) => {
  const h = new Handbook("catch-up-line"), { setCatchUpWaits } = await import("../../src/gateway/auto/marks.js"), { startLine } = await import("../../src/gateway/auto/line.js");
  setCatchUpWaits(h.state, 2); const line = startLine(h.state, h.name);
  ensure(line?.includes("2 older sessions still to catch up") && !line.includes("wait for a later start"), line ?? "no line");
  note("The line says that two older sessions remain after the newest five, without claiming that they wait for another start.");
});
await check(182, async (note) => {
  const path = join(run, "paths/no-git-at-all"); mkdirSync(path, { recursive: true });
  for (const [name, target] of [["node", process.execPath], ["gcontext", gcontext], ["uv", join(bin, "uv")], ["claude", join(bin, "claude")]] as const) symlinkSync(target, join(path, name));
  const h = new Handbook("no-git-command", undefined, { PATH: path }); h.say("nogit", "Capture with no git executable."); await h.end("nogit"); await h.idle();
  const dir = h.captures("nogit")[0]!;
  ensure(h.status("nogit").join() === "accepted" && read(join(dir, "addition/changes.diff")) === "", `${h.status("nogit")} ${read(join(dir, "addition/changes.diff"))}`);
  note("PATH held Node, gcontext, uv, and claude, with no git executable. The capture passed with an empty changes.diff.");
});
await pages?.close();
await check(155, async (note) => {
  const out = runIn(folderOf("home-texts"), baseEnv, "init").out;
  ensure(out.includes("See the handbook and each change: gcontext. Take a change back: gcontext undo") && runIn(tmp, baseEnv, "--help").out.includes("Open the handbook of this folder and its changes in the browser."), out);
  const { startLine } = await import("../../src/gateway/auto/line.js"), h = new Handbook("home-line");
  h.say("l1", "Add the tide cache."); await h.end("l1"); await h.idle();
  const line = await h.start(); await h.idle();
  ensure(line.endsWith(" See it: gcontext"), line);
  write(join(h.stub, "extract.txt"), JSON.stringify({ pieces: [], discards: [] })); h.say("l2", "Nothing."); await h.end("l2"); await h.idle();
  const empty = startLine(h.state, h.name); ensure(empty && !empty.includes("See it"), empty ?? "no line");
  const skill = read(inPackage("skills/gcontext-seed/SKILL.md"));
  ensure((skill.match(/Run `gcontext` one time: it shows the handbook in the browser, or prints its address\./g) ?? []).length === 1, "the skill");
  for (const path of [...newUser, "skills/gcontext-seed/SKILL.md", "src/readers/claude-code/load/context-local-auto.md"]) ensure(!/`git diff( handbook\/)?`[^.]*(review|shows what|take)/.test(doc(path)) && !/reviews? it with `git diff`/.test(doc(path)), path);
  note("The start line names gcontext only with a change. init, the help, the README, the docs, the start text, and the skill name it.");
});
ensure(await site.stop("SIGINT") === 0, "the viewer of the checks");

await check(24, async (note) => {
  ensure(!read(claudeCalls).split("\n").some((line) => /(^| )-p( |$)/.test(line)), `model calls: ${read(claudeCalls)}`);
  ensure(JSON.stringify(files(home).filter((file) => !/\/(Library|\.cache|\.local)\//.test(file))) === JSON.stringify(homeBefore), `files in the home folder: ${files(home).slice(0, 5).join(", ")}`);
  ensure(!existsSync(join(home, ".gcontext")), "a state folder in the home folder");
  const stray = readdirSync(run).filter((name) => !["data", "home", "claude-config", "tmp", "bin", "projects", "stub", "paths", "install \u00fc", "pack", "fail.mjs", "doctor-data", "server-data", "server-mode-data", "server-handbooks", "viewer-data", "viewer-handbooks", "claude-calls.txt", "uv-calls.txt", "open-calls.txt", "open-data"].includes(name));
  ensure(!stray.length, `other files: ${stray.join(", ")}`);
  note(`The fake claude got ${read(claudeCalls).split("\n").filter(Boolean).length} calls, none with -p. Everything is under the temporary folder of the run.`);
});

writable(prefix, true);
// The artifact. Times, IDs, and temporary paths are made stable, so a rerun gives a small diff.
const stable = (text: string) => text.replaceAll(run.replace(/[^a-zA-Z0-9]/g, "-"), "<run key>").replaceAll(inPackage(""), "<package>/dist").replaceAll(run, "<run>").replaceAll(repo, "<repo>").replaceAll(homedir(), "~").replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g, "<time>").replace(/\d{4}-\d{2}-\d{2}T[\d:.-]+Z?/g, "<time>").replace(/\x1b\[[0-9;]*m/g, "");
const ids = Object.keys(TITLES).map(Number).sort((a, b) => a - b);
const failed = ids.filter((n) => !results.get(n)?.ok);
if (!onlyFrom) write(join(repo, "tests/e2e/artifacts/public/public.md"), stable([
  "# The public local version: proof", "",
  "The stub runner answers each call with a fixed text. This proves the flow, not the quality of a capture. No model call ran.", "",
  `Run: \`npm run e2e:public\`. ${ids.length - failed.length} of ${ids.length} checks pass.`, "",
  ...ids.flatMap((n) => { const result = results.get(n); return [`- ${result?.ok ? "ok" : "FAIL"} ${n}. ${TITLES[n]}${result?.error ? `\n  - error: ${result.error.slice(0, 400)}` : ""}`, ...(result?.notes ?? []).map((text) => `  - ${text.replace(/\s+/g, " ")}`)]; }), "",
  "## What a person sees", "",
  ...outputs.flatMap(([label, text]) => [`### ${label}`, "", "```text", text.trim(), "```", ""]),
].join("\n").replace(/[\u2013\u2014]/g, "-")));
console.log(`\n${ids.length - failed.length} of ${ids.length} checks pass. Temporary folder: ${run}`);
process.exitCode = failed.length ? 1 : 0;
} finally {
  // Include viewers whose registration was overwritten in a broken-file proof.
  const children = spawnSync("ps", ["-axww", "-o", "pid=,command="], { encoding: "utf8" }).stdout.split("\n")
    .filter(line => line.includes(run + "/") && /(?:gcontext\.js viewer|vite\.js (?:preview|--host))/.test(line))
    .map(line => Number(line.trim().split(/\s+/)[0]));
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (const pid of children) if (alive(pid)) process.kill(pid, "SIGTERM");
  for (const end = Date.now() + 10000; children.some(alive) && Date.now() < end;) await sleep(50);
  ensure(!children.some(alive), "The proof left a viewer running.");
}
