import type { BusinessService, FinanceEntry, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

function formatCents(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function parseAmountToCents(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error('Amount must be a non-negative decimal with at most 2 decimal places (e.g. 1250.00).');
  }
  const [whole, frac = ''] = trimmed.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) {
    throw new Error('Amount exceeds safe integer bounds.');
  }
  return cents;
}

export function handleFinanceSummary(
  business: BusinessService,
  workspaceId: string,
  asJson: boolean,
): CliResult {
  const summary = business.getFinanceSummaryByCurrency(workspaceId);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(summary, null, 2) + '\n', stderr: '' };
  }
  const currencies = Object.keys(summary.byCurrency).sort();
  if (currencies.length === 0) {
    return { code: 0, stdout: 'No non-demo financial entries recorded yet.\n', stderr: '' };
  }
  const lines = [`Finance Ledger Summary (${summary.entries.length} total entries, demo fixtures excluded from profit):`];
  for (const cur of currencies) {
    const b = summary.byCurrency[cur];
    lines.push(
      `  ${cur}: receipts=${formatCents(b.receiptsCents)}  expenses=${formatCents(b.expensesCents)}  model_costs=${formatCents(b.modelCostsCents)}  net_profit=${formatCents(b.profitCents)}  draft_invoices(non-revenue)=${formatCents(b.invoiceDraftsCents)}`,
    );
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleFinanceAdd(
  business: BusinessService,
  workspaceId: string,
  actorRole: WorkspaceRole,
  opts: {
    kind?: string;
    amount?: string;
    currency?: string;
    ref?: string;
    note?: string;
    projectId?: string;
  },
  asJson: boolean,
): CliResult {
  try {
    if (!opts.amount) {
      throw new Error('Specify --amount <decimal>, e.g. --amount 1250.00.');
    }
    const amountCents = parseAmountToCents(opts.amount);
    const entry = business.addFinanceEntry(
      workspaceId,
      {
        kind: (opts.kind || '').trim() as FinanceEntry['kind'],
        amountCents,
        currency: opts.currency || 'USD',
        reference: opts.ref || '',
        note: opts.note || '',
        projectId: opts.projectId || null,
      },
      actorRole,
    );
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(entry, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Recorded ${entry.kind} ${entry.id}: ${entry.currency} ${formatCents(entry.amountCents)} (ref=${entry.reference})\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
