import type { RoutineInput, TriggerKind } from '../../shared/team';
import {check, only, TeamError} from './plan';

const minute=60_000;
const day=1440*minute;
const cache=new Map<string,Intl.DateTimeFormat>();
export const timed=(kind:TriggerKind)=>['once','daily','weekly','weekdays'].includes(kind);

function calendar(zone:string){
  check(typeof zone==='string' && /^[A-Za-z0-9+_\-/]{1,70}$/.test(zone),'Choose an IANA time zone.');
  let fmt=cache.get(zone);
  if(!fmt){
    try{
      fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',year:'numeric',
        month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
    }catch{throw new TeamError('Choose an available IANA time zone.');}
    if(cache.size>=32)cache.clear();
    cache.set(zone,fmt);
  }
  return fmt;
}
export function zonedMinute(at:number,zone:string){
  const parts=Object.fromEntries(calendar(zone).formatToParts(at).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}
function pseudo(local:string){
  check(typeof local==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(local),'Enter a local date and time with minutes.');
  const n=Date.parse(local+':00Z');
  check(Number.isFinite(n)&&new Date(n).toISOString().slice(0,16)===local,'Choose a real calendar date.');
  return n;
}
// Test the actual zone offsets on both sides of a transition. No host timezone
// dependencies. A fold resolves to its first instant; a gap has no occurrence.
export function resolveWallMinute(local:string,zone:string):number|null{
  const n=pseudo(local);
  const offsets=new Set([-2*day,-day/3,day/3,2*day].map(d=>pseudo(zonedMinute(n+d,zone))-(n+d)));
  const hits=[...offsets].map(o=>n-o).filter(t=>zonedMinute(t,zone)===local);
  return hits.length?Math.min(...hits):null;
}
function wallClock(time:string){
  check(typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'Quiet hours use HH:mm.');
  return time;
}
export function isQuiet(at:number,r:RoutineInput){
  if(!r.quiet)return false;
  const {from,until}=r.quiet;
  const here=zonedMinute(at,r.zone).slice(-5);
  return from<until ? here>=from&&here<until : here>=from||here<until;
}
export function firstOccurrence(r:RoutineInput,now:number){
  calendar(r.zone);
  if(r.quiet!==undefined){
    only(r.quiet,['from','until']);
    check(wallClock(r.quiet.from)!==wallClock(r.quiet.until),'Choose distinct quiet times.');
  }
  if(!timed(r.mode)){
    check(r.start===undefined,'Event routines do not have a scheduled time.');
    return null;
  }
  check(r.start,'Choose the first run.');
  const at=resolveWallMinute(r.start,r.zone);
  check(at!==null,'This minute is skipped by the time zone. Choose another time.');
  check(at>now&&at-now<=366*day,'Choose a future time within one year.');
  check(!isQuiet(at,r),'Choose a time outside quiet hours.');
  if(r.mode==='weekdays')check(![0,6].includes(new Date(pseudo(r.start)).getUTCDay()),'Choose a weekday for the first run.');
  return at;
}
export function following(r:RoutineInput,after:number):number|null{
  if(r.mode==='once'||!timed(r.mode))return null;
  const local=r.start!,anchor=pseudo(local),weekday=new Date(anchor).getUTCDay();
  const today=pseudo(zonedMinute(after,r.zone).slice(0,11)+local.slice(-5));
  for(let i=0;i<=14;i++){
    const stamp=Math.max(anchor,today)+day*i;
    const date=new Date(stamp);
    if(r.mode==='weekdays'&&[0,6].includes(date.getUTCDay()))continue;
    if(r.mode==='weekly'&&date.getUTCDay()!==weekday)continue;
    const n=resolveWallMinute(date.toISOString().slice(0,16),r.zone);
    if(n!==null&&n>after)return n;
  }
  throw new TeamError('Review the calendar and clock before resuming.');
}
// After a long sleep only the last three slots could possibly be eligible.
// Avoid work proportional to elapsed years, even after a large clock jump.
export function dueWindow(r:RoutineInput,first:number,now:number) {
  let next:number|null=first;
  if(r.mode!=='once'&&first<now-28*day)next=following(r,now-28*day);
  const slots:number[]=[];
  while(next!==null&&next<=now){
    check(slots.length<32,'Clock changed. Review this schedule.');
    slots.push(next);
    next=following(r,next);
  }
  const last=slots.at(-1)??null;
  const eligible=slots.filter(t=>!isQuiet(t,r)&&!isQuiet(now,r)&&(r.missed!=='skip'||now-t<minute));
  return {slots:eligible.slice(r.missed==='last-three'?-3:-1),last,next};
}
