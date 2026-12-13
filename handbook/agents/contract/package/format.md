# The format of a session package

A session package is one JSON file for one session. Any agent, script, or workflow can write it into the inbox folder of a handbook with the reader `package`. The reader lists the packages and captures them like any other session. The form: `src/readers/package/contract.ts`.

```json
{
  "schema": 1,
  "handbook": "my-handbook",
  "session": "run-2026-10-31-001",
  "agent": { "name": "my-agent" },
  "sentAt": "2026-10-31T10:30:00Z",
  "title": "Import of the October invoices",
  "ended": true,
  "parts": [
    { "origin": "user", "text": "Import the October invoices.", "at": "2026-10-31T10:00:00Z" },
    { "origin": "agent", "text": "The supplier changed its CSV columns; I mapped the new ones.", "at": "2026-10-31T10:20:00Z" }
  ]
}
```

- Required: `schema` (`1`), `handbook` (the handbook name), `session` (a stable ID, equal to the file name without `.json`), `agent.name`, `sentAt`, and `parts`. Each part has non-empty `text` and an `origin`. It can have a free `kind` word and an `at` time.
- Optional: `title`, `startedAt`, `endedAt`, `ended`, `quietMinutes` (default 30).
- A session is finished when `ended` is `true`, or when its newest part is quiet for `quietMinutes`. While it is open, a new send replaces the file.
- After a capture, the package must not change. Send later work as a new session with a new ID.
- Write the file under a temporary name, then rename it to `<session>.json`, so that gcontext never reads half a file. `src/readers/package/write.ts` does this for Node code.

The inbox is `reader.location` of `settings.json`, else `~/.gcontext/<name>/inbox/`.
