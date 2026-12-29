import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CliExecFn } from './cli-agents';
import { installedCodex } from './codex-login';

const unavailable = { ok: false, code: 1, stdout: '', stderr: 'Codex CLI unavailable.' };

// Only the main process constructs these commands. No shell, prompt arguments,
// inherited API keys, project working directory or user-defined MCP servers.
export const runCodex: CliExecFn = async (cmd, args, opts) => {
  const file = installedCodex();
  if (!file || cmd !== 'codex') return unavailable;
  const status = args.join(' ') === 'login status';
  const isExec = args[0] === 'exec';
  if (!isExec && !status && args.join(' ') !== '--version') return unavailable;
  if (isExec) {
    const auth = await runCodex('codex', ['login', 'status'], { timeoutMs: 5000 });
    if (!auth.ok) return { ...unavailable, stderr: 'ChatGPT login required.' };
  }
  const argv = isExec ? ['exec', '--ignore-user-config', '--ignore-rules', '--disable', 'shell_tool',
    '--disable', 'multi_agent', '--disable', 'unified_exec', '-c', 'web_search="disabled"', ...args.slice(1)] : args;
  const cwd = await mkdtemp(join(tmpdir(), 'nexora-turn-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(path|home|userprofile|systemroot|windir|temp|tmp|tmpdir|appdata|localappdata|lang|codex_home|xdg_runtime_dir|dbus_session_bus_address)$/i.test(k)));
  try {
    return await new Promise(resolve => {
      const child = spawn(file, argv, { env, cwd, shell: false, windowsHide: true, stdio: 'pipe' });
      let stdout = '', stderr = '', stopped = false;
      const stop = () => { stopped = true; child.kill(); };
      const timer = setTimeout(stop, opts?.timeoutMs ?? 120000);
      child.on('error', () => { clearTimeout(timer); resolve(unavailable); });
      child.stdin.on('error', stop);
      child.stdout.setEncoding('utf8').on('data', s => {
        if (!stopped) stdout += s;
        if (stdout.length > 4_000_000) stop();
      });
      child.stderr.setEncoding('utf8').on('data', s => { if (stderr.length < 8192) stderr += s; });
      child.on('close', code => {
        clearTimeout(timer);
        if (stopped) return resolve(unavailable);
        if (status) {
          const ok = code === 0 && /logged in (using|with) chatgpt/i.test(stdout + stderr);
          return resolve({ ok, code: ok ? 0 : 1, stdout: ok ? 'Logged in with ChatGPT' : '', stderr: '' });
        }
        resolve({ ok: code === 0, code: code ?? 1, stdout, stderr });
      });
      child.stdin.end(opts?.stdin ?? '');
    });
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
};
