import test from 'node:test';
import assert from 'node:assert/strict';
import * as nx from '../dist/main/core-exports.mjs';
import { makeTeam } from './team-fixture.mjs';

function setup(t) {
  const f = makeTeam(t);
  f.policy({paperclip:true});
  const calls = [];
  const endpoint = 'http://127.0.0.1:3100';
  const transport = {async request(req) {
    const route = new URL(req.url).pathname;
    calls.push([req.method,route]);
    if (route === '/api/health') return {status:200, body:{status:'ok',serverVersion:'2026.1221.0'}};
    if (route === '/api/projects/pr1') return {status:200, body:{id:'pr1',companyId:'tenant1'}};
    if (route === '/api/openapi.json') return {status:200,body:{paths:{'/heartbeat-runs/{runId}':{get:{}}}}};
    if (route === '/api/heartbeat-runs/r1') return {status:200, body:{id:'r1',status:'succeeded',companyId:'tenant1'}};
    return {status:404,body:{}};
  }};
  const store=f.team.store(f.ws.id);
  const probe = (options={})=>nx.probeAndConfigurePaperclip({
    store,actor:f.actor,endpoint,paperclipCompanyId:'tenant1',paperclipProjectId:'pr1',transport,...options,
  });
  const bind=(localId,overrides={})=>f.cmd({op:'bridge-bind',kind:'run',localId,remoteId:'r1',authority:'paperclip',...overrides});
  return {...f, store, transport, calls, probe, bind};
}

test('a real queue claim respects resource ownership even when the bridge is later disabled', async t=>{
  const f=setup(t);
  await f.probe();
  const goal=f.launch('one-dispatcher').id;
  const binding=f.bind(goal);
  assert.deepEqual(f.team.claim(),[]);
  assert.equal(f.state(goal).goals.find(row=>row.id===goal).status,'blocked');
  assert.equal(f.store.rows('attempts').length,0);
  f.policy({paperclip:false});
  assert.throws(()=>f.cmd({op:'retry',goal}),/Paperclip|authority/i);
  assert.deepEqual(f.team.claim(),[]);
  f.policy({paperclip:true});
  assert.throws(()=>f.cmd({op:'bridge-transfer',bindingId:binding.id,toAuthority:'nexora',reason:'Verify outcome first'}));
  await nx.reconcileRemoteBinding({store:f.store,bindingId:binding.id,transport:f.transport});
  f.cmd({op:'bridge-transfer',bindingId:binding.id,toAuthority:'nexora',reason:'Remote work has ended'});
  f.cmd({op:'retry',goal});
  assert.equal(f.team.claim().length,2);
});

test('an active local lease must be released before handing its work to a remote executor',async t=>{
  const f=setup(t);
  await f.probe();
  const goal=f.launch('in-progress').id;
  const [lease]=f.team.claim();
  assert.ok(lease);
  assert.throws(()=>f.bind(goal),/active|leased|running/i);
  assert.equal(f.cmd({op:'bridge-status'}).bindingsCount,0);
});

test('Paperclip requires a healthy selected project and keeps server-side routing details local',async t=>{
  const f=setup(t);
  const cfg=await f.probe({credentialRef:'fixture_reference'});
  assert.equal(cfg.state,'connected_readonly');
  assert.deepEqual(f.calls,[['GET','/api/health'],['GET','/api/projects/pr1'],['GET','/api/openapi.json']]);
  const b=f.bind('g1');
  assert.throws(()=>f.bind('g1',{remoteId:'r2'}),/conflict/i);
  await assert.rejects(f.probe({paperclipCompanyId:'tenant2'}),/binding|project/i);
  for (const role of ['viewer','owner']){
    const status=f.team.command({id:'browser-fixture',role,workspace:f.ws.id},{op:'bridge-status'});
    assert.equal(status.bindingsCount,1);
    const activity=f.team.command({id:'browser-fixture',role,workspace:f.ws.id},{op:'state'});
    assert.ok(activity.events.filter(e=>e.type.startsWith('bridge_')).every(e=>!e.detail.includes('r1')));
    assert.doesNotMatch(JSON.stringify(status),/fixture_reference|127\.0\.0\.1|tenant1|pr1|"r1"/);
  }
  const result=await nx.reconcileRemoteBinding({store:f.store,bindingId:b.id,transport:f.transport});
  assert.equal(result.remoteStatus,'succeeded');
  assert.deepEqual(f.calls.at(-1),['GET','/api/heartbeat-runs/r1']);
  const lost=await nx.reconcileRemoteBinding({store:f.store,bindingId:b.id,
    transport:{async request(){throw Error('Lost connection');}}});
  assert.equal(lost.state,'unknown_remote');
  assert.equal(lost.remoteStatus,'unknown_remote');
  assert.throws(()=>f.cmd({op:'bridge-transfer',bindingId:b.id,toAuthority:'nexora',reason:'No proof'}));
  const before=f.calls.length;
  f.policy({paperclip:false});
  await assert.rejects(nx.reconcileRemoteBinding({store:f.store,bindingId:b.id,transport:f.transport}),/enable|disabled/i);
  assert.equal(f.calls.length,before);
});

test('a wrong project, a login page and a mid-probe opt-out cannot report a successful connection',async t=>{
  const f=setup(t);
  const wrong=await f.probe({paperclipCompanyId:'another-tenant'});
  assert.equal(wrong.state,'disconnected');
  assert.throws(()=>f.bind('g2'),/connect|probe|project/i);
  const login=await f.probe({transport:{async request(){return {status:200,body:'Sign in'}}}});
  assert.equal(login.state,'disconnected');
  let calls=0;
  await assert.rejects(f.probe({transport:{async request(req){
    calls++;
    f.policy({paperclip:false});
    return f.transport.request(req);
  }}}), /enable|disabled/i);
  assert.equal(calls,1);
  assert.equal(nx.readBridgeConfig(f.store).state,'disconnected');
});

test('late or unrelated remote run data cannot overwrite a newer binding',async t=>{
  const f=setup(t);
  await f.probe();
  const b=f.bind('goal-42');
  const reconcile=request=>nx.reconcileRemoteBinding({store:f.store,bindingId:b.id,transport:{request}});
  const other=await reconcile(async()=>({status:200,body:{id:'another-run',companyId:'tenant1',status:'succeeded'}}));
  assert.equal(other.state,'unknown_remote');
  await assert.rejects(reconcile(async req=>{
    nx.ingestPaperclipEvent(f.store,{eventId:'e1',origin:'paperclip',kind:'run_status',
      bindingRemoteId:b.remoteId,revision:1,causationId:'c1',emittedAt:f.clock(),payload:{status:'running'}});
    return f.transport.request(req);
  }),/changed|stale/i);
  assert.equal(nx.listBridgeBindings(f.store)[0].remoteStatus,'running');
});
