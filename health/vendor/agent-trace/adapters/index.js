import { claudeAdapter } from './claude.js';
import { codexAdapter } from './codex.js';
export function adapterFor(cli) {
    if (cli === 'claude')
        return claudeAdapter;
    return codexAdapter;
}
