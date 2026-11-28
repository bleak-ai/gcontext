# Remove a handbook by HTTP

`DELETE /handbooks/<name>` with the body `{"confirm": "<name>"}`. The name in the body must be the name of the handbook. The server ends the logins of the public door of each agent of the handbook, deletes the handbook folder when gcontext made it, and deletes the state folder `<data folder>/<name>/` last. There is no way back. All checks run before the first delete. The Remove handbook block of the Agents tab uses it. `gcontext serve` and `gcontext viewer` answer it. [server/handbooks/remove.md](../../../server/handbooks/remove.md) says what goes and what stays.

```sh
curl -X DELETE "$SERVER/handbooks/myproject" -H 'content-type: application/json' -d '{"confirm":"myproject"}'
```

| Answer | When |
| --- | --- |
| 200 | `{"removed": "<name>", "handbook": "deleted" \| "left", "handbookPath": "<path>", "agents": [{"id", "label", "project"}]}`. `handbook` says whether the handbook folder went or stayed in its place. `agents` lists the agents that were connected, with the project folder of an agent that sends Claude Code records. |
| 400 | The body is not JSON. |
| 403 | The request comes with the `Origin` of another site: a page of another site may not remove a handbook. |
| 404 | No handbook `<name>` on the server. |
| 409 | `confirm` is not the name of the handbook, or a capture runs (the `lock` file of the state folder). |
| 500 | A delete failed. While the state folder is there, the handbook stays on the server, so you can remove it again. |
