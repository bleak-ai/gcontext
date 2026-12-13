# The tailnet address of the server

Run these commands on the server:

```text
tailscale serve --bg 4320
tailscale serve status
```

`tailscale serve` gives the server an https address on the tailnet, and sends each request to `http://127.0.0.1:4320`. Only the devices of the tailnet reach it. Never use `tailscale funnel`: it opens the server to the internet, and this listener has no sign-in. A chat app on the internet uses the [public address](../../public/index.md).

Open `https://example-host.TAILNET.ts.net/` in a browser of the tailnet. It is the viewer. You capture, review, and accept there.
