import { randomUUID } from 'node:crypto';
import type { Actor, Policy, Reply, Staff, TeamCommand, WorkOrder } from '../../shared/team';
import { buildPlan, check, digest, identifier, normalize, numberIn, only, rules, safeText, TeamError } from './plan';
import { TeamQueue } from './queue';
import { decide, editReview } from './review';
import { usageExport } from './ledger';
import type { TeamStore } from './store';

export const localOwner = (workspace:string):Actor => ({id:'local-owner',role:'owner',workspace});
const readOps = new Set(['state','file','usage','plan','ask']);
const ok={ok:true} as const;

export class TeamEngine extends TeamQueue {
  command<C extends TeamCommand>(actor:Actor,cmd:C):Reply<C> {
    check(!!cmd && typeof cmd==='object' && typeof cmd.op==='string','Missing action.');
    const result=()=>this.perform(actor,cmd);
    // A consistent read snapshot never elects a leader or enqueues work.
    return this.db.transaction(result, readOps.has(cmd.op)) as Reply<C>;
  }
  private perform(actor:Actor,cmd:TeamCommand):unknown {
    const s=this.store(identifier(actor.workspace)), ws=this.db.getWorkspace(s.workspace);
    check(ws && ['viewer','owner','admin','manager','member','reviewer'].includes(actor.role),'Company access denied.');
    identifier(actor.id);
    const config=s.config();
    switch(cmd.op) {
      case 'state': return s.snapshot(actor,cmd);
      case 'file': return s.file(cmd.id);
      case 'usage': return usageExport(cmd.goal?s.rows('attempts','AND goal=?',s.get('goals',cmd.goal).id):s.rows('attempts'),cmd.format);
      case 'ask':
      case 'plan': return buildPlan(cmd.work,config);
    }
    check(actor.role==='owner' && ws.role==='owner','Owner permission required.');
    if(cmd.op==='policy')return this.configure(s,actor,cmd.patch);
    if(cmd.op==='stop'){
      const g=s.get('goals',cmd.goal);
      if(g.status==='cancelled')return ok;
      this.cancelGoal(s,g,'Stopped by owner.');
      s.event(actor.id,'cancelled',g.reason,g.id);return ok;
    }
    check(config.policy.enabled,'Enable independent work in this company first.');
    if(cmd.op==='staff')return this.updateStaff(s,actor,cmd);
    check(!ws.globalPaused && !config.policy.paused,'Work is paused. Resume first.');
    switch (cmd.op) {
      case 'execute': {
        const trigger=identifier(cmd.trigger),input=normalize(cmd.work);
        const requestHash=digest(input);
        const [old]=s.query('SELECT id,request_hash FROM team_goals WHERE workspace=? AND trigger_id=?',s.workspace,trigger);
        if(old) {
          check(old.request_hash===requestHash,'Request ID was already used for different work.');
          return {id:old.id,duplicate:true};
        }
        const plan=buildPlan(input,config);
        check(plan.digest===cmd.digest,'Plan changed. Review the new plan before running.');
        check(s.query("SELECT id FROM team_goals WHERE workspace=? AND status IN ('running','queued','blocked','retry_wait') LIMIT 100",s.workspace).length<100,
          'Queue full. Resolve or stop existing work.');
        const now=this.clock(),id=randomUUID();
        const goal:WorkOrder={workspace:s.workspace,id,trigger,created:now,updated:now,priority:input.priority!,
          project:id,revision:1,deadline:now+input.deadlineMs!,plan,status:'queued',reason:'Waiting for a local worker.'};
        s.createGoal(goal,requestHash);
        for(const spec of plan.steps) s.createTask({id:randomUUID(),goal:id,revision:1,key:spec.key,status:'queued',
          fence:0,session:null,owner:'',leaseUntil:0,attempt:0,started:null,finished:null,nextAt:now,
          reason:spec.depends.length?'Waiting for the catalog and quote.':'Ready.',spec});
        s.event(actor.id,'queued','Approved plan with two independent tasks and a review.',id);
        return {id,duplicate:false};
      }
      case 'retry': {
        const g=s.get('goals',cmd.goal);
        check(g.status==='blocked' && this.clock()<g.deadline,'Only a blocked, unexpired run can retry.');
        const tasks=s.rows('tasks',"AND goal=? AND status='blocked'",g.id);
        check(tasks.length,'No blocked steps.');
        for(const t of tasks) {
          check(t.attempt<2,'Attempt limit reached. Start a reviewed new plan.');
          const emp=config.staff.find(p=>p.id===t.spec.staff.id);
          check(emp?.active&&emp.version===t.spec.staff.version,'Assignment changed. Start a new plan.');
          t.status='queued';t.reason='Owner requested retry.';t.nextAt=this.clock();s.task(t);
        }
        g.status='queued';g.reason='Waiting for local execution.';s.goal(g);
        s.event(actor.id,'retry','Retry authorized for blocked steps.',g.id);
        return ok;
      }
      case 'decide': decide(s,actor,cmd);return ok;
      case 'edit': editReview(s,actor,cmd);return ok;
      default:throw new TeamError('Unsupported action.');
    }
  }
  private configure(s:TeamStore, actor:Actor, patch:Partial<Policy>) {
    const cfg=s.config();
    only(patch,Object.keys(rules));
    check(Object.keys(patch).length>0,'Empty policy.');
    for(const [k,v] of Object.entries(patch)) {
      if(typeof rules[k as keyof Policy]==='boolean')check(typeof v==='boolean','Expected a setting switch.');
      else if(k==='concurrency')numberIn(v,1,4);
      else numberIn(v,0,1e12);
    }
    check(patch.strict!==false,'Remote costs are not enabled for independent work.');
    check(patch.schedules!==true,'Schedules require separate authorization.');
    check(patch.web===undefined || actor.id==='local-owner','Only the local owner can change browser access.');
    Object.assign(cfg.policy,patch);
    if(!cfg.policy.enabled || cfg.policy.paused)this.hold(s,cfg.policy.enabled?'Paused by owner.':'Independent mode disabled.');
    s.writeConfig(cfg);s.event(actor.id,'policy','Updated '+Object.keys(patch).join(', '));
    return ok;
  }
  private updateStaff(s:TeamStore, actor:Actor, cmd:Extract<TeamCommand,{op:'staff'}>) {
    const cfg=s.config();
    const person=cfg.staff.find(p=>p.id===cmd.id);
    check(person && person.version===cmd.version,'Employee settings changed. Refresh first.');
    only(cmd.patch,['active','name','maxMs','profile','brief']);
    const p:Partial<Staff> = cmd.patch;
    if(p.active!==undefined)check(typeof p.active==='boolean','Invalid employee status.');
    if(p.name!==undefined)p.name=safeText(p.name,60,'employee name');
    if(p.brief!==undefined)p.brief=safeText(p.brief,500,'responsibility');
    if(p.maxMs!==undefined)numberIn(p.maxMs,1000,120000);
    if(p.profile!==undefined)check(person.allowed.includes(p.profile),'Unapproved profile.');
    check(Object.keys(p).length>0,'Specify a change.');
    this.hold(s,'Employee changed. Review assignments.',person.id);
    Object.assign(person,p);person.version++;
    s.writeConfig(cfg);
    s.event(actor.id,'staff','Updated '+person.id+' · revision '+person.version);
    return ok;
  }
}
