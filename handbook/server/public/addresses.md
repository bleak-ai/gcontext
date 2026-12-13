# The addresses of the public listener

These are all the addresses that the public listener answers.

The login addresses answer only in the login mode.

| Address | What it does |
| --- | --- |
| `POST /mcp/<name>/<agent>` | The MCP door, for a registered agent of a client that declares `public`. With the login, the request needs `Authorization: Bearer <token>`, a token for this door. `GET` gets 405. |
| `GET /.well-known/oauth-protected-resource/mcp/<name>/<agent>` | The metadata of the door (RFC 9728): `resource` is `<public>/mcp/<name>/<agent>`, and the server is `<public>`. |
| `GET /.well-known/oauth-authorization-server` | The metadata of the OAuth server (RFC 8414): the endpoints, PKCE `S256`, the grants `authorization_code` and `refresh_token`, and the client auth `none`. |
| `POST /oauth/register` | The register of a chat app (RFC 7591, JSON). It takes only redirects of `GCONTEXT_OAUTH_REDIRECTS`. The client ID is signed, so the register keeps no state. The client is public: PKCE is its proof. |
| `GET /oauth/authorize` | It checks the client, the redirect, PKCE `S256`, `state`, and `resource` (a door address of this server), then sends the browser to the provider. |
| `GET /oauth/callback` | The provider sends the browser back here. gcontext checks the answer: the signature of the id_token with the keys of the provider, the issuer, the audience, the time, the nonce, and the verified email in the allow list. Then it sends the browser back to the chat app with a code of one use, for 60 seconds. An email that is not allowed gets a short page that says so. |
| `POST /oauth/token` | The token (a form body): `authorization_code` with the PKCE verifier, and `refresh_token`. |

Every other address gets the same 404, `{"error": "Unknown address."}`: the viewer, the register, the text send, the records, the packages, the rules, the addresses of the clients, and the door with no agent. With the login, the door gets the same 401 for no token, a wrong token, an old token, a token of another door, an unknown handbook, an unknown agent, and an agent of another client, with `WWW-Authenticate: Bearer resource_metadata="<public>/.well-known/oauth-protected-resource/mcp/<name>/<agent>"` of the asked path. With no login, they get the 404. So the public port shows no name. Its code imports only the door, the login, and the agent lookup, not the routes of the tailnet listener.
