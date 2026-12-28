import fs from 'node:fs';
import path from 'node:path';
import type { DesktopDatabase } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';
import { assertSafeLocalPath } from './pathGuard';

export function handleBackupCommand(
  db: DesktopDatabase,
  sourceDbPath: string,
  opts: { outPath?: string },
  asJson: boolean,
): CliResult {
  if (!opts.outPath || !opts.outPath.trim()) {
    return { code: 1, stdout: '', stderr: 'Specify a new backup destination with --out <file.db>.\n' };
  }
  let target: string;
  try {
    target = assertSafeLocalPath(opts.outPath, '--out');
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
  // Reject existing files AND dangling symlinks before opening or touching anything.
  try {
    fs.lstatSync(target);
    return { code: 1, stdout: '', stderr: 'Refusing to overwrite an existing file or symlink. Choose a new --out path.\n' };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      return { code: 1, stdout: '', stderr: `Cannot inspect backup destination: ${target}\n` };
    }
  }
  if (sourceDbPath !== ':memory:') {
    try {
      const realSrc = fs.realpathSync(sourceDbPath);
      const parentDir = path.dirname(target);
      const canonicalTarget = fs.existsSync(parentDir)
        ? path.join(fs.realpathSync(parentDir), path.basename(target))
        : target;
      if (realSrc.toLowerCase() === canonicalTarget.toLowerCase()) {
        return { code: 1, stdout: '', stderr: 'Backup destination must be different from the active database path.\n' };
      }
    } catch {
      // If sourceDbPath cannot be resolved, still compare resolved strings defensively
      if (path.resolve(sourceDbPath).toLowerCase() === target.toLowerCase()) {
        return { code: 1, stdout: '', stderr: 'Backup destination must be different from the active database path.\n' };
      }
    }
  }
  try {
    const res = db.backupTo(target, { allowOverwrite: false });
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Verified SQLite backup created at ${res.path} (${res.sizeBytes} bytes, integrity=${res.integrityOk ? 'ok' : 'FAIL'})\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
