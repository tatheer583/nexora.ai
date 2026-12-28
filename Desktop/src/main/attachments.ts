import fs from 'node:fs';
import path from 'node:path';

export const MAX_CHAT_ATTACHMENT_BYTES = 65536;

/**
 * Safely read a local text/code chat attachment.
 * Rejects non-regular files, files over 64 KiB, NUL-containing binary data, and invalid UTF-8.
 */
export function readSafeTextAttachment(filePath: string): { name: string; path: string; excerpt: string } {
  const name = path.basename(filePath);
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`"${name}" is not a regular file.`);
  }
  if (stat.size > MAX_CHAT_ATTACHMENT_BYTES) {
    throw new Error(
      `File "${name}" is ${(stat.size / 1024).toFixed(1)} KB (limit is 64 KB to protect token budgets).`,
    );
  }
  const bytes = fs.readFileSync(filePath);
  if (bytes.byteLength > MAX_CHAT_ATTACHMENT_BYTES) {
    throw new Error(`File "${name}" exceeds the 64 KB attachment limit.`);
  }
  if (bytes.includes(0)) {
    throw new Error(`File "${name}" looks like a binary file. Attach plain text, Markdown, JSON, CSV, or code files only.`);
  }
  let excerpt: string;
  try {
    excerpt = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`File "${name}" is not valid UTF-8 text and could not be attached.`);
  }
  return { name, path: filePath, excerpt };
}
