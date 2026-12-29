import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Resolve only fixed local installation paths. Never run a shell, PATH shim,
// workspace executable or renderer-supplied command.
export function installedCodex(): string | undefined {
  const home = homedir();
  const windows = process.platform === 'win32';
  const npm = join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'npm', 'node_modules', '@openai', 'codex');
  const target = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  const paths = windows ? [
    join(home, '.codex', 'bin', 'codex.exe'),
    ...[join(npm, 'node_modules', '@openai', 'codex-win32-' + process.arch), npm].flatMap(base =>
      ['bin', 'codex'].map(dir => join(base, 'vendor', target + '-pc-windows-msvc', dir, 'codex.exe'))),
  ] : [join(home, '.codex/bin/codex'), join(home, '.local/bin/codex'),
    '/opt/homebrew/bin/codex', '/usr/local/bin/codex', '/usr/bin/codex'];
  return paths.find(existsSync);
}

export function validCodexLoginUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 8192) return false;
  try {
    const url = new URL(raw);
    const redirects = url.searchParams.getAll('redirect_uri');
    if (url.origin !== 'https://auth.openai.com' || url.username || url.password || url.hash ||
        url.pathname !== '/oauth/authorize' || redirects.length !== 1) return false;
    const callback = new URL(redirects[0]);
    return callback.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(callback.hostname)
      && !!callback.port && !callback.username && !callback.password && !callback.hash && !callback.search
      && callback.pathname === '/auth/callback';
  } catch { return false; }
}

function launch() {
  const file = installedCodex();
  return file ? spawn(file, ['app-server'], {
    cwd: homedir(), windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
  }) : undefined;
}

type Result = { signedIn: boolean; message: string };
const failed = 'Codex sign-in failed. Check the official CLI installation and try again.';

// The CLI owns OAuth and its credential store. Only a fixed status crosses IPC.
export class CodexBrowserLogin {
  private cancelPending?: () => void;
  constructor(private readonly openBrowser: (url: string) => Promise<void>,
    private readonly startServer = launch, private readonly timeout = 120_000) {}

  cancel() { this.cancelPending?.(); }

  async start(): Promise<Result> {
    if (this.cancelPending) return { signedIn: false, message: 'Sign-in already in progress.' };
    let child;
    try { child = this.startServer(); } catch { return { signedIn: false, message: failed }; }
    if (!child) return { signedIn: false, message: 'Install the official Codex CLI first. See Official Setup.' };
    const server = child;
    return new Promise<Result>(resolve => {
      let buffer = '';
      let ended = false;
      let expected = 1;
      let loginId = '';
      const finish = (message: string, signedIn = false) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        this.cancelPending = undefined;
        server.stdin.end();
        server.kill();
        resolve({ signedIn, message });
      };
      const timer = setTimeout(() => finish('Sign-in timed out. Check your account and try again.'), this.timeout);
      this.cancelPending = () => finish('Sign-in cancelled.');
      const fail = () => finish(failed);
      server.once('error', fail);
      server.once('close', fail);
      server.stdin.on('error', fail);
      server.stdout.on('error', fail);
      const send = (method: string, params: object, id?: number) => {
        server.stdin.write(JSON.stringify({ method, params, id }) + '\n');
      };
      server.stdout.setEncoding('utf8');
      server.stdout.on('data', chunk => {
        if (ended) return;
        buffer += chunk;
        if (buffer.length > 256 * 1024) return fail();
        while (!ended && buffer.includes('\n')) {
          const newline = buffer.indexOf('\n');
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (!line.trim()) continue;
          try {
            const { method, id, params, result, error } = JSON.parse(line);
            if (method === 'account/login/completed' && expected === 0 && params?.loginId === loginId) {
              if (params.success !== true) return fail();
              expected = 4;
              send('account/read', { refreshToken: false }, expected);
              continue;
            }
            if (method || id !== expected || expected === 0) continue;
            if (error || !result) return fail();
            if (id === 1) {
              send('initialized', {});
              expected = 2;
              send('account/read', { refreshToken: false }, expected);
            } else if (id === 2 || id === 4) {
              if (result.account?.type === 'chatgpt') return finish('ChatGPT signed in through Codex. Choose a Codex model in Chat to request access.', true);
              if (id === 4 || !('account' in result)) return fail();
              if (result.account !== null) return finish('A different Codex login is active. Manage it in Codex first.');
              expected = 3;
              send('account/login/start', { type: 'chatgpt' }, expected);
            } else if (id === 3) {
              if (result.type !== 'chatgpt' || !validCodexLoginUrl(result.authUrl)
                || typeof result.loginId !== 'string' || !result.loginId) return fail();
              expected = 0;
              loginId = result.loginId;
              void this.openBrowser(result.authUrl).catch(fail);
            }
          } catch { return fail(); }
        }
      });
      send('initialize', { clientInfo: { name: 'nexora_ai', title: 'Nexora AI', version: '1.0.1-preview.10' } }, 1);
    });
  }
}
