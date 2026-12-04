import { spawn } from 'node:child_process';

function tryCommand(command, args, env) {
  return new Promise(resolve => {
    let settled = false;
    let timer;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    let child;
    try {
      child = spawn(command, args, {
        detached: true,
        env,
        shell: false,
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {
      resolve(false);
      return;
    }
    child.once('error', () => finish(false));
    child.once('exit', code => finish(code === 0));
    child.unref();
    timer = setTimeout(() => finish(true), 1500);
  });
}

export async function openTarget(target, options = {}) {
  try {
    const platform = options.platform || process.platform;
    const env = options.env || process.env;
    if (platform === 'darwin') return await tryCommand('open', [target], env);
    if (platform === 'win32') {
      return await tryCommand('rundll32', ['url.dll,FileProtocolHandler', target], env);
    }
    if (env.WSL_DISTRO_NAME && await tryCommand('wslview', [target], env)) return true;
    return await tryCommand('xdg-open', [target], env);
  } catch {
    return false;
  }
}
