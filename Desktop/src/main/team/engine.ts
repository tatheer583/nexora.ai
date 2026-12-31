import { randomUUID } from 'node:crypto';
import type { Actor, Policy, Reply, Handoff, TeamCommand, WorkOrder } from '../../shared/team';
import { buildPlan, check, digest, identifier, normalize, numberIn, only, rules, safeText, selectProfile, TeamError } from './plan';
import { decideHire, history, propose, testStaff, updatePerson } from './roster';
import { addRoutine, comment, controlRoutine, schedulePreview, tickRoutines, wake, type DispatchRoutine } from './routines';
import { TeamQueue } from './queue';
import { decide, editReview } from './review';
import { report,groupedExport,limitFields,reviewLimits,changeLimits } from './accounting';
import { buildRuntimeCatalog } from './adapters';
import { codingJobView, grantView, decideStoredCodingMerge, listStoredCodingJobs, listStoredProjectGrants, revokeStoredProjectGrant, saveStoredProjectGrant } from './coding-worker';
import { buildEvidenceTrace, buildMorningDigest, dryRunQuote } from './evidence';
import { assertLocalDispatchAllowed, bindPaperclipResource, listBridgeBindings, listBridgeOutbox, probeAndConfigurePaperclip, readBridgeConfig, reconcileRemoteBinding, transferBridgeAuthority } from './paperclip-bridge';
import { applyPhoneNotesImport, previewPhoneNotesImport } from './phone-import';
import { applyCompanyImport, controlSkill, dryRunCompanyImport, exportCompanyPreview, listSkills, previewSkillImport, saveSkillDraft, type CompanyPortabilityBundle } from './portability';
import { runRoutingBenchmark } from './routing';
import { usageExport } from './ledger';
import type { TeamStore } from './store';

export const localOwner = (workspace:string):Actor => ({id:'local-owner',role:'owner',workspace});
const readOps = new Set(['state','file','usage','plan','ask','history','test-staff','schedule-preview','report','budget-review','adapters','benchmark','digest','evidence','dry-run','skills','skill-preview','export-company','import-company-preview','coding-state','bridge-status','phone-import-preview']);
const routingPolicies = new Set(['quality','balanced','economy','private_local','pinned']);
const ok={ok:true} as const;

export class TeamEngine extends TeamQueue {
  command<C extends TeamCommand>(actor:Actor,cmd:C):Reply<C> {
    check(!!cmd && typeof cmd==='object' && typeof cmd.op==='string','Missing action.');
    check(cmd.op!=='bridge-probe' && cmd.op!=='bridge-reconcile','Use commandAsync for network bridge operations.');
    const result=()=>this.perform(actor,cmd);
    // A consistent read snapshot never elects a leader or enqueues work.
    return this.db.transaction(result, readOps.has(cmd.op)) as Reply<C>;
  }
  async commandAsync<C extends TeamCommand>(actor:Actor,cmd:C):Promise<Reply<C>> {
    check(!!cmd && typeof cmd==='object' && typeof cmd.op==='string','Missing action.');
    if(cmd.op==='bridge-probe'){
      const s=this.store(identifier(actor.workspace));
      return (await probeAndConfigurePaperclip({
        store:s, actor, endpoint:cmd.endpoint,
        paperclipCompanyId:cmd.paperclipCompanyId, paperclipProjectId:cmd.paperclipProjectId,
        credentialRef:cmd.credentialRef??null,
      })) as unknown as Reply<C>;
    }
    if(cmd.op==='bridge-reconcile'){
      const s=this.store(identifier(actor.workspace));
      check(actor.role==='owner' && actor.id==='local-owner','Only the local owner can reconcile bridge bindings.');
      return (await reconcileRemoteBinding({store:s, bindingId:cmd.bindingId})) as unknown as Reply<C>;
    }
    return this.command(actor,cmd);
  }
  private routineDispatch(s:TeamStore):DispatchRoutine{
    return (cmd,project)=>this.perform(localOwner(s.workspace),cmd,project) as {id:string;duplicate:boolean};
  }
  protected override tick(s:TeamStore){tickRoutines(s,this.routineDispatch(s));}
  receiveHook(workspace:string,id:string,event:string){
    const s=this.store(identifier(workspace));
    return this.db.transaction(()=>wake(s,id,event,'webhook',this.routineDispatch(s)));
  }
  private perform(actor:Actor,cmd:TeamCommand,scheduledProject?:string):unknown {
    const s=this.store(identifier(actor.workspace)), ws=this.db.getWorkspace(s.workspace);
    check(ws && ['viewer','owner','admin','manager','member','reviewer'].includes(actor.role),'Company access denied.');
    identifier(actor.id);
    const config=s.config();
    switch(cmd.op) {
      case 'state': return s.snapshot(actor,cmd);
      case 'file': return s.file(cmd.id);
      case 'report':return report(s,cmd.group,cmd.goal);
      case 'usage':
        if(cmd.group!==undefined)return groupedExport(s,cmd.group,cmd.format,cmd.goal);
        return usageExport(cmd.goal?s.rows('attempts','AND goal=?',s.get('goals',cmd.goal).id):s.rows('attempts'),cmd.format);
      case 'ask':
      case 'plan': return buildPlan(cmd.work,config);
      case 'dry-run': return dryRunQuote(cmd.work,config);
      case 'adapters': return buildRuntimeCatalog();
      case 'benchmark': return runRoutingBenchmark();
      case 'digest': return buildMorningDigest(s);
      case 'evidence': return buildEvidenceTrace(s,cmd.goal);
      case 'skills': return listSkills(s);
      case 'coding-state': return {
        grants: listStoredProjectGrants(s).map(grant => grantView(grant,actor)),
        jobs: listStoredCodingJobs(s).map(job => codingJobView(job,actor,s.clock())),
      };
      case 'bridge-status': {
        const local = actor.id === 'local-owner' && actor.role === 'owner' && ws.role === 'owner';
        const cfg = local ? readBridgeConfig(s) : null;
        const bindings = listBridgeBindings(s);
        const outbox = listBridgeOutbox(s);
        return {
          enabled: config.policy.paperclip,
          config: cfg ? {
            endpoint: cfg.endpoint, serverVersion: cfg.serverVersion, credentialRef: cfg.credentialRef,
            paperclipCompanyId: cfg.paperclipCompanyId, paperclipProjectId: cfg.paperclipProjectId,
            mode: cfg.mode, state: cfg.state, capabilities: cfg.capabilities, lastHealthAt: cfg.lastHealthAt, lastError: cfg.lastError,
          } : null,
          bindingsCount: bindings.length,
          conflictsCount: bindings.filter(b => b.state === 'conflict' || b.state === 'unknown_remote').length,
          pendingOutboxCount: outbox.filter(o => o.state === 'pending' || o.state === 'unknown_remote').length,
          bindings: local ? bindings : [],
        };
      }
    }
    check(actor.role==='owner' && ws.role==='owner','Owner permission required.');
    if(cmd.op==='export-company')return exportCompanyPreview(s);
    if(cmd.op==='skill-preview')return previewSkillImport(s.workspace,cmd.input);
    if(cmd.op==='skill-draft')return saveSkillDraft(s,actor,cmd.input);
    if(cmd.op==='skill-control')return controlSkill(s,actor,cmd);
    if(cmd.op==='import-company-preview')return dryRunCompanyImport(s,cmd.bundle as CompanyPortabilityBundle,cmd.conflictPolicy);
    if(cmd.op==='import-company-apply')return applyCompanyImport(s,actor,cmd.bundle as CompanyPortabilityBundle,cmd.conflictPolicy,cmd.digest);
    if(cmd.op==='grant-create')return saveStoredProjectGrant(s,actor,cmd.input);
    if(cmd.op==='grant-revoke')return revokeStoredProjectGrant(s,actor,cmd.id);
    if(cmd.op==='merge-decide')return codingJobView(decideStoredCodingMerge(s,actor,cmd),actor,s.clock());
    if(cmd.op==='bridge-bind')return bindPaperclipResource({store:s,actor,kind:cmd.kind,localId:cmd.localId,remoteId:cmd.remoteId,authority:cmd.authority});
    if(cmd.op==='bridge-transfer')return transferBridgeAuthority({store:s,actor,bindingId:cmd.bindingId,toAuthority:cmd.toAuthority,reason:cmd.reason});
    if(cmd.op==='phone-import-preview')return previewPhoneNotesImport(s,cmd.items,cmd.conflictPolicy);
    if(cmd.op==='phone-import-apply')return applyPhoneNotesImport(s,actor,cmd.items,cmd.conflictPolicy,cmd.digest);
    if(cmd.op==='history')return history(s,cmd.id);
    if(cmd.op==='test-staff')return testStaff(s,cmd.id);
    if(cmd.op==='budget-review')return reviewLimits(s,actor,cmd.requested);
    if(cmd.op==='budget-accept'){changeLimits(s,actor,cmd);return ok;}
    if(cmd.op==='policy')return this.configure(s,actor,cmd.patch);
    if(cmd.op==='schedule-control')return controlRoutine(s,actor,cmd);
    if(cmd.op==='stop'){
      const g=s.get('goals',cmd.goal);
      if(g.status==='cancelled')return ok;
      this.cancelGoal(s,g,'Stopped by owner.');
      s.event(actor.id,'cancelled',g.reason,g.id);return ok;
    }
    check(config.policy.enabled,'Enable independent work in this company first.');
    if(cmd.op==='staff'||cmd.op==='staff-control'){
      if(updatePerson(s,actor,cmd))this.hold(s,'Employee changed. Review assignments.',cmd.id);
      return ok;
    }
    check(!ws.globalPaused && !config.policy.paused,'Work is paused. Resume first.');
    switch (cmd.op) {
      case 'schedule-preview':return schedulePreview(s,actor,cmd.input);
      case 'schedule-add':return addRoutine(s,actor,cmd);
      case 'wake':
        check((cmd.mode==='api'&&actor.id.startsWith('browser-'))||(cmd.mode==='manual'&&actor.id==='local-owner'),'Trigger origin denied.');
        return wake(s,cmd.id,cmd.event,cmd.mode,this.routineDispatch(s));
      case 'comment':comment(s,actor,cmd);return ok;
      case 'propose-hire': return propose(s,actor,cmd.id,cmd.name);
      case 'decide-hire': decideHire(s,actor,cmd);return ok;
      case 'reassign': return this.reassign(s,actor,cmd);
      case 'execute': {
        const trigger=identifier(cmd.trigger),input=normalize(cmd.work);
        check(trigger.startsWith('rt:')===!!scheduledProject,'Reserved request ID.');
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
          project:scheduledProject??id,revision:1,deadline:now+input.deadlineMs!,plan,status:'queued',reason:'Waiting for a local worker.'};
        s.createGoal(goal,requestHash);
        for(const spec of plan.steps) s.createTask({id:randomUUID(),goal:id,revision:1,key:spec.key,status:'queued',
          fence:0,session:null,owner:'',leaseUntil:0,attempt:0,started:null,finished:null,nextAt:now,
          reason:spec.depends.length?'Waiting for the catalog and quote.':'Ready.',spec});
        s.event(actor.id,'queued','Approved plan with two independent tasks and a review.',id);
        return {id,duplicate:false};
      }
      case 'retry': {
        const g=s.get('goals',cmd.goal);
        assertLocalDispatchAllowed(s,s.workspace,g.id,g.trigger,g.project);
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
      if(k==='routingPolicy')check(typeof v==='string'&&routingPolicies.has(v),'Choose a supported routing policy.');
      else if(typeof rules[k as keyof Policy]==='boolean')check(typeof v==='boolean','Expected a setting switch.');
      else if(k==='concurrency')numberIn(v,1,4);
      else numberIn(v,0,1e12);
    }
    check(!limitFields.some(k=>Object.hasOwn(patch,k)),'Review budget changes separately before confirming.');
    check(patch.strict!==false,'Remote costs are not enabled for independent work.');
    check(patch.schedules===undefined||actor.id==='local-owner','Only the local owner can change schedules.');
    check(patch.web===undefined || actor.id==='local-owner','Only the local owner can change browser access.');
    for(const flag of ['providerWrites','remoteAccess','paperclip','experimental','routingLearning','routingPolicy'] as const){
      check(patch[flag]===undefined || actor.id==='local-owner','Only the local owner can change runtime policy.');
    }
    Object.assign(cfg.policy,patch);
    if(!cfg.policy.enabled || cfg.policy.paused)this.hold(s,cfg.policy.enabled?'Paused by owner.':'Independent mode disabled.');
    s.writeConfig(cfg);s.event(actor.id,'policy','Updated '+Object.keys(patch).join(', '));
    return ok;
  }
  private reassign(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'reassign'}>){
    const cfg=s.config(),t=s.get('tasks',cmd.task),g=s.get('goals',t.goal);
    check(t.revision===cmd.revision && t.fence===cmd.fence,'Assignment changed. Refresh first.');
    check(['queued','blocked','running','leased','retry_wait'].includes(t.status)&&
      ['queued','blocked','running','retry_wait'].includes(g.status)&&this.clock()<g.deadline,'Step already closed or expired.');
    const staff=cfg.staff.find(p=>p.id===cmd.employee);
    check(staff?.duty===t.key,'Choose a specialist with the right skill.');
    check(staff.id!==t.spec.staff.id||staff.version!==t.spec.staff.version,'Select a different employee or updated version.');
    const selected=selectProfile(staff,cfg.profiles);
    const reason=safeText(cmd.reason,300,'reason');
    const files=s.rows('files','AND goal=?',g.id);
    for(const f of files)s.file(f.id);
    const tasks=s.rows('tasks','AND goal=?',g.id);
    const revision=t.revision+1;
    check(revision<=12,'Too many handoffs. Review the original brief.');
    const used=s.rows('attempts','AND goal=?',g.id).reduce((sum,a)=>sum+(a.cost?.cashMicros??a.reserved),0);
    const handoff:Handoff={
      id:randomUUID(),workspace:s.workspace,goal:g.id,task:t.id,at:s.clock(),revision,
      from:t.spec.staff.id,to:staff.id,actor:actor.id,reason,scope:[...staff.tools],
      remainingMicros:Math.max(0,cfg.policy.runMicros-used),commit:null,
      files:files.map(({id,name,sha256})=>({id,name,sha256})),
      completed:tasks.filter(step=>step.status==='succeeded').map(step=>step.key),
      references:[g.plan.digest],openQuestions:tasks.filter(x=>x.status==='blocked').map(x=>x.reason),
      pendingEffects:[],next:'Run the reassigned step in a fresh session and wait for verification.',
    };
    this.fence(s,t,'cancelled','Previous assignment withdrawn.');
    const prior=t.revision;
    t.revision=revision;t.attempt=0;t.session=null;t.started=null;t.finished=null;t.nextAt=this.clock();
    t.spec={...t.spec,staff,...selected,reason:'Owner reassignment'};
    t.status='queued';t.reason='New assignment approved.';s.task(t,t.fence,prior);
    s.run('INSERT INTO team_handoffs VALUES (?,?,?,?,?,?)',s.workspace,handoff.id,g.id,t.id,revision,JSON.stringify(handoff));
    for(const other of tasks){
      if(other.spec.depends.includes(t.key)&&other.status==='blocked'&&!other.attempt){
        other.status='queued';other.reason='Waiting for reassigned inputs.';s.task(other);
      }
    }
    g.status='queued';g.reason='Owner approved a new assignment.';s.goal(g);
    s.event(actor.id,'handoff','Revision '+revision+' assigned to '+staff.name+'.',g.id,t.id);
    return ok;
  }
}
