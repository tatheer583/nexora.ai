import type { Actor, Attempt, BudgetDecision, Limits, TeamCommand, Totals, UsageDimension, UsageReport } from '../../shared/team';
import { usageTotals } from './ledger';
import {check,digest,numberIn,only} from './plan';
import type {TeamStore} from './store';

export const limitFields=['dailyMicros','monthlyMicros','companyMicros','projectMicros','runMicros','employeeMicros','modelMicros','headroomMicros'] as const;
function limits(p:Limits):Limits {
  return Object.fromEntries(limitFields.map(k=>[k,numberIn(p[k],0,1e12)])) as Limits;
}
export function reviewLimits(s:TeamStore,actor:Actor,input:Limits,issued=s.clock()):BudgetDecision {
  check(actor.id==='local-owner'&&actor.role==='owner','Only a local owner can review limits.');
  only(input,[...limitFields]);
  const requested=limits(input),current=limits(s.config().policy);
  check(limitFields.some(k=>requested[k]!==current[k]),'No change to review.');
  const expires=numberIn(issued,0,Number.MAX_SAFE_INTEGER-300000)+300000;
  check(issued<=s.clock()&&s.clock()<expires,'Budget approval expired. Review again.');
  const scope='Local independent work · USD micros · no external grants';
  const prior=s.query('SELECT digest FROM team_budget_changes WHERE workspace=? ORDER BY rowid DESC LIMIT 1',s.workspace)[0]?.digest;
  const fingerprint=digest(['budget-v1',s.workspace,actor.id,scope,current,requested,issued,expires,prior??'']);
  return {current,requested,issued,expires,scope,digest:fingerprint};
}
export function changeLimits(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'budget-accept'}>) {
  const review=reviewLimits(s,actor,cmd.requested,cmd.issued);
  check(cmd.digest===review.digest,'Budget approval changed. Review again.');
  const config=s.config();
  Object.assign(config.policy,review.requested);
  s.run('INSERT INTO team_budget_changes VALUES(?,?,?,?,?)',s.workspace,review.digest,s.clock(),actor.id,JSON.stringify(review));
  s.writeConfig(config);
  s.event(actor.id,'budget_changed','Local limits updated. External execution remains off.');
}
const dimensions:UsageDimension[]=['task','employee','model','provider','project','goal','day','activity','account'];
function groupKey(label:UsageDimension,a:Attempt,day:(ts:number)=>string){
  if(label==='day')return day(a.started);
  if(label==='model')return a.actual??'unconfirmed · '+a.requested;
  if(label==='project')return a.project??a.goal;
  if(label==='activity')return a.status==='expired'||a.status==='cancelled'?'interrupted':a.status==='blocked'?'blocked':a.activity??'unclassified';
  return a[label];
}
function groupRows(rows:Attempt[],label:UsageDimension,day:(ts:number)=>string) {
  const map=new Map<string,Attempt[]>();
  for(const row of rows){
    const key=groupKey(label,row,day);
    const items=map.get(key)??[];
    items.push(row);map.set(key,items);
  }
  return Array.from(map,([name,items])=>({name,values:usageTotals(items)}));
}
export function report(s:TeamStore,group:UsageDimension,goal?:string):UsageReport{
  check(dimensions.includes(group),'Choose a supported usage grouping.');
  const at=s.clock(),zone=s.db.getWorkspace(s.workspace)!.timezone,p=s.config().policy;
  const cal=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const day=(stamp:number)=>cal.format(stamp);
  const date=day(at);
  const args=goal?[s.get('goals',goal).id]:[];
  const rows=s.rows('attempts',goal?'AND goal=?':'',...args);
  const total=usageTotals(rows);
  const today=usageTotals(rows.filter(a=>day(a.started)===date));
  const month=usageTotals(rows.filter(a=>day(a.started).slice(0,7)===date.slice(0,7)));
  const warnings:string[]=[];
  const warn=(name:string,v:Totals,max:number)=>{
    const n=v.cashMicros+v.pending+v.unpricedReserve;
    if(n>max)warnings.push(name+' · above the configured limit');
    else if(n&&n+p.headroomMicros>=max)warnings.push(name+' · no headroom for more paid work');
    else if(max>0&&n+p.headroomMicros>=max*.8)warnings.push(name+' · at least 80% committed');
  };
  warn('Company',total,p.companyMicros);warn('Day',today,p.dailyMicros);warn('Month',month,p.monthlyMicros);
  const budgets={goal:p.runMicros,employee:p.employeeMicros,model:p.modelMicros,project:p.projectMicros};
  for(const [field,limit] of Object.entries(budgets)){
    for(const row of groupRows(rows,field as UsageDimension,day)){
      warn(field+' '+row.name,row.values,limit);
      if(warnings.length>=40)break;
    }
  }
  if(total.unknown)warnings.push('Unpriced work retains its reservation.');
  if(total.overshoot)warnings.push('Settled charges exceeded their reservations.');
  const open=s.rows('tasks',"AND status IN ('queued','blocked','retry_wait','running','leased')"+(goal?' AND goal=?':''),...args);
  const priced=open.every(t=>t.spec.maxCashMicros!==null&&t.spec.profile.engine==='local');
  const forecast={pendingTasks:open.length,maximumMicros:priced?open.reduce((n,t)=>n+(t.spec.maxCashMicros??0),0):null,
    basis:priced?'Verified local templates only. Additional provider charge is zero. Machine costs excluded.':'Insufficient pricing coverage.'};
  return {total,today,month,asOf:at,zone,groups:groupRows(rows,group,day),warnings,forecast};
}
export function groupedExport(s:TeamStore,group:UsageDimension,format:string,goal?:string){
  const data=report(s,group,goal);
  if(format==='json')return JSON.stringify(data,null,2);
  check(format==='csv','Choose csv or json.');
  const columns=Object.keys(data.total) as (keyof Totals)[];
  return [[group,...columns].join(','),...data.groups.map(({name,values})=>{
    const value=name.replaceAll('"','""');
    const cell='"'+(/^[\s]*[=+@-]/.test(value)?"'":'')+value+'"';
    return [cell,...columns.map(k=>values[k])].join(',');
  })].join('\r\n')+'\r\n';
}
