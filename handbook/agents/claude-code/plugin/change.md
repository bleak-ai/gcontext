# Change the Claude Code plugin

- `clients/claude-code/plugin/hooks/hooks.json` is generated. After a change of a hook script in `clients/claude-code/cli.ts`, run `npm run plugin:hooks`. `npm run e2e:plugin` fails on a drift.
- **Bump `version` in `clients/claude-code/plugin/.claude-plugin/plugin.json`** for each change of the plugin. Without it, `claude plugin update` keeps the old cache, and nothing changes on the machine.
- No hook command has a `${...}` form, because Claude Code fills those itself in a plugin hook.
- The install lines are in `client.json`, its README, and the files that `tests/e2e/plugin.ts` names. Each line needs `--scope local`, and no text may say that the plugin holds for the whole machine.
