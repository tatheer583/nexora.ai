import test from 'node:test';
import assert from 'node:assert/strict';
import * as nx from '../dist/main/core-exports.mjs';
import {makeTeam,output} from './team-fixture.mjs';

test('a worker cannot commit after the workspace owner role is removed',t=>{
  const f=makeTeam(t);
  f.launch();
  const [a]=f.team.claim();
  const worker=f.team.begin(a);
  f.db.conn.prepare("UPDATE workspaces SET role='viewer' WHERE id=?").run(f.ws.id);
  assert.throws(()=>f.team.complete(a,output(worker)),/paused|permission|changed/);
  assert.equal(f.team.claim().length,0);
  const s=f.team.store(f.ws.id);
  assert.equal(s.rows('files').length,0);
  assert.equal(s.rows('attempts').filter(a=>a.finished===null).length,0);
});
test('pausing a sibling cannot hide a blocked dependency or leave it permanently queued',t=>{
  const f=makeTeam(t);
  const id=f.launch().id;
  const [a,b]=f.team.claim();
  f.team.begin(a); f.team.begin(b);
  f.team.fail(a,new Error('simulated'));
  f.policy({paused:true});
  f.policy({paused:false});
  assert.equal(f.state().goals[0].status,'blocked');
  f.cmd({op:'retry',goal:id});
  assert.ok(f.state().tasks.every(t=>t.status==='queued'));
});
test('a typed worker failure cannot leak a credential into a reason or a replay log',t=>{
  const f=makeTeam(t);f.launch();
  const [a]=f.team.claim();f.team.begin(a);
  f.team.fail(a,new nx.TeamError('api_key=fake-fixture-rejected'));
  assert.doesNotMatch(JSON.stringify(f.state()),/fake-fixture-rejected/);
});
test('a backward clock jump cannot keep a disconnected leader alive for hours',t=>{
  const f=makeTeam(t);
  f.launch();
  const [a]=f.team.claim();
  const old=f.team.begin(a);
  f.advance(-8*3600*1000);
  const replacement=new nx.TeamEngine(f.db,{clock:f.clock});
  const claims=replacement.claim();
  assert.equal(claims.length,2);
  assert.ok(claims[0].epoch>a.epoch);
  assert.throws(()=>f.team.complete(a,output(old)),/Stale/);
  replacement.stop();
});

test('quota hints delay one attempt, permission failures block immediately and no raw error can cause a retry',t=>{
  const f=makeTeam(t);
  f.launch();
  const [a,b]=f.team.claim();
  f.team.begin(a);f.team.begin(b);
  f.team.fail(a,new nx.WorkerFault('quota',f.clock()+4200));
  f.team.fail(b,new nx.WorkerFault('auth'));
  assert.equal(f.state().tasks.find(t=>t.id===a.task).status,'retry_wait');
  assert.equal(f.state().tasks.find(t=>t.id===b.task).status,'blocked');
  f.advance(4199);
  assert.equal(f.team.claim().length,0);
  f.advance(1);
  const [retry]=f.team.claim();
  assert.equal(retry.task,a.task);
  f.team.begin(retry);
  f.team.fail(retry,new nx.WorkerFault('transient'));
  assert.equal(f.state().tasks.find(t=>t.id===a.task).status,'blocked');
  const plan=(e,j=0)=>nx.failurePlan(e,10,1,100000,j).at;
  assert.equal(plan(new Error('retry_after:1')),null);
  assert.equal(plan(new nx.WorkerFault('project')),null);
  assert.equal(plan(new nx.WorkerFault('quota')),null);
  assert.ok(plan(new nx.WorkerFault('transient'),0)<plan(new nx.WorkerFault('transient'),1));
});

test('busy database: a second writer fails without a partial plan and can recover on the same trigger',async t=>{
  const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'queue-writers-'));
  const file=path.join(dir,'copy.db');
  try{
    const first=new nx.DesktopDatabase(file);
    const id=first.ensureDefaultWorkspace().id;
    const second=new nx.DesktopDatabase(file);
    try{
      const owner=nx.localOwner(id);
      const team=new nx.TeamEngine(second);
      team.command(owner,{op:'policy',patch:{enabled:true}});
      const work={brief:structuredClone(nx.SAMPLE_BRIEF)};
      const req={op:'execute',trigger:'recovered',work,digest:team.command(owner,{op:'plan',work}).digest};
      second.conn.exec('PRAGMA busy_timeout=1');
      first.conn.exec('BEGIN IMMEDIATE');
      assert.throws(()=>team.command(owner,req),/busy|locked/);
      assert.equal(team.command(owner,{op:'state'}).goals.length,0);
      first.conn.exec('ROLLBACK');
      assert.equal(team.command(owner,req).duplicate,false);
      assert.equal(team.command(owner,req).duplicate,true);
      assert.equal(team.command(owner,{op:'state'}).tasks.length,3);
      team.stop();
    }finally{second.close();first.close();}
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});}
});
test('SIMULATED eight-hour recovery: forced leader loss, delayed wake, one child, late write, interrupted worker, idle and restart',async t=>{
  const f=makeTeam(t);
  const id=f.launch('initial',{...f.work,deadlineMs:86400000}).id;
  f.policy({schedules:true});
  const input={name:'Wake once',mode:'once',goal:id,zone:'UTC',start:'2026-12-30T04:30',missed:'coalesce'};
  const issue=f.cmd({op:'schedule-preview',input});
  f.cmd({op:'schedule-add',input,issued:issue.issued,digest:issue.digest});
  const [a,b]=f.team.claim();
  const old=f.team.begin(a);
  f.team.complete(b,output(f.team.begin(b)));
  f.advance(5*3600000);
  const replacement=new nx.TeamEngine(f.db,{clock:f.clock});
  const lease=replacement.claim();
  assert.equal(f.state().goals.length,2);
  const recovered=lease.find(l=>l.task===a.task);
  assert.ok(recovered);
  assert.throws(()=>f.team.complete(a,output(old)),/Stale/);
  replacement.complete(recovered,output(replacement.begin(recovered)));
  replacement.stop();
  const next=new nx.TeamEngine(f.db,{clock:f.clock});
  f.advance(2000);
  const ready=next.claim();
  assert.equal(ready.filter(l=>l.workspace===f.ws.id&&f.state(id).tasks.some(t=>t.id===l.task&&t.key==='review')).length,1);
  for(const item of ready)next.fail(item,new nx.WorkerFault('permission'));
  f.advance(3600000-2000);
  f.policy({paused:true});f.policy({paused:false});
  const all=f.state().goals;
  for(const g of all)if(g.status!=='expired')f.cmd({op:'stop',goal:g.id});
  const before=f.state().attempts.length;
  for(let i=0;i<120;i++){f.advance(60000);assert.deepEqual(next.claim(),[]);}
  assert.equal(f.clock()-Date.UTC(2026,11,30,1),8*3600000);
  assert.equal(f.state().goals.length,2);
  assert.equal(f.state().attempts.length,before);
  assert.ok(f.state().attempts.every(a=>a.finished!==null));
  next.stop();
});
test('emergency pause under load aborts current work, prevents late writes and persists on reopen',async t=>{
  const arrivals=Promise.withResolvers(),aborts=Promise.withResolvers();
  let active=0,stopped=0;
  const f=makeTeam(t,{execute:async w=>new Promise((_,reject)=>{
    w.signal.addEventListener('abort',()=>{if(++stopped===2)aborts.resolve();reject(Error('cancelled'));},{once:true});
    if(++active===2)arrivals.resolve();
  })});
  for(let n=0;n<12;n++)f.launch('burst-'+n);
  const done=f.team.drain();
  await arrivals.promise;
  f.policy({paused:true});
  await aborts.promise;await done;
  const state=f.state();
  assert.equal(state.files.length,0);
  assert.equal(state.attempts.length,2);
  assert.ok(state.attempts.every(a=>a.status==='cancelled'));
  f.team.stop();
  const resumed=new nx.TeamEngine(f.db,{clock:f.clock});
  assert.deepEqual(resumed.claim(),[]);
  assert.equal(f.state().policy.paused,true);
  resumed.stop();
});
