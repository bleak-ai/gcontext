# Server first slice proof

Repeat: `npm run e2e:server` (`tsx tests/e2e/server-slice.ts`). Exit 0 only when every check passes.

The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder, and `gcontext connect` and `gcontext load gtasks --off` in a temporary project. The hook commands that connect writes run through /bin/sh with fake hook input on stdin, only /usr/bin and /bin on PATH, and no gcontext variable. The MCP door is called over HTTP. A fake claude command records the MCP setup calls of connect and --off. The captures run through the viewer actions of the server with the stub runner. No model call. No network call outside 127.0.0.1.

Check 14 of the plan (secrets) is a known fact, not a check: the record on the server holds what Claude Code wrote. The reader drops the secret files before any model call, as on the Mac.

## Before the build

The first run, on 2026-11-08, before any code of the slice: 0 of 13 checks pass.

- FAIL 1. The server is off: the start hook ends within 5 seconds with one line, the send fails with no message, and the next send holds the full record. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 2. A half line: the server keeps whole lines only, and the next send completes it. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 3. A large record: a 50 MB record does not slow the answer. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 4. Two sessions at the same time: each record has its own file, and each read goes to the session of its hook. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 5. An unknown handbook or agent in the address: the server answers an error, and the hook prints nothing that stops the session. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 6. A read outside the handbook: the MCP door refuses ../, a link that leads out, and the exclude paths; protect. needs the server
- FAIL 7. The viewer file read: /fs/read stays limited to the data folder and the handbook folders. needs the server
- FAIL 8. The host name: the viewer accepts the tailnet name of the server, and the viewer of today does not change. needs the server
- FAIL 9. The Mac folder on the server: the reader never needs the Mac project folder. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)
- FAIL 10. The captures before the move: History shows them, and the next capture takes only the new messages. needs the capture before the move
- FAIL 11. A slow status: the status line shows the last known text within 2 seconds, never an error. needs check 1 to reach the server that hangs
- FAIL 12. No listener outside: the server listens on 127.0.0.1 only. gcontext serve did not start: The server ended with code 2: gcontext: gcontext has no command serve. See gcontext --help.
- FAIL 13. Connect and off: gcontext connect keeps the other hooks and the prior status line, and gcontext load gtasks --off gives them back. needs gcontext connect (gcontext: gcontext has no command connect. See gcontext --help.)

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-wD5XNc. commands.json holds each command, hook input, and answer.

## Before the build of the package address and relocate

The run on 2026-11-10, after the checks 14 to 20 of the move to the server were written, before any code of Part 1 and Part 3: 14 of 20 checks pass. Checks 1 to 13 pass as before. Check 14 passes already: the server has no package address, so every address gives 404.

- PASS 14. The package address, an unknown handbook or a handbook with the claude-code reader: 404, no write.
- FAIL 15. The package address, a package for another handbook, an invalid package, or a session that is not the one of the address: 400, no write. the answers: 404 ; 404 ; 404 ; 404 
- FAIL 16. The package address, a new package: 201, and gcontext inbox on the server lists it. the answer: 404 
- FAIL 17. The package address, the same package with another sentAt: 200 unchanged, the file does not change. needs the new package (check 16)
- FAIL 18. The package address, a changed package or an invalid file in the inbox: 409, the file does not change. needs the new package (check 16)
- FAIL 19. The package address, two sends of the same new package at the same time: one 201, one 200. the answers: 404 ; 404 
- FAIL 20. gcontext relocate: a Preanalyse, a discard mark, and a source edit under the old ID show under the new ID; --dry and a second run move nothing. relocate --dry: 2 gcontext: gcontext has no command relocate. See gcontext --help.

## Latest run: 21 of 21 checks pass

- PASS 1. The server is off: the start hook ends within 5 seconds with one line, the send fails with no message, and the next send holds the full record.
  - Server off (nothing listens): the start hook ended in 23 ms with one line: gcontext: the handbook gtasks is not loaded from 127.0.0.1: Failed to connect to 127.0.0.1 port 54803 after 0 ms: Couldn't connect to server
  - The prompt hook and the send hook ended with code 0 and printed nothing.
  - Server hangs: the start hook ended in 4027 ms with one line: gcontext: the handbook gtasks is not loaded from 127.0.0.1: Operation timed out after 4005 milliseconds with 0 bytes received
  - The server is back on the same port. The next send holds the full record: 5 lines, with the message written while the server was off.
- PASS 2. A half line: the server keeps whole lines only, and the next send completes it.
  - The record had 40 bytes of a half last line. The server kept 1062 bytes, 3 whole lines. The next send gave 4 lines, the same bytes as the Mac record.
- PASS 3. A large record: a 50 MB record does not slow the answer.
  - The Stop hook is async (Claude Code does not wait for it). A 50.0 MB record took 2543 ms to send. During the send, the status answered in 36 ms, before the send ended. The server holds the same 52429225 bytes.
- PASS 4. Two sessions at the same time: each record has its own file, and each read goes to the session of its hook.
  - Status of the first session:
    previous
    gtasks
      This turn
        product/index.md
  - Status of the second session:
    previous
    gtasks
      This turn
        architecture/index.md
  - Records on the server: 11111111-aaaa-4aaa-8aaa-111111111111.jsonl, 22222222-bbbb-4bbb-8bbb-222222222222.jsonl in /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/gtasks/records/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-server-slice-6SfqyF-mac-Documents-projects-gtasks.
- PASS 5. An unknown handbook or agent in the address: the server answers an error, and the hook prints nothing that stops the session.
  - Unknown handbook: the start hook prints one line: gcontext: the handbook gtasks is not loaded from 127.0.0.1: The requested URL returned error: 404
  - Unknown agent: the start hook prints one line: gcontext: the handbook gtasks is not loaded from 127.0.0.1: The requested URL returned error: 404
  - Direct calls: /hooks/nobody, /hooks/gtasks/ghost, /records/gtasks/ghost, /mcp/nobody give 404, 404, 404, 404. gcontext connect to an unknown handbook ends with code 1 and changes nothing: gcontext: The server http://127.0.0.1:54803 refused the connection of nobody: No handbook nobody on this server.
- PASS 6. A read outside the handbook: the MCP door refuses ../, a link that leads out, and the exclude paths; protect.
  - The door gives instructions with the name and the purpose: These tools open the gcontext handbook gtasks. It holds the knowledge and the know-how for this work. Its purpose: keep project knowledge.
  - read ../secret.md: A path with .. is refused. Give a path inside the handbook.; read outside.txt: outside.txt leads out of the handbook.; read shared/secret.md: shared/secret.md leads out of the handbook.; read drafts/plan.md: drafts/plan.md is excluded by the settings of the handbook.; read drafts: drafts is excluded by the settings of the handbook.; read /etc/hosts: Give a path inside the handbook, such as product/index.md, not /etc/hosts.; read product/../../secret.md: A path with .. is refused. Give a path inside the handbook.; read .hidden.md: A hidden file or folder is not part of the handbook.; list ..: A path with .. is refused. Give a path inside the handbook.; list drafts: drafts is excluded by the settings of the handbook.; list shared: shared leads out of the handbook.
  - list of the root: The root of the handbook: | index.md | architecture/ | product/. search "JSON file": product/index.md:3: The gtask command keeps tasks in one JSON file.
  - protect: the settings protect the lines that match ^Rule:. protect holds line patterns for writes, not paths. The door has no write tool (tools: list, read, search), so it cannot change a protected line. A read returns the protected line as it is.
- PASS 7. The viewer file read: /fs/read stays limited to the data folder and the handbook folders.
  - Inside (settings.json, the root guide, a received record): 200, 200, 200. Outside (a file, a link in the data folder, a link in the handbook, /etc/hosts, the Mac record): 403, 403, 403, 403, 403.
- PASS 8. The host name: the viewer accepts the tailnet name of the server, and the viewer of today does not change.
  - With GCONTEXT_HOSTS=example-host.example.ts.net: GET / gives 200, an unknown host gives 403, a viewer action with the https origin of the tailnet name gives 200.
  - gcontext viewer with no GCONTEXT_HOSTS: the tailnet host gives 403, and POST /mcp/gtasks gives 404 with no MCP answer.
- PASS 9. The Mac folder on the server: the reader never needs the Mac project folder.
  - The agent file: {"schema":1,"id":"macbook","label":"MacBook","reader":{"name":"claude-code","project":"/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/mac/Documents/projects/gtasks","records":"/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/gtasks/records"},"load":"index-at-start","add":"whole-session"}
  - With /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/mac/Documents/projects/gtasks gone, the start hook, the status, the viewer inbox (2 sessions: Explain the task page layout. new; Add a due date to the gtask list command. new), a capture, gcontext inbox, and gcontext list work. The source of the reader is /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/gtasks/records/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-server-slice-6SfqyF-mac-Documents-projects-gtasks.
  - gcontext inbox on the server:
    2 sessions of gtasks, from /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/gtasks/records/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-server-slice-6SfqyF-mac-Documents-projects-gtasks.
    0 sessions start before 2026-01-01T00:00:00.000Z (since of settings.json) and do not show.
    
    captured   2026-11-01 11:00     4 entries  11111111-aaaa-4aaa-8aaa-111111111111
               Add a due date to the gtask list command.
               proposal 11111111-aaaa-4aaa-8aaa-111111111111/capture-2026-11-25T22-40-15 (proposed)
    new        2026-11-03 11:00     2 entries  22222222-bbbb-4bbb-8bbb-222222222222
               Explain the task page layout.
    
    Capture one: gcontext capture gtasks <session>
- PASS 10. The captures before the move: History shows them, and the next capture takes only the new messages.
  - History of 11111111-aaaa-4aaa-8aaa-111111111111 (the viewer reads it with /fs/list): capture-2026-11-25T22-40-02, capture-2026-11-25T22-40-15. The first one is from before the move, accepted.
  - After the move the row is new with 2 messages. The new capture took: Sort the list by the due date. / The list sorts by the due date now.. Context: 2 earlier messages.
- PASS 11. A slow status: the status line shows the last known text within 2 seconds, never an error.
  - The status of the first session ended in 1536 ms with its last known text:
    previous
    gtasks
      This turn: no reads
      Before resume
        product/index.md
  - The status of a session with no known text ended in 1535 ms with the prior status line only: "previous\n".
- PASS 12. No listener outside: the server listens on 127.0.0.1 only.
  - Listening sockets of the server processes: 127.0.0.1:54803. Not reachable on 192.168.1.10, 100.64.0.1.
- PASS 13. Connect and off: gcontext connect keeps the other hooks and the prior status line, and gcontext load gtasks --off gives them back.
  - gcontext connect printed:
    Connected gtasks to 127.0.0.1. No model call.
    
      agent   macbook (claude-code)
      load    index-at-start
      add     whole-session
      hooks   curl calls in .claude/settings.local.json
      door    MCP server gcontext, local to this project
      copy    gcontext-handbook/ in this folder, when the switch Copy in the project folder of the agent is on (the Agents tab)
    
    The prior status line is saved, and its lines show above the handbook reads.
    Off: gcontext load gtasks --off
    Next: open Claude Code in this folder.
  - A second connect printed: gtasks is connected to 127.0.0.1 already. No change. No model call.
  - gcontext load gtasks --off printed: Disconnected gtasks from 127.0.0.1. The hooks and the MCP server gcontext of the project are off, and the prior status line is back. Start a new Claude Code conversation.
  - The fake claude command got: claude mcp add --scope local --transport http gcontext http://127.0.0.1:54803/mcp/gtasks/macbook; claude mcp remove --scope local gcontext.
  - The project settings after --off are the same as before connect: {"permissions":{"allow":["Bash(npm test)"]},"statusLine":{"type":"command","command":"echo previous"},"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"echo keep-start"}]}],"PostToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"echo keep-bash"}]}]}}
- PASS 14. The package address, an unknown handbook or a handbook with the claude-code reader: 404, no write.
  - PUT /packages/nobody, /packages/gtasks (the claude-code reader), and /packages/..%2Fteam-brain give 404, 404, 404: No handbook nobody on this server. | The handbook gtasks reads its sessions with the reader claude-code. It takes no session package. | No handbook ../team-brain on this server.
- PASS 15. The package address, a package for another handbook, an invalid package, or a session that is not the one of the address: 400, no write.
  - Another handbook, no parts, a body that is not JSON, and a session that is not the one of the address give 400, 400, 400, 400:
  -   The package is for the handbook gtasks, not team-brain.
  -   The body is not a valid session package: parts: Too small: expected array to have >=1 items
  -   The body must be the JSON of one session package.
  -   The package session 2026-11-05-claude-ai-0900 is not the session 2026-11-05-claude-ai-1000 of the address.
- PASS 16. The package address, a new package: 201, and gcontext inbox on the server lists it.
  - PUT /packages/team-brain/2026-11-05-claude-ai-0900 gives 201: {"session":"2026-11-05-claude-ai-0900","state":"new"}
  - gcontext inbox team-brain:
    1 session of team-brain, from /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/team-brain/inbox.
    0 sessions start before 2026-01-01T00:00:00.000Z (since of settings.json) and do not show.
    
    new                             2 entries  2026-11-05-claude-ai-0900
               Find why a member was charged twice
    
    Capture one: gcontext capture team-brain <session>
- PASS 17. The package address, the same package with another sentAt: 200 unchanged, the file does not change.
  - The same package with sentAt 2026-11-06T08:00:00Z gives 200: {"session":"2026-11-05-claude-ai-0900","state":"unchanged"}. The file keeps its bytes, with the first sentAt.
- PASS 18. The package address, a changed package or an invalid file in the inbox: 409, the file does not change.
  - A changed title gives 409: {"session":"2026-11-05-claude-ai-0900","state":"would change","error":"The session package would change. A package of a session is written one time. Send the later work as a new session."}
  - An invalid file in the inbox gives 409: {"session":"2026-11-05-claude-ai-1100","state":"would change","error":"The file of the session in the inbox is not a valid session package: Expected property name or '}' in JSON at position 2 (line 1 column 3)"}. The file stays as it was.
- PASS 19. The package address, two sends of the same new package at the same time: one 201, one 200.
  - Two sends at the same time give 201 new and 200 unchanged. The inbox holds 2026-11-05-claude-ai-0900.json, 2026-11-05-claude-ai-1100.json, 2026-11-05-claude-ai-1200.json, no temporary file.
- PASS 20. gcontext relocate: a Preanalyse, a discard mark, and a source edit under the old ID show under the new ID; --dry and a second run move nothing.
  - Before the move the rows have the input 3ba5282f47c44f9e. After the move, before relocate, they have c16c2f0a2ec827d4, and both rows are new: no Preanalyse, no discard mark.
  - gcontext relocate moved --dry printed, and changed nothing:
    The reader of moved reads /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/moved/inbox (package/1). Its input ID is c16c2f0a2ec827d4.
    The old input ID with saved data: 3ba5282f47c44f9e.
    Would move to c16c2f0a2ec827d4:
      Preanalyses: 1 session (maps/v2/3ba5282f47c44f9e/ to maps/v2/c16c2f0a2ec827d4/)
      Discard marks: 1. Delete marks: 0.
      Source edits: 1 (2026-11-04-bo-claude-code-0900)
    Nothing changed (--dry).
  - gcontext relocate moved printed:
    The reader of moved reads /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/moved/inbox (package/1). Its input ID is c16c2f0a2ec827d4.
    The old input ID with saved data: 3ba5282f47c44f9e.
    Moved to c16c2f0a2ec827d4:
      Preanalyses: 1 session (maps/v2/3ba5282f47c44f9e/ to maps/v2/c16c2f0a2ec827d4/)
      Discard marks: 1. Delete marks: 0.
      Source edits: 1 (2026-11-04-bo-claude-code-0900)
  - After relocate: 2026-11-04-bo-claude-code-1000 is discarded, the Preanalyse of 2026-11-04-bo-claude-code-0900 is done (ready), and the preview of 2026-11-04-bo-claude-code-0900 shows the edit: "overview: ok, edited before the move".
  - A second gcontext relocate moved printed, and changed nothing:
    The reader of moved reads /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/server/data/moved/inbox (package/1). Its input ID is c16c2f0a2ec827d4.
    Nothing to move: no other input ID has saved Preanalyses or marks.
- PASS 21. The built viewer: gcontext serve sends the built page and its hashed files with a long cache, and the routes still answer with no-store.
  - gcontext serve printed: gcontext serve: the viewer is built in 2.7 s (viewer/dist).
  - GET / gives 200, Cache-Control no-store, scripts /assets/index-CbMaenLo.js, no /@vite/client. GET /assets/index-CbMaenLo.js gives 200 text/javascript, 748280 bytes, Cache-Control public, max-age=31536000, immutable.
  - A missing asset: 200, Cache-Control no-store. GET /@vite/client: 404 application/json; charset=utf-8, not a script.
  - GET /fs/list of the handbook: 200. POST /workspace/catalog: 200. POST /hooks/gtasks/ghost: 404 {"error":"No agent ghost for the handbook gtasks. Register it first: curl -X POST <server>/agents/gtasks -H 'content-type: application/json' -d '{\"id\":\"ghost\",\"client\":\"curl\",\"does\":\"read\"}'. A Claude Code agent runs gcontext connect on its machine."}. POST /mcp/gtasks tools/list: 200. Each with Cache-Control no-store.


## The project settings that gcontext connect wrote

The port and the folders are those of this run.

```json
{
  "permissions": {
    "allow": [
      "Bash(npm test)"
    ]
  },
  "statusLine": {
    "type": "command",
    "command": "sh -c 'i=$(cat); if [ -n \"$1\" ] && [ -z \"$GCONTEXT_STATUS_INNER\" ]; then b=$(printf \"%s\" \"$i\" | GCONTEXT_STATUS_INNER=1 sh -c \"$1\" 2>/dev/null); [ -n \"$b\" ] && printf \"%s\\n\" \"$b\"; fi; s=$(printf \"%s\" \"$i\" | jq -r \".session_id // empty\" 2>/dev/null | tr -cd \"A-Za-z0-9._-\"); f=\"${TMPDIR:-/tmp}/gcontext-status-$2-$s\"; if o=$(printf \"%s\" \"$i\" | curl -sf -m 1.5 --data-binary @- \"$3\"); then printf \"%s\\n\" \"$o\" > \"$f\"; fi; cat \"$f\" 2>/dev/null; exit 0' gcontext 'echo previous' 'gtasks-macbook' 'http://127.0.0.1:54803/hooks/gtasks/macbook?status'",
    "padding": 0,
    "refreshInterval": 1
  },
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "echo keep-start"
          }
        ]
      },
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'o=$(curl -sS -f -m 4 --data-binary @- \"$1\" 2>&1) && { printf \"%s\\n\" \"$o\"; exit 0; }; r=$(printf \"%s\" \"$o\" | tail -n 1 | sed \"s/^curl: ([0-9]*) //\"); r=$(printf \"%s\" \"$r\" | tr -d \"\\042\\134\" | tr -c \"[:print:]\" \" \"); printf \"{\\\"systemMessage\\\":\\\"gcontext: the handbook %s is not loaded from %s: %s\\\"}\\n\" \"$3\" \"$2\" \"$r\"' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook' '127.0.0.1' 'gtasks'",
            "timeout": 10
          }
        ]
      },
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'p=$2; c=\"$p/gcontext-handbook\"; l=\"$p/.gcontext-handbook.lock\"; w=\"$p/.gcontext-handbook.new\"; o=\"$p/.gcontext-handbook.old\"; case \"$p\" in /*) ;; *) exit 0;; esac; [ -d \"$p\" ] || exit 0; command -v jq >/dev/null 2>&1 || exit 0; if ! mkdir \"$l\" 2>/dev/null; then [ -n \"$(find \"$l\" -maxdepth 0 -type d -mmin +10 2>/dev/null)\" ] || exit 0; rmdir \"$l\" 2>/dev/null; mkdir \"$l\" 2>/dev/null || exit 0; fi; q() { rmdir \"$l\" 2>/dev/null; exit 0; }; t=$TMPDIR; [ -n \"$t\" ] || t=/tmp; k=$(printf \"%s\" \"$p\" | tr -c \"A-Za-z0-9._-\" \"-\"); a=\"$t/gcontext-handbook-$k\"; g=\"$t/gcontext-handbook-trash\"; v=\"\"; [ -f \"$c/.version\" ] && v=$(head -n 1 \"$c/.version\" | tr -cd \"A-Za-z0-9\"); curl -sf -m 30 -X POST -o \"$a.json\" \"$1?copy=$v\" 2>/dev/null || q; [ \"$(jq -r \".copy // empty\" \"$a.json\" 2>/dev/null)\" = files ] || q; n=$(jq -r \".version // empty\" \"$a.json\" 2>/dev/null | tr -cd \"A-Za-z0-9\"); [ -n \"$n\" ] || q; jq -e \"(.files | type) == \\\"array\\\" and all(.files[]; (.path | type) == \\\"string\\\" and (.text | type) == \\\"string\\\" and (.path | contains(\\\"\\n\\\") | not))\" \"$a.json\" >/dev/null 2>&1 || q; for x in \"$w\" \"$o\"; do [ -e \"$x\" ] || [ -L \"$x\" ] || continue; mkdir -p \"$g\" 2>/dev/null; mv \"$x\" \"$g/$k$(basename \"$x\").$$.$(date +%s)\" 2>/dev/null; { [ -e \"$x\" ] || [ -L \"$x\" ]; } && q; done; mkdir \"$w\" 2>/dev/null || q; jq -r \".files[].path | select(. != \\\"CHANGES.md\\\")\" \"$a.json\" > \"$w/.files\" 2>/dev/null || q; b=0; while IFS= read -r f; do case \"$f\" in \"\"|/*|.*|*/.*|*..*|*\\\\*) b=1;; esac; done < \"$w/.files\"; [ \"$b\" = 0 ] || q; while IFS= read -r f; do mkdir -p \"$w/$(dirname \"$f\")\" 2>/dev/null; jq -j --arg f \"$f\" \"first(.files[] | select(.path == \\$f)) | .text\" \"$a.json\" > \"$w/$f\" 2>/dev/null || b=1; done < \"$w/.files\"; [ \"$b\" = 0 ] || q; printf \"%s\\n\" \"$n\" > \"$w/.version\"; : > \"$a.changed\"; : > \"$a.new\"; : > \"$a.removed\"; while IFS= read -r f; do if [ -f \"$c/$f\" ] && grep -qxF -- \"$f\" \"$c/.files\" 2>/dev/null; then cmp -s \"$c/$f\" \"$w/$f\" || printf \"%s\\n\" \"$f\" >> \"$a.changed\"; else printf \"%s\\n\" \"$f\" >> \"$a.new\"; fi; done < \"$w/.files\"; [ -f \"$c/.files\" ] && while IFS= read -r f; do grep -qxF -- \"$f\" \"$w/.files\" || printf \"%s\\n\" \"$f\" >> \"$a.removed\"; done < \"$c/.files\"; if [ -d \"$c\" ] && [ ! -s \"$a.changed\" ] && [ ! -s \"$a.new\" ] && [ ! -s \"$a.removed\" ]; then printf \"%s\\n\" \"$n\" > \"$c/.version\"; mkdir -p \"$g\" 2>/dev/null; mv \"$w\" \"$g/$k.same.$$.$(date +%s)\" 2>/dev/null; q; fi; { printf \"# Changes in the handbook copy\\n\\nThe last update with a change: %s. This folder is a read-only copy of the handbook on the server. Change the handbook with the gcontext tools or in gcontext.\\n\" \"$(date \"+%Y-%m-%d %H:%M\")\"; [ -s \"$a.changed\" ] && { printf \"\\n## Changed\\n\\n\"; sed \"s/^/- /\" \"$a.changed\"; }; [ -s \"$a.new\" ] && { printf \"\\n## New\\n\\n\"; sed \"s/^/- /\" \"$a.new\"; }; [ -s \"$a.removed\" ] && { printf \"\\n## Removed\\n\\n\"; sed \"s/^/- /\" \"$a.removed\"; }; } > \"$w/CHANGES.md\"; if [ -e \"$c\" ] || [ -L \"$c\" ]; then mv \"$c\" \"$o\" 2>/dev/null || q; fi; mv \"$w\" \"$c\" 2>/dev/null || { mv \"$o\" \"$c\" 2>/dev/null; q; }; e=\"\"; command -v git >/dev/null 2>&1 && e=$(cd \"$p\" && git rev-parse --git-path info/exclude 2>/dev/null); if [ -n \"$e\" ]; then case \"$e\" in /*) ;; *) e=\"$p/$e\";; esac; mkdir -p \"$(dirname \"$e\")\" 2>/dev/null; [ -s \"$e\" ] && [ -n \"$(tail -c 1 \"$e\")\" ] && printf \"\\n\" >> \"$e\"; for x in \"gcontext-handbook/\" \".gcontext-handbook.*\"; do grep -qsxF -- \"$x\" \"$e\" || printf \"%s\\n\" \"$x\" >> \"$e\"; done; fi; q' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook' '/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/mac/Documents/projects/gtasks'",
            "async": true,
            "timeout": 60
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "echo keep-bash"
          }
        ]
      },
      {
        "matcher": "mcp__gcontext__read",
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'o=$(curl -sf -m 4 --data-binary @- \"$1\") && printf \"%s\\n\" \"$o\"; exit 0' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook'",
            "timeout": 10
          }
        ]
      }
    ],
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'o=$(curl -sf -m 4 --data-binary @- \"$1\") && printf \"%s\\n\" \"$o\"; exit 0' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook'",
            "timeout": 10
          }
        ]
      }
    ],
    "PreCompact": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'o=$(curl -sf -m 4 --data-binary @- \"$1\") && printf \"%s\\n\" \"$o\"; exit 0' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook'",
            "timeout": 10
          }
        ]
      },
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'i=$(cat); m=$2; t=$TMPDIR; [ -n \"$t\" ] || t=/tmp; d=\"$t/gcontext-ready\"; k=$(printf \"%s\" \"$i\" | jq -r \".session_id // empty\" 2>/dev/null | tr -cd \"A-Za-z0-9._-\"); p=$(printf \"%s\" \"$i\" | jq -r \".transcript_path // empty\" 2>/dev/null); [ \"$m\" = end ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n%s\\n%s\\n\" \"$1\" \"$p\" \"$(printf \"%s\" \"$i\" | jq -c . 2>/dev/null)\" > \"$d/$k.end\" 2>/dev/null; sleep 2; n=0; [ -f \"$p\" ] && n=$(jq -r \"select((.type==\\\"user\\\" or .type==\\\"assistant\\\") and .isSidechain!=true and .isCompactSummary!=true and .isVisibleInTranscriptOnly!=true) | 1\" \"$p\" 2>/dev/null | wc -l | tr -cd \"0-9\"); [ -n \"$n\" ] || n=0; l=0; [ -n \"$k\" ] && [ -f \"$d/$k.count\" ] && l=$(head -n 1 \"$d/$k.count\" | tr -cd \"0-9\"); [ -n \"$l\" ] || l=0; r=\"\"; [ \"$m\" = end ] && r=ended; [ \"$m\" = compact ] && r=compacted; [ -z \"$r\" ] && [ $((n - l)) -ge 100 ] && r=count; q=\"\"; [ -n \"$r\" ] && q=\"?ready=$r\"; [ -f \"$p\" ] && curl -sf -m 60 --form-string \"input=$i\" -F \"record=@$p\" \"$1$q\" >/dev/null 2>&1 && { [ -n \"$r\" ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n\" \"$n\" > \"$d/$k.count\"; [ \"$m\" = end ] && [ -n \"$k\" ] && : > \"$d/$k.end\"; }; for e in \"$d\"/*.end; do [ -s \"$e\" ] || continue; [ \"$m\" = end ] && [ \"$e\" = \"$d/$k.end\" ] && continue; [ \"$(head -n 1 \"$e\")\" = \"$1\" ] || continue; x=$(sed -n 2p \"$e\"); y=$(sed -n 3p \"$e\"); [ -f \"$x\" ] || { : > \"$e\"; continue; }; curl -sf -m 60 --form-string \"input=$y\" -F \"record=@$x\" \"$1?ready=ended\" >/dev/null 2>&1 && : > \"$e\"; done; exit 0' gcontext 'http://127.0.0.1:54803/records/gtasks/macbook' 'compact'",
            "async": true,
            "timeout": 60
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'i=$(cat); m=$2; t=$TMPDIR; [ -n \"$t\" ] || t=/tmp; d=\"$t/gcontext-ready\"; k=$(printf \"%s\" \"$i\" | jq -r \".session_id // empty\" 2>/dev/null | tr -cd \"A-Za-z0-9._-\"); p=$(printf \"%s\" \"$i\" | jq -r \".transcript_path // empty\" 2>/dev/null); [ \"$m\" = end ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n%s\\n%s\\n\" \"$1\" \"$p\" \"$(printf \"%s\" \"$i\" | jq -c . 2>/dev/null)\" > \"$d/$k.end\" 2>/dev/null; sleep 2; n=0; [ -f \"$p\" ] && n=$(jq -r \"select((.type==\\\"user\\\" or .type==\\\"assistant\\\") and .isSidechain!=true and .isCompactSummary!=true and .isVisibleInTranscriptOnly!=true) | 1\" \"$p\" 2>/dev/null | wc -l | tr -cd \"0-9\"); [ -n \"$n\" ] || n=0; l=0; [ -n \"$k\" ] && [ -f \"$d/$k.count\" ] && l=$(head -n 1 \"$d/$k.count\" | tr -cd \"0-9\"); [ -n \"$l\" ] || l=0; r=\"\"; [ \"$m\" = end ] && r=ended; [ \"$m\" = compact ] && r=compacted; [ -z \"$r\" ] && [ $((n - l)) -ge 100 ] && r=count; q=\"\"; [ -n \"$r\" ] && q=\"?ready=$r\"; [ -f \"$p\" ] && curl -sf -m 60 --form-string \"input=$i\" -F \"record=@$p\" \"$1$q\" >/dev/null 2>&1 && { [ -n \"$r\" ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n\" \"$n\" > \"$d/$k.count\"; [ \"$m\" = end ] && [ -n \"$k\" ] && : > \"$d/$k.end\"; }; for e in \"$d\"/*.end; do [ -s \"$e\" ] || continue; [ \"$m\" = end ] && [ \"$e\" = \"$d/$k.end\" ] && continue; [ \"$(head -n 1 \"$e\")\" = \"$1\" ] || continue; x=$(sed -n 2p \"$e\"); y=$(sed -n 3p \"$e\"); [ -f \"$x\" ] || { : > \"$e\"; continue; }; curl -sf -m 60 --form-string \"input=$y\" -F \"record=@$x\" \"$1?ready=ended\" >/dev/null 2>&1 && : > \"$e\"; done; exit 0' gcontext 'http://127.0.0.1:54803/records/gtasks/macbook' 'stop'",
            "async": true,
            "timeout": 60
          }
        ]
      },
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'p=$2; c=\"$p/gcontext-handbook\"; l=\"$p/.gcontext-handbook.lock\"; w=\"$p/.gcontext-handbook.new\"; o=\"$p/.gcontext-handbook.old\"; case \"$p\" in /*) ;; *) exit 0;; esac; [ -d \"$p\" ] || exit 0; command -v jq >/dev/null 2>&1 || exit 0; if ! mkdir \"$l\" 2>/dev/null; then [ -n \"$(find \"$l\" -maxdepth 0 -type d -mmin +10 2>/dev/null)\" ] || exit 0; rmdir \"$l\" 2>/dev/null; mkdir \"$l\" 2>/dev/null || exit 0; fi; q() { rmdir \"$l\" 2>/dev/null; exit 0; }; t=$TMPDIR; [ -n \"$t\" ] || t=/tmp; k=$(printf \"%s\" \"$p\" | tr -c \"A-Za-z0-9._-\" \"-\"); a=\"$t/gcontext-handbook-$k\"; g=\"$t/gcontext-handbook-trash\"; v=\"\"; [ -f \"$c/.version\" ] && v=$(head -n 1 \"$c/.version\" | tr -cd \"A-Za-z0-9\"); curl -sf -m 30 -X POST -o \"$a.json\" \"$1?copy=$v\" 2>/dev/null || q; [ \"$(jq -r \".copy // empty\" \"$a.json\" 2>/dev/null)\" = files ] || q; n=$(jq -r \".version // empty\" \"$a.json\" 2>/dev/null | tr -cd \"A-Za-z0-9\"); [ -n \"$n\" ] || q; jq -e \"(.files | type) == \\\"array\\\" and all(.files[]; (.path | type) == \\\"string\\\" and (.text | type) == \\\"string\\\" and (.path | contains(\\\"\\n\\\") | not))\" \"$a.json\" >/dev/null 2>&1 || q; for x in \"$w\" \"$o\"; do [ -e \"$x\" ] || [ -L \"$x\" ] || continue; mkdir -p \"$g\" 2>/dev/null; mv \"$x\" \"$g/$k$(basename \"$x\").$$.$(date +%s)\" 2>/dev/null; { [ -e \"$x\" ] || [ -L \"$x\" ]; } && q; done; mkdir \"$w\" 2>/dev/null || q; jq -r \".files[].path | select(. != \\\"CHANGES.md\\\")\" \"$a.json\" > \"$w/.files\" 2>/dev/null || q; b=0; while IFS= read -r f; do case \"$f\" in \"\"|/*|.*|*/.*|*..*|*\\\\*) b=1;; esac; done < \"$w/.files\"; [ \"$b\" = 0 ] || q; while IFS= read -r f; do mkdir -p \"$w/$(dirname \"$f\")\" 2>/dev/null; jq -j --arg f \"$f\" \"first(.files[] | select(.path == \\$f)) | .text\" \"$a.json\" > \"$w/$f\" 2>/dev/null || b=1; done < \"$w/.files\"; [ \"$b\" = 0 ] || q; printf \"%s\\n\" \"$n\" > \"$w/.version\"; : > \"$a.changed\"; : > \"$a.new\"; : > \"$a.removed\"; while IFS= read -r f; do if [ -f \"$c/$f\" ] && grep -qxF -- \"$f\" \"$c/.files\" 2>/dev/null; then cmp -s \"$c/$f\" \"$w/$f\" || printf \"%s\\n\" \"$f\" >> \"$a.changed\"; else printf \"%s\\n\" \"$f\" >> \"$a.new\"; fi; done < \"$w/.files\"; [ -f \"$c/.files\" ] && while IFS= read -r f; do grep -qxF -- \"$f\" \"$w/.files\" || printf \"%s\\n\" \"$f\" >> \"$a.removed\"; done < \"$c/.files\"; if [ -d \"$c\" ] && [ ! -s \"$a.changed\" ] && [ ! -s \"$a.new\" ] && [ ! -s \"$a.removed\" ]; then printf \"%s\\n\" \"$n\" > \"$c/.version\"; mkdir -p \"$g\" 2>/dev/null; mv \"$w\" \"$g/$k.same.$$.$(date +%s)\" 2>/dev/null; q; fi; { printf \"# Changes in the handbook copy\\n\\nThe last update with a change: %s. This folder is a read-only copy of the handbook on the server. Change the handbook with the gcontext tools or in gcontext.\\n\" \"$(date \"+%Y-%m-%d %H:%M\")\"; [ -s \"$a.changed\" ] && { printf \"\\n## Changed\\n\\n\"; sed \"s/^/- /\" \"$a.changed\"; }; [ -s \"$a.new\" ] && { printf \"\\n## New\\n\\n\"; sed \"s/^/- /\" \"$a.new\"; }; [ -s \"$a.removed\" ] && { printf \"\\n## Removed\\n\\n\"; sed \"s/^/- /\" \"$a.removed\"; }; } > \"$w/CHANGES.md\"; if [ -e \"$c\" ] || [ -L \"$c\" ]; then mv \"$c\" \"$o\" 2>/dev/null || q; fi; mv \"$w\" \"$c\" 2>/dev/null || { mv \"$o\" \"$c\" 2>/dev/null; q; }; e=\"\"; command -v git >/dev/null 2>&1 && e=$(cd \"$p\" && git rev-parse --git-path info/exclude 2>/dev/null); if [ -n \"$e\" ]; then case \"$e\" in /*) ;; *) e=\"$p/$e\";; esac; mkdir -p \"$(dirname \"$e\")\" 2>/dev/null; [ -s \"$e\" ] && [ -n \"$(tail -c 1 \"$e\")\" ] && printf \"\\n\" >> \"$e\"; for x in \"gcontext-handbook/\" \".gcontext-handbook.*\"; do grep -qsxF -- \"$x\" \"$e\" || printf \"%s\\n\" \"$x\" >> \"$e\"; done; fi; q' gcontext 'http://127.0.0.1:54803/hooks/gtasks/macbook' '/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF/mac/Documents/projects/gtasks'",
            "async": true,
            "timeout": 60
          }
        ]
      }
    ],
    "SessionEnd": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'i=$(cat); m=$2; t=$TMPDIR; [ -n \"$t\" ] || t=/tmp; d=\"$t/gcontext-ready\"; k=$(printf \"%s\" \"$i\" | jq -r \".session_id // empty\" 2>/dev/null | tr -cd \"A-Za-z0-9._-\"); p=$(printf \"%s\" \"$i\" | jq -r \".transcript_path // empty\" 2>/dev/null); [ \"$m\" = end ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n%s\\n%s\\n\" \"$1\" \"$p\" \"$(printf \"%s\" \"$i\" | jq -c . 2>/dev/null)\" > \"$d/$k.end\" 2>/dev/null; sleep 2; n=0; [ -f \"$p\" ] && n=$(jq -r \"select((.type==\\\"user\\\" or .type==\\\"assistant\\\") and .isSidechain!=true and .isCompactSummary!=true and .isVisibleInTranscriptOnly!=true) | 1\" \"$p\" 2>/dev/null | wc -l | tr -cd \"0-9\"); [ -n \"$n\" ] || n=0; l=0; [ -n \"$k\" ] && [ -f \"$d/$k.count\" ] && l=$(head -n 1 \"$d/$k.count\" | tr -cd \"0-9\"); [ -n \"$l\" ] || l=0; r=\"\"; [ \"$m\" = end ] && r=ended; [ \"$m\" = compact ] && r=compacted; [ -z \"$r\" ] && [ $((n - l)) -ge 100 ] && r=count; q=\"\"; [ -n \"$r\" ] && q=\"?ready=$r\"; [ -f \"$p\" ] && curl -sf -m 60 --form-string \"input=$i\" -F \"record=@$p\" \"$1$q\" >/dev/null 2>&1 && { [ -n \"$r\" ] && [ -n \"$k\" ] && mkdir -p \"$d\" 2>/dev/null && printf \"%s\\n\" \"$n\" > \"$d/$k.count\"; [ \"$m\" = end ] && [ -n \"$k\" ] && : > \"$d/$k.end\"; }; for e in \"$d\"/*.end; do [ -s \"$e\" ] || continue; [ \"$m\" = end ] && [ \"$e\" = \"$d/$k.end\" ] && continue; [ \"$(head -n 1 \"$e\")\" = \"$1\" ] || continue; x=$(sed -n 2p \"$e\"); y=$(sed -n 3p \"$e\"); [ -f \"$x\" ] || { : > \"$e\"; continue; }; curl -sf -m 60 --form-string \"input=$y\" -F \"record=@$x\" \"$1?ready=ended\" >/dev/null 2>&1 && : > \"$e\"; done; exit 0' gcontext 'http://127.0.0.1:54803/records/gtasks/macbook' 'end'",
            "async": true,
            "timeout": 60
          }
        ]
      }
    ]
  }
}
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-server-slice-6SfqyF. commands.json holds each command, hook input, and answer.
