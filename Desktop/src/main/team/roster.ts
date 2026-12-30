import { randomUUID } from 'node:crypto';
import type { Actor, Hire, Staff, StaffVersion, TeamCommand } from '../../shared/team';
import { check, digest, identifier, numberIn, only, safeText, selectProfile, type TeamConfig } from './plan';
import type { TeamStore } from './store';

function employee(cfg:TeamConfig,id:string,version?:number){
  const staff=cfg.staff.find(s=>s.id===identifier(id));
  check(staff && (version===undefined || staff.version===version),'Employee settings changed. Refresh first.');
  return staff;
}
function tree(cfg:TeamConfig){
  const lookup=new Map(cfg.staff.map(p=>[p.id,p]));
  for(const staff of cfg.staff){
    if(staff.revoked)continue;
    const visited=new Set([staff.id]);
    let current=staff;
    while(current.manager!=='planner'){
      const parent=lookup.get(current.manager);
      check(parent&&!parent.revoked,'Choose an available manager. Move direct reports before revoking a manager.');
      check(!visited.has(parent.id),'Reporting cycle. Choose a different manager.');
      visited.add(parent.id);
      check(visited.size<=6,'Too many reporting levels.');
      current=parent;
    }
  }
}
function saveVersion(s:TeamStore,row:StaffVersion){
  s.run('INSERT OR IGNORE INTO team_staff_versions VALUES(?,?,?,?)',s.workspace,row.record.id,row.record.version,JSON.stringify(row));
}
export function history(s:TeamStore,id:string):StaffVersion[]{
  const current=employee(s.config(),id);
  const rows=s.query('SELECT body FROM team_staff_versions WHERE workspace=? AND employee=? ORDER BY version DESC LIMIT 60',s.workspace,id)
    .map(r=>JSON.parse(String(r.body)) as StaffVersion);
  if(!rows.length)return [{record:current,action:'initial',actor:'system',at:0}];
  return rows;
}
export function testStaff(s:TeamStore,id:string) {
  const cfg=s.config(),person=employee(cfg,id);
  const {profile}=selectProfile(person,cfg.profiles,undefined,'offline-'+person.duty);
  return {status:'profile_checked',instance:profile.instance,model:profile.model,invoked:false};
}
export function updatePerson(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'staff'|'staff-control'}>){
  const cfg=s.config(),p=employee(cfg,cmd.id,numberIn(cmd.version,1,1e8));
  saveVersion(s,{at:0,actor:'system',action:'initial',record:p});
  let action='edit';
  if(cmd.op==='staff-control'){
    action=cmd.action;
    if(action==='revoke'){
      check(!p.revoked,'Already revoked.');
      p.revoked=true;p.active=false;
    }else if(action==='restore'){
      check(p.revoked,'Only revoked employees can be restored.');
      p.revoked=false;p.active=false;
    }else{
      check(action==='rollback'&&!p.revoked,'Restore the employee before rollback.');
      const [row]=s.query('SELECT body FROM team_staff_versions WHERE workspace=? AND employee=? AND version=?',
        s.workspace,p.id,numberIn(cmd.target,1,p.version-1));
      check(row,'No such version.');
      const old=(JSON.parse(String(row.body)) as StaffVersion).record;
      check(old.id===p.id && old.duty===p.duty && p.allowed.includes(old.profile),'Review historical profile permissions.');
      // Never restore deprecated tools, permissions, access tokens or activity.
      Object.assign(p,{name:old.name,brief:old.brief,profile:old.profile,maxMs:old.maxMs,manager:old.manager,
        concurrency:old.concurrency,pinned:old.pinned??false,active:false});
    }
  }else{
    check(!p.revoked,'Employee revoked. Restore first.');
    const patch=cmd.patch;
    only(patch,['active','name','maxMs','profile','brief','manager','pinned','concurrency']);
    check(Object.keys(patch).length,'Specify a change.');
    if('active' in patch){check(typeof patch.active==='boolean','Invalid employee status.');p.active=patch.active;}
    if('pinned' in patch){
      check(typeof patch.pinned==='boolean','Invalid pin.');
      p.pinned=patch.pinned;
      if(Object.keys(patch).length===1){
        s.writeConfig(cfg);
        s.event(actor.id,'staff',p.id+(p.pinned?' pinned':' unpinned'));
        return false;
      }
    }
    if('name' in patch)p.name=safeText(patch.name,60,'employee name');
    if('brief' in patch)p.brief=safeText(patch.brief,500,'responsibility');
    if('maxMs' in patch)p.maxMs=numberIn(patch.maxMs,1000,120000);
    if('concurrency' in patch)p.concurrency=numberIn(patch.concurrency,1,4);
    if('manager' in patch)p.manager=identifier(patch.manager);
    if('profile' in patch){
      check(p.allowed.includes(identifier(patch.profile)),'Unapproved profile.');
      p.profile=patch.profile!;
    }
    if(p.active)selectProfile(p,cfg.profiles);
  }
  check(!cfg.staff.some(o=>o.id!==p.id&&o.name.toLowerCase()===p.name.toLowerCase()),'Choose a unique employee name.');
  tree(cfg);
  p.version++;
  saveVersion(s,{at:s.clock(),actor:actor.id,action,record:p});
  s.writeConfig(cfg);
  s.event(actor.id,'staff',action+' · '+p.id+' · version '+p.version);
  return true;
}

function hireDigest(r:Hire){
  return digest([r.workspace,r.id,r.action,r.source,r.version,r.proposer,r.proposal,r.created,r.expires]);
}
export function propose(s:TeamStore,actor:Actor,id:string,name:string):Hire {
  const cfg=s.config(),p=employee(cfg,id);
  check(!p.revoked,'Cannot copy a revoked assignment.');
  check(cfg.staff.length<40 && s.rows('hires',"AND state='pending'").length<20,'Resolve outstanding requests or review the team size.');
  const profile='offline-'+p.duty;
  const proposal:Staff={id:randomUUID(),name:safeText(name,60,'name'),active:false,duty:p.duty,
    profile,manager:'planner',brief:p.brief,primary:false,version:1,tools:[p.duty],sourceEmployee:null,
    maxMs:p.maxMs,allowed:[profile],concurrency:1,memory:'assigned-inputs'};
  const now=s.clock();
  const r:Hire={id:randomUUID(),workspace:s.workspace,proposer:actor.id,source:p.id,version:p.version,proposal,action:'create_inactive_staff',
    digest:'',created:now,expires:now+86400000,state:'pending'};
  r.digest=hireDigest(r);
  s.run('INSERT INTO team_hires VALUES(?,?,?,?)',s.workspace,r.id,r.state,JSON.stringify(r));
  s.event(actor.id,'hire_proposed','Inactive hire requested for '+p.duty+'.');
  return r;
}
export function expireHires(s:TeamStore){
  for(const request of s.rows('hires',"AND state='pending' AND json_extract(body,'$.expires')<=?",s.clock())){
    request.state='expired';
    s.run("UPDATE team_hires SET state='expired',body=? WHERE workspace=? AND id=?",JSON.stringify(request),s.workspace,request.id);
    s.event('supervisor','hire_expired','A pending staffing request expired.');
  }
}
export function decideHire(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'decide-hire'}>){
  const r=s.get('hires',cmd.id);
  check(r.state==='pending','This request is no longer current.');
  check(r.expires>s.clock(),'Staff request expired.');
  check(r.workspace===s.workspace&&cmd.digest===r.digest&&r.digest===hireDigest(r)&&typeof cmd.accept==='boolean','Request changed.');
  if(cmd.accept){
    const cfg=s.config();
    const original=employee(cfg,r.source,r.version);
    check(!original.revoked&&cfg.staff.length<40,'Staff permissions changed.');
    check(!cfg.staff.some(p=>p.name.toLowerCase()===r.proposal.name.toLowerCase()),'An employee already uses this name.');
    cfg.staff.push(r.proposal);
    tree(cfg);
    saveVersion(s,{at:s.clock(),actor:actor.id,action:'created',record:r.proposal});
    s.writeConfig(cfg);
  }
  r.state=cmd.accept?'accepted':'rejected';r.decidedAt=s.clock();r.decidedBy=actor.id;
  s.run('UPDATE team_hires SET state=?,body=? WHERE workspace=? AND id=?',r.state,JSON.stringify(r),s.workspace,r.id);
  s.event(actor.id,'hire_'+r.state,'Staffing request '+r.state+'. No new access enabled.');
}
