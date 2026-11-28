# Connector proof

Repeat: `npm run e2e:connector` (`tsx tests/e2e/connector.ts`). Exit 0 only when every check passes.

Phase A and phase B of the client "Chat app, connector": the public listener of `gcontext serve` with no login (checks 1 to 18), the declared fields `public` and `doorSend`, the tool `report` of the door, the client folder `clients/connector/`, and the login of the public listener (checks 19 to 31: OAuth for the chat app, with a stub OpenID Connect issuer that the proof runs on a local port). The real CLI runs `gcontext serve` six times on free ports of 127.0.0.1 with one temporary data folder. The calls are plain HTTP requests, with the JSON-RPC of an MCP client. A fake claude command records any call. No model call. No network call outside 127.0.0.1.

The ways phase A and phase B can fail are at the top of tests/e2e/connector.ts, written before the code. Each check names the ways that it covers.

## Latest run: 31 of 31 checks pass

- PASS 1. The public port answers the same 404 for the viewer, /agents, /text, /records, /packages, /workspace, /fs, the client prefixes, and the door with no agent (way 1).
  - Start B listens on 52478 and 52479: the tailnet port 52479 and the public port 52478.
  - The same answer, 404 application/json; charset=utf-8 {"error":"Unknown address."}, for: GET /, GET /index.html, GET /assets/index.js, POST /workspace/catalog, GET /fs/list?path=%2Fprivate%2Fvar%2Ffolders%2F72%2Fvmspb0xd0412b4p5f8q03m400000gn%2FT%2Fgcontext-connector-P0JPPu%2Fdata, POST /agents/notes, DELETE /agents/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /text/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /records/notes/macbook, PUT /packages/notes/s1, GET /chat/notes/chatgpt/start, POST /hooks/notes/macbook, GET /hooks/waiting, POST /mcp/notes, POST /mcp/project, POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8/more. No file written.
- PASS 2. No public listener with GCONTEXT_PUBLIC_NO_LOGIN=1 and no GCONTEXT_PUBLIC_PORT, or with GCONTEXT_PUBLIC_PORT and no GCONTEXT_PUBLIC_NO_LOGIN (way 2).
  - Start A (GCONTEXT_PUBLIC_NO_LOGIN=1, no port): the process tree listens on 52273 only (lsof), the tailnet port. No line about a public listener.
  - Start C (GCONTEXT_PUBLIC_PORT=52385, no GCONTEXT_PUBLIC_NO_LOGIN): the process tree listens on 52386 only, and 52385 refuses the connection. Its output says: "gcontext serve: GCONTEXT_PUBLIC_PORT is set, but the public listener stays closed: it has no login. Set GCONTEXT_OIDC_CLIENT_ID, GCONTEXT_OIDC_CLIENT_SECRET, GCONTEXT_ALLOWED_EMAILS, and GCONTEXT_PUBLIC_ADDRESS for the login, or GCONTEXT_PUBLIC_NO_LOGIN=1 to open it with the agent name as the secret."
- PASS 3. An unknown handbook, an unknown agent, an agent of Claude Code, curl, or chat-copy, a bad agent name, and a GET to them: the same 404 as any unknown address (way 3).
  - The same 404 for: POST /mcp/nope/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/nobody, POST /mcp/notes/macbook, POST /mcp/notes/notes-script, POST /mcp/notes/chatgpt, POST /mcp/notes/a%20b, POST /mcp/notes/..%2Fother, POST /mcp/..%2Fnotes/x, GET /mcp/nope/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, GET /mcp/notes/macbook, GET /mcp/notes/nobody.
  - On the tailnet listener, the door of an unknown agent still gives the register line: No agent nobody for the handbook notes. Register it first: curl -X POST <server>/agents/notes -H 'content-type: applicat...
- PASS 4. The door of a connector agent answers on the public port: it reads a file, and GET gets 405 (way 4).
  - POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 read customers/acme.md:
    customers/acme.md: lines 1-3 of 3
    
    # Acme
    
    Acme needs an export to CSV every Monday.
  - GET /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8: 405 {"jsonrpc":"2.0","error":{"code":-32000,"message":"POST only."},"id":null}. The read-only connector agent reads too.
- PASS 5. tools/list of the connector door: list, read, search, report, and the four write tools of direct changes; report takes text, is not read only, and its description has the purpose, the keep lines, and the drop lines (way 5).
  - The tools: list (readOnlyHint true), read (readOnlyHint true), search (readOnlyHint true), report (readOnlyHint false), write (readOnlyHint false), edit (readOnlyHint false), move (readOnlyHint false), remove (readOnlyHint false). The input of report: text (required), title, id, test (boolean).
  - The description of report:
    Send a report of this chat to the gcontext handbook notes. gcontext keeps the report as a new session in Sessions. A person reviews it there: nothing changes in the handbook before the person accepts a proposal. Call this tool at the end of the chat, or when the person asks for it. Ask the person before you send.
    
    Purpose: keep what the team learns about its customers.
    
    Keep these kinds of information:
    - decision: A decision, with its reason.
    - customer-fact: A fact about a customer need.
    
    Leave out these kinds of information, also when a keep line fits:
    - small-talk: Greetings and small talk.
    
    How to write the report, in text:
    - Write only what this chat found, decided, or corrected. Do not repeat what the handbook already says.
    - Write no key, password, or other secret value.
    - Write plain text in short sentences. Put each finding on its own line, as a list item.
    - Start with one line: the topic of the chat.
    - If the chat found nothing to keep, do not send a report.
    
    title: optional, one line, the title of the session. id: optional, letters, digits, ".", "_", and "-". Give the same id when you send the same report again: the same text makes no second session. test: optional, true only checks the send and writes nothing.
- PASS 6. A connector agent that only reads has no report (way 6).
  - The connector agent with "does": "read": edit, list, move, read, remove, search, write. A direct report call: a tool error (MCP error -32602: Tool report not found), nothing written.
- PASS 7. The Claude Code door, the door by project, the curl door, and the chat-copy door have no report (way 7).
  - On the tailnet listener: the Claude Code door, the door by project (/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-connector-P0JPPu/projects/notes), the curl door, the chat-copy door, and /mcp/notes have list, read, search. A report call through the Claude Code door is a tool error, nothing written. The connector door has report on both listeners.
- PASS 8. A handbook with evidence has no report (way 8).
  - strict has evidence in settings.json: its connector door has edit, list, move, read, remove, search, write, and its block has evidence: true, so the page says the chat gets no report tool.
- PASS 9. report makes one session in Sessions of its handbook, under its agent, with its text and title (way 9).
  - notes/text/2026-11-28T13-42-10-264Z-b5882c687515.json: handbook notes, agent k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, title "Acme export", one part of origin text, ended. gcontext inbox notes lists it.
  - A report through the door of other lands in other/text only: 2026-11-28T13-42-10-463Z-dfff38fd3e83.json.
- PASS 10. report with test true writes nothing and counts a send (way 10).
  - report with test true: "Test passed: the report can be sent to the handbook notes. Nothing was written." No file of notes changed. The send count went from 1 to 2.
- PASS 11. The same id: the same text answers unchanged; another text is refused; one session (way 11).
  - id acme-time: the first call "Sent. The report is the session acme-time in Sessions of the...", the same call again "This report was sent already, as the session acme-time. Nothing changed.", another text "The session acme-time has another text or title already. A session is written one time. Send the new text with a new id.". One file, with the first text.
- PASS 12. A text over 200,000 characters, an empty text, and a title of two lines: refused, nothing written (way 12).
  - 200,001 characters: "The text is longer than 200,000 characters, the size of one extraction call. Split it into more sends."
  - Only spaces: "The text is empty. Send the text of the session as the body." A title of two lines: "The title must be one line of text." The id ../x: "The id must use letters, digits, ".", "_", and "-", start with a letter or a dig..." Nothing written.
- PASS 13. A report counts as a send, not a read; list, read, and search count as reads (way 13).
  - The read count of k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8: 1 before, 3 after list and search, 3 after report. The send count: 0, then 1.
  - The answer of report: Sent. The report is the session 2026-11-28T13-42-10-264Z-b5882c687515 in Sessions of the handbook notes. A person reviews it there: nothing changes in the handbook before the person accepts a proposal.
- PASS 14. The tailnet listener answers as before with no token: the page, the register, the door with and with no agent, the text send (way 14).
  - Tailnet port 52479, no Authorization header: GET / 200; /mcp/notes read index.md works; POST /agents/notes 200; POST /text/notes/late-script 201 {"session":"2026-11-28T13-42-10-488Z-a3462c172b0f","state":"new"}.
- PASS 15. The Connection view fills <public>, <name>, and <agent> in the steps of the connector block, and with no public address the page says so (way 15).
  - GCONTEXT_PUBLIC_ADDRESS https://casa.example.org/ gives view.public https://casa.example.org. The steps of the block of k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, as the page draws them:
    1 Copy the connector address https://casa.example.org/mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 Copy With the login on, the address alone opens nothing: each connector signs in. With no login (GCONTEXT_PUBLIC_NO_LOGIN=1), the address is the secret: anyone with it can read the handbook and send a report. Do not share it.
    2 Add the connector in claude.ai on the web Settings, Connectors, Add custom connector. Paste the address, click Add, then Connect. A Google sign-in opens, one time for each connector. Only the allowed emails of the server pass. The Claude app on the phone gets the connector too.
    3 Turn on the connector in a chat The chat reads the handbook with list, read, and search. At the end, ask it to send a report. Claude asks before it sends. The report shows in Sessions.
  - With no GCONTEXT_PUBLIC_ADDRESS (start A), step 1 says: 1 Copy the connector address This server has no public address. Set GCONTEXT_PUBLIC_ADDRESS, GCONTEXT_PUBLIC_PORT, and the login values for gcontext serve, then restart it. See manual/advanced/server.md, The public listener. With the login on, the address alone opens nothing: each connector signs in. With no login (GCONTEXT_PUBLIC_NO_LOGIN=1), the address is the secret: anyone with it can read the handbook and send a report. Do not share it.
- PASS 16. The connector is in the catalogue, and the page adds its agent by name (way 16).
  - clients/connector/client.json loads: public true, doorSend true, no prefix, no server.ts. agent-add with the name a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6 writes a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6.json (client connector, does both), and its door answers on the public port. agent-add of curl is still refused: "The client curl connects with its command. Run the command where the agent runs."
- PASS 17. The module of the public listener does not reach routes.ts, client-routes.ts, or clients/index.ts (way 17).
  - public.ts reaches 37 modules of the repo, among them mcp.ts and text.ts. None of routes.ts, client-routes.ts, viewer-routes.ts, clients/, or viewer/.
- PASS 18. The proof stays in its temporary folder and makes no model call (way 18).
  - GCONTEXT_DATA_DIR=/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-connector-P0JPPu/data, HOME=/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-connector-P0JPPu/home, GCONTEXT_MODEL_PROVIDER=stub with no answers. The fake claude command got no call. ~/.gcontext did not change.
- PASS 19. The login mode: it opens with its four values and ignores GCONTEXT_PUBLIC_NO_LOGIN, stays closed with one value missing, and its addresses get 404 with no login (way 19).
  - Start E (no GCONTEXT_OIDC_CLIENT_SECRET): gcontext serve: GCONTEXT_PUBLIC_PORT is set, but the public listener stays closed: the login lacks GCONTEXT_OIDC_CLIENT_SECRET. The public port refuses the connection.
  - Start D (the four values and GCONTEXT_PUBLIC_NO_LOGIN=1): gcontext serve: the public listener: http://127.0.0.1:52583/ answers only POST /mcp/<name>/<agent> for an agent of a client with public, and the addresses of the login. With login: the door needs a token. Sign-in by http://127.0.0.1:52539, for 2 allowed emails. Public address https://casa.example.org. GCONTEXT_PUBLIC_NO_LOGIN is ignored: the login is on.
  - On start B (no login), GET /.well-known/oauth-authorization-server, the metadata of a door, /oauth/authorize, /oauth/callback, POST /oauth/register, and POST /oauth/token all get the 404 of an unknown address.
- PASS 20. The door with no token, a wrong token, an old token, and a token in the query: 401 with the resource_metadata line of its address (way 20, plan case 3).
  - The same 401, {"error":"invalid_token","error_description":"Sign in to use this door."}, with WWW-Authenticate: Bearer resource_metadata="https://casa.example.org/.well-known/oauth-protected-resource/mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8", for: POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8; POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with a wrong token; POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with Basic; POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8?access_token=39o9iw9-QD85jWu68QS_mROgoF4YR2_0Dj2c5UVJ1No (a valid token in the query); GET /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8; POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with an old token.
  - The old token is a real token whose time in oauth-tokens.json is set 1 second in the past. It gets the 401; a refresh then gives a token that opens the door, as claude.ai does on a 401. GET with a valid token gets 405, as on the tailnet.
- PASS 21. An unknown handbook, an unknown agent, an agent of another client, and a bad name: the same 401 as no token, also with a valid token (way 21, plan case 4).
  - The same status, body, and type as no token, and the resource_metadata line of the asked path, for: POST /mcp/nope/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/nope/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/nobody, POST /mcp/notes/nobody with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/macbook, POST /mcp/notes/macbook with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/notes-script, POST /mcp/notes/notes-script with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/chatgpt, POST /mcp/notes/chatgpt with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/notes/a%20b, POST /mcp/notes/a%20b with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, POST /mcp/..%2Fnotes/x, POST /mcp/..%2Fnotes/x with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8, GET /mcp/nope/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8.
  - For example /mcp/notes/macbook says: WWW-Authenticate: Bearer resource_metadata="https://casa.example.org/.well-known/oauth-protected-resource/mcp/notes/macbook"
- PASS 22. The metadata of a door has its exact address as resource; the metadata of the server has the endpoints, S256, the grant types, and the client auth none (way 22, plan case 5).
  - The 401 of the door says: WWW-Authenticate: Bearer resource_metadata="https://casa.example.org/.well-known/oauth-protected-resource/mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8"
  - GET /.well-known/oauth-protected-resource/mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8: {"resource":"https://casa.example.org/mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8","authorization_servers":["https://casa.example.org"],"bearer_methods_supported":["header"],"resource_name":"gcontext"}
  - An unknown door gets the same form of metadata, with its own path as resource: https://casa.example.org/mcp/nope/nobody
  - GET /.well-known/oauth-authorization-server: {"issuer":"https://casa.example.org","authorization_endpoint":"https://casa.example.org/oauth/authorize","token_endpoint":"https://casa.example.org/oauth/token","registration_endpoint":"https://casa.example.org/oauth/register","response_types_supported":["code"],"grant_types_supported":["authorization_code","refresh_token"],"code_challenge_methods_supported":["S256"],"token_endpoint_auth_methods_supported":["none"]}
- PASS 23. A redirect outside the allow list, an unsigned client, no PKCE S256, no state, and a foreign resource are refused (way 23, plan case 6).
  - POST /oauth/register with https://evil.example/callback, with https://claude.ai/api/mcp/auth_callback and https://evil.example/callback, and with no redirect: 400 invalid_redirect_uri.
  - GET /oauth/authorize with a redirect outside the list, a client ID with a forged signature, a client ID with another redirect list and the signature of another client ID: 400, a plain page, no redirect.
  - With no code_challenge (invalid_request), code_challenge_method plain (invalid_request), no state (invalid_request), a resource of another server (invalid_target), no resource (invalid_target), a resource that is not a door (invalid_target): the browser goes back to https://claude.ai/api/mcp/auth_callback with the error and no code, and never to the issuer.
- PASS 24. An email that is not allowed or not verified, a bad id_token, an unknown state, and a state used two times get no code (way 24, plan case 7).
  - stranger@example.com: 403, the page says "The account stranger@example.com is not allowed on this gcontext server."
  - owner@example.com with email_verified false: 403, "The account owner@example.com (not verified) is not allowed on this gcontext server."
  - An id_token with a wrong signature: "The sign-in provider gave no valid answer. The signature of the id_token is wrong."; aud: "The sign-in provider gave no valid answer. The id_token is for another client."; nonce: "The sign-in provider gave no valid answer. The id_token has another nonce.". All 400, no code.
  - A callback with an unknown state: 400. The same callback a second time: 400. Only the one good sign-in made a code.
- PASS 25. A wrong PKCE verifier, a code used two times, an old code, another redirect, and another client get no token (way 25, plan case 8).
  - a wrong verifier: 400 invalid_grant; the same code after the wrong verifier: 400 invalid_grant; a code used two times: 400 invalid_grant; a code older than 60 seconds: 400 invalid_grant; another redirect_uri: 400 invalid_grant; another client: 400 invalid_grant; another resource: 400 invalid_grant; a client that gcontext did not sign: 401 invalid_client. The first use of a good code: 200.
  - The old code is a real code whose time in oauth-codes.json is set 1 second in the past: the store keeps it by its SHA-256 hash.
- PASS 26. A token of handbook A does not open handbook B or another agent of A (way 26, plan case 9).
  - The same 401 for: POST /mcp/other/o1i2u3y4t5r6e7w8q9a0s1d2f3g4h5j6 with a token of notes; POST /mcp/notes/reader-only with a token of notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8; POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with a token of other. The token of other opens other.
  - A refresh of the token of notes with the resource of other, or by the client of other: 400 invalid_grant.
- PASS 27. The flow of a chat app end to end: 401, metadata, register, authorize, sign-in, callback, token, door calls, refresh, refresh again (way 27).
  - POST /mcp/notes/k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8 with no token: 401. The register of both Claude redirects: 201, a signed client ID of 212 characters.
  - The authorize sends the browser to the stub issuer with scope "openid email", a nonce, and the redirect https://casa.example.org/oauth/callback. The stub signs in Second@EXAMPLE.org (allowed as Second@Example.org). The callback sends the browser to https://claude.ai/api/mcp/auth_callback with a code and the state claude-state-1.
  - The token: 200, Bearer, expires_in 3600, a refresh token. With it: tools/list has edit, list, move, read, remove, report, search, write; read customers/acme.md works; report makes one session in Sessions.
  - The first refresh gives a new access token and a new refresh token. The second refresh, with the new refresh token and the resource, works too, and its access token opens the door.
- PASS 28. A refresh token turns at each use: a crossed refresh in 10 seconds works, after them the used token answers invalid_grant (way 28, plan case 14).
  - A refresh, then the same refresh token again at once (two refreshes that cross): both 200, each with new tokens.
  - The used refresh token 10.5 seconds later: 400 invalid_grant. An unknown refresh token: 400 invalid_grant. The new refresh token still works.
- PASS 29. Remove agent ends the tokens of its door (way 29, plan case 15).
  - DELETE /agents/notes/d4o5o6m7e8d9a0b1c2d3e4f5g6h7i8j9 on the tailnet port: 200. Then its access token gets the 401, its refresh token gets 400 invalid_grant, and oauth-tokens.json has no grant of it. After a new register of the same name, the old token still gets the 401.
- PASS 30. The tokens work after a restart of the server (way 30, plan case 16).
  - After a restart of gcontext serve on the same data folder: the access token of before opens the door (edit, list, move, read, remove, report, search, write), its refresh token gives new tokens, and the client ID of before still passes the authorize.
- PASS 31. No token, code, client secret, Authorization header, or callback query in the output of the server or as it is in the store files (way 31, plan case 17).
  - 66 secrets of this run (each access token, refresh token, code of gcontext, code of the stub, and the client secret): none in the output of the three login starts, and no line with Bearer, Authorization, code=, state=, or a callback query.
  - The output of the login starts:
    gcontext serve: the public listener: http://127.0.0.1:52583/ answers only POST /mcp/<name>/<agent> for an agent of a client with public, and the addresses of the login. With login: the door needs a token. Sign-in by http://127.0.0.1:52539, for 2 allowed emails. Public address https://casa.example.org. GCONTEXT_PUBLIC_NO_LOGIN is ignored: the login is on.
    gcontext serve: the public listener: http://127.0.0.1:52583/ answers only POST /mcp/<name>/<agent> for an agent of a client with public, and the addresses of the login. With login: the door needs a token. Sign-in by http://127.0.0.1:52539, for 2 allowed emails. Public address https://casa.example.org. GCONTEXT_PUBLIC_NO_LOGIN is ignored: the login is on.
    gcontext serve: GCONTEXT_PUBLIC_PORT is set, but the public listener stays closed: the login lacks GCONTEXT_OIDC_CLIENT_SECRET.
  - .server/oauth-codes.json and oauth-tokens.json hold only SHA-256 hashes: no token and no code of the run as it is. oauth-tokens.json has the mode 600.

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-connector-P0JPPu. commands.json holds each command, request, and answer.
