# Send a session package to a server

`PUT /packages/<name>/<session>`, with the package as JSON, for a handbook with the reader `package`. The server writes it into the inbox.

```text
curl -X PUT -H 'content-type: application/json' --data @run-2026-10-31-001.json \
  https://example-host.TAILNET.ts.net/packages/my-handbook/run-2026-10-31-001
```

The rule: the server writes a package of a session one time. A changed package is a conflict, and the sender decides.

| Answer | When |
| --- | --- |
| 201, `"state": "new"` | No file for the session in the inbox. The server writes it. |
| 200, `"state": "unchanged"` | The file has the same content, except `sentAt`. Nothing changes. |
| 409, `"state": "would change"` | The file has other content, or it is not a valid package. Nothing changes. `error` says why. |
| 400 | The body is not a valid package, its `handbook` is not `<name>`, or its `session` is not `<session>` of the address. |
| 404 | No handbook `<name>`, or its reader is not `package`. |

The server writes one package of a session at a time, so two sends of the same new package give one 201 and one 200. A package can be up to 50 MB. No model call.

The rules of a source, such as how its record is cut into sessions, stay in the tool that sends. The server has none: "What we have on the [server] should be the same for everyone" (the maintainer).

Code: `src/gateway/server/packages.ts`, `src/readers/package/`. Proof: `npm run e2e:server`.
