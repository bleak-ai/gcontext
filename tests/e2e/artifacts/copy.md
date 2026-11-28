# Handbook copy proof

Repeat: `npm run e2e:copy` (`tsx tests/e2e/copy.ts`). Exit 0 only when every check passes.

The handbook copy: the switch Handbook copy of an agent, `?copy` on `POST /hooks/<name>/<agent>` of the client claude-code, and the hook COPY of clients/claude-code/cli.ts in `gcontext connect` and in the plugin. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder, one test handbook, and the public listener with no login. The hooks run through /bin/sh with only /usr/bin and /bin on PATH. Small listeners stand in for a server that is down, answers 500, answers a cut JSON, or forges paths. No Claude Code, no model call.

The ways the copy can fail are at the top of tests/e2e/copy.ts, written before the proof. Each check names the ways that it covers.

## Latest run: 16 of 16 checks pass

- PASS 1. The switch off: the start and the answer hook of gcontext connect end silent and make no folder, no lock, no exclude line; ?copy answers {"copy":"off"}; the start text has no line about the copy (way 1).
  - The SessionStart and Stop COPY hooks of connect ended silent in <n> ms. No folder, no lock, no exclude line. ?copy answered {"copy":"off"}. The start text has no copy line.
- PASS 2. The switch on, from the page: the start hook makes gcontext-handbook/ with each handbook file and its exact text, .version, .files, and CHANGES.md with every file under New; the exclude file of the repo has gcontext-handbook/ and .gcontext-handbook.*; no lock stays; the start text says the copy is for the person and to use the gcontext tools (way 2).
  - agent-copy of an unknown agent: 400. agent-copy on: the agent file has copy: true, and the card shows {"on":true}.
  - The start COPY took <n> ms. The copy: .files, .version, CHANGES.md, index.md, notes.md, people/the team.md, product/cli/flags.md, product/index.md.
  - CHANGES.md:
    # Changes in the handbook copy
    
    The last update with a change: <time>. This folder is a read-only copy of the handbook on the server. Change the handbook with the gcontext tools or in gcontext.
    
    ## New
    
    - index.md
    - notes.md
    - people/the team.md
    - product/cli/flags.md
    - product/index.md
    
  - The exclude file <run>/mac/projects/main/.git/info/exclude ends with: gcontext-handbook/ | .gcontext-handbook.*. git status shows no copy path.
  - The start text ends with: The folder gcontext-handbook/ in this project is a read-only copy of the handbook gtasks, for the person to look at in the editor. It can be a few minutes old. Do not read it and do not change it: use the gcontext tools.
- PASS 3. A change through the door with Change files on (one file changed, one removed, one new): the answer hook updates the copy to the handbook; CHANGES.md lists exactly that changed, removed, and new path; the removed file is gone from the copy (way 3).
  - Change files on; through the door: write product/index.md, remove notes.md, write product/cli/output.md. The Stop COPY took <n> ms.
  - CHANGES.md:
    # Changes in the handbook copy
    
    The last update with a change: <time>. This folder is a read-only copy of the handbook on the server. Change the handbook with the gcontext tools or in gcontext.
    
    ## Changed
    
    - product/index.md
    
    ## New
    
    - product/cli/output.md
    
    ## Removed
    
    - notes.md
    
  - Next to the copy: .gcontext-handbook.old. Change files off again.
- PASS 4. A run with no change: ?copy with the version of the copy answers "same" and no files; the copy, CHANGES.md, and its time stay; a touch with no new text writes only the version (way 4).
  - ?copy with the version of the copy answered {"copy":"same","version":"<version>"}. The run left the copy, CHANGES.md, and its time as they were.
  - After a touch of index.md (same text, new time): a new version in .version, the same files, and the same CHANGES.md.
- PASS 5. Two runs at the same time after a change: the copy is whole and the handbook exactly; no lock stays; a stale lock (older than 10 minutes) is taken, a fresh one makes the hook end with no change (way 5).
  - Two runs at the same time after a change of product/cli/flags.md: <n> ms. The copy is the handbook, CHANGES.md lists Changed: product/cli/flags.md, and no lock stays.
  - A fresh lock made the hook end with no change. A lock 11 minutes old was taken, and the change of people/the team.md arrived.
- PASS 6. A server that is down, answers 500, answers a cut JSON, answers files with no version, or closes the socket: the copy stays byte for byte, and no lock stays (way 6).
  - a closed port: <n> ms, the copy stays
    500: <n> ms, 1 request, the copy stays
    a cut JSON: <n> ms, 1 request, the copy stays
    files with no version: <n> ms, 1 request, the copy stays
    a socket that closes: <n> ms, 1 request, the copy stays
    Then the real server: the copy catches up with the change of index.md.
- PASS 7. An excluded folder, a hidden file, and a link out of the handbook are not in the copy, and not in the answer of ?copy (way 7).
  - The answer of ?copy and the copy hold: index.md, people/the team.md, product/cli/flags.md, product/cli/output.md, product/index.md. Not private/secret.md (excluded), .hidden.md (hidden), out.md (a link out).
- PASS 8. A forged answer with a path with .., a leading /, a backslash, or a hidden part: the whole update is refused, nothing is written outside the copy, and the copy stays (way 8).
  - "../evil.md": refused, the copy stays
    "/tmp/evil.md": refused, the copy stays
    "a\\b.md": refused, the copy stays
    ".version": refused, the copy stays
    "product/.hidden.md": refused, the copy stays
    "product/../../evil.md": refused, the copy stays
    "sub/..": refused, the copy stays
    "": refused, the copy stays
    "x.md\n../evil.md": refused, the copy stays
    The control, the same answer with the good paths index.md and "a b/c.md": written. Then the real server brought the copy back.
- PASS 9. A read-only agent of the plugin (does read, no sends) and a send-only agent (does send, no reads) both have the switch and get the copy through the plugin hook at Stop, in their project folders (ways 9, 10).
  - The agent reader-box does read only. The Stop copy hook of the plugin took <n> ms and made <run>/mac/projects/reader/gcontext-handbook/ with 5 files. reader has no git: no exclude file. The agent sender-box does send only: its card has the switch, and the Stop copy hook made its copy too, with 5 files.
- PASS 10. The plugin path through /hooks/where: the SessionStart copy hook of hooks.json, with no cache yet, finds the agent and makes the copy; a project with no agent gets nothing (way 10).
  - The SessionStart copy hook of the plugin, with no cache: it asked /hooks/where, wrote the cache "gtasks fresh-box", and made the copy in <n> ms. A project with no agent: no copy, no output.
- PASS 11. A project in a git worktree gets its exclude lines in the exclude file of the main repo (git rev-parse --git-path info/exclude); a project with no git gets its copy and no exclude file (way 11).
  - The worktree <run>/mac/projects/tree: git rev-parse --git-path info/exclude gives <run>/mac/projects/main/.git/info/exclude, the file of the main repo; its lines were there already, so it did not change. git status of the worktree shows no copy path.
  - The project with no git: the copy, and no .git, no exclude file.
- PASS 12. The public listener answers 404 for POST /hooks/<name>/<agent>?copy (way 12).
  - POST /hooks/gtasks/mac-main?copy= on the public listener: 404 {"error":"Unknown address."}
- PASS 13. gcontext load <name> --off takes the exclude lines and the COPY hooks out, keeps the folder gcontext-handbook/, and says that it stays (way 13).
  - gcontext load gtasks --off:
    Disconnected gtasks from 127.0.0.1. The hooks and the MCP server gcontext of the project are off, and the prior status line is back. Start a new Claude Code conversation.
    The lines of the handbook copy are out of <run>/mac/projects/main/.git/info/exclude.
    The folder gcontext-handbook/ stays in <run>/mac/projects/main, with its last copy. Remove it by hand when you do not need it.
- PASS 14. No drift: hooks.json is the output of pluginHooks; the plugin and connect run the same COPY script in a group of its own, async, timeout 60, at SessionStart and Stop only; no command has a ${...} form; COPY has no single quote (way 14).
  - SessionStart: COPY, the last group, async, timeout 60, in the plugin and in connect
    Stop: COPY, the last group, async, timeout 60, in the plugin and in connect
- PASS 15. No pile up: after many updates the project folder has at most .gcontext-handbook.old next to the copy; the old folders go to <TMPDIR>/gcontext-handbook-trash/ (way 15).
  - After 4 more updates the project folder holds gcontext-handbook, .gcontext-handbook.old. <TMPDIR>/gcontext-handbook-trash/ holds 17 old folders of all the projects of this proof.
- PASS 16. The proof stays in its temporary folders and makes no model call (way 16).
  - GCONTEXT_DATA_DIR, HOME, and TMPDIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got 3 calls, all claude mcp add or remove. ~/.gcontext and ~/gcontext-handbooks did not change.

Run files: `<run>/commands.json` holds each hook run, command, request, and answer.
