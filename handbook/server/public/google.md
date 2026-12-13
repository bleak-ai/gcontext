# Make the Google client for the login

1. In the Google Cloud Console, make a project, or pick one.
2. In Google Auth Platform, make the consent screen: External. In Testing, add each allowed email as a test user. Testing is enough: gcontext keeps no Google token, it only reads the email one time at each sign-in. Publishing needs a home page and a privacy policy.
3. In Clients, make an OAuth client of the type Web application. Add one authorized redirect URI: `<public>/oauth/callback`.
4. Put its client ID and client secret in `GCONTEXT_OIDC_CLIENT_ID` and `GCONTEXT_OIDC_CLIENT_SECRET`. Google shows the secret one time.
