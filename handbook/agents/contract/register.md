# Register or remove an agent

## Register

`POST /agents/<name>`, with a JSON body. The server keeps the agent in `~/.gcontext/<name>/agents/<agent>.json`.

```text
curl -X POST "$SERVER/agents/myproject" -H 'content-type: application/json' \
  -d '{"id":"notes-script","label":"My notes","client":"curl","does":"both"}'
```

| Field | Value |
| --- | --- |
| `id` | The name of the agent in the addresses. Letters, digits, `.`, `_`, and `-`. It starts with a letter or a digit. |
| `label` | Optional. The name that a person sees, up to 80 characters. The default is `id`. |
| `client` | The name of the client, with the same characters as `id`. For example `curl` or `my-notes-script`. `claude-code` is the client of `gcontext connect`. A name that is not in the catalogue is fine: the Agents tab shows its calls by what it does. |
| `does` | `read`, `send`, `both`, or `none`. After the register, the person changes it with the switches Read and Write on the card of the agent ([agents-tab/](../agents-tab/index.md)). `none`: both are off, and the agent stays registered. |
| `project` | Only for a client of the session type `claude-code-record` (`sessionType` of its client file), such as `claude-code`: the project folder on the machine of the agent, as an absolute path. The server uses it as a name only. |

The answer is 200 with the agent file. A handbook takes many agents. A second register with the same `id` replaces the agent file of that agent, with the `does` of its body. A register with no `client` (`gcontext connect`) keeps the `does` of the file.

| Answer | When |
| --- | --- |
| 200 | The server keeps the agent file. |
| 400 | The body is not JSON, or a field does not fit. `error` says which field. |
| 403 | The request has the `Origin` of another site. A page of another site must not register through the browser of a person. A request with no `Origin` (curl, a script) passes. |
| 404 | No handbook `<name>` on the server. |
| 409 | `project` is the project folder of an agent of another handbook. One folder goes to one handbook: remove that agent first. |

A body with no `client` is the body of `gcontext connect`: `{"id", "label", "project"}`. The server writes the agent file of the client with `registerDefault` in its client file (`claude-code`) that reads and sends.

## Remove an agent

`DELETE /agents/<name>/<agent>`. The server deletes the agent file and the log of the agent (`seen/<agent>.json`), nothing else: the sessions that the agent sent stay in Sessions. After it, the server refuses the calls of the agent as for an agent that did not register. The Remove button of the Agents tab uses it.

```text
curl -X DELETE "$SERVER/agents/myproject/notes-script"
```

| Answer | When |
| --- | --- |
| 200 | `{"removed": "<agent>"}`: the agent file and its log are gone. |
| 403 | The request comes with the `Origin` of another site: a page of another site may not remove an agent. |
| 404 | No handbook `<name>`, an agent ID that does not fit the name rules, or no agent `<agent>`. |
