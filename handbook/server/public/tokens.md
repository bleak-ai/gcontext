# The tokens of the public door

- A token opens one door: one handbook and one agent.
- An access token lives 1 hour, a refresh token 30 days. A refresh token turns at each use. For 10 seconds after its use, it works one more time, for two refreshes that cross. After that it gets `invalid_grant`, and the chat app asks for a new sign-in.
- The server keeps only the SHA-256 hashes of the codes and the tokens, in `<data folder>/.server/oauth-codes.json` and `oauth-tokens.json`, so a restart keeps the tokens. `oauth-key.json` holds the key that signs the client IDs.
- Remove an agent on the Agents tab to end the tokens of its door. Remove an email from `GCONTEXT_ALLOWED_EMAILS` and restart to end the tokens of that email.
- The server never writes a token, a code, the client secret, the `Authorization` header, or the query of `/oauth/callback` to its output.
