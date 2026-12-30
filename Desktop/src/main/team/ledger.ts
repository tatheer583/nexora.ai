import type { Attempt, Spend, Policy, Totals } from '../../shared/team';
import { check, digest, numberIn, identifier,only } from './plan';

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

export function usageTotals(rows: Attempt[]):Totals {
  const result:Totals = {cashMicros:0, estimatedMicros:0, unknown:0, pending:0, tokens:0, missingTokens:0, computeMinutes:0, count:0,
    unpricedReserve:0,measuredCash:0,unsettled:0,input:0,output:0,cached:0,reasoning:0,subscription:0,
    missingSubscription:0,missingEstimates:0,missingCompute:0,overshoot:0,cancelled:0,retries:0};
  const seen = new Set<string>(),tasks=new Set<string>();
  for (const r of rows) {
    if (seen.has(r.session)) continue;
    seen.add(r.session);
    result.count++;
    if(r.task&&tasks.has(r.task))result.retries++;
    if(r.task)tasks.add(r.task);
    if(r.status==='cancelled'||r.status==='expired')result.cancelled++;
    if (!r.cost) { result.pending += r.reserved; result.unsettled++;continue; }
    const cost = validateUsage(r.cost);
    if (cost.input === null || cost.output === null) result.missingTokens++;
    result.tokens += (cost.input ?? 0) + (cost.output ?? 0);
    result.input+=cost.input??0;result.output+=cost.output??0;
    result.cached+=cost.cached??0;result.reasoning+=cost.reasoning??0;
    if(cost.computeMinutes===null)result.missingCompute++;
    else result.computeMinutes+=cost.computeMinutes;
    if(cost.subscription===null)result.missingSubscription++;
    else result.subscription+=cost.subscription;
    if (cost.cashMicros === null) {result.unknown++;result.unpricedReserve+=r.reserved;}
    else {
      result.measuredCash++;
      result.cashMicros += cost.cashMicros;
      result.overshoot+=Math.max(0,cost.cashMicros-r.reserved);
    }
    if (cost.estimatedMicros !== null) result.estimatedMicros += cost.estimatedMicros;
    else result.missingEstimates++;
  }
  for(const n of [result.pending,result.unpricedReserve,result.cashMicros,result.estimatedMicros,result.tokens])
    check(Number.isSafeInteger(n),'Usage too large for an exact total.');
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
    ['project',policy.projectMicros,(a: Attempt)=>(a.project??a.goal)===(next.project??next.goal)],
    ['company',policy.companyMicros,(_a:Attempt)=>true],
    ['employee',policy.employeeMicros,(a: Attempt)=>a.employee===next.employee],
    ['model',policy.modelMicros,(a: Attempt)=>a.provider===next.provider && a.requested===next.requested],
  ] as const;
  const alerts:string[] = [];
  for (const [name,limit,match] of buckets) {
    const exposure=usageTotals(rows.filter(match));
    const sum=exposure.cashMicros+exposure.unpricedReserve+exposure.pending+next.reserved;
    const spare=next.reserved>0?policy.headroomMicros:0;
    check(Number.isSafeInteger(sum)&&sum+spare<=limit, 'Insufficient '+name+' budget. Review limits and outstanding reservations.');
    if (limit > 0 && sum+spare >= 0.8*limit) alerts.push(name);
  }
  return alerts;
}

export function usageExport(rows: Attempt[], format: string) {
  if (format === 'json') return JSON.stringify(rows,null,2);
  check(format === 'csv','Invalid usage format.');
  const header = ['project','goal','task','employee','version','session','provider','account','requested','actual','status','startUTC','endUTC','reservedMicros','input','cached','output','reasoning','computeMinutes','subscription','cashMicros','estimatedMicros','basis'];
  const quote = (s:unknown) => {
    const value = s==null ? 'unknown' : String(s);
    return '"' + (/^[\s]*[=+@-]/.test(value)?"'":'') + value.replaceAll('"','""') + '"';
  };
  return [header.join(','), ...rows.map(a=>[a.project??a.goal,a.goal,a.task,a.employee,a.version,a.session,a.provider,a.account,a.requested,a.actual,a.status,
    new Date(a.started).toISOString(),a.finished===null ? null : new Date(a.finished).toISOString(),a.reserved,
    ...header.slice(14).map(k=>a.cost?.[k as keyof Spend])].map(quote).join(','))].join('\r\n')+'\r\n';
}

// Trusted adapter readings, never a public billing endpoint. Choose one basis
// per execution. Provider/account totals are observations only. Refunds are
// independent receipts, never negative usage or invented zeroes.
export interface Reading {
  id:string;session:string;type:'cumulative'|'delta'|'refund'|'aggregate';
  seq:number;spend?:Spend;micros?:number;
}
export function reconcileReadings(session:string,items:Reading[]) {
  identifier(session);check(items.length<=10000,'Too many readings in one reconciliation.');
  const ids=new Map<string,string>(),seq=new Set<number>();
  let mode:'delta'|'cumulative'|undefined;
  let charge:Spend|null=null,refund=0,observations=0;
  for(const r of [...items].sort((a,b)=>a.seq-b.seq)){
    only(r,['id','session','type','seq','spend','micros']);
    check(r.session===session,'Reading belongs to another attempt.');
    identifier(r.id);numberIn(r.seq,0,1e12);
    const key=digest(r);
    if(ids.has(r.id)){check(ids.get(r.id)===key,'Usage event changed on replay.');continue;}
    ids.set(r.id,key);
    if(r.type==='aggregate'){observations++;continue;}
    if(r.type==='refund'){
      refund+=numberIn(r.micros,1,1e12);
      check(Number.isSafeInteger(refund),'Refund out of range.');
      continue;
    }
    check(!seq.has(r.seq),'Conflicting usage sequence.');seq.add(r.seq);
    check(r.type==='delta'||r.type==='cumulative','Unknown observation basis.');
    check(!mode||mode===r.type,'Mixed reading types require reconciliation.');
    mode=r.type;
    check(r.spend,'Missing meter details.');
    const incoming=validateUsage(r.spend);
    if(!charge){charge={...incoming};continue;}
    check(charge.basis===incoming.basis,'Usage basis changed.');
    for(const k of ['input','cached','output','reasoning','computeMinutes','subscription','cashMicros','estimatedMicros'] as const){
      const before:number|null=charge[k],amount=incoming[k];
      if(mode==='cumulative'){
        if(before!==null&&amount!==null)check(amount>=before,'A cumulative meter reset must be reconciled separately.');
        charge[k]=amount;
      }else charge[k]=before===null||amount===null?null:before+amount;
    }
    validateUsage(charge);
  }
  if(refund){
    check(charge&&charge.cashMicros!==null&&refund<=charge.cashMicros,'Refund exceeds the known charge.');
    charge.cashMicros-=refund;
  }
  return {cost:charge,refund,observations,events:ids.size};
}
