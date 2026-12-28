/**
 * SQLite Usage Ledger, Quota Snapshots, Atomic Budget Reservations,
 * and strict Nexora Runs vs Provider Totals vs Colab Runtime reporting.
 */
import { randomUUID } from 'node:crypto';
import {
  reconcileUsageEvents,
  toLocalDate,
  toUtcDate,
  type UsageSummaryReport,
} from '../../shared/accounting';
import type { MeterReadingInput, PriceRule, QuotaSnapshot } from '../../shared/types';
import type { DesktopDatabase } from '../db';

export interface UsageQueryFilters {
  workspaceId: string;
  range?: 'today' | '7d' | '30d' | 'all' | 'custom';
  fromDate?: string;
  toDate?: string;
  employeeId?: string;
  workflowName?: string;
  connector?: string;
  provider?: string;
  model?: string;
  executionHost?: string;
  timezone?: string;
}

export class UsageService {
  private readonly db: DesktopDatabase;

  constructor(db: DesktopDatabase) {
    this.db = db;
  }

  public upsertPriceRule(rule: PriceRule): void {
    const id = `price_${rule.provider}_${rule.model}_${rule.effectiveDate}_${rule.regionOrTier || 'standard'}`
      .replace(/[^a-z0-9_-]/gi, '_')
      .toLowerCase();
    this.db.conn
      .prepare(
        `INSERT OR REPLACE INTO price_versions(
          id, model, provider, effective_date, source_url, currency,
          uncached_input_per_million, cached_input_per_million, cache_write_per_million,
          output_per_million, region_or_tier
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        rule.model,
        rule.provider,
        rule.effectiveDate,
        rule.sourceUrl,
        rule.currency || 'USD',
        rule.uncachedInputPerMillion,
        rule.cachedInputPerMillion,
        rule.cacheWritePerMillion ?? null,
        rule.outputPerMillion,
        rule.regionOrTier || 'standard',
      );
  }

  public getPriceMap(): Record<string, PriceRule> {
    const rows = this.db.conn
      .prepare('SELECT * FROM price_versions ORDER BY effective_date ASC')
      .all();
    const map: Record<string, PriceRule> = {};
    for (const r of rows) {
      map[String(r.model)] = {
        model: String(r.model),
        provider: String(r.provider),
        effectiveDate: String(r.effective_date),
        sourceUrl: String(r.source_url),
        currency: String(r.currency),
        uncachedInputPerMillion: Number(r.uncached_input_per_million),
        cachedInputPerMillion: Number(r.cached_input_per_million),
        cacheWritePerMillion: r.cache_write_per_million != null ? Number(r.cache_write_per_million) : undefined,
        outputPerMillion: Number(r.output_per_million),
        regionOrTier: String(r.region_or_tier),
      };
    }
    return map;
  }

  /**
   * Idempotently record a meter reading (deduped strictly by workspaceId + source + event_id).
   * Preserves UTC date boundary and Asia/Karachi local date separately.
   */
  public recordReading(input: MeterReadingInput, timezone?: string): { inserted: boolean } {
    const utcDate = input.utcDate || toUtcDate(input.timestamp);
    const localDate = input.localDate || toLocalDate(input.timestamp, timezone ?? this.db.getWorkspace(input.workspaceId)?.timezone);
    const res = this.db.conn
      .prepare(
        `INSERT OR IGNORE INTO meter_readings(
          event_id, workspace_id, source, scope, aggregation_interval, utc_date, local_date,
          request_id, run_id, step_id, employee_id, employee_name, workflow_name,
          connector, account_alias, provider, requested_model, actual_model, execution_host,
          kind, usage_basis, input_tokens, cached_input_tokens, cache_write_tokens,
          output_tokens, reasoning_tokens, tool_usage_count, total_tokens,
          runtime_minutes, accelerator, compute_units, actual_charge_usd, currency,
          charge_type, latency_ms, missing_reason, timestamp
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        input.id,
        input.workspaceId,
        input.source,
        input.scope,
        input.aggregationInterval || (input.scope === 'provider_total' ? 'utc_day' : 'request'),
        utcDate,
        localDate,
        input.requestId ?? null,
        input.runId ?? null,
        input.stepId ?? null,
        input.employeeId ?? null,
        input.employeeName ?? null,
        input.workflowName ?? null,
        input.connector,
        input.accountAlias ?? null,
        input.provider,
        input.requestedModel ?? null,
        input.actualModel ?? null,
        input.executionHost ?? null,
        input.kind,
        input.usageBasis,
        input.inputTokens ?? null,
        input.cachedInputTokens ?? null,
        input.cacheWriteTokens ?? null,
        input.outputTokens ?? null,
        input.reasoningTokens ?? null,
        input.toolUsageCount ?? null,
        input.totalTokens ?? null,
        input.runtimeMinutes ?? null,
        input.accelerator ?? null,
        input.computeUnits ?? null,
        input.actualChargeUsd ?? null,
        input.currency || 'USD',
        input.chargeType || 'unknown',
        input.latencyMs ?? null,
        input.missingReason ?? null,
        input.timestamp,
      );
    return { inserted: Number(res.changes) > 0 };
  }

  public recordBatch(events: MeterReadingInput[], timezone?: string): { inserted: number; duplicates: number } {
    let inserted = 0;
    let duplicates = 0;
    this.db.transaction(() => {
      for (const ev of events) {
        if (this.recordReading(ev, timezone).inserted) inserted += 1;
        else duplicates += 1;
      }
    });
    return { inserted, duplicates };
  }

  public listRawReadings(filters: UsageQueryFilters): MeterReadingInput[] {
    const clauses: string[] = ['workspace_id = ?'];
    const params: unknown[] = [filters.workspaceId];

    if (filters.employeeId) {
      clauses.push('employee_id = ?');
      params.push(filters.employeeId);
    }
    if (filters.workflowName) {
      clauses.push('workflow_name = ?');
      params.push(filters.workflowName);
    }
    if (filters.connector) {
      clauses.push('connector = ?');
      params.push(filters.connector);
    }
    if (filters.provider) {
      clauses.push('provider = ?');
      params.push(filters.provider);
    }
    if (filters.model) {
      clauses.push('(actual_model = ? OR requested_model = ?)');
      params.push(filters.model, filters.model);
    }
    if (filters.executionHost) {
      clauses.push('execution_host = ?');
      params.push(filters.executionHost);
    }

    if (filters.range === 'today' || filters.range === '7d' || filters.range === '30d') {
      // These are calendar days, including today. Provider reports represent
      // an entire UTC day, while individual runs use the workspace's local day.
      const now = new Date().toISOString();
      const local = toLocalDate(now, filters.timezone ?? this.db.getWorkspace(filters.workspaceId)?.timezone);
      const utc = toUtcDate(now);
      const days = filters.range === 'today' ? 1 : filters.range === '7d' ? 7 : 30;
      const start = (day: string) => new Date(Date.parse(day) - (days - 1) * 86400_000).toISOString().slice(0, 10);
      clauses.push("((scope = 'provider_total' AND utc_date BETWEEN ? AND ?) OR (scope <> 'provider_total' AND local_date BETWEEN ? AND ?))");
      params.push(start(utc), utc, start(local), local);
    } else if (filters.range === 'custom' && filters.fromDate && filters.toDate) {
      clauses.push("(CASE WHEN scope = 'provider_total' THEN utc_date ELSE local_date END) BETWEEN ? AND ?");
      params.push(filters.fromDate, filters.toDate);
    }

    clauses.push("event_id NOT LIKE 'evt_demo_%'");

    const rows = this.db.conn
      .prepare(`SELECT * FROM meter_readings WHERE ${clauses.join(' AND ')} ORDER BY timestamp ASC, pk ASC`)
      .all(...params);

    return rows.map((r) => ({
      id: String(r.event_id),
      workspaceId: String(r.workspace_id),
      source: String(r.source),
      scope: String(r.scope) as MeterReadingInput['scope'],
      aggregationInterval: String(r.aggregation_interval) as MeterReadingInput['aggregationInterval'],
      utcDate: String(r.utc_date),
      localDate: String(r.local_date),
      requestId: r.request_id != null ? String(r.request_id) : null,
      runId: r.run_id != null ? String(r.run_id) : null,
      stepId: r.step_id != null ? String(r.step_id) : null,
      employeeId: r.employee_id != null ? String(r.employee_id) : null,
      employeeName: r.employee_name != null ? String(r.employee_name) : null,
      workflowName: r.workflow_name != null ? String(r.workflow_name) : null,
      connector: String(r.connector),
      accountAlias: r.account_alias != null ? String(r.account_alias) : null,
      provider: String(r.provider),
      requestedModel: r.requested_model != null ? String(r.requested_model) : null,
      actualModel: r.actual_model != null ? String(r.actual_model) : null,
      executionHost: r.execution_host != null ? String(r.execution_host) : null,
      kind: String(r.kind) as MeterReadingInput['kind'],
      usageBasis: String(r.usage_basis) as MeterReadingInput['usageBasis'],
      inputTokens: r.input_tokens != null ? Number(r.input_tokens) : null,
      cachedInputTokens: r.cached_input_tokens != null ? Number(r.cached_input_tokens) : null,
      cacheWriteTokens: r.cache_write_tokens != null ? Number(r.cache_write_tokens) : null,
      outputTokens: r.output_tokens != null ? Number(r.output_tokens) : null,
      reasoningTokens: r.reasoning_tokens != null ? Number(r.reasoning_tokens) : null,
      toolUsageCount: r.tool_usage_count != null ? Number(r.tool_usage_count) : null,
      totalTokens: r.total_tokens != null ? Number(r.total_tokens) : null,
      runtimeMinutes: r.runtime_minutes != null ? Number(r.runtime_minutes) : null,
      accelerator: r.accelerator != null ? String(r.accelerator) : null,
      computeUnits: r.compute_units != null ? Number(r.compute_units) : null,
      actualChargeUsd: r.actual_charge_usd != null ? Number(r.actual_charge_usd) : null,
      currency: String(r.currency || 'USD'),
      chargeType: String(r.charge_type || 'unknown') as MeterReadingInput['chargeType'],
      latencyMs: r.latency_ms != null ? Number(r.latency_ms) : null,
      missingReason: r.missing_reason != null ? String(r.missing_reason) : null,
      timestamp: String(r.timestamp),
    }));
  }

  public getSummary(filters: UsageQueryFilters): UsageSummaryReport & {
    dailyTrend: Array<{ date: string; tokens: number }>;
    quotas: QuotaSnapshot[];
  } {
    const events = this.listRawReadings(filters);
    const prices = this.getPriceMap();
    const summary = reconcileUsageEvents(events, prices);

    // Build daily trend strictly from Nexora runs using their recorded local dates.
    const byDate = new Map<string, number>();
    const seenReq = new Set<string>();
    for (const ev of events.filter((e) => e.scope === 'nexora_run' && (e.kind === 'final' || e.kind === 'billed_retry'))) {
      const k = ev.requestId || ev.id;
      if (seenReq.has(k)) continue;
      seenReq.add(k);
      const d = ev.localDate || toLocalDate(ev.timestamp, filters.timezone || 'Asia/Karachi');
      byDate.set(d, (byDate.get(d) ?? 0) + (ev.totalTokens ?? 0));
    }
    const dailyTrend = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, tokens]) => ({ date, tokens }));

    return {
      ...summary,
      dailyTrend,
      quotas: this.listQuotaSnapshots(filters.workspaceId),
    };
  }

  /**
   * Replacing a quota snapshot is NOT accumulating spend (UNIQUE on workspace+provider+connector+pool+account).
   */
  public upsertQuotaSnapshot(snap: QuotaSnapshot): void {
    this.db.conn
      .prepare(
        `INSERT OR REPLACE INTO quota_snapshots(
          id, workspace_id, provider, connector, pool, account_alias,
          remaining_units, remaining_fraction, unit_label, reset_at, as_of, status, note
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        snap.id,
        snap.workspaceId,
        snap.provider,
        snap.connector,
        snap.pool,
        snap.accountAlias,
        snap.remainingUnits,
        snap.remainingFraction,
        snap.unitLabel,
        snap.resetAt,
        snap.asOf,
        snap.status,
        snap.note,
      );
  }

  public listQuotaSnapshots(workspaceId: string): QuotaSnapshot[] {
    return this.db.conn
      .prepare('SELECT * FROM quota_snapshots WHERE workspace_id = ? ORDER BY provider ASC, pool ASC')
      .all(workspaceId)
      .map((r) => ({
        id: String(r.id),
        workspaceId: String(r.workspace_id),
        provider: String(r.provider),
        connector: String(r.connector),
        pool: String(r.pool),
        accountAlias: String(r.account_alias),
        remainingUnits: r.remaining_units != null ? Number(r.remaining_units) : null,
        remainingFraction: r.remaining_fraction != null ? Number(r.remaining_fraction) : null,
        unitLabel: String(r.unit_label),
        resetAt: r.reset_at != null ? String(r.reset_at) : null,
        asOf: String(r.as_of),
        status: String(r.status) as QuotaSnapshot['status'],
        note: String(r.note || ''),
      }));
  }

  /**
   * Transactional budget reservation under BEGIN IMMEDIATE so concurrent requests
   * can never exceed daily token caps or monthly / per-employee spend limits.
   */
  public reserveBudget(input: {
    workspaceId: string;
    employeeId?: string | null;
    runId?: string | null;
    estimatedTokens: number;
    estimatedUsd: number | null;
    employeeMaxUsd?: number | null;
  }): { allowed: boolean; reservationId?: string; reason: string } {
    if (!Number.isSafeInteger(input.estimatedTokens) || input.estimatedTokens < 0) {
      return { allowed: false, reason: 'Estimated tokens must be a non-negative whole number.' };
    }
    if (input.estimatedUsd !== null && (!Number.isFinite(input.estimatedUsd) || input.estimatedUsd < 0)) {
      return { allowed: false, reason: 'Estimated USD must be null or a non-negative finite amount.' };
    }
    if (input.employeeMaxUsd != null && (!Number.isFinite(input.employeeMaxUsd) || input.employeeMaxUsd < 0)) {
      return { allowed: false, reason: 'Per-employee spend limit must be a non-negative amount.' };
    }
    return this.db.transaction(() => {
      const ws = this.db.getWorkspace(input.workspaceId);
      if (!ws) return { allowed: false, reason: 'Workspace not found.' };

      if (ws.strictCostMode && input.estimatedUsd === null) {
        return {
          allowed: false,
          reason: 'Strict cost mode blocked paid work lacking a verified cost bound.',
        };
      }

      const monthPrefix = new Date().toISOString().slice(0, 7);
      const todayPrefix = new Date().toISOString().slice(0, 10);

      const usedToday = this.db.conn
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN status='reconciled' THEN actual_tokens ELSE reserved_tokens END), 0) AS tok
           FROM budget_reservations WHERE workspace_id = ? AND created_at LIKE ? AND status IN ('reserved','reconciled')`,
        )
        .get(input.workspaceId, `${todayPrefix}%`);
      const currentTokens = Number(usedToday?.tok ?? 0);
      if (currentTokens + input.estimatedTokens > ws.dailyTokenBudget) {
        return {
          allowed: false,
          reason: `Daily token budget exceeded (${currentTokens + input.estimatedTokens} > ${ws.dailyTokenBudget}).`,
        };
      }

      const reqUsd = input.estimatedUsd ?? 0;
      const usedMonth = this.db.conn
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN status='reconciled' THEN actual_usd ELSE reserved_usd END), 0) AS usd
           FROM budget_reservations WHERE workspace_id = ? AND created_at LIKE ? AND status IN ('reserved','reconciled')`,
        )
        .get(input.workspaceId, `${monthPrefix}%`);
      const currentUsd = Number(usedMonth?.usd ?? 0);
      if (currentUsd + reqUsd > ws.monthlyBudgetUsd + 1e-9) {
        return {
          allowed: false,
          reason: `Monthly USD budget exceeded ($${(currentUsd + reqUsd).toFixed(4)} > $${ws.monthlyBudgetUsd.toFixed(2)}).`,
        };
      }

      if (input.employeeId && input.employeeMaxUsd != null) {
        const empUsedMonth = this.db.conn
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN status='reconciled' THEN actual_usd ELSE reserved_usd END), 0) AS usd
             FROM budget_reservations WHERE workspace_id = ? AND employee_id = ? AND created_at LIKE ? AND status IN ('reserved','reconciled')`,
          )
          .get(input.workspaceId, input.employeeId, `${monthPrefix}%`);
        const empCurrentUsd = Number(empUsedMonth?.usd ?? 0);
        if (empCurrentUsd + reqUsd > input.employeeMaxUsd + 1e-9) {
          return {
            allowed: false,
            reason: `Per-employee spend limit exceeded ($${(empCurrentUsd + reqUsd).toFixed(4)} > $${input.employeeMaxUsd.toFixed(2)}).`,
          };
        }
      }

      const reservationId = `bres_${randomUUID().slice(0, 12)}`;
      this.db.conn
        .prepare(
          `INSERT INTO budget_reservations(
            id, workspace_id, employee_id, run_id, reserved_tokens, reserved_usd, status, created_at
          ) VALUES(?,?,?,?,?,?, 'reserved', ?)`,
        )
        .run(
          reservationId,
          input.workspaceId,
          input.employeeId ?? null,
          input.runId ?? null,
          input.estimatedTokens,
          reqUsd,
          new Date().toISOString(),
        );

      return { allowed: true, reservationId, reason: 'Budget reserved.' };
    });
  }

  public reconcileBudget(reservationId: string, actualTokens: number, actualUsd: number): void {
    if (!Number.isSafeInteger(actualTokens) || actualTokens < 0) {
      throw new Error('Actual tokens must be a non-negative whole number.');
    }
    if (!Number.isFinite(actualUsd) || actualUsd < 0) {
      throw new Error('Actual USD must be a non-negative finite amount.');
    }
    this.db.conn
      .prepare(
        "UPDATE budget_reservations SET actual_tokens = ?, actual_usd = ?, status = 'reconciled', reconciled_at = ? WHERE id = ? AND status = 'reserved'",
      )
      .run(actualTokens, actualUsd, new Date().toISOString(), reservationId);
  }

  public releaseBudget(reservationId: string): void {
    this.db.conn
      .prepare("UPDATE budget_reservations SET status = 'released', reconciled_at = ? WHERE id = ? AND status = 'reserved'")
      .run(new Date().toISOString(), reservationId);
  }

  public exportCsv(filters: UsageQueryFilters): string {
    const rows = this.listRawReadings(filters);
    const header = [
      'event_id',
      'source',
      'scope',
      'utc_date',
      'local_date',
      'request_id',
      'employee',
      'connector',
      'provider',
      'model',
      'execution_host',
      'kind',
      'usage_basis',
      'input_tokens',
      'cached_input',
      'output_tokens',
      'reasoning_tokens',
      'total_tokens',
      'runtime_minutes',
      'actual_charge_usd',
      'timestamp',
    ];
    const esc = (value: unknown) => {
      // Quoting alone does not prevent spreadsheets interpreting imported
      // model names, aliases or employee names as formulas.
      const text = String(value ?? '');
      const prefix = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@-])/.test(text) ? "'" : '';
      return `"${prefix}${text.replace(/"/g, '""')}"`;
    };
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.id,
          r.source,
          r.scope,
          r.utcDate,
          r.localDate,
          r.requestId,
          r.employeeName,
          r.connector,
          r.provider,
          r.actualModel || r.requestedModel,
          r.executionHost,
          r.kind,
          r.usageBasis,
          r.inputTokens,
          r.cachedInputTokens,
          r.outputTokens,
          r.reasoningTokens,
          r.totalTokens,
          r.runtimeMinutes,
          r.actualChargeUsd,
          r.timestamp,
        ]
          .map(esc)
          .join(','),
      );
    }
    return lines.join('\n') + '\n';
  }
}
