import test from 'node:test';
import assert from 'node:assert/strict';
import * as nx from '../dist/main/core-exports.mjs';
import {makeTeam} from './team-fixture.mjs';
const now=Date.UTC(2026,11,31,23);
const policy={...nx.rules,dailyMicros:1000,monthlyMicros:1000,runMicros:1000,projectMicros:100,
  employeeMicros:1000,modelMicros:1000,companyMicros:1000};
const a={session:'s1',task:'data',goal:'first',project:'group',employee:'test',provider:'host',account:'local',
  requested:'a',actual:'a',reserved:80,cost:null,started:now,finished:null};
const measured={...nx.LOCAL_USAGE,basis:'measured',cashMicros:90,input:9,output:4,cached:5,reasoning:1};
test('scheduled orders share the project budget even across separate goal IDs and calendar windows',()=>{
  const prior={...a,cost:measured};
  const next={...a,session:'s2',goal:'next',reserved:20};
  assert.throws(()=>nx.capacity([prior],next,policy,now+86400000,'UTC'),/project/);
  assert.throws(()=>nx.capacity([prior],{...next,project:'other'},{...policy,companyMicros:100},now+86400000,'UTC'),/company/);
  assert.throws(()=>nx.capacity([prior],{...next,reserved:10},{...policy,headroomMicros:5},now,'UTC'),/project/);
});
test('pending and unpriced cash stay separate from known zero and a settled refund',()=>{
  const records=[a,{...a,session:'two',cost:{...nx.UNKNOWN_USAGE}},{...a,session:'three',cost:{...nx.LOCAL_USAGE}}];
  const r=nx.usageTotals(records);
  assert.equal(r.unknown,1);
  assert.equal(r.pending,80);
  assert.equal(r.unpricedReserve,80);
  assert.equal(r.measuredCash,1);
  assert.equal(r.cashMicros,0);
  assert.equal(r.missingTokens,1);
});

test('provider aggregates, replays and cached/reasoning subsets are never extra charges',()=>{
  const readings=[
    {id:'a',session:'s1',seq:1,type:'cumulative',spend:{...measured,input:7,cashMicros:50}},
    {id:'b',session:'s1',seq:2,type:'cumulative',spend:measured},
    {id:'c',session:'s1',seq:1,type:'aggregate',spend:measured},
    {id:'d',session:'s1',seq:2,type:'refund',micros:30},
  ];
  const charged=nx.reconcileReadings('s1',[...readings.reverse(),...readings]);
  assert.equal(charged.cost.cashMicros,60);
  assert.equal(charged.observations,1);
  assert.equal(charged.events,4);
  assert.equal(nx.usageTotals([{...a,cost:charged.cost}]).tokens,13);
  const charge=(id,seq,spend)=>({id,session:'s1',seq,type:'delta',spend});
  const values=[charge('s01',1,measured),charge('s02',2,measured)];
  assert.equal(nx.reconcileReadings('s1',values).cost.cashMicros,180);
  assert.equal(nx.reconcileReadings('s1',[values[0],charge('s03',3,nx.UNKNOWN_USAGE)].map(r=>({...r,spend:{...r.spend,basis:'measured'}}))).cost.cashMicros,null);
  assert.throws(()=>nx.reconcileReadings('s1',[...readings,values[0]]),/Conflicting|Mixed/);
  assert.throws(()=>nx.reconcileReadings('s1',[...values,charge('s01',4,measured)]),/replay/);
  assert.throws(()=>nx.reconcileReadings('s2',values),/another attempt/);
  assert.throws(()=>nx.reconcileReadings('s1',[{id:'r',seq:1,type:'refund',session:'s1',micros:1}]),/exceeds/);
  assert.equal(nx.reconcileReadings('s1',[]).cost,null);
});

test('a budget change requires local review, exact amounts, a fresh digest and no replay',t=>{
  const f=makeTeam(t);
  const fields=Object.keys(f.state().policy).filter(k=>k.endsWith('Micros'));
  const requested=Object.fromEntries(fields.map(k=>[k,k==='headroomMicros'?1:100]));
  const review=()=>f.cmd({op:'budget-review',requested});
  assert.throws(()=>f.policy({dailyMicros:100}),/separately/);
  const r=review();
  const accept={op:'budget-accept',requested,issued:r.issued,digest:r.digest};
  assert.throws(()=>f.cmd({...accept,requested:{...requested,modelMicros:101}}),/changed/);
  assert.throws(()=>f.team.command({...f.actor,id:'browser-test'},accept),/local owner/);
  f.advance(300001);
  assert.throws(()=>f.cmd(accept),/expired/);
  const next=review();
  const valid={...accept,issued:next.issued,digest:next.digest};
  f.cmd(valid);
  assert.equal(f.state().policy.dailyMicros,100);
  assert.throws(()=>f.cmd(valid),/No change/);
  assert.equal(f.db.conn.prepare('SELECT COUNT(*) AS n FROM team_budget_changes').get().n,1);
});
test('reports separate pending, cancelled and settled activity and preserve grouping by project',t=>{
  const f=makeTeam(t);
  const {id}=f.launch();
  const report=group=>f.cmd({op:'report',group});
  assert.equal(report('task').forecast.pendingTasks,3);
  f.team.claim();
  assert.equal(report('task').total.unsettled,2);
  f.cmd({op:'stop',goal:id});
  assert.equal(report('activity').total.cancelled,2);
  const all=report('project');
  assert.equal(all.groups.length,1);
  assert.equal(all.groups[0].name,id);
  assert.equal(all.total.unknown,0);
  assert.equal(all.forecast.pendingTasks,0);
  for(const group of ['task','employee','model','provider','project','goal','day','activity','account']){
    assert.equal(JSON.parse(f.cmd({op:'usage',group,format:'json'})).total.count,2);
    assert.ok(f.cmd({op:'usage',group,format:'csv'}).startsWith(group+',cashMicros'));
  }
  assert.throws(()=>report('billing-token'),/supported/);
});
