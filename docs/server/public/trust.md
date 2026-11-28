# Trust of the public listener

- With the login, the address is not a secret: each connector signs in one time, and only an allowed email passes. With no login, anyone with the address can read the handbook and send a report. The name field starts with `claude-app`, so give a long random name yourself before you use that mode.
- The tunnel provider ends the TLS, so it reads the traffic in clear, also the tokens.
- Cloudflare rules for the public name: a rate limit on `/oauth/*` and `/mcp/*`. `/mcp/*`, `/.well-known/*`, `/oauth/register`, and `/oauth/token` only from the address list of the chat app (Anthropic: `160.79.104.0/21`). `/oauth/authorize` and `/oauth/callback` open to any address: they come from the browser of the person. Bot protection off for this name, or it can block the chat app.
- To close the public listener, remove `GCONTEXT_PUBLIC_PORT`, and restart the server.

Why a tunnel and OAuth: the viewer and the other addresses stay on the tailnet, no router port opens, and OAuth is the form that chat apps use for a connector. A first step with no login was built for a test and stays off. Self-host or hosted for others is not decided; this listener is the same in both.

Code: `src/gateway/server/public.ts`, `oauth.ts`, `oauth-store.ts`. Proof: `npm run e2e:connector`.
