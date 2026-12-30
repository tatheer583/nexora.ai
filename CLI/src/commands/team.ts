import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import {
  DesktopDatabase, TeamEngine, TeamError, SAMPLE_BRIEF, localOwner, openLocalApi, localBrowser, hash,
  usageTotals, safeText, check, type TeamCommand, type WorkRequest, type Actor, type Policy, type TeamRole,
} from '../../../Desktop/src/main/core-exports';
import { assertSafeLocalPath, readBoundedLocalFile } from './pathGuard';

const help = [
  'Local work orders  ·  nexora team <command> --db PATH [--workspace ID] [--json]',
  '  init [--company NAME]    Create a new local team database. Existing files are refused.',
  '  enable | disable        Turn independent work on or off for this company',
  '  status [--goal ID]      Show the latest runs, attempts, files and activity',
  '  doctor                  Check SQLite, schema, leader and browser prerequisites',
  '  employees | projects | queue | approvals | schedule | budget',
  '  ask | plan              Give --sample or --in WORK.json to preview without running',
  '  run                     Add --id UNIQUE --digest PLAN_SHA [--wait] to a reviewed brief',
  '  stop | retry            Supply --goal ID. Retry only after resolving a local blocker.',
  '  pause | resume          Suspend/resume independent work',
  '  settings --in FILE      Change the local policy with an explicit JSON patch',
  '  staff --id ID --version N --in PATCH.json',
  '  test-staff | history --id ID',
  '  staff-control --id ID --version N --action revoke|restore|rollback [--target N]',
  '  propose-hire --id TEMPLATE_ID --name NAME',
  '  decide-hire --id REQUEST_ID --digest SHA --choice accept|reject',
  '  reassign --task ID --version REVISION --fence N --employee ID --reason TEXT',
  '  decide --id ID --version N --digest SHA --choice accept|reject',
  '  edit --id ID --version N --in FILE   JSON proposal and integer quoteFils',
  '  export --goal ID --out NEW_FOLDER    Save checked revisions for manual review',
  '  usage [--goal ID] [--format json|csv] [--out NEW_FILE]',
  '  process                 Work through ready local jobs in enabled companies, then stop',
  '  serve [--port N]        Start a paired browser on 127.0.0.1. Enable web access first.',
  '  web-on | web-off        Permit or revoke local browser access for this company',
  '  --wait also processes other ready local jobs if no other service holds the lease.',
].join('\n')+'\n';

const flags:Record<string,string[]> = {
  init:['company'],enable:[],disable:[],pause:[],resume:[],'web-on':[],'web-off':[],
  settings:['in'],staff:['id','version','in'],status:['goal','before','limit'],doctor:[],
  'test-staff':['id'],history:['id'],'staff-control':['id','version','action','target'],
  'propose-hire':['id','name'],'decide-hire':['id','digest','choice'],
  reassign:['task','version','fence','employee','reason'],
  employees:[],projects:['before','limit'],queue:['goal'],approvals:['goal'],schedule:[],budget:[],
  plan:['sample','in'],ask:['sample','in'],run:['sample','in','id','digest','wait'],
  stop:['goal'],retry:['goal'],process:[],export:['goal','out'],usage:['goal','format','out'],
  edit:['id','version','in'],decide:['id','version','digest','choice'],serve:['port'],
};
const switches=new Set(['json','sample','wait']);
type Args=Record<string,string|boolean|undefined>;
function options(action:string,argv:string[]):Args {
  check(Object.hasOwn(flags,action),'Unknown team command. See nexora team --help.');
  const options=Object.fromEntries(['db','workspace','json',...flags[action]].map(k=>[k,{type:switches.has(k)?'boolean' as const:'string' as const}]));
  try {
    const parsed=parseArgs({args:argv,options,tokens:true,strict:true,allowPositionals:false});
    const keys=parsed.tokens.filter(t=>t.kind==='option').map(t=>t.name);
    check(keys.length===new Set(keys).size,'Duplicate arguments.');
    return parsed.values as Args;
  } catch {throw new TeamError('Invalid, missing or duplicate team option. See nexora team --help.');}
}
function value(v:Args,k:string) {
  const item=v[k];check(typeof item==='string'&&item.trim(),'Provide --'+k+'.');return item;
}
function jsonFile(v:Args) {
  try {return JSON.parse(readBoundedLocalFile(localPath(value(v,'in')),65536));}
  catch{throw new TeamError('Choose a valid local JSON input no larger than 64 KiB.');}
}
function input(v:Args):WorkRequest {
  check(Boolean(v.sample)!==Boolean(v.in),'Use exactly one of --sample or --in.');
  return v.sample?{brief:SAMPLE_BRIEF}:jsonFile(v);
}
function localPath(raw:string) {
  const target=assertSafeLocalPath(raw);
  for(let p=target;;p=path.dirname(p)){
    const stat=fs.lstatSync(p,{throwIfNoEntry:false});
    check(!stat?.isSymbolicLink(),'Select a direct local path without symbolic links.');
    if(p===path.dirname(p))break;
  }
  return target;
}
function save(file:string,data:string|Buffer) {
  try { fs.writeFileSync(file,data,{flag:'wx',mode:0o600}); }
  catch { throw new TeamError('Choose a new file under a writable local directory. Nothing was overwritten.'); }
}
function assets(){
  const base=path.resolve(import.meta.dirname,'../../Desktop/web-dist');
  const files:Record<string,Buffer>={};
  for (const name of ['index.html','team.js','team.css']) {
    const target=path.join(base,name);
    check(fs.lstatSync(target,{throwIfNoEntry:false})?.isFile(),'Build the companion with npm run build:web in Desktop first.');
    files[name==='index.html'?'/':'/'+name]=fs.readFileSync(target);
  }
  return files;
}
async function serve(team:TeamEngine,actor:Actor,v:Args) {
  check(process.stdin.isTTY&&process.stderr.isTTY && !v.json,'Start the browser service in an interactive terminal. Pairing codes are never logged.');
  const api=await openLocalApi(team,actor.workspace,assets(),Number(v.port??0));
  const rl=createInterface({input:process.stdin,output:process.stderr,terminal:true,historySize:0});
  const display=(s:string)=>process.stderr.write(s+'\n');
  const invite=(role:TeamRole)=>display('Pair '+role+' for two minutes: '+api.issue(role));
  try {
    team.start();
    display('Open '+api.url+' on this device. Owner (o), viewer (v), revoke all (x), quit (q).');
    invite('owner');
    await new Promise<void>(resolve=>{
      rl.once('close',resolve);
      rl.on('SIGINT',()=>rl.close());
      rl.on('line',line=>{
        try {
          switch(line.trim()){
            case 'o': invite('owner'); break;
            case 'v': invite('viewer'); break;
            case 'x': api.revoke();display('All invitations and sessions revoked.');break;
            case 'q': rl.close(); break;
            default:display('Choose o, v, x or q. Press Enter to confirm.');
          }
        }catch(e){display(e instanceof TeamError?e.message:'Could not issue this invitation.');}
      });
    });
  }finally{rl.close();await api.close();}
  return {stopped:true};
}
async function actionFor(team:TeamEngine,actor:Actor,name:string,v:Args) {
  const send=<C extends TeamCommand>(command:C)=>team.command(actor,command);
  const get=(key:string)=>value(v,key);
  const goal=typeof v.goal==='string'?v.goal:undefined;
  const read=()=>send({op:'state',goal,limit:v.limit===undefined?undefined:Number(v.limit),before:v.before===undefined?undefined:Number(v.before)});
  const update=(patch:Partial<Policy>)=>send({op:'policy',patch});
  switch(name){
    case 'init':
    case 'status':return read();
    case 'enable':case 'disable':return update({enabled:name==='enable'});
    case 'pause':case 'resume':return update({paused:name==='pause'});
    case 'web-on':case 'web-off':return update({web:name==='web-on'});
    case 'settings':return update(jsonFile(v));
    case 'doctor':return {schema:team.db.getSchemaVersion(),integrity:team.db.integrityCheck(),service:read().service,
      rendererAvailable:Boolean(localBrowser()),externalExecution:false,localOnly:true};
    case 'employees':return read().staff;
    case 'staff':return send({op:'staff',id:get('id'),version:Number(get('version')),patch:jsonFile(v)});
    case 'test-staff':case 'history':return send({op:name,id:get('id')});
    case 'propose-hire':return send({op:name,id:get('id'),name:get('name')});
    case 'decide-hire':{
      const choice=get('choice');
      check(choice==='accept'||choice==='reject','Choose accept or reject.');
      return send({op:name,id:get('id'),digest:get('digest'),accept:choice==='accept'});
    }
    case 'staff-control':{
      const action=get('action');
      check(action==='revoke'||action==='restore'||action==='rollback','Choose revoke, restore or rollback.');
      check((action==='rollback')===(v.target!==undefined),'Specify --target only for rollback.');
      return send({op:name,id:get('id'),version:Number(get('version')),action,target:v.target?Number(get('target')):undefined});
    }
    case 'reassign':return send({op:name,task:get('task'),revision:Number(get('version')),
      fence:Number(get('fence')),employee:get('employee'),reason:get('reason')});
    case 'projects':return read().goals;
    case 'queue':return read().tasks;
    case 'schedule':return {enabled:read().policy.schedules,items:[]};
    case 'approvals':return read().reviews;
    case 'budget':return {policy:read().policy,usage:usageTotals(JSON.parse(send({op:'usage',format:'json'})))};
    case 'ask':case 'plan':return send({op:name,work:input(v)});
    case 'run':{
      const result=send({op:'execute',work:input(v),trigger:get('id'),digest:get('digest')});
      if(!v.wait || result.duplicate)return result;
      await team.drain();
      return {...result,state:send({op:'state',goal:result.id})};
    }
    case 'process':await team.drain();return read();
    case 'stop':case 'retry':return send({op:name,goal:get('goal')});
    case 'edit':{
      const patch=jsonFile(v);
      return send({op:'edit',id:get('id'),revision:Number(get('version')),proposal:patch?.proposal,quoteFils:patch?.quoteFils});
    }
    case 'decide':{
      const choice=get('choice');
      check(choice==='accept'||choice==='reject','Choose accept or reject.');
      return send({op:'decide',id:get('id'),revision:Number(get('version')),digest:get('digest'),accept:choice==='accept'});
    }
    case 'usage':{
      const format=v.format??'json';
      check(format==='csv'||format==='json','Choose csv or json.');
      const body=send({op:'usage',format,goal});
      if(v.out){save(localPath(get('out')),body);return {format,saved:true};}
      return format==='json'?JSON.parse(body):body;
    }
    case 'export':{
      const out=localPath(get('out'));
      const state=send({op:'state',goal:get('goal')});
      check(state.files.length,'No verified files yet.');
      const files=state.files.map(info=>{
        check(/^[a-z][a-z0-9-]{0,55}\.(html|png|md|json)$/.test(info.name),'Invalid file name.');
        const f=send({op:'file',id:info.id});
        const bytes=Buffer.from(f.content,f.encoding??'utf8');
        check(hash(bytes)===info.sha256,'Changed output. Check the run before exporting.');
        return {name:'r'+info.revision+'-'+info.name,bytes,sha256:info.sha256};
      });
      try {fs.mkdirSync(out,{mode:0o700});}catch{throw new TeamError('Choose a new empty export directory.');}
      for(const f of files)save(path.join(out,f.name),f.bytes);
      const manifest={goal:get('goal'),reviews:state.reviews,files:files.map(({name,sha256})=>({name,sha256}))};
      save(path.join(out,'index.json'),JSON.stringify(manifest,null,2));
      return manifest;
    }
    case 'serve':return serve(team,actor,v);
    default:throw new TeamError('Invalid command.');
  }
}

export async function runTeam(argv:string[]){
  const [action,...args]=argv;
  if(!action||['help','--help','-h'].includes(action))return {code:0,stdout:help,stderr:''};
  let db:DesktopDatabase|undefined,team:TeamEngine|undefined;
  try {
    const v=options(action,args);
    const file=localPath(value(v,'db'));
    if(action==='init'){
      const company=safeText(v.company??'My company',80,'company');
      check(!v.workspace,'Initialize the first workspace before specifying a workspace ID.');
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      save(file,'');
      db=new DesktopDatabase(file);
      db.createWorkspace({name:company,companyName:company});
    }else{
      check(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile(),'Select an existing Nexora database or use team init.');
      db=new DesktopDatabase(file,false);
      check(db.getSchemaVersion()>0,'Not a Nexora database.');
      db.migrateTo();
    }
    team=new TeamEngine(db);
    const list=db.listWorkspaces();
    const ws=v.workspace?list.find(w=>w.id===v.workspace):list.length===1?list[0]:null;
    check(ws,'Choose a company with --workspace ID.');
    check(ws.role==='owner','Team CLI requires a local owner workspace.');
    const result=await actionFor(team,localOwner(ws.id),action,v);
    return {code:0,stdout:(typeof result==='string'?result:JSON.stringify(result,null,v.json?0:2))+'\n',stderr:''};
  } catch(e) {
    const msg=e instanceof TeamError?e.message:'Local team operation failed. Check the file path, SQLite access and port.';
    return {code:1,stdout:'',stderr:argv.includes('--json')?JSON.stringify({error:msg})+'\n':msg+'\n'};
  }finally{
    try {team?.stop();} finally {db?.close();}
  }
}
