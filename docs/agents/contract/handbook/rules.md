# Read and save the rules by HTTP

The agent of the person reads and saves the rules of a handbook that the person approved: the first rules of a handbook of Start a handbook, and any change later. The main server only, not the public listener.

`GET /rules/<name>` answers `{"text": "<rules.md>", "version": "<12 hex>"}`, or `{"text": null, "version": null}` while the handbook has no rules. The version is the start of the sha256 of the text.

`PUT /rules/<name>` replaces the whole text of `rules.md` with the body. The header `if-match` names the version that the agent read. The first save of a handbook with no rules sends `if-match: none`, or no header. `?agent=<id>` names who saved.

```sh
curl -sS "$SERVER/rules/myproject" | jq -r '.version, .text'
curl -sS -X PUT "$SERVER/rules/myproject?agent=notes-script" -H 'if-match: 9a1b894b75e3' -H 'content-type: text/markdown' --data-binary @rules.md
```

| Answer | When |
| --- | --- |
| 200 | `{"saved": "<name>", "keep": [ids], "drop": [ids], "version": "<new version>"}`: `rules.md` has the text. |
| 400 | The body is empty, or the text does not read as the Rules page saves it: no keep line, an ID of a line of gcontext (`in-handbook`, `secret`, `data-elsewhere`), the old form, or an ID twice. Or the agent ID is not a name. |
| 403 | The request has the `Origin` of another site. |
| 404 | No handbook `<name>` on the server. |
| 409 | The version is not the version of the current rules (also `none` when the handbook has rules): read them again, then save the whole text. Or a capture runs. |
| 428 | No `if-match`, and the handbook has rules. |

A save that replaces the rules with another text keeps a record: the text before and after. The Changes list of the Handbook tab shows it as "rules changed, by <agent>" ("an agent" with no `?agent`), with an Undo. The first save keeps no record. A save from the Rules page keeps none either.
