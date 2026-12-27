import type { DesktopDatabase } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleActivityCommand(
  db: DesktopDatabase,
  workspaceId: string,
  limitRaw: string | undefined,
  asJson: boolean,
): CliResult {
  const limit = Number(limitRaw ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return { code: 1, stdout: '', stderr: 'Use --limit with a whole number between 1 and 200.\n' };
  }
  const rows = db.listActivity(workspaceId, limit);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(rows, null, 2) + '\n', stderr: '' };
  }
  if (rows.length === 0) {
    return { code: 0, stdout: 'No activity entries logged yet.\n', stderr: '' };
  }
  const lines = [`Recent Activity (${rows.length}):`];
  for (const r of rows) {
    lines.push(`  ${r.createdAt.slice(0, 19).replace('T', ' ')}  [${r.category}/${r.level}] ${r.message}`);
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}
