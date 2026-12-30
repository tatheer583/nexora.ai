import {randomUUID} from 'node:crypto';
import type { Actor, Routine, RoutineInput, RoutineReview, TeamCommand, TriggerKind, WakeResult, WorkRequest } from '../../shared/team';
import type { TeamStore } from './store';
import { buildPlan, check, digest, identifier, normalize, numberIn, only, safeText, TeamError } from './plan';
import { dueWindow, firstOccurrence, following, isQuiet, timed } from './calendar';

const eventKind:Partial<Record<TriggerKind,string>>={assignment:'handoff',completion:'accepted',comment:'owner_comment'};
const modes:TriggerKind[]=['once','daily','weekdays','weekly','assignment','completion','comment','manual','api','webhook'];
export type DispatchRoutine=(request:Extract<TeamCommand,{op:'execute'}>,project:string)=>{id:string;duplicate:boolean};
function eligible(s:TeamStore,actor:Actor) {
  const ws=s.db.getWorkspace(s.workspace),p=s.config().policy;
  check(actor.id==='local-owner'&&actor.role==='owner'&&ws?.role==='owner','Schedule changes require the local owner.');
  check(p.enabled&&p.schedules&&!p.paused&&!ws.globalPaused,'Enable schedules and resume work before starting.');
}
// Only repeat inputs from an explicit, non-recursive local plan. Never carry
// decisions, edited prices, comments, handoff data or worker history forward.
function template(s:TeamStore,goal:string){
  const g=s.get('goals',goal);
  check(!g.trigger.startsWith('rt:'),'A scheduled copy cannot seed another schedule.');
  const assignees:WorkRequest['assignees']={},overrides:WorkRequest['overrides']={};
  for(const step of g.plan.steps){
    assignees[step.key]=step.staff.id;
    if(step.reason==='Owner override')overrides[step.key]=step.profile.id;
  }
  const work=normalize({brief:g.plan.brief,priority:g.priority,deadlineMs:g.deadline-g.created,assignees,overrides});
  const plan=buildPlan(work,s.config());
  check(plan.digest===g.plan.digest,'The original plan changed. Review a fresh work order.');
  return {work,plan,project:g.project};
}
function seal(s:TeamStore,owner:string,body:Omit<RoutineReview,'digest'>){
  return digest(['routine-v1',s.workspace,owner,body.input,body.issued,body.expires,body.first,body.planDigest,'local-draft-only']);
}
export function schedulePreview(s:TeamStore,actor:Actor,raw:RoutineInput,issued=s.clock()):RoutineReview{
  eligible(s,actor);
  only(raw,['name','mode','zone','start','goal','missed','quiet']);
  const now=s.clock(),expires=numberIn(issued,0,Number.MAX_SAFE_INTEGER-300000)+300000;
  check(issued<=now&&now<expires,'Schedule review expired. Review again.');
  check(modes.includes(raw.mode)&&['skip','coalesce','last-three'].includes(raw.missed),'Unsupported schedule type or recovery policy.');
  const input:RoutineInput={goal:identifier(raw.goal),name:safeText(raw.name,72,'schedule name'),zone:safeText(raw.zone,70,'time zone'),
    mode:raw.mode,missed:raw.missed,...(raw.start===undefined?{}:{start:raw.start}),...(raw.quiet===undefined?{}:{quiet:raw.quiet})};
  const first=firstOccurrence(input,now);
  const {plan}=template(s,input.goal);
  const body={input,issued,expires,first,planDigest:plan.digest,staff:plan.steps.map(p=>p.staff.name+' · v'+p.staff.version),company:plan.brief.company};
  return {...body,digest:seal(s,actor.id,body)};
}
export function addRoutine(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'schedule-add'}>){
  const p=schedulePreview(s,actor,cmd.input,cmd.issued);
  check(p.digest===cmd.digest,'Schedule changed. Review again.');
  check(!s.query('SELECT 1 FROM team_routines WHERE workspace=? AND digest=?',s.workspace,p.digest).length,'This schedule decision was already used.');
  check(s.query("SELECT 1 FROM team_routines WHERE workspace=? AND state NOT IN ('retired','finished') LIMIT 40",s.workspace).length<40,
    'Retire unused schedules before adding more.');
  const project=s.get('goals',p.input.goal).project;
  const r:Routine={...p,id:randomUUID(),workspace:s.workspace,project,revision:1,owner:actor.id,created:s.clock(),
    state:'active',next:p.first,last:null,lastJob:null,reason:p.first===null?'Waiting for an authorized event.':'Waiting for its first occurrence.',cursor:s.seq()};
  s.run('INSERT INTO team_routines VALUES(?,?,?,?,?,?,?,?,?)',s.workspace,r.id,r.input.goal,r.revision,
    r.state,r.next,r.input.mode,r.digest,JSON.stringify(r));
  s.event(actor.id,'routine_approved',r.input.name+' · '+r.input.mode,r.input.goal);
  return r;
}
function save(s:TeamStore,r:Routine){
  const prior=r.revision++;
  check(s.run('UPDATE team_routines SET revision=?,state=?,next=?,body=? WHERE workspace=? AND id=? AND revision=?',
    r.revision,r.state,r.next,JSON.stringify(r),s.workspace,r.id,prior).changes===1,'Schedule changed. Refresh first.');
}
export function controlRoutine(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'schedule-control'}>){
  check(actor.id==='local-owner'&&actor.role==='owner','Only the local owner can change a routine.');
  const r=s.get('routines',cmd.id);
  check(r.revision===cmd.revision&&r.state!=='retired'&&r.state!=='finished','Schedule changed. Refresh first.');
  if(cmd.action==='resume'){
    eligible(s,actor);
    check(r.state==='paused','Review a fresh schedule for blocked work.');
    check(r.digest===seal(s,actor.id,r)&&template(s,r.input.goal).plan.digest===r.planDigest,'Review a fresh schedule.');
    r.cursor=s.seq();
    if(r.next!==null&&r.next<s.clock())r.next=following(r.input,s.clock());
    r.state=timed(r.input.mode)&&r.next===null?'finished':'active';
    r.reason='Resumed. Events during a manual pause are skipped.';
  }else if(cmd.action==='pause'){
    check(r.state==='active','Only active schedules can pause.');
    r.state='paused';r.reason='Paused by owner. Already queued work is separate.';
  }else{
    check(cmd.action==='retire','Invalid schedule change.');
    r.state='retired';r.next=null;r.reason='Retired. Existing orders are retained.';
  }
  save(s,r);
  s.event(actor.id,'routine_control',r.input.name+' · '+r.state,r.input.goal);
  return r;
}

function launch(s:TeamStore,r:Routine,event:string,when:number,dispatch:DispatchRoutine):WakeResult {
  const now=s.clock(),key=digest([r.id,event]);
  const [past]=s.query('SELECT job,reason FROM team_occurrences WHERE workspace=? AND routine=? AND event=?',s.workspace,r.id,key);
  if(past)return {job:past.job?String(past.job):null,duplicate:true,reason:String(past.reason)};
  check(r.state==='active','Routine unavailable. Review its status.');
  const recent=s.query('SELECT 1 FROM team_occurrences WHERE workspace=? AND routine=? AND at>? LIMIT 3',s.workspace,r.id,now-60000);
  check(recent.length<3,'Routine rate limit. Review recent runs before retrying.');
  let job:string|null=null;
  if(isQuiet(now,r.input)||isQuiet(when,r.input))r.reason='Skipped during quiet hours.';
  else{
    check(r.workspace===s.workspace&&r.owner==='local-owner'&&r.digest===seal(s,r.owner,r),'Schedule authorization changed.');
    const {work,plan,project}=template(s,r.input.goal);
    check(plan.digest===r.planDigest&&project===r.project,'Plan or workspace changed. Review a new schedule.');
    const result=dispatch({op:'execute',work,digest:plan.digest,trigger:'rt:'+key},project);
    job=result.id;r.lastJob=job;r.reason='Created a local order. Review its results separately.';
  }
  r.last=when;
  s.run('INSERT INTO team_occurrences VALUES(?,?,?,?,?,?)',s.workspace,r.id,key,now,job,r.reason);
  s.event('supervisor','routine_fire',r.input.name+' · '+r.reason,r.input.goal);
  return {job,duplicate:false,reason:r.reason};
}
export function wake(s:TeamStore,id:string,event:string,kind:'manual'|'api'|'webhook',dispatch:DispatchRoutine){
  const ws=s.db.getWorkspace(s.workspace),p=s.config().policy;
  check(ws?.role==='owner'&&!ws.globalPaused&&p.enabled&&p.schedules&&!p.paused,'Schedules disabled or paused.');
  const r=s.get('routines',id);
  check(['manual','api','webhook'].includes(kind)&&r.input.mode===kind,'Event type not authorized for this schedule.');
  const result=launch(s,r,kind+':'+identifier(event),s.clock(),dispatch);
  if(!result.duplicate)save(s,r);
  return result;
}
export function comment(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'comment'}>){
  const g=s.get('goals',cmd.goal),id=identifier(cmd.id),text=safeText(cmd.text,1500,'note');
  const [prior]=s.query('SELECT author,goal,body FROM team_comments WHERE workspace=? AND id=?',s.workspace,id);
  if(prior){
    check(prior.author===actor.id&&prior.goal===g.id&&prior.body===text,'Comment ID already used.');
    return;
  }
  const [last]=s.query('SELECT body FROM team_comments WHERE workspace=? AND goal=? ORDER BY rowid DESC LIMIT 1',s.workspace,g.id);
  if(last?.body===text)return;
  s.run('INSERT INTO team_comments VALUES(?,?,?,?,?,?)',s.workspace,id,g.id,s.clock(),actor.id,text);
  s.event(actor.id,'owner_comment','Owner added a note.',g.id);
}
function collect(s:TeamStore,r:Routine,dispatch:DispatchRoutine){
  const now=s.clock(),kind=eventKind[r.input.mode];
  if(kind){
    // Only owner commands on the bound original goal can cause an event run.
    // Neither a worker status nor a comment on a scheduled child is an input.
    const events=s.query("SELECT id,at FROM team_events WHERE workspace=? AND goal=? AND type=? AND id>? AND (actor='local-owner' OR actor LIKE 'browser-%') ORDER BY id DESC LIMIT 3",
      s.workspace,r.input.goal,kind,r.cursor);
    if(!events.length)return;
    r.cursor=Number(events[0].id);
    const selected=events.slice(0,r.input.missed==='last-three'?3:1).reverse()
      .filter(e=>r.input.missed!=='skip'||now-Number(e.at)<60000);
    if(!selected.length)r.reason='Skipped stale event after the service resumed.';
    for(const e of selected)launch(s,r,'event:'+e.id,Number(e.at),dispatch);
  }else{
    if(r.next===null||r.next>now)return;
    const window=dueWindow(r.input,r.next,now);
    for(const at of window.slots)launch(s,r,'time:'+at,at,dispatch);
    if(!window.slots.length)r.reason='Skipped quiet or missed time.';
    r.last=window.last;r.next=window.next;
    if(r.next===null)r.state='finished';
  }
  save(s,r);
  s.event('supervisor','routine_checked',r.input.name+' · '+r.reason,r.input.goal);
}
// Entered only inside the queue leader's write transaction. A routine's changes,
// queue insert, wake receipt and next cursor either all commit or all roll back.
export function tickRoutines(s:TeamStore,dispatch:DispatchRoutine) {
  const now=s.clock();
  const due=s.rows('routines',`AND state='active' AND
    (next<=? OR mode IN ('assignment','completion','comment')) ORDER BY next LIMIT 40`,now);
  for(const r of due){
    try{s.db.transaction(()=>collect(s,r,dispatch));}
    catch(e){
      if(!(e instanceof TeamError))throw e;
      const fresh=s.get('routines',r.id);
      fresh.state='blocked';fresh.reason=e.message;
      save(s,fresh);
      s.event('supervisor','routine_blocked',e.message,r.input.goal);
    }
  }
}
