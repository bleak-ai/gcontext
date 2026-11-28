# Text send proof

Repeat: `npm run e2e:text` (`tsx tests/e2e/text-send.ts`). Exit 0 only when every check passes.

Phase 1 of the plan of clients and conventions: manual/advanced/conventions.md, the register of any client, many agents for one handbook, and the text send `POST /text/<name>/<agent>`. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder. The register, read, and send lines run with the curl of the system, through /bin/sh, with only /usr/bin and /bin on PATH: the lines of manual/advanced/conventions.md run as written. The capture runs with the stub runner (fixed answers). A fake claude command records any call. No model call. No network call outside 127.0.0.1.

The ways phase 1 can fail are at the top of tests/e2e/text-send.ts, written before the code. Each check names the ways that it covers.

## Latest run: 18 of 20 checks pass

- PASS 1. A curl agent (does send, no project) registers on gtasks next to its old-form Claude Code agent: both files stay, and the Claude Code agent keeps its hooks and record sends (ways 1, 2, 3).
  - The register line printed: {"schema":2,"id":"notes-script","label":"My notes","client":"curl","does":"send"}
  - agents/ holds macbook.json, notes-script.json. macbook.json keeps its bytes (schema 1).
  - The record send of macbook: 200 {"record":"11111111-aaaa-4aaa-8aaa-111111111111.jsonl","state":"written","bytes":572}. Its start hook: 200, with the start text.
  - A hook of notes-script (client curl): 409 The agent notes-script uses the client curl, not claude-code.
- PASS 2. The register of gcontext connect: a body with no client gives the old-form file that an old connect reads. A second Claude Code agent adds its records folder; two agents with one records folder give one source (way 4).
  - The body of connect ({"id","label","project"}) gives 200 and a file that the strict schema 1 of the earlier connect reads: {"schema":1,"id":"laptop","label":"Laptop","reader":{"name":"claude-code","project":"/Users/me/code/gtasks-laptop","records":"/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records"},"load":"index-at-start","add":"whole-session"}
  - A schema 2 register of the client claude-code gives 200; its start hook answers 200.
  - gtasks has 2 Claude Code sources for 3 Claude Code agents: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-code-gtasks-laptop, /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-Documents-projects-gtasks. macbook and macbook-2 share one records folder.
- PASS 3. A bad register: a bad client name, a bad does, a project for curl, no project for claude-code, no does, a path in the ID: 400, and no file (way 22).
  - 400: The client must be a name of up to 64 characters: letters, digits, ".", "_", and "-". For example curl.
  - 400: does must be read, send, both, or none.
  - 400: project is only for a client whose agents send Claude Code records.
  - 400: The project folder must be an absolute path.
  - 400: does must be read, send, both, or none.
  - 400: The agent ID must use letters, digits, ".", "_", and "-".
- FAIL 4. The curl lines of manual/advanced/conventions.md, as written: register, read through the MCP door, send, and remove; after the remove, the session stays and a send is refused (way 24). manual/advanced/conventions.md has 7 curl blocks, not 4
- PASS 5. A text with a title: the row shows as new in gcontext inbox and in the viewer, with its title and the time of the receive, after the older Claude Code session (ways 5, 6, 7).
  - The send answered 201: {"session":"2026-11-28T13-38-33-202Z-fe3746ecf4f5","state":"new"}
  - gcontext inbox gtasks:
    2 sessions of gtasks, from /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-code-gtasks-laptop, /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-Documents-projects-gtasks, /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/text.
    0 sessions start before 2026-01-01T00:00:00.000Z (since of settings.json) and do not show.
    
    new        2026-11-01 11:00     2 entries  11111111-aaaa-4aaa-8aaa-111111111111
               Add a due date to the gtask list command.
    new        2026-11-28 14:38     1 entries  2026-11-28T13-38-33-202Z-fe3746ecf4f5
               Meeting notes
    
    Capture one: gcontext capture gtasks <session>
  - The viewer row: status new, state done, title "Meeting notes", started 2026-11-28T13:38:33.202Z, 1 entry.
- PASS 6. since of settings.json applies to a text (way 7).
  - With since 2026-11-28T14:38:33.355Z, gcontext inbox does not list the text:
    0 sessions of gtasks, from /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-code-gtasks-laptop, /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-Documents-projects-gtasks, /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/text.
    2 sessions start before 2026-11-28T14:38:33.355Z (since of settings.json) and do not show.
- PASS 7. A capture of the text with the stub runner gives a proposal, with no model call (ways 8, 26).
  - gcontext capture gtasks 2026-11-28T13-38-33-202Z-fe3746ecf4f5 printed:
    Updating index by code (0 calls): 0 files to read, 0 files gone, every file again (the index was made another way).
    Fact index by code: 0 facts in 0 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.0 s, 0 tokens.
    Build folder: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/traces/2026-11-28T13-38-33-202Z-fe3746ecf4f5/capture-2026-11-28T13-38-33/addition/index
    Meeting notes
    
    Proposal: proposed
    1 calls, 0.5 s, 0 tokens, 78 characters added
    Summary: monday-standup: A new file for the meetings.
    Files: meetings.md
    
    diff --git a/after/meetings.md b/after/meetings.md
    new file mode 100644
    index 0000000..7005620
    --- /dev/null
    +++ b/after/meetings.md
    @@ -0,0 +1,3 @@
    +# Meetings
    +
    +- The standup is on Monday at 9:00: the team plans the week then.
    
    
    Capture folder: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/traces/2026-11-28T13-38-33-202Z-fe3746ecf4f5/capture-2026-11-28T13-38-33
    Proposal: 2026-11-28T13-38-33-202Z-fe3746ecf4f5/capture-2026-11-28T13-38-33
    Accept: gcontext accept gtasks 2026-11-28T13-38-33-202Z-fe3746ecf4f5/capture-2026-11-28T13-38-33
    Reject: gcontext reject gtasks 2026-11-28T13-38-33-202Z-fe3746ecf4f5/capture-2026-11-28T13-38-33
  - The calls, all to the stub runner: extract, group operations. The fake claude command got no call.
- PASS 8. The same id: the same text answers unchanged; another text or title answers 409; the file stays (way 9).
  - The same text: 200 {"session":"notes-2026-11-12","state":"unchanged"}. Another text: 409 {"error":"The session notes-2026-11-12 has another text or title already. A session is written one time. Send the new text with a new id."}. Another title: 409. The file keeps its bytes.
- PASS 9. Two sends of one new id at the same moment: one 201, one 200, one file (way 10).
  - The answers: 201 new and 200 unchanged. One file, no temporary file.
- PASS 10. Two sends with no id at the same moment: two sessions (way 11).
  - Two sessions: 2026-11-28T13-38-34-328Z-845e22386e40 and 2026-11-28T13-38-34-328Z-c5ba98c7f8dd.
- PASS 11. A text that is empty, only spaces, not UTF-8, or too long, and a bad title or id: a plain refusal, and nothing written (ways 12, 13).
  - an empty text: 400 The text is empty. Send the text of the session as the body.
  - only spaces and new lines: 400 The text is empty. Send the text of the session as the body.
  - bytes that are not UTF-8: 400 The text is not valid UTF-8.
  - 200,001 characters: 413 The text is longer than 200,000 characters, the size of one extraction call. Split it into more sends.
  - 900,000 bytes: 413 The text is longer than 200,000 characters, the size of one extraction call. Split it into more sends.
  - a title with a new line: 400 The title must be one line of text.
  - an empty title: 400 The title must be one line of text.
  - an id that starts with a dash: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - an id of 129 characters: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - 200,000 characters: 201, the limit itself is taken. No refused send wrote a file.
- PASS 12. Path tricks in the handbook, the agent, and the id: refused, and nothing written (way 14).
  - the agent ..%2Fx: 404 "../x" is not an agent ID. Use letters, digits, ".", "_", and "-", and start with a letter or a digit.
  - the agent a%2Fb: 404 "a/b" is not an agent ID. Use letters, digits, ".", "_", and "-", and start with a letter or a digit.
  - the agent a%20b: 404 "a b" is not an agent ID. Use letters, digits, ".", "_", and "-", and start with a letter or a digit.
  - the agent %2E%2E: 404 Unknown address.
  - the agent .. (the path goes up): 404 Unknown address.
  - the handbook ..%2Fgtasks: 404 No handbook ../gtasks on this server.
  - the id ..: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - the id ../x: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - the id a%2Fb: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - the id a%20b: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - the id %2E: 400 The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most 128 characters.
  - The data folder has the same files before and after.
- PASS 13. A send to an unknown handbook: 404, and no folder (way 15).
  - 404: No handbook nobody on this server. No folder /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/nobody.
- PASS 14. An agent that did not register: 404 with the register line. An agent that registered to read only: 403 (ways 16, 17).
  - An agent that did not register: 404 No agent ghost for the handbook gtasks. Register it first: curl -X POST <server>/agents/gtasks -H 'content-type: application/json' -d '{"id":"ghost","client":"curl","does":"send"}'. A Claude Code agent runs gcontext connect on its machine.
  - An agent that registered to read only: 403 The agent reader-bot does read only, not send. Turn on Write on its card in gcontext, Agents tab, or register it again with "does": "send" or "both".
- PASS 15. A handbook with evidence in settings.json refuses a text with a plain message (way 18).
  - 409: The handbook strict has evidence in settings.json: a keep line needs a quote from a part of a kind. A text has no kind of part, so a capture would drop every piece. This handbook takes no text.
- PASS 16. A broken agent file: the other agents send and list; its own send and hook get a plain message (ways 19, 20).
  - With agents/broken.json not JSON: the send of notes-script gives 201, gcontext inbox and the viewer list both sources, and the start hook of macbook gives 200.
  - The send of broken: 500 The agent file of broken on this server does not read. Register the agent again. /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/agents/broken.json is not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3)
  - The start hook of broken: 500.
- PASS 17. Before any text: a handbook keeps its sources, and a missing text folder is no error (way 21).
  - The sources of gtasks: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-Documents-projects-gtasks. The sources of team-brain: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/team-brain/inbox. No text folder, no error row.
- FAIL 18. A package handbook with a curl agent keeps its inbox and lists the text next to it; a local Claude Code handbook keeps the reader of settings.json (way 23). the sources of myproject: [{"id":"e3cdb897e1ccf5f3","adapter":"claude-code/3","location":"/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/claude-config/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-text-send-XiUN2i-projects-myproject","layout":"folder","project":"/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/projects/myproject"}]
- PASS 19. gcontext doctor and gcontext list show every agent and the texts, and name the broken agent file; a new register fixes it (way 25).
  - gcontext doctor, the part of gtasks:
    handbook gtasks
    ok    settings /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/settings.json
    ok    rules /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/rules.md: 1 keep lines, 1 drop lines
    ok    handbook folder /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/handbooks/gtasks with its index.md
    FAIL  agent broken: the agent file does not read. /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/agents/broken.json is not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3)
          fix: Register the agent again (manual/advanced/conventions.md), or fix /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/agents/broken.json.
    ok    agent laptop (Laptop): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/code/gtasks-laptop on its machine
    ok    agent macbook (MacBook): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/Documents/projects/gtasks on its machine
    ok    agent macbook-2 (MacBook 2): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/Documents/projects/gtasks on its machine
    ok    agent notes-script (My notes): curl, send
    ok    agent reader-bot (reader-bot): curl, read
    ok    sessions /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-code-gtasks-laptop: no record yet. The Stop hook of the agent sends the first one.
    ok    sessions /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records/projects/-Users-me-Documents-projects-gtasks: 1 records
    ok    texts /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/text: 7 texts
    ok    fact index: 0 facts in 0 files
  - gcontext list, the part of gtasks:
    gtasks
      handbook    /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/handbooks/gtasks
      reader      claude-code of the agent laptop, project /Users/me/code/gtasks-laptop on its machine, records /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records
                  claude-code of the agent macbook, project /Users/me/Documents/projects/gtasks on its machine, records /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records
                  claude-code of the agent macbook-2, project /Users/me/Documents/projects/gtasks on its machine, records /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/records
      agent       laptop (Laptop): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/code/gtasks-laptop on its machine
      agent       macbook (MacBook): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/Documents/projects/gtasks on its machine
      agent       macbook-2 (MacBook 2): claude-code, read and send, load index-at-start, add whole-session, project /Users/me/Documents/projects/gtasks on its machine
      agent       notes-script (My notes): curl, send
      agent       reader-bot (reader-bot): curl, read
      agent       broken: the agent file does not read. /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/agents/broken.json is not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3)
      texts       /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data/gtasks/text
      since       2026-01-01T00:00:00.000Z
      model       sonnet
      fact index  0 facts
  - A new register of broken replaces the file (200), and its send gives 201.
- PASS 20. The proof stays in its temporary folder and makes no model call (way 26).
  - GCONTEXT_DATA_DIR=/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/data, HOME=/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i/home, GCONTEXT_MODEL_PROVIDER=stub. The fake claude command got claude --version (gcontext doctor), no -p. ~/.gcontext did not change (same time and names).
  - The stub runner got 2 calls, all in check 7.

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-text-send-XiUN2i. commands.json holds each command, request, and answer.
