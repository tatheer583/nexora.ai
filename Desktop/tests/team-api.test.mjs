import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as nx from '../dist/main/core-exports.mjs';

const headers = {'X-Nexora-Client':'browser-v1'};
const demo={brief: nx.SAMPLE_BRIEF};
async function fixture(t){
  const db=new nx.DesktopDatabase(':memory:');
  const ws=db.ensureDefaultWorkspace().id;
  let now=Date.now();
  const team=new nx.TeamEngine(db,{clock:()=>now});
  const actor=nx.localOwner(ws);
  const policy=patch=>team.command(actor,{op:'policy',patch});
  policy({enabled:true,web:true});
  const api=await nx.openLocalApi(team,ws,{'/':'<main>Local</main>','/team.js':'','/team.css':''});
  t.after(async()=>{await api.close();team.stop();db.close();});
  const request=(path,{method='GET',fields,body,session,origin=api.url}={})=>fetch(api.url+path,{
    method,headers:{...headers,...(method==='POST'?{'Content-Type':'application/json',Origin:origin}:{}),
      ...(session?{cookie:session.cookie,'X-Nexora-CSRF':session.csrf}:{}),...fields},
    body:body===undefined?undefined:JSON.stringify(body)});
  const post=(path,body,session,options={})=>request('/api/v1/'+path,{method:'POST',body,session,...options});
  const login=async code=>{
    const res=await post('pair',{code});
    assert.equal(res.status,200);
    const cookie=res.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.match(cookie,/Secure/i);
    const {csrf,actor}=await res.json();
    return {cookie:cookie.split(';')[0],csrf,actor};
  };
  return {db,ws,team,api,policy,post,request,login,advance:ms=>now+=ms};
}
test('local API: opt-in, exact Host and Origin, CSRF, single-use codes and asset boundary',async t=>{
  const f=await fixture(t);
  const {api,post,request,login}=f;
  assert.match(api.url,/^http:\/\/127\.0\.0\.1:\d+$/);
  const root=await fetch(api.url+'/');
  assert.equal(root.status,200); assert.match(root.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(root.headers.get('access-control-allow-origin'),null);
  assert.equal((await fetch(api.url+'/.nexora-night/state.json')).status,404);
  assert.equal((await fetch(api.url+'/?code=fixture')).status,404);
  const status=await new Promise((resolve,reject)=>{
    http.get(api.url+'/',{headers:{Host:'foreign.example'}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject);
  });
  assert.equal(status,403);
  assert.equal((await post('command',{op:'state'})).status,401);
  const code=api.issue('owner');
  assert.equal((await post('pair',{code},null,{origin:'https://foreign.example'})).status,403);
  const user=await login(code);
  assert.equal((await post('pair',{code})).status,401);
  assert.equal((await post('command',{op:'state'},user,{fields:{'X-Nexora-CSRF':'wrong'}})).status,403);
  assert.equal((await post('command',{op:'state'},user,{fields:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  const s=await (await post('command',{op:'state'},user)).json();
  assert.equal(s.workspace,f.ws);
  assert.equal(s.actor.role,'owner');
  assert.equal((await post('command',{op:'policy',patch:{web:true}},user)).status,403);
  assert.equal((await post('command',{op:'plan',work:{...demo,extra:'a'.repeat(66000)}},user)).status,413);
  assert.equal((await request('/api/v1/session',{session:user})).status,200);
  assert.equal((await post('logout',{},user)).status,200);
  assert.equal((await post('command',{op:'state'},user)).status,401);
});
test('local API: viewers cannot forge owner decisions, issue credentials, or switch scope', async t=>{
  const {api,login,post,policy,advance}=await fixture(t);
  const viewer=await login(api.issue('viewer'));
  const state=await (await post('command',{op:'state',actor:{role:'owner'}},viewer)).json();
  assert.equal(state.actor.role,'viewer');
  for(const op of ['decide','edit','execute','stop','staff','policy','arbitraryShell']){
    assert.equal((await post('command',{op,workspace:'other',role:'owner'},viewer)).status,403);
  }
  api.revoke();
  assert.equal((await post('command',{op:'state'},viewer)).status,401);
  const stale=api.issue('owner');
  advance(121000);
  assert.equal((await post('pair',{code:stale})).status,401);
  const user=await login(api.issue('owner'));
  advance(31*60*1000);
  assert.equal((await post('command',{op:'state'},user)).status,401);
  const fresh=await login(api.issue('owner'));
  policy({web:false});
  assert.equal((await post('command',{op:'state'},fresh)).status,403);
  assert.throws(()=>api.issue('owner'));
});
test('local API: SSE reconnect catches up to durable sequence, CLI and browser see one trigger',async t=>{
  const {api,login,post,request,team,ws}=await fixture(t);
  const user=await login(api.issue('owner'));
  const call=async cmd=>(await post('command',cmd,user)).json();
  const plan=await call({op:'plan',work:demo});
  const command={op:'execute',work:demo,digest:plan.digest,trigger:'one-id'};
  const job=await call(command);
  assert.ok(job.id);
  assert.deepEqual(team.command(nx.localOwner(ws),command),{id:job.id,duplicate:true});
  const s=await call({op:'state'});
  const res=await request('/api/v1/events',{session:user,fields:{'Last-Event-ID':'0'}});
  assert.equal(res.status,200);
  const reader=res.body.getReader();
  const event=new TextDecoder().decode((await reader.read()).value);
  assert.match(event,new RegExp('id: '+s.seq+'\\n'));
  assert.doesNotMatch(event,/products|brief|owner|cookie/);
  await reader.cancel();
  assert.equal((await post('command',{op:'stop',goal:job.id},user)).status,200);
  assert.equal(team.command(nx.localOwner(ws),{op:'state'}).goals[0].status,'cancelled');
});
test('local API refuses to bind for a workspace with no explicit web opt-in',async()=>{
  const db=new nx.DesktopDatabase(':memory:');
  try {
    const team=new nx.TeamEngine(db);
    await assert.rejects(()=>nx.openLocalApi(team,db.ensureDefaultWorkspace().id,{}),/browser access/i);
  } finally{db.close();}
});

test('local event hook binds raw bytes to one routine, rate-limits, denies browsers, expires and revokes',async t=>{
  const f=await fixture(t),{createHmac}=await import('node:crypto');
  f.policy({schedules:true});
  const cmd=c=>f.team.command(nx.localOwner(f.ws),c);
  const {id:goal}=cmd({op:'execute',trigger:'first',digest:cmd({op:'plan',work:demo}).digest,work:demo});
  const input={goal,name:'Stock review',zone:'UTC',mode:'webhook',missed:'skip'};
  const {issued,digest}=cmd({op:'schedule-preview',input});
  const r=cmd({op:'schedule-add',input,digest,issued});
  const {key,secret}=f.api.issueHook(r.id);
  const data={at:f.team.clock(),event:'sample'};
  const call=(value=data,body=JSON.stringify(value),extra={})=>fetch(f.api.url+'/api/v1/hook',{
    method:'POST',body,headers:{'Content-Type':'application/json','X-Nexora-Hook':key,
      'X-Nexora-Signature':'sha256='+createHmac('sha256',Buffer.from(secret,'base64url')).update(JSON.stringify(value)).digest('hex'),...extra}});
  assert.equal((await call(data,JSON.stringify({...data,event:'tampered'}))).status,401);
  assert.equal((await call(data,undefined,{Origin:f.api.url})).status,403);
  assert.equal((await call({...data,command:'unsupported'})).status,422);
  assert.equal((await call({...data,at:data.at-62000})).status,422);
  assert.deepEqual(await (await call()).json(),{accepted:true,duplicate:false});
  assert.deepEqual(await (await call()).json(),{accepted:true,duplicate:true});
  assert.equal(cmd({op:'state'}).goals.length,2);
  assert.ok(!JSON.stringify(cmd({op:'state'})).includes(secret));
  f.api.revoke();
  assert.equal((await call()).status,401);
  const next=f.api.issueHook(r.id);
  f.advance(1800001);
  assert.equal((await call(data,undefined,{'X-Nexora-Hook':next.key})).status,401);
});
