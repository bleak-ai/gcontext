# The public listener

A chat app on the internet, such as a connector of claude.ai, cannot reach the tailnet. For it, `gcontext serve` can open a second listener, the public listener, next to the listener of the tailnet. A tunnel, for example Cloudflare with `cloudflared`, gives it a public name. No port opens on the router, and the listener of the tailnet does not change. It is one setup for the whole server: each handbook turns it on by adding an agent of the client "Chat app, connector" ([agents/chat/connector.md](../../agents/chat/connector.md)).

It has two modes:

- **Login** (the normal mode). The door needs a token. gcontext is the OAuth server for the chat app, and the person signs in with an OpenID Connect provider, Google by default. Only an email of `GCONTEXT_ALLOWED_EMAILS` passes.
- **No login.** The agent name in the address is the secret. Use it only for a short test.

In this folder:

- [values.md](values.md): each env value, and when the listener opens. Read it to turn it on
- [google.md](google.md): the OAuth client of Google for the login
- [trust.md](trust.md): what is open and what is not, the Cloudflare rules, and how to close it
- [tokens.md](tokens.md): how long a token lives, and how to end it
- [addresses.md](addresses.md): each address, and what a refused request gets
