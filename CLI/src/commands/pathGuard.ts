import fs from 'node:fs';
import path from 'node:path';

/**
 * Reject Windows UNC paths, URI schemes, and NUL bytes so CLI file flags
 * can never trigger outbound SMB/network probes or malformed path behavior.
 */
export function assertSafeLocalPath(raw: string, label = 'file path'): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error(`Invalid ${label}.`);
  }
  if (/^[\\/]{2}/.test(trimmed)) {
    throw new Error(`Refusing network/UNC path for ${label}. Use a local filesystem path.`);
  }
  if (/^[a-z][a-z\d+.-]+:/i.test(trimmed) && !/^[a-z]:[\\/]/i.test(trimmed)) {
    throw new Error(`Refusing URI scheme for ${label}. Use a local filesystem path.`);
  }
  return path.resolve(trimmed);
}

/**
 * Write UTF-8 text exclusively (never overwriting existing files or symlinks)
 * with owner-only permissions (0600 on POSIX), without creating stray parent
 * directories when the destination already exists.
 */
export function writeExclusivePrivateFile(rawPath: string, content: string): string {
  const target = assertSafeLocalPath(rawPath, '--out');
  try {
    fs.lstatSync(target);
    const err = new Error(`Refusing to overwrite an existing file: ${target}`) as NodeJS.ErrnoException;
    err.code = 'EEXIST';
    throw err;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  return target;
}

/**
 * Read a bounded local regular file (refusing symlinks where O_NOFOLLOW is supported)
 * using fstat on the open descriptor to prevent check-then-read size TOCTOU.
 */
export function readBoundedLocalFile(rawPath: string, maxBytes: number, label = '--in'): string {
  const target = assertSafeLocalPath(rawPath, label);
  const flags = fs.constants.O_RDONLY | (typeof fs.constants.O_NOFOLLOW === 'number' ? fs.constants.O_NOFOLLOW : 0);
  const fd = fs.openSync(target, flags);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`${label} must point to a regular local file.`);
    }
    if (st.size > maxBytes) {
      throw new Error(`${label} exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KiB).`);
    }
    const buf = Buffer.allocUnsafe(st.size + 1);
    let total = 0;
    while (total <= maxBytes) {
      const n = fs.readSync(fd, buf, total, buf.length - total, null);
      if (n === 0) break;
      total += n;
      if (total > maxBytes) {
        throw new Error(`${label} exceeded maximum allowed size while reading.`);
      }
    }
    return buf.subarray(0, total).toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}
