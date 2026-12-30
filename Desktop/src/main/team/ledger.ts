import type { Attempt, Spend, Policy } from '../../shared/team';
import { check, numberIn } from './plan';

export const LOCAL_USAGE: Spend = {
  input: 0, cached: 0, output: 0, reasoning: 0, computeMinutes: 0,
  subscription: 0, cashMicros: 0, estimatedMicros: null, basis: 'local',
};
export const UNKNOWN_USAGE: Spend = {
  input: null, cached: null, output: null, reasoning: null, computeMinutes: null,
  subscription: null, cashMicros: null, estimatedMicros: null, basis: 'unpriced',
};

export function validateUsage(value: Spend) {
  for (const field of ['input','output','cached','reasoning','cashMicros','estimatedMicros','subscription'] as const) {
    if (value[field] !== null) numberIn(value[field],0,1e12);
  }
  check(value.computeMinutes === null || (Number.isFinite(value.computeMinutes) && value.computeMinutes >= 0), 'Invalid compute time.');
  check(value.cached === null || value.input === null || value.cached <= value.input,'Cached input is a subset.');
  check(value.reasoning === null || value.output === null || value.reasoning <= value.output,'Reasoning is a subset.');
  return value;
}

export function usageTotals(rows: Attempt[]) {
  const result = {cashMicros:0, estimatedMicros:0, unknown:0, pending:0, tokens:0, missingTokens:0, computeMinutes:0, count:0};
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.session)) continue;
    seen.add(r.session);
    result.count++;
    if (!r.cost) { result.pending += r.reserved; continue; }
    const cost = validateUsage(r.cost);
    if (cost.input === null || cost.output === null) result.missingTokens++;
    result.tokens += (cost.input ?? 0) + (cost.output ?? 0);
    result.computeMinutes += cost.computeMinutes ?? 0;
    if (cost.cashMicros === null) result.unknown++;
    else result.cashMicros += cost.cashMicros;
    if (cost.estimatedMicros !== null) result.estimatedMicros += cost.estimatedMicros;
  }
  return result;
}

// Caller uses this inside BEGIN IMMEDIATE together with inserting the attempt.
// A reservation is exposure, not a billed amount. An unpriced settlement retains
// its reservation for policy checks until a trusted reconciliation is available.
export function capacity(rows: Attempt[], next: Attempt, policy: Policy, now: number, zone: string) {
  numberIn(next.reserved,0,1e12);
  const fmt = new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const day = fmt.format(now);
  const buckets = [
    ['daily',policy.dailyMicros,(a: Attempt)=>fmt.format(a.started)===day],
    ['monthly',policy.monthlyMicros,(a: Attempt)=>fmt.format(a.started).slice(0,7)===day.slice(0,7)],
    ['run',policy.runMicros,(a: Attempt)=>a.goal===next.goal],
    ['project',policy.projectMicros,(a: Attempt)=>a.goal===next.goal],
    ['employee',policy.employeeMicros,(a: Attempt)=>a.employee===next.employee],
    ['model',policy.modelMicros,(a: Attempt)=>a.provider===next.provider && a.requested===next.requested],
  ] as const;
  const alerts:string[] = [];
  for (const [name,limit,match] of buckets) {
    const sum = rows.filter(match).reduce((s,a)=>s+(a.cost?.cashMicros ?? a.reserved),next.reserved);
    check(sum<=limit, 'Insufficient '+name+' budget. Review limits and outstanding reservations.');
    if (limit > 0 && sum >= 0.8*limit) alerts.push(name);
  }
  return alerts;
}

export function usageExport(rows: Attempt[], format: string) {
  if (format === 'json') return JSON.stringify(rows,null,2);
  check(format === 'csv','Invalid usage format.');
  const header = ['goal','task','employee','version','session','provider','account','requested','actual','status','startUTC','endUTC','reservedMicros','input','cached','output','reasoning','computeMinutes','subscription','cashMicros','estimatedMicros','basis'];
  const quote = (s:unknown) => {
    const value = s==null ? 'unknown' : String(s);
    return '"' + (/^[\s]*[=+@-]/.test(value)?"'":'') + value.replaceAll('"','""') + '"';
  };
  return [header.join(','), ...rows.map(a=>[a.goal,a.task,a.employee,a.version,a.session,a.provider,a.account,a.requested,a.actual,a.status,
    new Date(a.started).toISOString(),a.finished===null ? null : new Date(a.finished).toISOString(),a.reserved,
    ...header.slice(13).map(k=>a.cost?.[k as keyof Spend])].map(quote).join(','))].join('\r\n')+'\r\n';
}
