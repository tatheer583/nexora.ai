import test from 'node:test';
import assert from 'node:assert/strict';
import * as nx from '../dist/main/core-exports.mjs';
import {makeTeam} from './team-fixture.mjs';

const minute=60000,day=1440*minute;
const slot={name:'Morning review',zone:'UTC',start:'2026-12-30T01:02',mode:'daily',missed:'coalesce'};
function fixture(t){
  const f=makeTeam(t),base=f.launch('base').id;
  f.policy({schedules:true});
  const preview=(x={})=>f.cmd({op:'schedule-preview',input:{...slot,goal:base,...x}});
  const add=x=>{
    const {input,issued,digest}=preview(x);
    return f.cmd({op:'schedule-add',input,issued,digest});
  };
  const read=id=>f.state().routines.find(r=>r.id===id);
  const children=()=>f.state().goals.filter(g=>g.id!==base);
  return {...f,base,preview,add,read,children};
}
const event=mode=>({mode,start:undefined});

test('wall-clock schedules honor DST folds, skipped minutes, offsets, weekdays and midnight quiet hours',()=>{
  const zone='America/New_York';
  assert.equal(nx.resolveWallMinute('2027-03-14T02:30',zone),null);
  assert.equal(nx.resolveWallMinute('2027-11-07T01:30',zone),Date.parse('2027-11-07T05:30Z'));
  assert.equal(nx.resolveWallMinute('2027-01-01T10:00','Asia/Kathmandu'),Date.parse('2027-01-01T04:15Z'));
  const daily={...slot,start:'2027-03-13T02:30',zone};
  assert.equal(nx.following(daily,Date.parse('2027-03-13T07:30Z')),Date.parse('2027-03-15T06:30Z'));
  assert.equal(nx.following({...slot,mode:'weekdays'},Date.parse('2027-01-01T01:02Z')),Date.parse('2027-01-04T01:02Z'));
  const quiet={...slot,quiet:{from:'22:00',until:'07:00'}};
  assert.equal(nx.isQuiet(Date.parse('2026-12-30T22:00Z'),quiet),true);
  assert.equal(nx.isQuiet(Date.parse('2026-12-30T06:59Z'),quiet),true);
  assert.equal(nx.isQuiet(Date.parse('2026-12-30T07:00Z'),quiet),false);
  assert.throws(()=>nx.resolveWallMinute('2027-02-30T12:01','UTC'),/calendar/);
  assert.throws(()=>nx.resolveWallMinute('2027-05-04T01:01','No/zone'),/zone/);
});
test('only the local owner can start the opt-in scheduler from a current, non-recursive review',t=>{
  const f=fixture(t);
  f.policy({schedules:false});
  assert.throws(()=>f.preview(),/Enable/);
  assert.throws(()=>f.team.command({...f.actor,id:'browser-a'},{op:'policy',patch:{schedules:true}}),/local owner/);
  f.policy({schedules:true});
  const {input,issued,digest}=f.preview();
  const cmd={op:'schedule-add',input,issued,digest};
  assert.throws(()=>f.cmd({...cmd,input:{...input,mode:'weekly'}}),/changed/);
  assert.throws(()=>f.preview({shell:'run'}),/fields/);
  assert.throws(()=>f.preview({quiet:{from:'22:00',until:'07:00'}}),/quiet/);
  assert.throws(()=>f.launch('rt:ambiguous'),/Reserved/);
  const r=f.cmd(cmd);
  assert.throws(()=>f.cmd(cmd),/already used/);
  f.advance(2*minute);f.team.claim();f.team.claim();
  const [first]=f.children();
  assert.equal(first.project,f.base);
  assert.equal(f.children().length,1);
  assert.equal(f.read(r.id).lastJob,first.id);
  assert.throws(()=>f.preview({goal:first.id,start:'2026-12-30T01:20'}),/scheduled copy/);
  f.advance(4*minute);
  assert.throws(()=>f.cmd(cmd),/expired/);
});
test('bounded sleep recovery, backward clock and one-shot skip do not invent work',t=>{
  const f=fixture(t);
  const one=f.add({mode:'once',missed:'skip'}),repeat=f.add({missed:'last-three'}),coalesce=f.add({});
  f.advance(320*day+2*minute);
  f.team.claim();
  assert.equal(f.children().length,4);
  assert.equal(f.read(one.id).state,'finished');
  assert.equal(f.read(one.id).lastJob,null);
  assert.equal(f.read(repeat.id).next,f.clock()+day);
  const saved=f.read(coalesce.id).next;
  f.advance(-2*day);
  for(let i=0;i<10;i++)f.team.claim();
  assert.equal(f.children().length,4);
  assert.equal(f.read(coalesce.id).next,saved);
});
test('manual pause drops missed occurrences, revocation blocks the next invocation without a fallback',t=>{
  const f=fixture(t);
  const r=f.add();
  const control={op:'schedule-control',id:r.id,revision:r.revision,action:'pause'};
  const paused=f.cmd(control);
  assert.throws(()=>f.cmd(control),/changed/);
  f.advance(3*minute);f.team.claim();
  assert.equal(f.children().length,0);
  const next=f.cmd({...control,revision:paused.revision,action:'resume'});
  assert.ok(next.next>f.clock());
  f.cmd({op:'staff-control',id:'team-estimate',version:1,action:'revoke'});
  f.advance(day);f.team.claim();
  assert.equal(f.read(r.id).state,'blocked');
  assert.equal(f.children().length,0);
});
test('100 wake deliveries and a burst issue only authorized, unique work in the correct scope',t=>{
  const f=fixture(t),r=f.add(event('api'));
  const api={...f.actor,id:'browser-fixture'};
  const wake=key=>f.team.command(api,{op:'wake',id:r.id,event:key,mode:'api'});
  const initial=wake('single');
  for(let i=0;i<100;i++)assert.deepEqual(wake('single'),{...initial,duplicate:true});
  assert.equal(f.children().length,1);
  assert.throws(()=>f.cmd({op:'wake',id:r.id,event:'other',mode:'manual'}),/not authorized/);
  wake('another');wake('last');
  assert.throws(()=>wake('burst'),/rate limit/);
  f.advance(60001);wake('burst');
  assert.equal(f.children().length,4);
  assert.equal(f.read(r.id).state,'active');
});
test('self-comments, identical status and notes on child goals never wake their parent',t=>{
  const f=fixture(t);
  f.add(event('comment'));f.add(event('completion'));
  const s=f.team.store(f.ws.id);
  for(let i=0;i<100;i++){
    s.event('team-catalog','owner_comment','Ignored worker event.',f.base);
    s.event('supervisor','accepted','Ignored repeated status.',f.base);
  }
  f.team.claim();
  assert.equal(f.children().length,0);
  const cmd={op:'comment',goal:f.base,text:'Owner requests a fresh estimate.',id:'comment1'};
  f.cmd(cmd);f.cmd(cmd);f.cmd({...cmd,id:'comment2'});
  assert.throws(()=>f.cmd({...cmd,text:'changed'}),/already used/);
  f.team.claim();
  const [copy]=f.children();
  f.cmd({...cmd,goal:copy.id,id:'comment3'});
  for(let i=0;i<10;i++)f.team.claim();
  assert.equal(f.children().length,1);
  assert.equal(f.state().comments.length,2);
});
test('manual events respect quiet hours and calendar review expires before launch',t=>{
  const f=fixture(t);
  const r=f.add({...event('manual'),quiet:{from:'00:00',until:'02:00'}});
  const call=()=>f.cmd({op:'wake',id:r.id,event:'quiet',mode:'manual'});
  assert.equal(call().job,null);
  f.advance(90*minute);
  assert.equal(call().duplicate,true);
  assert.equal(f.children().length,0);
});
