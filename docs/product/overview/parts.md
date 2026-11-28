# The parts of gcontext

| Part | What it does | Where it is |
| --- | --- | --- |
| Handbook | Folders and Markdown files. The `index.md` of a folder says what the folder holds and where new information goes ([folder guides](../../handbook/guides/index.md)) | A folder that you choose |
| Rules | What a session adds, what it drops, and how to write ([handbook/rules/](../../handbook/rules/index.md)) | `~/.gcontext/<name>/rules.md` |
| Lines of gcontext | Three Drop lines and two sentences that each capture reads: no repeat of the handbook, no secret, no copy of data that lives in another system | `src/gateway/extraction/gcontext-rules.md` |
| Settings | The handbook folder, the reader, the capture mode, the model ([settings.json](../../handbook/settings/index.md)) | `~/.gcontext/<name>/settings.json` |
| Reader | Reads the session records of one agent where the agent saves them ([sessions](../../capture/sessions/index.md)) | `src/readers/` |
| Capture | Turns one session into a proposal. There is more than one way ([modes](../../capture/modes/index.md)) | `src/gateway/` |
| Fact index | One entry for each line of information of the handbook, with a local vector ([the fact index](../../handbook/fact-index/index.md)) | `~/.gcontext/<name>/fact-index/` |
| Model runner | Answers the model calls ([models](../../capture/models/index.md)) | `src/models/` |
| Client | A way to connect an agent: it registers, reads, and sends text ([clients](../../agents/clients/index.md)) | `clients/` |
| Viewer | The web app: the sessions, the proposals, the handbook, the rules, and the agents ([viewer](../../viewer/index.md)) | `gcontext viewer` |
| Server | The viewer and the addresses for agents on other machines ([run a server](../../server/setup/index.md)) | `gcontext serve` |
