# Start a handbook proof

Repeat: `npm run e2e:start` (`tsx tests/e2e/start.ts`). Exit 0 only when every check passes.

Start a handbook. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, TMPDIR, and Claude. The viewer actions and the agent calls are HTTP requests. The save and the connect commands are cut from the prompt of the Start box and run with `sh` in a temporary project folder, with the real curl, jq, and hostname. The plugin call, the session record, and the accepted capture are faked the way the other proofs fake them. No capture runs, no Preanalyse, no model call. `<run>` is the temporary folder and `<port>` the port of the server.

The ways it can fail are at the top of tests/e2e/start.ts, written before the code. Each check names the ways that it covers.

## Latest run: 13 of 13 checks pass

- PASS 1. The empty Create of Start a handbook, with no client in the request: one index.md with no blank, no rules.md, start "empty" and the client that declares start (claude-code) in settings.json; the viewer lists it; the Rules page says no rules yet; the Agents tab and the Sessions listing answer; the Start box has the prompt and five open checks (way 1).
  - Create answered ["index.md"]. The state folder holds inbox/, settings.json. settings.json: start empty, clients claude-code. The Rules page: none. The checks: - Rules saved | - Plugin in the project folder | - Project connected | - Kickoff session arrived | - First content in the handbook.
- PASS 2. Before the rules: the preview of a session works, the capture and the capture queue are refused with "No rules yet.", no capture folder opens, and the Rules page refuses a save (way 2).
  - The preview of the package pkg-a answers with no keep line. The capture queue check: "No rules yet.". The capture job: failed, "No rules yet.". No capture folder. The Rules page save: "This handbook has no rules yet.".
- PASS 3. PUT /rules/<name>: GET answers no text and no version; an empty text, a text with no keep line, and a text with the ID secret of gcontext give 400; another site gives 403 (PUT and GET); the save command of the prompt (if-match: none) gives 200 with the version and writes the text; GET answers the text and its version; a second save with no version gives 428, and a second first save (if-match: none) gives 409, and both change nothing; only Rules saved turns done (ways 3, 4, 6, 11).
  - Refused: empty 400 "The body is empty. Send the whole text of rules.md."; no keep line 400 "rules.md has a # Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing."; ID secret 400 "secret is a line of gcontext. Remove it from rules.md."; another site 403.
  - GET before the rules: {"text":null,"version":null}. GET after: version 9a1b894b75e3, the text of rules.md. GET from another site: 403.
  - The save command of the prompt:
    p=$(pwd -P); m=$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9._-'); a=$(printf '%s-%s' "${m:-agent}" "$(basename "$p")" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9._-]+/-/g; s/^[-.]+//; s/-+$//' | cut -c1-64 | sed -E 's/[-.]+$//'); curl -sS -X PUT 'http://127.0.0.1:<port>/rules/demo'"?agent=${a:-agent}" -H 'if-match: none' -H 'content-type: text/markdown; charset=utf-8' --data-binary @- <<'RULES'
    # Rules of the handbook demo
    
    Agents: Claude Code in the project short-videos.
    Purpose: a later session finds how to make and publish the short videos.
    
    ## Keep
    
    - video-format: A choice of format, length, or style of a video, with its reason.
    - publish-step: A step of how a video is published.
    
    ## Drop
    
    - one-draft: The text of one draft.
    
    ## Writing
    
    - One short section for each topic.
    RULES
    answered {"saved":"demo","keep":["video-format","publish-step"],"drop":["one-draft"],"version":"9a1b894b75e3"}. No record for the first save. A second save with no version: 428 "The handbook has rules. Read them first (GET /rules/demo), then save the whole text with the header if-match: <version>." With if-match: none: 409 "The rules changed since you read them. Read them again (GET /rules/demo), then save the whole text with the header if-match: <version>." The checks: x Rules saved | - Plugin in the project folder | - Project connected | - Kickoff session arrived | - First content in the handbook.
- PASS 4. The plugin asks from the project folder (POST /hooks/where): Plugin in the project folder turns done, Project connected stays open (way 6).
  - POST /hooks/where answered 404: This project is not connected to a handbook. Connect it on the Agents tab of a handbook. The checks: x Rules saved | x Plugin in the project folder | - Project connected | - Kickoff session arrived | - First content in the handbook.
- PASS 5. The connect command of the prompt, run with sh in the project folder: it registers the agent that Connect of the waiting list proposes (the machine and the folder name), with the client claude-code, does both, and the project of pwd -P; the folder leaves the waiting list; a second run changes nothing; Project connected turns done (ways 4, 5, 6).
  - The connect command:
    p=$(pwd -P); m=$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9._-'); a=$(printf '%s-%s' "${m:-agent}" "$(basename "$p")" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9._-]+/-/g; s/^[-.]+//; s/-+$//' | cut -c1-64 | sed -E 's/[-.]+$//'); jq -cn --arg id "${a:-agent}" --arg p "$p" '{id: $id, label: $id, client: "claude-code", does: "both", project: $p}' | curl -sS -X POST 'http://127.0.0.1:<port>/agents/demo' -H 'content-type: application/json' --data-binary @-
    In <run>/projects/short-videos on the host <host> it registered <host>-short-videos, the ID that Connect proposes. The agent file: client claude-code, does both, project <run>/projects/short-videos. The checks: x Rules saved | x Plugin in the project folder | x Project connected | - Kickoff session arrived | - First content in the handbook.
- PASS 6. The kickoff text at the session start: kickoff-at-start.md with the name and the rules filled, no blank, not the index text (way 7).
  - The start text (1890 characters) begins: "This project has the gcontext handbook demo. It is new and empty. This session is its kickoff: it gives the first content." and holds the rules.
- PASS 7. A session record of the agent arrives: Kickoff session arrived turns done, First content in the handbook stays open (way 6).
  - POST /records/demo/<host>-short-videos answered 200. The checks: x Rules saved | x Plugin in the project folder | x Project connected | x Kickoff session arrived | - First content in the handbook.
- PASS 8. A capture with files is accepted: every check is done, the box goes, and the next session start gets the index text again (ways 6, 7, 9).
  - The checks: x Rules saved | x Plugin in the project folder | x Project connected | x Kickoff session arrived | x First content in the handbook. The next start text begins: "This project has the gcontext handbook demo. It is on a server, not in this folder. The handbook holds the knowledge and the know-how of the project." and holds the root guide with the accepted line.
- PASS 9. A handbook of today (start coding): no prompt and no check, its agent gets the index text, never the kickoff (way 8).
  - today: handbook-start answered {"prompt":null,"checks":[]}; its agent gets "This project has the gcontext handbook today. It is on a server, not in this folder. The handbook holds the knowledge and the know-how of the project."
- PASS 10. The page, rendered with the viewer components through Vite: Start a handbook has one name field and Create, no select and no client card; the box has Start, For your agent with Copy and the prompt, Checks with five rows in order (done rows filled, waiting rows muted), and no other text; the box is hidden when every check is done or there is no prompt (ways 9).
  - The box: Start For your agent Copy Set up the gcontext handbook demo. Checks Rules saved , done Plugin in the project folder , done Project connected , waiting Kickoff session arrived , waiting First content in the handbook , waiting. Start a handbook: Start a handbook Create. The built page offers + Start a handbook, no + New handbook.
- PASS 11. The prompt for the handbook demo on the server http://localhost:4330 (printed below) keeps no blank, names demo and the server in every command (way 4).
  - 53 lines, below.
- PASS 12. The rules change at any time: the read command of the prompt prints the version and the text; the save command with that version gives 200 and a new version; an old version and none give 409, no version 428, a bad text 400, a held lock 409 with the capture message, and none of them changes rules.md; the same text keeps no record; each replace has a record of the kind rules with its agent (or an agent), the text before and after, in the Changes list as rules changed, by ...; Undo over a newer change and Undo during a capture are refused; Undo brings back the old text and its version; the fact index counts no rules change (ways 11, 12, 13).
  - The read command of the prompt:
    curl -sS 'http://127.0.0.1:<port>/rules/demo' | jq -r '.version, .text'
    printed the version 9a1b894b75e3 on its first line, then the text.
  - The save command with that version answered {"saved":"demo","keep":["video-format","publish-step"],"drop":["one-draft","old-trend"],"version":"a2b3f3e44481"}.
  - Refused, rules.md unchanged: old version 409; if-match none 409; no if-match 428 "The handbook has rules. Read them first (GET /rules/demo), then save the whole text with the header if-match: <version>."; ID secret 400; agent "no name" 400; lock held 409 "A capture is running. Save after it ends.". The same text: 200, no record.
  - The Changes list: Today 14:42 rules changed, by an agent rules.md +1 -1 Undo 14:42 rules changed, by <host>-short-videos rules.md +1 Changed again later. Undo the newer change first. Undo. The older record: before is the first rules, after the second.
  - Undo of the older first: "Changed again later. Undo the newer change first." Undo during a capture: "A capture is running. Save after it ends." Undo of the newer, then the older: rules.md is the first text again, version 9a1b894b75e3. The fact index counts 0 files behind.
- PASS 13. The proof stays in its temporary folders: ~/.gcontext and ~/gcontext-handbooks did not change, the model runner is the stub, and the fake claude command got no call (way 10).
  - GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, TMPDIR, and CLAUDE_CONFIG_DIR are folders of <run>. GCONTEXT_MODEL_PROVIDER is stub with no answers. The fake claude command got no call. ~/.gcontext and ~/gcontext-handbooks did not change.

## The prompt for the handbook demo on http://localhost:4330

````text
Set up the gcontext handbook demo for the project in this folder. The gcontext server is http://localhost:4330. The handbook exists and is empty. It has no rules yet.

gcontext gives an AI agent a handbook: a folder of Markdown files with the knowledge and the know-how of a project. After each session, gcontext proposes what the session adds to the handbook. The person accepts or rejects each change. An agent with the switch Change files directly on can also change the handbook files directly, and each change has an Undo in the viewer (Handbook, Changes). The rules of the handbook say what it keeps and what it drops.

Do these steps in order. Ask one question at a time. Do not ask what the person already said.

1. Look at this folder. If it has code or documents, it is an existing project. If it is empty or does not exist, it is a project from zero. Ask the person only if you are not sure.
2. Ask the person what the handbook is for: what the agent does in this project, and what a later session must find in the handbook.
3. Draft the rules from the answer, in this form:

   ```markdown
   # Rules of the handbook demo

   Agents: <who uses it>.
   Purpose: <what a later session must find here>.

   ## Keep

   - <id>: <one sentence: one kind of information to keep>.

   ## Drop

   - <id>: <one sentence: one kind of information to drop>.

   ## Writing

   - <one rule for how the handbook files are written>.
   ```

   Write the rules from the need of the person, not from your own idea of a good handbook. An ID is short words with `-`. Do not use these IDs: `in-handbook`, `secret`, `data-elsewhere`, `fact`, `decision`, `rule`, `open`, `outcome`, `plan`.
4. Show the whole plan in one message: the rules, the folder, and each step of 5. Say what each step changes on this machine and on the server. Wait for a yes. Change the plan until the person says yes.
5. Do the steps:
   - If the folder does not exist: make it, and run `git init` in it.
   - Save the rules: 

     ```sh
     p=$(pwd -P); m=$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9._-'); a=$(printf '%s-%s' "${m:-agent}" "$(basename "$p")" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9._-]+/-/g; s/^[-.]+//; s/-+$//' | cut -c1-64 | sed -E 's/[-.]+$//'); curl -sS -X PUT 'http://localhost:4330/rules/demo'"?agent=${a:-agent}" -H 'if-match: none' -H 'content-type: text/markdown; charset=utf-8' --data-binary @- <<'RULES'
     <the rules>
     RULES
     ```

     To change the rules later, read them first: `curl -sS 'http://localhost:4330/rules/demo' | jq -r '.version, .text'`, then save the whole text with the version you read.
   - In this folder, install the gcontext plugin for this project only: `claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=http://localhost:4330`. If it fails because the marketplace `gcontext` is already known from another source, run `claude plugin install gcontext@gcontext --scope local` instead.
   - Connect this folder to the handbook: 

     ```sh
     p=$(pwd -P); m=$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9._-'); a=$(printf '%s-%s' "${m:-agent}" "$(basename "$p")" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9._-]+/-/g; s/^[-.]+//; s/-+$//' | cut -c1-64 | sed -E 's/[-.]+$//'); jq -cn --arg id "${a:-agent}" --arg p "$p" '{id: $id, label: $id, client: "claude-code", does: "both", project: $p}' | curl -sS -X POST 'http://localhost:4330/agents/demo' -H 'content-type: application/json' --data-binary @-
     ```

   If a call gets no answer, the server can be restarting. Wait 20 seconds and try one more time. Then stop and tell the person what failed.
6. Tell the person: close Claude Code, and open it again in this folder. The new session is the kickoff: it gives the first content of the handbook. In the kickoff, the person chooses how the content goes in: the agent writes the first files directly (the switch Change files directly of the agent must be on, in the Agents tab of the viewer), or gcontext proposes them from the session.

Do not write files of the handbook in this session. The kickoff session gives the first content.
````

Run files: `<run>/commands.json` holds each request, command, and answer.
