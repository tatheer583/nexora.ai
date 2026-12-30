import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Actor, TeamCommand, TeamRole } from '../../shared/team';
import type { TeamEngine } from './engine';
import { check, hash, identifier, only, TeamError } from './plan';

type Contents = Record<string, string | Buffer>;
type Pair = { role: TeamRole; expires: number };
type Session = { actor: Actor; csrf: string; expires: number };
type Stream = { response: ServerResponse; sessionKey: string; last: number; sent: number };
const assets: Record<string,string> = {
  '/':'text/html; charset=utf-8','/team.js':'text/javascript; charset=utf-8','/team.css':'text/css; charset=utf-8',
};
const prefix='/api/v1/';
const pairLife=120000,sessionLife=1800000;
const read=new Set(['state','plan','ask','usage','file','report','adapters','benchmark','digest','evidence','dry-run','skills','bridge-status','coding-state']);
const owner=new Set([...read,'execute','retry','stop','decide','edit','comment','wake','export-company','merge-decide','phone-import-preview','phone-import-apply']);
const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'";
function headers(response:ServerResponse) {
  response.setHeader('Content-Security-Policy',csp);
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('X-Frame-Options','DENY');
  response.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
  response.setHeader('Referrer-Policy','no-referrer');
  response.setHeader('Cache-Control','no-store, max-age=0');
  response.setHeader('Cross-Origin-Resource-Policy','same-origin');
  response.setHeader('Cross-Origin-Opener-Policy','same-origin');
}
function send(res:ServerResponse,status:number,value:unknown) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}
class Denied extends Error {
  constructor(readonly status:number,message:string){super(message);}
}
function deny(status:number,message:string):never{throw new Denied(status,message);}
async function body(req:IncomingMessage,verify?:(raw:Buffer)=>void) {
  const parts:Buffer[]=[];
  let count=0;
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']??''))deny(415,'Expected JSON.');
  if(Number(req.headers['content-length'])>65536)deny(413,'Request too large.');
  for await(const bytes of req){
    count+=bytes.length;
    if(count>65536)deny(413,'Request too large.');
    parts.push(bytes);
  }
  const raw=Buffer.concat(parts);
  verify?.(raw);
  try {
    const value=JSON.parse(raw.toString('utf8'));
    if(value && typeof value==='object'&&!Array.isArray(value))return value;
  }catch { /* Never echo malformed bodies. */ }
  return deny(400,'Invalid request.');
}
function csrf(req:IncomingMessage,session:Session) {
  const token=req.headers['x-nexora-csrf'];
  if(typeof token!=='string'||!timingSafeEqual(Buffer.from(hash(token)),Buffer.from(hash(session.csrf))))deny(403,'Refresh this page before continuing.');
}
function emit(stream:Stream,seq:number,now:number) {
  const {response,last}=stream;
  if(response.writableLength>16384){response.end();return;}
  if(last!==seq){
    response.write('id: '+seq+'\nevent: '+(last>=0 && last+1===seq?'change':'snapshot')+'\ndata: '+seq+'\n\n');
    stream.last=seq;
  }else response.write(': ready\n\n');
  stream.sent=now;
}

/** Explicit, process-scoped loopback access. No generic router, directory serving,
 * shell access, CORS, model credentials or filesystem paths in this protocol.
 * Authentication is issued at the local console, never by a request parameter.
 */
export async function openLocalApi(team:TeamEngine,workspace:string,files:Contents,port=0) {
  const active=()=>team.store(workspace).config().policy.web && team.db.getWorkspace(workspace)?.role==='owner';
  identifier(workspace);
  check(active(),'Enable browser access as the local owner first.');
  check(port===0 || (Number.isInteger(port)&&port>=1024&&port<=65535),'Choose an unprivileged port.');
  const clock=team.clock;
  const codes=new Map<string,Pair>();
  const hooks=new Map<string,{routine:string;expires:number;secret:Buffer}>();
  function forgetHook(key:string){
    hooks.get(key)?.secret.fill(0);
    hooks.delete(key);
  }
  const sessions=new Map<string,Session>();
  const streams=new Set<Stream>();
  let host='',url='',cookie='',closed=false;
  let badAttempts=0,windowStart=clock();
  function drop(key:string) {
    sessions.delete(key);
    for(const s of streams)if(s.sessionKey===key)s.response.end();
  }
  function revoke() {
    codes.clear();
    for(const key of hooks.keys())forgetHook(key);
    for(const key of sessions.keys())drop(key);
  }
  function clean() {
    for(const [key,h] of hooks)if(h.expires<=clock())forgetHook(key);
    for(const [key,s] of sessions)if(s.expires<=clock())drop(key);
    for(const [key,c] of codes)if(c.expires<=clock())codes.delete(key);
  }
  function issue(role:TeamRole) {
    check(!closed&&active(),'Browser access is unavailable.');
    check(['owner','viewer','admin','manager','member','reviewer'].includes(role),'Unrecognized role.');
    clean();
    check(codes.size<6 && sessions.size<12,'Revoke unused invites and sessions before pairing more clients.');
    const code=randomBytes(12).toString('base64url');
    codes.set(hash(code),{role,expires:clock()+pairLife});
    return code;
  }
  function issueHook(routine:string) {
    clean();
    const store=team.store(workspace),r=store.get('routines',routine),policy=store.config().policy;
    check(!closed&&active()&&policy.enabled&&policy.schedules&&r.input.mode==='webhook'&&r.state==='active',
      'Enable an approved webhook routine on this device first.');
    for(const [key,h] of hooks)if(h.routine===routine)forgetHook(key);
    check(hooks.size<6,'Revoke unused hooks before issuing more.');
    const key=randomUUID(),secret=randomBytes(32),expires=clock()+sessionLife;
    hooks.set(key,{routine,expires,secret});
    store.event('local-owner','hook_issued','Local webhook access for 30 minutes.',r.input.goal);
    return {key,secret:secret.toString('base64url'),expires};
  }
  function current(req:IncomingMessage) {
    const matches=(req.headers.cookie??'').split(/;\s*/).filter(v=>v.startsWith(cookie+'='));
    const key=hash(matches.length===1?matches[0].slice(cookie.length+1):'');
    const session=sessions.get(key);
    if(!session||session.expires<=clock())deny(401,'Pair this browser again.');
    return {key,session};
  }
  const attributes='; HttpOnly; SameSite=Strict; Secure; Path=/';
  async function route(req:IncomingMessage,res:ServerResponse) {
    headers(res);
    const method=req.method,path=req.url??'';
    const h=req.headers;
    if(closed || !url || req.socket.remoteAddress!=='127.0.0.1'||h.host!==host||h.forwarded||h['x-forwarded-host']||
        h['x-forwarded-for']||h['x-forwarded-proto']||(h.origin!==undefined && h.origin!==url))deny(403,'Local access only.');
    if(method==='GET' && Object.hasOwn(assets,path) && Object.hasOwn(files,path)){
      res.writeHead(200,{'Content-Type':assets[path]});
      res.end(files[path]);return;
    }
    if(!path.startsWith(prefix)||path.includes('?'))deny(404,'Missing page.');
    // This is a dedicated loopback-only event intake. Browser requests, ambient
    // cookies and caller-supplied work or destinations are all forbidden.
    if(path===prefix+'hook'&&method==='POST'){
      if(h.origin||h.cookie||h['sec-fetch-site']||!active())deny(403,'Local events only.');
      const signature=h['x-nexora-signature'],key=h['x-nexora-hook'];
      if(typeof signature!=='string'||typeof key!=='string'||!/^sha256=[0-9a-f]{64}$/.test(signature))deny(401,'Signed event required.');
      const hook=hooks.get(key);
      if(!hook||hook.expires<=clock())deny(401,'Hook unavailable.');
      const data=await body(req,raw=>{
        const expected=createHmac('sha256',hook.secret).update(raw).digest();
        if(!timingSafeEqual(expected,Buffer.from(signature.slice(7),'hex')))deny(401,'Invalid event signature.');
      });
      if(!active()||closed||hooks.get(key)!==hook||hook.expires<=clock())deny(401,'Hook expired.');
      only(data,['at','event']);
      if(typeof data.at!=='number'||!Number.isSafeInteger(data.at)||Math.abs(clock()-data.at)>60_000)
        deny(422,'Event time is outside the allowed window.');
      const receipt=team.receiveHook(workspace,hook.routine,identifier(data.event));
      return send(res,200,{accepted:!!receipt.job,duplicate:receipt.duplicate});
    }
    if(h['x-nexora-client']!=='browser-v1'||(h['sec-fetch-site']!==undefined&&h['sec-fetch-site']!=='same-origin')||
        (method==='POST'&&h.origin!==url))deny(403,'Same-origin requests only.');
    if(method!=='GET' && method!=='POST')deny(405,'Unsupported method.');
    const action=path.slice(prefix.length);
    const input=method==='POST'?await body(req):{};
    if(closed||!active()){revoke();deny(403,'Browser access disabled by the owner.');}
    clean();
    if(action==='pair'&&method==='POST'){
      if(clock()-windowStart>=60000){windowStart=clock();badAttempts=0;}
      if(badAttempts>=8)deny(429,'Too many attempts. Try again in one minute.');
      const key=hash(typeof input.code==='string'?input.code:'');
      const invite=codes.get(key);
      if(!invite||sessions.size>=12){badAttempts++;deny(401,'That code is invalid, used or expired.');}
      codes.delete(key);
      const token=randomBytes(32).toString('base64url');
      const session:Session={actor:{workspace,id:'browser-'+randomUUID(),role:invite.role},
        csrf:randomBytes(32).toString('base64url'),expires:clock()+sessionLife};
      team.store(workspace).event(session.actor.id,'paired','Local browser paired · '+invite.role);
      sessions.set(hash(token),session);
      res.setHeader('Set-Cookie',cookie+'='+token+attributes+'; Max-Age='+sessionLife/1000);
      return send(res,200,session);
    }
    const {session,key}=current(req);
    if(action==='session' && method==='GET')return send(res,200,session);
    csrf(req,session);
    if(action==='logout' && method==='POST'){
      drop(key);
      res.setHeader('Set-Cookie',cookie+'='+attributes+'; Max-Age=0');
      return send(res,200,{ok:true});
    }
    if(action==='command' && method==='POST'){
      if(!(session.actor.role==='owner'?owner:read).has(input.op))deny(403,'This action requires additional owner rights.');
      return send(res,200,await team.commandAsync(session.actor,input as TeamCommand));
    }
    if(action==='events'&&method==='GET'){
      if(streams.size>=24)deny(429,'Close an unused tab and reconnect.');
      const last=Number(h['last-event-id']??-1);
      const stream:Stream={response:res,sessionKey:key,last:Number.isSafeInteger(last)?last:-1,sent:0};
      const seq=team.store(workspace).seq();
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
      streams.add(stream);
      res.once('close',()=>streams.delete(stream));
      emit(stream,seq,clock());return;
    }
    deny(404,'Unknown API operation.');
  }
  const server=createServer({maxHeaderSize:8192,headersTimeout:5000,requestTimeout:10000},(req,res)=>{
    void route(req,res).catch(e=>{
      if(res.headersSent){res.destroy();return;}
      if(e instanceof Denied)return send(res,e.status,{error:e.message});
      if(e instanceof TeamError)return send(res,422,{error:e.message});
      return send(res,503,{error:'Local service unavailable. Reconnect and check the saved run.'});
    });
  });
  server.maxConnections=48;
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>resolve());
  });
  const address=server.address();
  if(!address||typeof address==='string'){server.close();throw new TeamError('Unable to open local service.');}
  host='127.0.0.1:'+address.port;
  url='http://'+host;
  cookie='__Host-Nexora'+address.port;
  const timer=setInterval(()=>{
    try{
      clean();
      if(!sessions.size && !codes.size && !hooks.size)return;
      if(!active()){revoke();return;}
      if(!streams.size)return;
      const seq=team.store(workspace).seq();
      for(const s of streams){
        if(!sessions.has(s.sessionKey))s.response.end();
        else if(s.last!==seq||clock()-s.sent>=15000)emit(s,seq,clock());
      }
    }catch{
      for(const s of streams)s.response.end();
    }
  },550);
  timer.unref();
  return {
    url,issue,revoke,issueHook,
    async close(){
      if(closed)return;
      closed=true; clearInterval(timer);revoke();
      await new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();});
    },
  };
}
