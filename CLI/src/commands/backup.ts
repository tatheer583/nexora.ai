import fs from 'node:fs';
import path from 'node:path';
import type { DesktopDatabase } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleBackupCommand(
  db: DesktopDatabase,
  sourceDbPath: string,
  opts: { outPath?: string },
  asJson: boolean,
): CliResult {
  if (!opts.outPath || !opts.outPath.trim()) {
    return { code: 1, stdout: '', stderr: 'Specify a new backup destination with --out <file.db>.\n' };
  }
  const target = path.resolve(opts.outPath.trim());
  if (sourceDbPath !== ':memory:' && path.resolve(sourceDbPath).toLowerCase() === target.toLowerCase()) {
    return { code: 1, stdout: '', stderr: 'Backup destination must be different from the active database path.\n' };
  }
  if (fs.existsSync(target)) {
    return { code: 1, stdout: '', stderr: 'Refusing to overwrite an existing backup file. Choose a new --out path.\n' };
  }
  try {
    const res = db.backupTo(target);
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
