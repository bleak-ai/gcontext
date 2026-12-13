# A handbook on a server

You can keep a handbook on a server and work with Claude Code on another machine. The server holds everything of gcontext: the handbook, the rules and settings, the session records, the captures and proposals, the fact index, the model calls, and the viewer. The machine of the agent keeps Claude Code and the settings of the project. No gcontext code runs there after the setup.

Two parts do this. Neither makes a model call.

- `gcontext serve`, on the server: the viewer, the addresses that the hooks and the MCP door call, the register and the text send of any agent, and the package address, on one port of `127.0.0.1`.
- On the machine of the agent, in each project folder: the Claude Code plugin `gcontext`, with one line in a terminal (`--scope local`). Then one click for each project: Connect on the Agents tab. No gcontext is installed there, and no file is edited. The second way is `gcontext connect <server> <name>` in the project folder, on a machine with gcontext installed.

Any other agent needs no gcontext on its machine: it registers, reads, and sends text with plain HTTP calls, for example with `curl`. [conventions.md](conventions.md) is the contract for any client.

The examples use a server `example-host` on a tailnet, a handbook `myproject`, and the address `https://example-host.TAILNET.ts.net`. Replace them with yours.

## What runs where

| Part | Where |
| --- | --- |
| The handbook folder, `rules.md`, `settings.json`, captures, proposals, fact index | the server |
| The session records | the server, in `<state folder>/records/projects/<project key>/` |
| The model calls of a capture | the server, with the `claude` login of the server |
| The viewer | the server, at the tailnet address, from any device on the tailnet |
| Claude Code and the project | the machine of the agent |
| The hooks and the MCP server `gcontext` of the project | the machine of the agent. The hooks need `sh`, `curl`, and `jq`. macOS 15 has them in `/usr/bin`. |

## On the server

The server needs Node, uv, and Claude Code with a login, because the captures run there. Install gcontext on the server from a clone: [Update the server](#update-the-server) uses `git pull`.

```text
git clone <this repository> gcontext
cd gcontext
npm install
npm link
gcontext doctor
```

Set up the state folder of the handbook, `~/.gcontext/<name>/`, with `rules.md` and `settings.json`. `handbook` in `settings.json` is the path of the handbook folder on the server. The `reader` of `settings.json` stays, but a connected Claude Code agent replaces it (see [The agent files](#the-agent-files)). Or make the handbook in the viewer, with [Start a handbook](#start-a-handbook).

Start the server one time by hand to check it:

```text
GCONTEXT_HOSTS=example-host.TAILNET.ts.net gcontext serve
```

`--port <n>` sets the port. The default is 4320. The server listens on `127.0.0.1` only. `GCONTEXT_HOSTS` names the host names that the viewer accepts, separated by commas. Vite refuses any other host name, so without it the viewer refuses the tailnet address. `gcontext viewer` has none of the addresses of the agents.

### A systemd user service

A user service starts gcontext again after a restart of the server. Write `~/.config/systemd/user/gcontext.service`:

```ini
[Unit]
Description=gcontext serve
After=network-online.target

[Service]
Environment=GCONTEXT_HOSTS=example-host.TAILNET.ts.net
Environment=PATH=/home/me/.local/bin:/home/me/.nvm/versions/node/v24.11.0/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/home/me/.nvm/versions/node/v24.11.0/bin/node /home/me/gcontext/bin/gcontext.js serve --port 4320
Restart=on-failure

[Install]
WantedBy=default.target
```

- Use absolute paths. A user service does not read your shell profile, so `nvm` and `PATH` of the shell are not there.
- `PATH` must hold the folders of `claude` and `uv`: a capture calls them.
- `GCONTEXT_DATA_DIR` sets another data folder, as for any gcontext command.

Then:

```text
loginctl enable-linger $USER
systemctl --user daemon-reload
systemctl --user enable --now gcontext
journalctl --user -u gcontext -f
```

`enable-linger` lets the service run when you are not logged in. `journalctl` shows the output of the server.

### Update the server

A new version of gcontext reaches the server in three commands, in the folder of gcontext on the server:

```text
git pull
npm install
systemctl --user restart gcontext
```

`gcontext serve` builds the viewer at its start (`vite build`, into `viewer/dist/`), and then sends the built files (in a checkout; the package holds the built viewer and builds nothing). So the restart after `git pull` also picks up the changes of the viewer. `gcontext viewer` on your own machine stays the Vite dev server, in a checkout.

The data folder and the handbooks do not change. Check the result with `systemctl --user status gcontext` and `journalctl --user -u gcontext -n 20`.

`claude` and `uv` must be on the `PATH` of the service. If `claude` is installed under another Node version, link it into a folder of that `PATH`, for example `ln -s <path of claude> ~/.local/bin/claude`. Else the first capture fails.

### The tailnet address

```text
tailscale serve --bg 4320
tailscale serve status
```

`tailscale serve` gives the server an https address on the tailnet, and sends each request to `http://127.0.0.1:4320`. Only the devices of the tailnet reach it. Never use `tailscale funnel`: it opens the server to the internet, and the server has no sign-in.

Open `https://example-host.TAILNET.ts.net/` in a browser of the tailnet. It is the viewer of today. You capture, review, and accept there.

## On the machine of the agent

### The plugin

The plugin `gcontext` is in the gcontext repo on GitHub: [clients/claude-code/plugin/](../../clients/claude-code/plugin/), with the marketplace file `.claude-plugin/marketplace.json` at the root of the repo. The Agents tab shows these steps under **+ Add an agent**, Claude Code, with the server address filled.

1. In a terminal, in the project folder:

   ```text
   claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=https://example-host.TAILNET.ts.net
   ```

   The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings. The plugin on goes to `.claude/settings.local.json` of the folder, with no question. Do it again in each project folder. Do not install it for the user: a plugin of the user scope makes every folder where Claude Code opens call the server and show on the Agents tab. A folder without the plugin never talks to the server. The option `server` is the address of `gcontext serve`. Claude Code keeps it in the user settings, so every project of the machine uses the same server. To change it later: `claude plugin configure gcontext`.
2. Open Claude Code in the project. The plugin tells the server the project folder and the machine. The server does not know the project yet, so Claude Code shows one line: `gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: <server>`.
3. On the Agents tab of the handbook, Add agent, Claude Code: step 2 says "Waiting for Claude Code in your project" until a project asks the server. Then it lists the project: the folder, the machine, and when Claude Code opened it. A folder that asked the server before the page opened shows under one folded line, "1 other folder has the plugin", with a quiet Connect: the list is for the whole server, so it can be another project. No step shows as done before a Connect. Check the agent name (the machine and the folder name, for example `macbook-myproject`), and click **Connect to myproject**. **Ignore** takes the project off the list, and the plugin stays quiet there.
4. The agent shows, and its Test opens. Open a new Claude Code conversation in the folder.

No plugin? Use `gcontext connect <server> <name>` in the project folder, on a machine with gcontext installed. The Agents tab shows this line under the steps. `connect` first checks that the `claude` command is on PATH, and stops before it registers the agent when it is not.

How it works. The plugin knows only the server. Each hook first asks the server where the project goes: `POST /hooks/where` with the project folder (`pwd -P` of the folder of Claude Code, as `connect` takes it) and the machine (`hostname -s`). The server finds the agent whose project is that folder or contains it; the longest project wins, so a folder inside another connected folder goes to its own agent. Then the hook calls the addresses of `connect`: `/hooks/myproject/<agent>` and `/records/myproject/<agent>`, with the same `sh` scripts. The MCP server `gcontext` of the plugin is at `<server>/mcp/project`, with the header `x-gcontext-project: ${PWD}` (the folder where Claude Code starts); the server finds the agent the same way. Its read tool is `mcp__plugin_gcontext_gcontext__read`. The hooks need `sh`, `curl`, and `jq`.

- Connect is the register `POST /agents/myproject` from the page, with the agent ID, the client `claude-code`, `"does": "both"`, and the project folder. A folder that an agent of another handbook has already gets 409: one folder goes to one handbook. A start registers nothing.
- The waiting list is for the whole server: `<data folder>/.server/claude-code-waiting.json`, up to 50 projects, the oldest out first. A project older than 30 days drops. Connect and Ignore take a project off it.
- Only the start hook asks the server where the project goes (2 seconds at most). It keeps the answer for the session in the temporary folder, `gcontext-plugin-<session_id>`: the handbook and the agent, or `none`. The other hooks read only that file, so a server that hangs never slows a prompt; `none` means no call. With no file, a hook asks once with 1 second. A Connect counts from the next start of Claude Code.
- In a project that is not connected, the MCP server of the plugin lists no tool, so Claude sees no gcontext tool there.
- Only the start hook prints a line, and only for: no server option, a project that is not connected, and a server that does not answer within 2 seconds. An ignored project prints nothing. The other hooks print nothing.
- A project with the hooks of `connect` (in `.claude/settings.local.json`) gets nothing from the plugin hooks: no line, no call. `connect` refuses a project where the plugin is on in the project settings.
- A plugin cannot set a status line, so the plugin has none. The Agents tab and Test show that it works.

Off: `/plugin disable gcontext@gcontext`. Remove on the Agents tab removes the agent of one project; its sessions stay.

### gcontext connect

The second way, on a machine with gcontext installed. In the project folder:

```text
gcontext load myproject --off
gcontext connect https://example-host.TAILNET.ts.net myproject
```

Run `--off` first only if the local hooks of the same handbook are on in this project. `connect` refuses while they are on.

`connect` prints:

```text
Connected myproject to example-host.TAILNET.ts.net. No model call.

  agent   macbook (claude-code)
  load    index-at-start
  add     whole-session
  hooks   curl calls in .claude/settings.local.json
  door    MCP server gcontext, local to this project

The prior status line is saved, and its lines show above the handbook reads.
Off: gcontext load myproject --off
Next: open Claude Code in this folder.
```

What it does:

1. It asks the server to make the agent file of this machine. The server must have the handbook.
2. It runs `claude mcp add --scope local --transport http gcontext https://example-host.TAILNET.ts.net/mcp/myproject/macbook`: the door with the agent in its address, so the server knows who reads. The MCP server `gcontext` is local to this project. A project of an earlier `connect` has the address `/mcp/myproject`: it still works, and the next `connect` replaces it.
3. It writes the hooks into `.claude/settings.local.json` of the project, with the same merge as `gcontext load --on`. Your other hooks and settings stay. The prior status line is saved for `--off`.

| Setting | What it does |
| --- | --- |
| `SessionStart` | A `curl` call. The server answers the start text: the rules of use and the root guide. If the server does not answer within 4 seconds, you get one line, `gcontext: the handbook myproject is not loaded from ...`, and the session starts. |
| `UserPromptSubmit`, `PreCompact` | A `curl` call that marks the turn and the compaction for the read status. |
| `PostToolUse`, matcher `mcp__gcontext__read` | A `curl` call. A read through the `gcontext` read tool shows in the read status. |
| `Stop`, `SessionEnd`, and `PreCompact` (a second hook), async | After each answer, at the end of the session, and before a compaction, `curl` sends the raw record of the session. It waits 2 seconds first, because Claude Code writes the last answer after the hook starts. `jq` reads the record path from the hook input. Claude Code does not wait for it. The send adds the ready mark of automatic capture: `ended`, `compacted`, or `count` after 100 new messages ([clients/claude-code/README.md](../../clients/claude-code/README.md#the-ready-marks)). |
| `SessionStart` and `Stop` (a last hook), async | The handbook copy: it asks the server for the files of the handbook, and keeps them in `gcontext-handbook/` of the project when the switch Copy in the project folder of the agent is on. See [The handbook copy](#the-handbook-copy). |
| `statusLine` | Runs the prior status command first, then asks the server for the handbook reads, for 1.5 seconds at most. Else it shows the last known text. It never shows an error. |

Options: `--agent <id>` sets the agent ID (the default is the first part of the host name), `--label <text>` the name that you see, and `--project <dir>` the project folder (the default is the current folder). A second `connect` with nothing to change writes nothing.

There is no guard: no handbook file is on this machine, and the door changes files only for an agent with Change files on.

`gcontext load myproject --off` gives everything back: it removes the hooks and the status line of `connect`, puts the prior status line back if `connect` still owns it, and runs `claude mcp remove --scope local gcontext`. It also takes the lines of the handbook copy out of the exclude file of the repo. The folder `gcontext-handbook/` stays, and the command says so. The agent file on the server stays.

### The handbook copy

A read-only copy of the handbook in the project folder, so that you can look at it in your editor. Turn it on with the switch **Copy in the project folder** on the card of the agent, on the Agents tab. It is off by default. It works with the plugin and with `connect`, also for an agent that only reads or only sends. No new connect is needed: the hook asks the server each time.

- The copy is `gcontext-handbook/` in the project folder: the same files as the gcontext tools show (no excluded path, no hidden file, no link out of the folder, no file over 2 MB or not UTF-8 text).
- It changes at the start of a session and after each answer, in the background. With no change on the server, the server answers "no change" and nothing is written.
- `gcontext-handbook/CHANGES.md` lists the changed, new, and removed paths of the last update with a change.
- The copy is read only: a change in it does not go back to the server. Change the handbook with the gcontext tools (Change files on) or through a capture. The start text tells the agent to use the gcontext tools, not the copy.
- In a git repo, the lines `gcontext-handbook/` and `.gcontext-handbook.*` go in the exclude file of the repo (`git rev-parse --git-path info/exclude`, also in a worktree), so the repo does not see the copy. A project with no git gets no line.
- Next to the copy you can see `.gcontext-handbook.old/`, the copy before the last update. An update writes the new copy in `.gcontext-handbook.new/`, then swaps the folders, so the copy is always whole. A lock folder, `.gcontext-handbook.lock/`, stops two updates at the same time. The folders of earlier updates move to `<TMPDIR>/gcontext-handbook-trash/` on your machine.
- When the server does not answer, the copy stays as it was.
- Switch off: the updates stop, and the folder stays as it is.

## The agent and the MCP door

At the start of a session the agent gets the root guide and these rules of use: open the handbook with the `gcontext` tools, read the guide of a folder first, the tools only read, and gcontext proposes the changes after the session. The text is [clients/claude-code/prompts/index-at-start.md](../../clients/claude-code/prompts/index-at-start.md), a prompt of the client claude-code.

The MCP server `gcontext` has three tools that read.

| Tool | What it does |
| --- | --- |
| `list` | A folder: its guide `index.md` first, then its folders and files. |
| `read` | A file, from `offset` for `limit` lines, up to 2000. The first line of the answer names the file and the lines. |
| `search` | The lines that hold all the words, as `path:line: text`. Plain text search. |

The door refuses a path with `..`, an absolute path, a hidden file, a link that leads out of the handbook, and the `exclude` paths of `settings.json`. `protect` holds line patterns for the proposal.

It also has four write tools, `write`, `edit`, `move`, and `remove`. They change files only for an agent whose switch Change files directly is on (the Agents tab, the card of the agent), and they respect `exclude` and `protect`. Each change has an Undo in the viewer: Handbook, Changes. See [Direct changes](conventions.md#direct-changes).

## The agent files

The server keeps one file for each agent that registered: `~/.gcontext/<name>/agents/<agent>.json`. A handbook has many agents. Connect on the Agents tab and `connect` make the file of a Claude Code agent. Connect gives schema 2 with `"client": "claude-code"` and `"does": "both"`; a register over a file of `connect` keeps its `load` and `add`. A register of a project folder that an agent of another handbook has gets 409. Any client makes its own with `POST /agents/<name>` ([conventions.md](conventions.md)).

The file of `connect` has schema 1, as before. It reads as the client with `registerDefault` in its client file, `claude-code`, that reads and sends:

```json
{
  "schema": 1,
  "id": "macbook",
  "label": "MacBook",
  "reader": {
    "name": "claude-code",
    "project": "/Users/me/code/myproject",
    "records": "/home/me/.gcontext/myproject/records"
  },
  "load": "index-at-start",
  "add": "whole-session"
}
```

The file of any other client has schema 2: its `client`, and what it `does` (`read`, `send`, `both`, or `none`). The switches Read and Write on the card of the agent change `does`. A file of schema 1 gets `does` only when one of the two is off:

```json
{
  "schema": 2,
  "id": "notes-script",
  "label": "My notes",
  "client": "curl",
  "does": "send"
}
```

A schema 2 file of a client of the session type `claude-code-record`, such as `claude-code`, also has the `reader`, `load`, and `add` of schema 1. Only such a client has them, and the three come together.

- The reader belongs to the agent, not to the handbook. A handbook with a Claude Code agent file reads its Claude Code sessions with the readers of its agents: the records that each agent sends, in `records/projects/<project key>/`. Two agents of the same project share one folder. `project` is the folder on the machine of the agent. The server uses it as a name only and never opens it.
- A handbook with no Claude Code agent file keeps the reader of `settings.json`, as before. An agent of another client sends text only, so it does not change the reader.
- Every handbook also lists its texts, in `~/.gcontext/<name>/text/`, once the first text arrives. See [The text send](#the-text-send).
- `load` and `add` are presets, by name. `index-at-start`: the root guide at the start, and the agent opens the other files with the door. `whole-session`: the record of the session goes to the server after each answer, and you capture it in the viewer. More presets can come. A second `connect` keeps the presets of the file, so a switch is a change on the server.
- A file that does not read stops only its own agent: its hooks and sends get a plain error, and the other agents go on. `gcontext doctor` and `gcontext list` name it. A new register of the agent replaces the file. Such a file may be a Claude Code agent, so it also takes the place of the reader of `settings.json`.
- A hook of an agent that registered to send only, or a send of an agent that registered to read only, gets 403.

## The addresses of the server

| Address | What it does |
| --- | --- |
| `/` and the viewer addresses | The viewer, as `gcontext viewer`. |
| `POST /agents/<name>` | The register: makes or updates the file of one agent. `connect` calls it, and any client can. See [conventions.md](conventions.md). |
| `POST /text/<name>/<agent>` | The text of one session, from an agent that registered to send. See [The text send](#the-text-send). |
| `POST /hooks/<name>/<agent>` | One hook of the client `claude-code` ([clients/claude-code/](../../clients/claude-code/README.md), its prefix `/hooks`): the load code of a local hook runs with the hook input. With `?status`, the text of the status line. With `?copy=<version>`, the files of the [handbook copy](#the-handbook-copy). The public listener does not serve it. |
| `POST /hooks/where`, `GET /hooks/waiting`, `POST /hooks/ignore` | The plugin of the client `claude-code`: where a project folder goes, the waiting list, and Ignore. See [The plugin](#the-plugin). |
| `/<prefix>/...` | The addresses of a client with a prefix in its client file, for example `/chat/<name>/<agent>/start` of `chat-copy`. See [Write a client](conventions.md#write-a-client). |
| `POST /records/<name>/<agent>` | The raw record of one session. The server keeps whole lines only: a half last line waits for the next send. A send that holds less than the kept record changes nothing. |
| `POST /mcp/<name>/<agent>` | The MCP door for one agent that registered to read. The server logs its reads. For an agent of a client with `doorSend`, it also has the tool `report`. See [The public listener](#the-public-listener). |
| `POST /mcp/<name>` | The same MCP door with no agent, for a project of an earlier `connect`. No log. |
| `POST /mcp/project` with the header `x-gcontext-project` | The MCP door by project, for the plugin: the server finds the agent of the folder in the header (the agent whose project is that folder or contains it), then answers as `/mcp/<name>/<agent>`. A folder with no agent, or an empty header, gets no tool in `tools/list`; a direct `tools/call` answers one line: connect the project on the Agents tab. With no such header it is the door of a handbook named `project`. |
| `PUT /packages/<name>/<session>` | One session package of a handbook with the reader `package`. See [The package address](#the-package-address). |
| `GET /rules/<name>` | The rules of a handbook and their version, for its agent: `{"text", "version"}`, both null with no rules yet. The public listener does not serve it. |
| `PUT /rules/<name>` | The rules of a handbook, from its agent: the body is the whole `rules.md`, the header `if-match` the version that the agent read (`none` for the first save). Another version gives 409, no `if-match` on a handbook with rules 428. A replace keeps a record with an Undo in the Changes list. The public listener does not serve it. See [conventions.md](conventions.md#the-rules) and [Start a handbook](#start-a-handbook). |
| `DELETE /handbooks/<name>` | Remove handbook, with the body `{"confirm": "<name>"}`. See [Remove a handbook](#remove-a-handbook). |

Any other address gets 404 with `{"error": "Unknown address."}`. The viewer is one page at `/`, with its files under `/assets/`.

An unknown handbook or agent gets 404. For an agent, the message gives the register line.

## The public listener

A chat app on the internet, such as a connector of claude.ai, cannot reach the tailnet. For it, `gcontext serve` can open a second listener, the public listener, next to the listener of the tailnet. A tunnel, for example Cloudflare with `cloudflared`, gives it a public name. The listener of the tailnet does not change.

The public listener has two modes:

- **Login** (the normal mode). The door needs a token. gcontext is the OAuth server for the chat app, and the person signs in with an OpenID Connect provider, Google by default. Only an email of `GCONTEXT_ALLOWED_EMAILS` passes.
- **No login.** The agent name in the address is the secret. Use it only for a short test.

| Value | What it does |
| --- | --- |
| `GCONTEXT_PUBLIC_PORT` | The port of the public listener on `127.0.0.1`, for example `4321`. Without it, no public listener opens. |
| `GCONTEXT_PUBLIC_ADDRESS` | The address of the public listener on the internet, for example `https://casa.example.org`. The login needs it, and the Agents tab fills the blank `<public>` with it, so the block of a connector agent shows its address. |
| `GCONTEXT_OIDC_CLIENT_ID` | Login. The client ID of the OAuth client at the provider. |
| `GCONTEXT_OIDC_CLIENT_SECRET` | Login. The client secret of that client. |
| `GCONTEXT_ALLOWED_EMAILS` | Login. The emails that can sign in, with a comma between them. Capitals do not matter. The provider must say that the email is verified. |
| `GCONTEXT_OIDC_ISSUER` | Login, optional. The provider. The default is `https://accounts.google.com`. Any OpenID Connect provider works: gcontext reads its `/.well-known/openid-configuration`. |
| `GCONTEXT_OAUTH_REDIRECTS` | Login, optional. The return addresses of the chat apps that can register, with a comma between them. The default is `https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback`. |
| `GCONTEXT_PUBLIC_NO_LOGIN` | No login. `1` opens the listener with no login value set. With the login values set, it is ignored, and the start line says so. |

With the port and the address, the login opens when its three values are set. With some login values and not all, the listener stays closed, and the output of the server names the missing values. With no login value, it opens only with `GCONTEXT_PUBLIC_NO_LOGIN=1`; else it stays closed and the output says why.

```text
GCONTEXT_PUBLIC_PORT=4321 GCONTEXT_PUBLIC_ADDRESS=https://casa.example.org \
GCONTEXT_OIDC_CLIENT_ID=<id> GCONTEXT_OIDC_CLIENT_SECRET=<secret> \
GCONTEXT_ALLOWED_EMAILS=you@example.com,work@example.com gcontext serve
```

For the systemd service, put the values in `~/.config/gcontext/env`, then restart the service. The tunnel sends the public name to `http://127.0.0.1:4321`. No port opens on the router.

### Make the Google client

1. In the Google Cloud Console, make a project, or pick one.
2. In Google Auth Platform, make the consent screen: External. In Testing, add each allowed email as a test user. Testing is enough: gcontext keeps no Google token, it only reads the email one time at each sign-in.
3. In Clients, make an OAuth client of the type Web application. Add one authorized redirect URI: `<public>/oauth/callback`, for example `https://casa.example.org/oauth/callback`.
4. Put its client ID and client secret in `GCONTEXT_OIDC_CLIENT_ID` and `GCONTEXT_OIDC_CLIENT_SECRET`.

### The addresses

The public listener answers only these addresses. The login addresses answer only in the login mode.

| Address | What it does |
| --- | --- |
| `POST /mcp/<name>/<agent>` | The MCP door, for a registered agent that reads, of a client that declares `public` in its client file (the client "Chat app, connector", [clients/connector/](../../clients/connector/README.md)). With the login, the request needs `Authorization: Bearer <token>`, a token for this door. `GET` gets 405, as on the tailnet. |
| `GET /.well-known/oauth-protected-resource/mcp/<name>/<agent>` | The metadata of the door (RFC 9728): `resource` is `<public>/mcp/<name>/<agent>`, and the server is `<public>`. |
| `GET /.well-known/oauth-authorization-server` | The metadata of the OAuth server (RFC 8414): the endpoints, PKCE `S256`, the grants `authorization_code` and `refresh_token`, and the client auth `none`. |
| `POST /oauth/register` | The register of a chat app (RFC 7591, JSON). It takes only redirects of `GCONTEXT_OAUTH_REDIRECTS`. The client ID is signed, so the register keeps no state. The client is public: PKCE is its proof. |
| `GET /oauth/authorize` | It checks the client, the redirect, PKCE `S256`, `state`, and `resource` (a door address of this server), then sends the browser to the provider. |
| `GET /oauth/callback` | The provider sends the browser back here. gcontext checks the answer: the signature of the id_token with the keys of the provider, the issuer, the audience, the time, the nonce, and the verified email in the allow list. Then it sends the browser back to the chat app with a code of one use, for 60 seconds. An email that is not allowed gets a short page that says so. |
| `POST /oauth/token` | The token (a form body): `authorization_code` with the PKCE verifier, and `refresh_token`. |

Every other address gets the same 404, `{"error": "Unknown address."}`: the viewer, the register, the text send, the records, the packages, the addresses of the clients, and the door with no agent. With the login, the door gets the same 401 for no token, a wrong token, an old token, a token of another door, an unknown handbook, an unknown agent, and an agent of another client, with `WWW-Authenticate: Bearer resource_metadata="<public>/.well-known/oauth-protected-resource/mcp/<name>/<agent>"` of the asked path. With no login, they get the 404. So the public port shows no name. Its code imports only the door, the login, and the agent lookup, not the routes of the tailnet listener.

The door of a client that declares `doorSend` has a fourth tool, `report`, for its agents that send, in a handbook with no `evidence`. `report` takes `text`, an optional `title`, an optional `id`, and an optional `test`, and goes through the text send ([The text send](#the-text-send)): the same limits, a new session in Sessions, and the same log of a send. It writes no file of the handbook. The doors of the other clients, also the Claude Code door, have no `report`.

### The tokens

- A token opens one door: one handbook and one agent. A token of handbook A does not open handbook B.
- An access token lives 1 hour, a refresh token 30 days. A refresh token turns at each use. For 10 seconds after its use, it works one more time, for two refreshes that cross. After that it gets `invalid_grant`, and the chat app asks for a new sign-in.
- The server keeps only the SHA-256 hashes of the codes and the tokens, in `<data>/.server/oauth-codes.json` and `oauth-tokens.json`, so a restart keeps the tokens. `oauth-key.json` holds the key that signs the client IDs.
- Remove an agent on the Agents tab to end the tokens of its door. Remove an email from `GCONTEXT_ALLOWED_EMAILS` and restart to end the tokens of that email.
- The server never writes a token, a code, the client secret, the `Authorization` header, or the query of `/oauth/callback` to its output.

### Trust

- With the login, the address is not a secret: each connector signs in one time, and only an allowed email passes. With no login, the address is the secret: anyone with `<public>/mcp/<name>/<agent>` can read the handbook and send a report. The page proposes a random agent name of 32 characters in both modes.
- Cloudflare ends the TLS of the tunnel, so it reads the traffic in clear, also the tokens.
- Cloudflare rules for the public name: a rate limit on `/oauth/*` and `/mcp/*`. `/mcp/*`, `/.well-known/*`, `/oauth/register`, and `/oauth/token` only from the address list of the chat app (Anthropic: `160.79.104.0/21`). `/oauth/authorize` and `/oauth/callback` open to any address: they come from the browser of the person. Bot protection off for this name, or it can block the chat app.
- To close the public listener, remove `GCONTEXT_PUBLIC_PORT`, and restart the server.

## The Agents tab

The page of each handbook in the viewer has a Agents tab next to Sessions, Handbook, and Rules. It shows one card for each agent: the icon of its kind, the agent name, and one sentence of where it works. Then two rows, "← Read" and "→ Write": what happens, the way it happens, and the last time that the server saw the call of the row, or "never". That is the proof that the agent works. Each row has a switch: turn Read, Write, or both off for one agent without Remove agent. With Read off, a Claude Code agent gets nothing at the start and no error, and the tools of its door answer that reading is off. With Write off, the server keeps no record and no text of the agent. Both off: the card says "Paused". The texts come from the client file ([The card of an agent](conventions.md#the-card-of-an-agent)). The menu "⋯" of a card has How it was set up (the steps, and the Details with the addresses and the times of all the calls), Test the connection, and Remove agent.

- The server keeps the calls of each agent in `~/.gcontext/<name>/seen/<agent>.json`: for the register, the start text, the read, and the send, the last time and the count. [conventions.md](conventions.md#what-the-server-saw) says which call is which kind. The status line is not logged. The server writes the file of an agent at most once in 5 seconds, and when it stops; a crash can lose the counts of a few seconds. The tab also shows the counts that wait for the file, so a call shows at once.
- Before the first logged call, the times come from the files: the agent file for the register, and the newest record or text of the agent for the send.
- An agent file that does not read is one plain line. The other cards show.
- A handbook with the reader `package` and no agent shows the card "Package inbox", with the time of its newest package. A handbook of `gcontext init` with no agent file shows "Claude Code, local folder", with the time of its newest record.

**Add agent**, above the cards, shows the clients of the catalogue: the icon, the name, and one line. The picked client shows its Read and Write rows, then its name field and Add, its steps, or its command to copy. Copy copies only the command. The command holds the address of the server: `GCONTEXT_CONNECT_ADDRESS` of `gcontext serve`, else the address of the page. Set it when the agents reach the server at another address than the browser, for example `GCONTEXT_CONNECT_ADDRESS=http://localhost:4330` through a tunnel. `gcontext viewer` has no addresses for the agents, so there the command keeps `<server>`.

A client with steps in its client file, such as Claude Code, shows a name field and the numbered steps, each command with Copy. The name field fills only the agent ID of the steps: it registers nothing. The command of the client shows under the steps as the other way. With no `GCONTEXT_CONNECT_ADDRESS`, a line under the steps says that the address is the address of the page.

A client that declares `public`, such as "Chat app, connector", shows a name field that starts with `claude-app`, and the button Add: the page registers the agent with `"does": "both"`, because a chat on another site cannot register itself. The card of the agent then opens How it was set up, with the steps of the client, with `<public>`, `<name>`, and `<agent>` filled. With no `GCONTEXT_PUBLIC_ADDRESS`, the card and the step say that the server has no public address, and how to add one.

The clients are folders in `clients/` of the gcontext repo, one for each client: `clients/<id>/client.json`, a `README.md`, and the code of a client that has its own addresses or commands. [conventions.md](conventions.md#a-client-file) has their form, and [Write a client](conventions.md#write-a-client) how to add one.

**Test the connection**, in the menu of each card, tests the agent in the card while you watch:

1. **The server side.** The server checks at once that the handbook folder reads, that the agent file reads, and that it can write the folder of the sends of the agent (the records folder of a Claude Code agent, else the text folder). It makes that folder when it is missing, and leaves no file in it. A failed check says why.
2. **One line for each row**, Read and Write, with what to do, from the client file. A line says "waiting", then "✓ came <time>" when the server sees the call of its row after the start of the test, on the clock of the server. If the viewer cannot read the latest calls, it keeps confirmed calls on screen and retries. When the status is available, a line with no call after 1 minute shows what to check. When every line came: "Both came. The connection works now." Stop or Close ends the test.

While the test is open, the page asks the server every 2 seconds. A curl agent tests its send with `?test=1`: the server checks the send, counts it, and writes nothing, so the test text never shows in Sessions. No model call.

## Start a handbook

The viewer lists the handbooks with **+ Start a handbook** at the end, and the handbook switch of the top bar has it too. The page asks only the name. Create makes a handbook with no rules, for the client that declares `start` in its client file (`claude-code`), and opens its Agents tab.

Create writes the state folder `~/.gcontext/<name>/` (`settings.json` with `"start": "empty"`, and an empty inbox, no `rules.md`) and the handbook folder `<GCONTEXT_HANDBOOKS_DIR>/<name>/` with one `index.md` from `templates/root-index.md`. `GCONTEXT_HANDBOOKS_DIR` is `~/gcontext-handbooks` by default. It writes nothing in a project folder, and makes no model call. The reader of `settings.json` is `package`, so the Sessions tab works before the first agent. Create refuses a name that exists in the data folder, a name that is not letters, digits, `.`, `_`, and `-`, and a handbook folder that exists with files. Then it writes nothing.

The Agents tab of the new handbook starts with the **Start** box: the prompt for the agent with Copy, and four checks that the page asks every 2 seconds (the action `handbook-start`): Rules saved, Project connected, Kickoff session arrived, First capture accepted. The box goes when every check is done. The agent saves the rules with `PUT /rules/<name>` and connects the project with `POST /agents/<name>`. Later it changes the rules the same way: it reads them with `GET /rules/<name>`, then saves the whole text with the version it read.

A handbook with no rules: the Rules page says so, a capture is refused with "No rules yet.", and Preanalyse runs (it reads no rules). While the handbook has rules and no accepted capture, a Claude Code agent gets the kickoff text at the session start in place of the index ([clients/claude-code/prompts/kickoff-at-start.md](../../clients/claude-code/prompts/kickoff-at-start.md)).

`handbook-create` still takes the starts `coding` (the starter folders of `templates/handbook/`) and `copy` (the rules of another handbook), with picked clients, for other code. The viewer no longer offers them. Create works on `gcontext serve` and on `gcontext viewer`; the Start box needs `gcontext serve`.

## Remove a handbook

The Agents tab of each handbook ends with the block **Remove handbook**. Its button opens a dialog. The dialog lists the connected agents with their project folders, and says that the files are deleted with no way back. Type the name of the handbook: Remove turns on only when the name matches. After Remove, the viewer shows the list of handbooks with one line that says what went. The address is `DELETE /handbooks/<name>` ([conventions.md](conventions.md#remove-a-handbook)), on `gcontext serve` and on `gcontext viewer`. No model call.

What Remove deletes:

- The state folder `~/.gcontext/<name>/`: `settings.json`, `rules.md`, the agent files, the logs, the inbox, the records, the texts, the captures, and the proposals. The handbook leaves the list at once.
- The handbook folder, when it is inside `GCONTEXT_HANDBOOKS_DIR` (`~/gcontext-handbooks` by default), as Start a handbook makes it.
- The logins of the public door of each agent of the handbook.

What Remove leaves:

- A handbook folder in another place, for example the project repository of `gcontext init`. A handbook folder that is `GCONTEXT_HANDBOOKS_DIR` itself, that is a link, or that another handbook uses stays too. The answer says `"handbook": "left"`, and the viewer line names the folder.
- Each project folder and chat app. The hooks, the plugin, and the connector stay. Each call of an agent of the removed handbook gets 404 `No handbook <name> on this server.` Turn the agents off in their projects: the dialog lists them.

Remove refuses while a capture runs on the handbook (the `lock` file of the state folder). All checks run before the first delete, and the state folder goes last: a failed delete leaves a handbook that you can remove again.

## The text send

The base input of a handbook is text. Any agent that registered to send can send the text of one session, with no gcontext on its machine:

```text
curl --data-binary @meeting-notes.md "https://example-host.TAILNET.ts.net/text/myproject/notes-script?title=Meeting%20notes"
```

The server keeps the text as a session package with one part, in `~/.gcontext/<name>/text/<session>.json`. The session is done at once: the row shows as new in the viewer and in `gcontext inbox`, next to the Claude Code sessions, and you capture it as any session. The time of the receive is its start, so `since` of `settings.json` applies.

- `?id=` names the session. Without it, the server makes an ID from the time and a random part. A second send with the same `id` and the same text and title answers "unchanged"; with another text or title it gets 409, and nothing changes.
- A text has up to 200,000 characters: the size of one extraction call. A longer text gets 413.
- An empty text, a text that is not UTF-8, a bad `id`, or a title with a new line gets 400.
- A handbook with `evidence` in `settings.json` takes no text: a text has no kind of part, so a capture would drop every piece. The send gets 409.

[conventions.md](conventions.md) has every answer of the send.

## The package address

A tool on another machine can send the sessions of a handbook with the reader `package` to the server: one [session package](../../src/readers/package/contract.ts) for each request, as JSON, with `PUT /packages/<name>/<session>`. The server writes it into the inbox of the handbook: `reader.location` of `settings.json`, else `~/.gcontext/<name>/inbox/`. The reader lists the same folder.

The rule: a package of a session is written one time. A changed package is a conflict, and the sender decides.

| Answer | When |
| --- | --- |
| 201, `"state": "new"` | No file for the session in the inbox. The server writes it. |
| 200, `"state": "unchanged"` | The file has the same content, except `sentAt`. Nothing changes. |
| 409, `"state": "would change"` | The file has other content, or it is not a valid package. Nothing changes. `error` says why. |
| 400 | The body is not a valid package, its `handbook` is not `<name>`, or its `session` is not `<session>` of the address. |
| 404 | No handbook `<name>`, or its reader is not `package`. |

The server writes one package of a session at a time, so two sends of the same new package give one 201 and one 200. A package can be up to 50 MB. No model call. The rules of a source, such as how its record is cut into sessions, stay in the tool that sends. The server has none.

```text
curl -X PUT -H 'content-type: application/json' --data @2026-11-05-claude-ai-0900.json \
  https://example-host.TAILNET.ts.net/packages/team-brain/2026-11-05-claude-ai-0900
```

## Move a handbook from one machine to the server

1. Copy the state folder `~/.gcontext/<name>/` and the handbook folder to the server. Set the server path of the handbook in `settings.json`.
2. Copy the records of the project, `~/.claude/projects/<project key>/*.jsonl`, into `~/.gcontext/<name>/records/projects/<project key>/` on the server. The project key is the project folder with each character that is not a letter or a digit replaced by `-`. The captures from before the move stay in History, and the next capture takes only the new messages.
3. Start `gcontext serve` and `tailscale serve`.
4. On the machine of the agent: `gcontext load <name> --off`, then `gcontext connect`.

Until `connect` makes the agent file, the handbook reads with the reader of `settings.json`, so `gcontext inbox` and the viewer say that the project folder does not exist on the server. After `connect`, they list the records of step 2.

5. On the server, after `connect`: `gcontext relocate <name> --dry`, then `gcontext relocate <name>`.

A handbook with the reader `package` needs no `connect`. Copy its inbox to `~/.gcontext/<name>/inbox/` with the state folder, and remove `reader.location` from `settings.json`. Then run step 5.

### gcontext relocate

The Preanalyses, the discard and delete marks, and the source edits of the sessions are kept under an input ID: a hash of the reader, its location, and its layout. On the server the location is new, so the input ID is new, and the old data does not show. `gcontext relocate <name>` moves it to the current input ID:

- the Preanalyses, `maps/v2/<old ID>/` to `maps/v2/<new ID>/`, with the new session path in each saved file;
- the marks of the old ID in `capture-inputs.json`;
- each source edit whose session is in the session folder now, by its session ID, when its entries still fit the session.

It moves only when exactly one old ID has saved Preanalyses or marks, and the current ID has none. Else it changes nothing and says why. A second run says "Nothing to move". `--dry` prints what would move and changes nothing. No model call. For example, with `--dry`:

```text
The reader of team-brain reads /home/me/.gcontext/team-brain/inbox (package/1). Its input ID is d8b2b01a8179cad3.
The old input ID with saved data: 00266cd4f1ae2d62.
Would move to d8b2b01a8179cad3:
  Preanalyses: 174 sessions (maps/v2/00266cd4f1ae2d62/ to maps/v2/d8b2b01a8179cad3/)
  Discard marks: 0. Delete marks: 0.
  Source edits: 0
Nothing changed (--dry).
```

## Limits

- The record on the server holds everything that Claude Code wrote, also tool output, file contents, and secrets. The reader drops the secret files before any model call, as on one machine. The tailnet is the only gate: the server has no sign-in. The public listener has its own login: a chat app signs in with an allowed email and gets a token for one door ([The public listener](#the-public-listener)).
- Discard marks, source edits, and Preanalyses are kept for each record folder. After a move, `gcontext relocate` carries them over. Captures and History carry over by themselves.
- The read hook of the door reads the answer of the read tool as Claude Code gives it to the hook. The [proof](../../tests/e2e/artifacts/server-slice.md) uses fake hook input, not a live Claude Code session.
- The status line asks the server every second while a session is open.
- The status line runs the prior status command that `connect` found: the prior one of the project, else the one of the shared project settings, else your user status command. After you change your user status command, run `connect` again.
- The server takes a record of up to 256 MB.
- The viewer route `/fs` reads only the data folder and the handbook folders.
- The viewer runs on the Vite dev server, as `gcontext viewer` does.

The [proof](../../tests/e2e/artifacts/server-slice.md) runs `gcontext serve`, the hook commands of `connect`, the MCP door, and `--off` on one machine, with no model call: `npm run e2e:server`. The [proof of the plugin](../../tests/e2e/artifacts/plugin.md) runs the hook commands of the plugin and its MCP address the same way: `npm run e2e:plugin`.
