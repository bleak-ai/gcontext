# The environment variables

These variables act on every handbook of the machine.

| Variable | Meaning |
| --- | --- |
| `GCONTEXT_DATA_DIR` | The data folder. Default `~/.gcontext`. |
| `GCONTEXT_MODEL_PROVIDER` | The model runner: `claude` (default), `replay`, `anthropic`, or `openrouter`. `stub` is a test aid. See [capture/models/](../../capture/models/index.md). |
| `GCONTEXT_ANSWERS` | For `replay`: the folder of the recorded answers. |
| `GCONTEXT_RECORD` | Saves each answer of a live run in this folder, in the form that `replay` reads. |
| `GCONTEXT_MODEL_ID`, `GCONTEXT_MAX_TOKENS` | For the API runners: the model ID of every call, and the highest answer length. |
| `GCONTEXT_CLAUDE_HOME` | The home folder that holds the Claude Code login, when `HOME` is another folder. |
| `JEV_API_KEY`, else `TYPESAFE_API_KEY` | The key of the decision model Jev, for `shortlist`, `steps`, `filter`, and folder visuals. Only from the environment. gcontext never prints or saves it. |
| `GCONTEXT_JEV_PROVIDER` | `jev` (default), or `stub` (a test aid with the fixed answers of `GCONTEXT_JEV_STUB`). |
| `GCONTEXT_ROW_CACHE` | `off` reads every Claude Code record again at each session list. Default on: the cache in `<state folder>/cache/` holds only what comes from the record file. |
| `GCONTEXT_HOSTS` | For `gcontext serve`: the host names that the viewer accepts besides localhost, separated by commas. See [server/setup/](../../server/setup/index.md). |
| `GCONTEXT_OTLP_URL`, `GCONTEXT_PHOENIX_URL` | Send the spans of each capture to a trace tool, and the address that the viewer links to. See [capture/models/traces.md](../../capture/models/traces.md). |

Keep keys in an env file outside the repository. The variables of a server (its handbooks folder and its public address) are in [server/setup/](../../server/setup/index.md) and [server/public/](../../server/public/index.md).
