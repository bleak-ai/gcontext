# Check, show, or turn off the local load

| Command | Result |
| --- | --- |
| `gcontext load myproject --check` | Check the saved paths, the project hooks, the guard (ok, missing, or changed), and the status command. |
| `gcontext doctor` | Include the same check with the other handbook checks. |
| `gcontext load myproject --show` | Show the full folder tree of recorded reads. |
| `gcontext load myproject --details` | Show current and earlier line ranges. `read 1-14` means lines 1 through 14. |
| `gcontext load myproject --off` | Remove the start hook, the read hooks, the guard, and the display. Keep your own hooks and settings, and the saved read history. |

Add `--session <id>` to `--show` or `--details` when several conversations are active. Start a new conversation after `--on` or `--off`.
