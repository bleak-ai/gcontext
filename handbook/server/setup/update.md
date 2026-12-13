# Update gcontext on a server

In the folder of gcontext on the server:

```text
git pull
npm install
systemctl --user restart gcontext
```

`gcontext serve` builds the viewer at its start (`vite build`, into `viewer/dist/`), then sends the built files with `vite preview`. So the restart also picks up the changes of the viewer. On a slow machine the build takes some seconds, and the viewer does not answer until it is done. `gcontext viewer` on your own machine stays the Vite dev server.

The data folder and the handbooks do not change. Check the result with `systemctl --user status gcontext` and `journalctl --user -u gcontext -n 20`.

Keep `rollup` at the pinned version of `package.json`: 4.67 crashed on a small Celeron server.
