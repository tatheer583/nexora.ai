import { randomUUID } from 'node:crypto';
import type { Artifact, Attempt, WorkItem, WorkOrder } from '../../shared/team';
import type { DesktopDatabase } from '../db';
import { failurePlan } from './failure';
import { expireHires } from './roster';
import { TeamStore } from './store';
import { assertLocalDispatchAllowed } from './paperclip-bridge';
import { check, digest, selectProfile } from './plan';
import { capacity, LOCAL_USAGE } from './ledger';
import { requestReview, expire, invalidate } from './review';
import { captureLocal, pngViewport, type Capture } from './capture';
import { executor, renderLocal, verifyInputs, workInput, type Executor } from './deliverables';

export interface TeamOptions {
  clock?: ()=>number; capture?: Capture; execute?: Executor;
  maxParallel?: number; leaseMs?: number;
}
export interface Lease {
  workspace:string; session:string; worker:string; task:string; revision:number; fence:number; epoch:number;
}
const running = (t:WorkItem)=>t.status==='leased'||t.status==='running';
const terminal = (g:WorkOrder)=>['succeeded','cancelled','expired'].includes(g.status);
const activeQuery = "AND status IN ('leased','running')";
const pendingQuery = "AND status IN ('queued','running','blocked','retry_wait')";
export class TeamQueue {
  readonly clock:()=>number;
  private readonly execute:Executor;
  private readonly owner=randomUUID();
  private readonly maxParallel:number;
  private readonly leaseMs:number;
  private readonly active = new Map<string, {abort: AbortController; done:Promise<void>; lease:Lease}>();
  private epoch=0;
  private lastWorkspace='';
  private closed=false;
  private interval?: ReturnType<typeof setInterval>;
  private failures=0;
  constructor(readonly db:DesktopDatabase, options:TeamOptions={}) {
    this.clock=options.clock ?? Date.now;
    this.execute=options.execute ?? executor(options.capture ?? captureLocal);
    this.maxParallel=Math.max(1,Math.min(8,options.maxParallel ?? 4));
    this.leaseMs=options.leaseMs ?? 15000;
  }
  store(ws:string) { return new TeamStore(this.db,ws,this.clock); }

  private leader() {
    return this.db.conn.prepare('SELECT owner,epoch,until_ms FROM team_leader WHERE singleton=1').get();
  }
  private elect() {
    const now=this.clock(),prev=this.leader();
    const valid=!!prev&&Number(prev.until_ms)>now&&Number(prev.until_ms)<=now+this.leaseMs;
    if(valid&&prev?.owner!==this.owner)return false;
    const same=valid&&prev?.owner===this.owner;
    this.epoch=Number(prev?.epoch??0)+(same?0:1);
    if(!same || Number(prev?.until_ms)-now < this.leaseMs*0.7){
      this.db.conn.prepare('INSERT OR REPLACE INTO team_leader VALUES(1,?,?,?)').run(this.owner,this.epoch,now+this.leaseMs);
    }
    return true;
  }
  private authorized(s:TeamStore,t:WorkItem) {
    const g = s.get('goals',t.goal);
    const ids = [s.workspace,g.id,g.project,g.trigger,t.id,t.spec.staff.id];
    if(t.session) ids.push(t.session);
    if(t.spec.staff.sourceEmployee) ids.push(t.spec.staff.sourceEmployee);
    assertLocalDispatchAllowed(s,...ids);
    const cfg=s.config();
    const person=cfg.staff.find(p=>p.id===t.spec.staff.id);
    check(person && person.version===t.spec.staff.version && person.active,'Employee changed or suspended. Re-plan before running.');
    const {profile}=selectProfile(person,cfg.profiles,t.spec.requested);
    check(digest(profile)===digest(t.spec.profile),'Provider changed. Review the plan.');
    if(person.sourceEmployee) {
      const [emp]=s.query('SELECT active,revoked,version FROM employees WHERE workspace_id=? AND id=?',s.workspace,person.sourceEmployee);
      check(emp && emp.active && !emp.revoked && Number(emp.version)===person.version,'Employee access has changed.');
    }
  }

  private settle(s:TeamStore,t:WorkItem,status:Attempt['status']) {
    const a=s.get('attempts',t.session!);
    const invoked=a.status==='running';
    a.status=status;a.finished=this.clock();
    a.cost={...LOCAL_USAGE,computeMinutes:invoked?Math.max(0,a.finished-a.started)/60000:0};
    a.actual=invoked?t.spec.profile.model:null;
    s.attempt(a);
  }
  protected fence(s:TeamStore,t:WorkItem,status:WorkItem['status'],why:string) {
    if(running(t)) this.settle(s,t,status==='retry_wait'?'expired':status==='queued'?'cancelled':status);
    const old=t.fence;
    t.fence++; t.owner=''; t.leaseUntil=0; t.status=status;t.reason=why;t.finished=this.clock();
    s.task(t,old);
    this.active.get(t.session??'')?.abort.abort();
    s.event('supervisor',status,why,t.goal,t.id);
  }
  protected cancelGoal(s:TeamStore,g:WorkOrder,reason:string,expired=false) {
    check(!terminal(g),'Goal already closed.');
    for (const t of s.rows('tasks','AND goal=?',g.id)) {
      if(t.status!=='succeeded' && t.status!=='cancelled')this.fence(s,t,expired?'expired':'cancelled',reason);
    }
    invalidate(s,g);
    g.status=expired?'expired':'cancelled';g.reason=reason;s.goal(g);
  }
  protected hold(s:TeamStore,reason:string,person?:string) {
    for(const t of s.rows('tasks',activeQuery)) {
      if(person && t.spec.staff.id!==person)continue;
      if(person){this.block(s,t,reason);continue;}
      this.fence(s,t,'queued',reason);
      const g=s.get('goals',t.goal);
      const [blocked]=s.rows('tasks',"AND goal=? AND status='blocked' ORDER BY rowid LIMIT 1",g.id);
      g.status=blocked?'blocked':'queued';g.reason=blocked?.reason??reason;s.goal(g);
    }
  }
  protected tick(_s:TeamStore) {}
  private recover(s:TeamStore) {
    const now=this.clock();
    expire(s);expireHires(s);
    const ws=this.db.getWorkspace(s.workspace)!;
    const policy=s.config().policy;
    if (!policy.enabled || policy.paused || ws.globalPaused || ws.role!=='owner') {
      this.hold(s,ws.role==='owner'?'Paused by owner.':'Owner permission changed.');
      return false;
    }
    for(const g of s.rows('goals',pendingQuery+" AND json_extract(body,'$.deadline')<=?",now)) {
      this.cancelGoal(s,g,'Run deadline reached.',true);
    }
    for (const t of s.rows('tasks', activeQuery)) {
      try {this.authorized(s,t);}
      catch { this.block(s,t,'Authorization changed. Re-plan with an active employee.');continue; }
      const executionLimit=(t.started??0)+t.spec.staff.maxMs;
      // A lost local worker whose lease ended first was interrupted. Time spent
      // asleep does not prove a running worker exceeded its execution limit.
      const lostFirst=t.owner!==this.owner&&t.leaseUntil<executionLimit&&t.leaseUntil<=now;
      if(!lostFirst&&now >= executionLimit) {
        this.block(s,t,'Task time limit reached. Review before retrying.'); continue;
      }
      if(t.leaseUntil<=now || t.owner!==this.owner || (t.started??0)>now) {
        if(t.attempt>=2) {this.block(s,t,'Repeated interruption. Owner review needed.');continue;}
        t.nextAt=now;
        this.fence(s,t,'retry_wait','Local attempt interrupted. Recovered by current leader.');
      } else if(this.active.has(t.session!) && t.leaseUntil-now < this.leaseMs*0.7) {
        t.leaseUntil=now+this.leaseMs;
        s.task(t);
      }
    }
    if(policy.schedules&&ws.role==='owner')this.tick(s);
    return true;
  }

  protected block(s:TeamStore,t:WorkItem,why:string) {
    this.fence(s,t,'blocked',why);
    const g=s.get('goals',t.goal);
    g.status='blocked';g.reason=why;s.goal(g);
    for(const dep of s.rows('tasks','AND goal=?',g.id)){
      if(dep.spec.depends.includes(t.key)&&dep.status==='queued'){
        dep.status='blocked';dep.reason='Waiting for '+t.spec.title+'.';s.task(dep);
      }
    }
  }

  private claimOne(s:TeamStore):Lease|undefined {
    const cfg=s.config(), now=this.clock(), live=s.rows('tasks',activeQuery);
    if(live.length>=cfg.policy.concurrency)return;
    const ws=this.db.getWorkspace(s.workspace)!;
    // Bounded priority boost. A lower-priority job eventually outranks a fresh one.
    const ready=s.query(`SELECT t.body FROM team_tasks t JOIN team_goals g ON g.workspace=t.workspace AND g.id=t.goal
      WHERE t.workspace=? AND t.status IN ('queued','retry_wait') AND t.due<=?
      AND g.status IN ('queued','running','blocked','retry_wait')
      ORDER BY (g.priority*60000-json_extract(g.body,'$.created')) DESC,t.rowid`,s.workspace,now);
    for(const row of ready){
      const t=JSON.parse(String(row.body)) as WorkItem;
      const g=s.get('goals',t.goal);
      if(t.spec.depends.length){
        const tasks=s.rows('tasks','AND goal=?',t.goal);
        if(!t.spec.depends.every(key=>tasks.some(parent=>parent.key===key&&parent.status==='succeeded')))continue;
      }
      if(live.filter(active=>active.spec.staff.id===t.spec.staff.id).length>=t.spec.staff.concurrency ||
         live.filter(active=>active.spec.profile.instance===t.spec.profile.instance).length>=t.spec.profile.concurrency)continue;
      try { this.authorized(s,t); }
      catch (e) {
        this.block(s,t,e instanceof Error && e.message.includes('Paperclip')
          ? e.message : 'Assignment no longer authorized. Review employees and plan again.');
        continue;
      }
      const a:Attempt={session:randomUUID(),task:t.id,goal:g.id,project:g.project,activity:t.key==='review'?'review':'work',employee:t.spec.staff.id,version:t.spec.staff.version,
        revision:t.revision,fence:t.fence+1,requested:t.spec.profile.model,actual:null,provider:t.spec.profile.instance,
        account:t.spec.profile.account,host:'local',started:now,finished:null,status:'leased',cost:null,reserved:t.spec.maxCashMicros??0};
      try {
        check(t.spec.maxCashMicros!==null,'Cost unknown.');
        const alerts=capacity(s.rows('attempts'),a,cfg.policy,now,ws.timezone);
        if(alerts.length)s.event('supervisor','budget_warning','80% threshold: '+alerts.join(', '),g.id,t.id);
      } catch {this.block(s,t,'Review budget, pricing and timezone before retrying.');continue;}
      const old=t.fence;
      t.fence=a.fence;t.attempt++;t.session=a.session;t.started=now;t.finished=null;t.leaseUntil=now+this.leaseMs;
      t.owner=this.owner;t.status='leased';t.reason='Claimed by the local service.';
      s.task(t,old);s.start(a);
      g.status='running';g.reason=t.spec.title;s.goal(g);
      s.event(t.spec.staff.id,'leased',t.spec.title,g.id,t.id);
      return {workspace:s.workspace,session:a.session,task:t.id,revision:t.revision,fence:t.fence,worker:this.owner,epoch:this.epoch};
    }
  }

  // All active claims are fenced. Neither timers nor a second app instance can
  // turn a stale response into files, charges or an approval.
  claim():Lease[] {
    if(this.closed)return [];
    return this.db.transaction(()=>{
      const scopes=this.db.conn.prepare('SELECT workspace FROM team_config ORDER BY workspace').all().map(r=>String(r.workspace));
      if(!scopes.length || !this.elect())return [];
      const pivot=scopes.indexOf(this.lastWorkspace)+1;
      const stores=[...scopes.slice(pivot),...scopes.slice(0,pivot)].map(ws=>this.store(ws)).filter(s=>this.recover(s));
      const leases:Lease[]=[];
      let free=this.maxParallel-Number(this.db.conn.prepare("SELECT count(*) AS n FROM team_tasks WHERE status IN ('leased','running')").get()?.n);
      while(free>0){
        const start=leases.length;
        for(const s of stores){
          const item=this.claimOne(s);
          if(!item)continue;
          leases.push(item);this.lastWorkspace=s.workspace;
          if(--free===0)break;
        }
        if(start===leases.length)break;
      }
      return leases;
    });
  }
  private current(lease:Lease,stage:'running'|'leased') {
    const s=this.store(lease.workspace),t=s.get('tasks',lease.task),g=s.get('goals',t.goal);
    const leader=this.leader(),now=this.clock();
    check(leader?.owner===this.owner && lease.worker===this.owner && lease.epoch===leader.epoch && Number(leader.until_ms)>now &&
      t.owner===this.owner && t.status===stage && t.leaseUntil>now && t.session===lease.session && t.revision===lease.revision &&
      t.fence===lease.fence && !terminal(g) && g.deadline>now && now<(t.started??0)+t.spec.staff.maxMs,'Stale attempt.');
    const policy=s.config().policy;
    const ws=this.db.getWorkspace(s.workspace);
    check(ws?.role==='owner'&&policy.enabled&&!policy.paused&&!ws.globalPaused&&now>=(t.started??0),'Team paused.');
    this.authorized(s,t);
    return {s,t,g};
  }
  begin(lease:Lease) {
    return this.db.transaction(()=>{
      const {s,t,g}=this.current(lease,'leased');
      const a=s.get('attempts',lease.session);
      a.status='running';s.attempt(a);
      t.status='running';t.reason='Working locally.';s.task(t);
      s.event(t.spec.staff.id,'running',t.spec.title,t.goal,t.id);
      const inputs=s.rows('files','AND goal=?',g.id).filter(f=>t.spec.depends.length>0).map(f=>s.file(f.id));
      return {session:lease.session,task:t.id,workspace:s.workspace,project:g.project,step:t.spec,brief:g.plan.brief,inputs};
    });
  }
  complete(lease:Lease, files:Artifact[]) {
    return this.db.transaction(()=>{
      const {s,t,g}=this.current(lease,'running');
      const expected=t.spec.expected;
      check(files.length===expected.length && expected.every(n=>files.some(f=>f.name===n)),'Missing worker evidence.');
      if(t.key!=='review'){
        check(digest(files)===digest(renderLocal(workInput(t.key,g.plan.brief))),'Unverified worker output.');
      }else{
        const inputs=s.rows('files','AND goal=?',g.id).map(f=>s.file(f.id));
        const verified=verifyInputs(g.plan.brief,inputs);
        const checks=JSON.parse(files.find(f=>f.name==='checks.json')!.content);
        check(checks.quoteFils===verified.amount && checks.arithmetic==='passed' && checks.catalog==='passed' &&
          checks.inputs.length===inputs.length && inputs.every(f=>checks.inputs.some((i:Record<string,string>)=>i.name===f.name&&i.sha256===f.sha256)),
          'Reviewer did not verify this revision.');
        const image=files.find(f=>f.name==='mobile.png')!;
        check(image.encoding==='base64' && image.mime==='image/png' && checks.viewport===pngViewport(Buffer.from(image.content,'base64')),
          'Invalid mobile evidence.');
      }
      for(const file of files)s.put(t,file);
      this.settle(s,t,'succeeded');
      t.status='succeeded';t.finished=this.clock();t.leaseUntil=0;t.reason='Verified output saved.';s.task(t);
      s.event(t.spec.staff.id,'succeeded',files.map(f=>f.name).join(', '),g.id,t.id);
      if(t.key==='review'){
        const [proposal]=s.rows('files',"AND goal=? AND name='proposal.md'",g.id);
        requestReview(s,g,s.file(proposal.id).content,g.plan.totalFils);
      }else{
        const others=s.rows('tasks','AND goal=?',g.id);
        const blocked=others.find(o=>o.status==='blocked');
        g.status=blocked?'blocked':others.some(running)?'running':'queued';
        g.reason=blocked?.reason??(g.status==='running'?'Waiting for the other employee.':'Ready for the next step.');
        s.goal(g);
      }
    });
  }
  fail(lease:Lease,error:unknown) {
    this.db.transaction(()=>{
      const s=this.store(lease.workspace);
      const [t]=s.rows('tasks','AND id=?',lease.task);
      if(!t||!running(t))return;
      try {this.current(lease,t.status==='running'?'running':'leased');}
      catch {return;} // recovery alone may resolve expired, revoked or superseded attempts
      const g=s.get('goals',t.goal);
      const resolution=failurePlan(error,this.clock(),t.attempt,g.deadline);
      if(resolution.at!==null){
        t.nextAt=resolution.at;
        const why='Retry after '+new Date(t.nextAt).toISOString()+'. '+resolution.reason;
        this.fence(s,t,'retry_wait',why);
        if(g.status!=='blocked'){g.status='retry_wait';g.reason=why;s.goal(g);}
      }else this.block(s,t,resolution.reason);
    });
  }
  pump() {
    const claims=this.claim();
    // Stop our worker when another process pauses or cancels it. Settlement
    // still requires a live fence even if the signal arrives late.
    for(const {lease,abort} of this.active.values()){
      const row=this.db.conn.prepare("SELECT 1 FROM team_attempts WHERE workspace=? AND id=? AND status IN ('leased','running')").get(lease.workspace,lease.session);
      if(!row || this.leader()?.owner!==this.owner)abort.abort();
    }
    for(const lease of claims) {
      const abort=new AbortController();
      const done=Promise.resolve().then(async()=>{
        if(this.closed || abort.signal.aborted)return;
        const work=this.begin(lease);
        const result=await this.execute({...work,signal:abort.signal});
        if(!this.closed&&!abort.signal.aborted)this.complete(lease,result);
      }).catch(err=>{
        if(!this.closed){
          try { this.fail(lease,err); }
          catch { /* Storage unavailable. The outstanding lease remains recoverable. */ }
        }
      }).finally(()=>{this.active.delete(lease.session);});
      this.active.set(lease.session,{abort,done,lease});
    }
    return claims.length;
  }
  async drain() {
    // Keep renewals alive while waiting for a slow renderer, even for a one-shot CLI call.
    const transient=!this.interval;
    if(transient)this.start();
    try {
      while(!this.closed){
        this.pump();
        if(!this.active.size)break;
        await Promise.race([...this.active.values()].map(a=>a.done));
      }
    } finally {
      if(transient){clearInterval(this.interval);this.interval=undefined;}
    }
  }
  get stopped(){return this.closed;}
  start() {
    if(this.interval || this.closed)return;
    this.interval=setInterval(()=>{
      try {this.pump();this.failures=0;}
      catch {
        if(++this.failures>=3){
          try {this.stop();} catch { /* A missing DB will recover on a fresh start. */ }
        }
      }
    },500);
    this.interval.unref();
  }
  stop() {
    if(this.closed)return;
    this.closed=true;clearInterval(this.interval);
    for(const {abort} of this.active.values())abort.abort();
    this.db.transaction(()=>{
      if(this.leader()?.owner!==this.owner)return;
      for(const r of this.db.conn.prepare('SELECT workspace FROM team_config').all()){
        this.hold(this.store(String(r.workspace)),'Local service closed. Ready to resume.');
      }
      this.db.conn.prepare("UPDATE team_leader SET owner='',until_ms=0 WHERE owner=?").run(this.owner);
    });
  }
}
