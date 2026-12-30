import * as nx from '../dist/main/core-exports.mjs';

export function makeTeam(t,options={}) {
  const db=new nx.DesktopDatabase(options.path??':memory:');
  const ws=db.ensureDefaultWorkspace();
  const actor=nx.localOwner(ws.id);
  let now=Date.UTC(2026,11,30,1);
  const clock=()=>now;
  const team=new nx.TeamEngine(db,{clock,...options});
  const cmd=command=>team.command(actor,command);
  const state=(goal)=>cmd({op:'state',goal});
  const work={brief:structuredClone(nx.SAMPLE_BRIEF)};
  const launch=(trigger='fixture-goal',request=work)=>cmd({op:'execute',trigger,work:request,digest:cmd({op:'plan',work:request}).digest});
  const policy=patch=>cmd({op:'policy',patch});
  const advance=delta=>now+=delta, setTime=ts=>now=ts;
  if(options.enable!==false)policy({enabled:true});
  t.after(()=>{team.stop();db.close();});
  return {db,ws,team,cmd,state,work,launch,policy,advance,setTime,actor,clock};
}
export function output(input) { return nx.renderLocal(nx.workInput(input.step.key,input.brief)); }
export function hire(f,id='team-catalog',name='Studio B'){
  const proposal=f.cmd({op:'propose-hire',id,name});
  f.cmd({op:'decide-hire',id:proposal.id,digest:proposal.digest,accept:true});
  return f.state().staff.find(p=>p.name===name);
}
