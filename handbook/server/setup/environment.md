# The environment values of a server

`gcontext serve` reads these values at its start. Put them in the service or its env file: [install/service.md](install/service.md).

| Value | What it does |
| --- | --- |
| `GCONTEXT_HOSTS` | The host names that the viewer accepts. |
| `GCONTEXT_CONNECT_ADDRESS` | The address of the server for the agents, when it differs from the address of the browser (for example a tunnel). The Agents tab puts it into the commands. |
| `GCONTEXT_DATA_DIR` | The data folder. The default is `~/.gcontext`. |
| `GCONTEXT_HANDBOOKS_DIR` | Where Start a handbook makes handbook folders. The default is `~/gcontext-handbooks`. |
| `GCONTEXT_PUBLIC_*`, `GCONTEXT_OIDC_*`, `GCONTEXT_ALLOWED_EMAILS`, `GCONTEXT_OAUTH_REDIRECTS` | [public/](../public/index.md). |
| `GCONTEXT_OTLP_URL` | Where gcontext sends the spans of each capture (OTLP over HTTP), and the decision and marks of a proposal as annotations. Not set: nothing is sent. A failed send never fails a capture. |
| `GCONTEXT_PHOENIX_URL` | The browser address of Phoenix: the viewer shows the link "Open trace" on a capture. Not set: no link. |

The values of a capture (model runner, Jev) are in [handbook/settings/](../../handbook/settings/index.md).
