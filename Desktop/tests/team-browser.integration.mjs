// Explicit opt-in. Requires a locally installed Chromium browser. No user profiles or remote model activity.
import { strict as assert } from 'node:assert';
import test from 'node:test';
import {DesktopDatabase,localOwner,SAMPLE_BRIEF,TeamEngine} from '../dist/main/core-exports.mjs';
test('the mobile renderer measures an actual 390px layout rather than just cropping the output', {timeout:97000}, async t=>{
  const db=new DesktopDatabase(':memory:');
  const team=new TeamEngine(db);
  t.after(()=>{team.stop();db.close();});
  const actor=localOwner(db.ensureDefaultWorkspace().id);
  const request=cmd=>team.command(actor,cmd);
  request({op:'policy',patch:{enabled:true}});
  const work={brief:SAMPLE_BRIEF};
  const plan=request({op:'plan',work});
  request({op:'execute',trigger:'viewport',digest:plan.digest,work});
  team.start();
  await team.drain();
  const state=request({op:'state'});
  assert.equal(state.goals[0].status,'awaiting_approval',state.goals[0].reason);
  const read=name=>request({op:'file',id:state.files.find(f=>f.name===name).id});
  const check=JSON.parse(read('checks.json').content);
  assert.equal(check.layout,'3 visible cards at 390×844, no horizontal overflow');
  assert.equal(check.quoteFils,190000);
  assert.equal(Buffer.from(read('mobile.png').content,'base64').readUInt32BE(16),390);
});
