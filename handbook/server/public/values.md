# The values of the public listener

These env values open the public listener and set its mode: login or no login.

| Value | What it does |
| --- | --- |
| `GCONTEXT_PUBLIC_PORT` | The port of the public listener on `127.0.0.1`, for example `4321`. Without it, no public listener opens. |
| `GCONTEXT_PUBLIC_ADDRESS` | The address on the internet, for example `https://casa.example.org`. The login needs it, and the Agents tab fills the blank `<public>` with it. |
| `GCONTEXT_OIDC_CLIENT_ID` | Login. The client ID of the OAuth client at the provider. |
| `GCONTEXT_OIDC_CLIENT_SECRET` | Login. The client secret of that client. |
| `GCONTEXT_ALLOWED_EMAILS` | Login. The emails that can sign in, with a comma between them. Capitals do not matter. The provider must say that the email is verified. |
| `GCONTEXT_OIDC_ISSUER` | Login, optional. The provider. The default is `https://accounts.google.com`. Any OpenID Connect provider works: gcontext reads its `/.well-known/openid-configuration`. |
| `GCONTEXT_OAUTH_REDIRECTS` | Login, optional. The return addresses of the chat apps that can register, with a comma between them. The default is `https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback`. |
| `GCONTEXT_PUBLIC_NO_LOGIN` | No login. `1` opens the listener with no login value set. With the login values set, it is ignored, and the start line says so. |

With the port and the address, the login opens when its three values are set. With some login values and not all, the listener stays closed, and the output names the missing values. With no login value, it opens only with `GCONTEXT_PUBLIC_NO_LOGIN=1`; else it stays closed and the output says why. The line "gcontext serve: the public listener ..." says the mode.

Put the values in the env file of the service ([setup/service.md](../setup/install/service.md)), and restart the service. The tunnel sends the public name to `http://127.0.0.1:4321`.
