# Run gcontext serve as a systemd user service

A user service starts gcontext again after a restart of the server. Write `~/.config/systemd/user/gcontext.service`:

```ini
[Unit]
Description=gcontext serve
After=network-online.target

[Service]
Environment=GCONTEXT_HOSTS=example-host.TAILNET.ts.net
Environment=PATH=/home/me/.local/bin:/home/me/.nvm/versions/node/v24.11.0/bin:/usr/local/bin:/usr/bin:/bin
EnvironmentFile=-/home/me/.config/gcontext/env
ExecStart=/home/me/.nvm/versions/node/v24.11.0/bin/node /home/me/gcontext/bin/gcontext.js serve --port 4320
Restart=on-failure

[Install]
WantedBy=default.target
```

- Use absolute paths. A user service does not read your shell profile, so `nvm` and `PATH` of the shell are not there.
- `PATH` must hold the folders of `claude` and `uv`: a capture calls them. If `claude` is installed under another Node version, link it into a folder of that `PATH`, for example `ln -s <path of claude> ~/.local/bin/claude`. Else the first capture fails.
- Secrets go in the `EnvironmentFile` (mode 600), not in the service file. `GCONTEXT_DATA_DIR` sets another data folder, as for any gcontext command.

Then:

```text
loginctl enable-linger $USER
systemctl --user daemon-reload
systemctl --user enable --now gcontext
journalctl --user -u gcontext -f
```

`enable-linger` lets the service run when you are not logged in. `journalctl` shows the output of the server.
