import React,{useState} from 'react';
import type {Summary,Staff,TeamClient,StaffVersion,WorkItem} from '../shared/team';
import {Button,Icon,message,PairLine,short,when} from './ui';
import type {Dispatch} from './RunView';

type PeopleProps={state:Summary;client:TeamClient;dispatch:Dispatch;manage:boolean};
function Person({state,client,dispatch,manage,staff:p}:PeopleProps&{staff:Staff}) {
  const [name,setName]=useState(p.name);
  const [role,describe]=useState(p.brief);
  const [manager,assign]=useState(p.manager);
  const [copy,hire]=useState('');
  const [history,versions]=useState<StaffVersion[]>([]);
  const [notice,report]=useState('');
  const active=state.tasks.find(t=>t.spec.staff.id===p.id&&['leased','running'].includes(t.status));
  const model=state.profiles.find(m=>m.id===p.profile);
  const recent=state.events.find(e=>e.actor===p.id);
  const files=state.files.filter(f=>state.tasks.some(t=>t.id===f.task&&t.spec.staff.id===p.id));
  const id=p.id,version=p.version;
  async function inspect(){
    try{versions(await client.request({op:'history',id}));}
    catch(e){report(message(e));}
  }
  async function test(){
    try{
      const check=await client.request({op:'test-staff',id});
      report('Local profile checked · '+check.model+'. No inference ran.');
    }catch(e){report(message(e));}
  }
  return <details className="nx-panel nx-person">
    <summary><span className="nx-glyph"><Icon name={p.duty}/></span>
      <div><b>{p.name}</b><small>{p.pinned?'Pinned · ':''}{model?.model} · v{version}</small></div>
      <span className="nx-tag">{p.revoked?'Revoked':!p.active?'Suspended':active?'Working':'Available'}</span>
    </summary>
    <p>{p.brief}</p>
    <PairLine label="Assignment">{active?.spec.title??'No active assignment in view'}</PairLine>
    <PairLine label="Selected by">{active?.spec.reason??'Employee binding'}</PairLine>
    <PairLine label="Dependencies">{active?.spec.depends.join(' + ')||'None in view'}</PairLine>
    <PairLine label="Reports to">{state.staff.find(m=>m.id===p.manager)?.name??'Planner'}</PairLine>
    <PairLine label="Profile">{model?.instance} · {model?.model}</PairLine>
    <PairLine label="Scope">{p.memory} · {p.tools.join(', ')}</PairLine>
    <PairLine label="Last event">{recent?.detail??'No activity on this page'}</PairLine>
    <PairLine label="Last file">{files.sort((a,b)=>b.created-a.created)[0]?.name??'No file on this page'}</PairLine>
    <PairLine label="Limits">{p.concurrency} at a time · {p.maxMs/1000}s</PairLine>
    <p>{p.revoked?'Restore and enable to assign future work.':!p.active?'Enable before assignment.':active?'Next · '+active.spec.acceptance:'Choose this specialist in a new work order.'}</p>
    {manage&&<div className="nx-stack">
      {notice&&<span role="status">{notice}</span>}
      {p.revoked?<Button onClick={()=>dispatch({op:'staff-control',action:'restore',id,version})}>Restore as inactive</Button>:<>
        <div className="nx-actions">
          <Button onClick={test}>Check profile</Button>
          <Button onClick={()=>dispatch({op:'staff',id,version,patch:{pinned:!p.pinned}})}>{p.pinned?'Unpin':'Pin'}</Button>
          <Button onClick={()=>dispatch({op:'staff',id,version,patch:{active:!p.active}})}>{p.active?'Suspend':'Enable employee'}</Button>
        </div>
        <details className="nx-fold"><summary>Employee settings</summary>
          <label>Display name<input value={name} maxLength={60} onChange={e=>setName(e.target.value)}/></label>
          <label>Responsibility<textarea value={role} maxLength={500} onChange={e=>describe(e.target.value)}/></label>
          <label>Reports to<select value={manager} onChange={e=>assign(e.target.value)}>
            <option value="planner">Planner</option>{state.staff.filter(o=>o.id!==p.id&&!o.revoked).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
          </select></label>
          <p>These notes describe the role. Only its fixed local tools can run. A new version stops this employee’s unfinished assignments.</p>
          <Button disabled={!name.trim()||!role.trim()||(name===p.name&&role===p.brief&&manager===p.manager)} onClick={()=>
            dispatch({op:'staff',id,version,patch:{name,brief:role,manager}})}>Save version</Button>
        </details>
        <details className="nx-fold"><summary>Duplicate role</summary>
          <label>New name<input value={copy} maxLength={60} onChange={e=>hire(e.target.value)}/></label>
          <p>Copies the local duty only. It needs a separate owner decision and starts inactive.</p>
          <Button disabled={!copy.trim()} onClick={async()=>{if(await dispatch({op:'propose-hire',id,name:copy}))hire('');}}>Request hire</Button>
        </details>
        <details className="nx-fold"><summary>Version history &amp; revocation</summary>
          <p>Rolling back restores earlier settings with the employee disabled. Revocation blocks current and future assignments.</p>
          <div className="nx-actions">
            <Button onClick={inspect}>Show history</Button>
            <Button tone="danger" onClick={()=>dispatch({op:'staff-control',action:'revoke',id,version})}>Revoke access</Button>
          </div>
          {history.map(h=><PairLine key={h.record.version} label={'v'+h.record.version+' · '+h.action}>
            {h.record.name} {h.record.version!==version&&<Button onClick={()=>dispatch({op:'staff-control',action:'rollback',id,version,target:h.record.version})}>Restore v{h.record.version}</Button>}
          </PairLine>)}
        </details>
      </>}
    </div>}
  </details>;
}
export function People(props:PeopleProps){
  const {state,dispatch,manage}=props;
  const sorted=[...state.staff].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  return <section className="nx-stack">
    <div className="nx-panel"><span className="nx-kicker">Reporting lines</span>
      <h3>Workspace owner → local planner</h3>
      <p>The planner prepares assignments. Each specialist has a separate session. Only the owner can accept the result.</p>
      <ul className="nx-org">{sorted.map(p=><li key={p.id}><Icon name={p.duty}/><span>{p.name}</span> <small>reports to {state.staff.find(m=>m.id===p.manager)?.name??'Planner'}</small></li>)}</ul>
    </div>
    {state.hires.map(h=><div key={h.id} className="nx-panel">
      <span className="nx-kicker">Hire request · {short(h.id)}</span>
      <h3>{h.proposal.name} · {h.proposal.duty}</h3>
      <p>{h.proposal.brief}</p><small>Inactive upon acceptance · {h.proposal.profile} · expires {when(h.expires)}</small>
      <details><summary>Review scope</summary><code>{h.digest}</code><p>Assigned inputs only · {h.proposal.tools.join(', ')} · no external tools</p></details>
      {manage&&<div className="nx-actions">
        <Button tone="solid" onClick={()=>dispatch({op:'decide-hire',id:h.id,digest:h.digest,accept:true})}>Approve inactive hire</Button>
        <Button onClick={()=>dispatch({op:'decide-hire',id:h.id,digest:h.digest,accept:false})}>Decline</Button>
      </div>}
    </div>)}
    {sorted.map(p=><Person {...props} staff={p} key={p.id+'-'+p.version}/>)}
  </section>;
}
export function HandoffForm({state,t,dispatch}:{state:Summary;t:WorkItem;dispatch:Dispatch}){
  const eligible=state.staff.filter(p=>p.duty===t.key&&p.active&&!p.revoked&&(p.id!==t.spec.staff.id||p.version!==t.spec.staff.version));
  const [target,setTarget]=useState(''),[why,reason]=useState('');
  if(!eligible.length)return null;
  return <details className="nx-fold">
    <summary>Reassign this step</summary>
    <label>New specialist<select value={target} onChange={e=>setTarget(e.target.value)}>
      <option value="">Select an active version</option>
      {eligible.map(p=><option key={p.id} value={p.id}>{p.name} · v{p.version} · {p.profile}</option>)}
    </select></label>
    <label>Reason<input value={why} maxLength={300} onChange={e=>reason(e.target.value)}/></label>
    <p>The old session stops. Verified files stay with this order. The new employee starts with only the required inputs.</p>
    <Button disabled={!target||!why.trim()} onClick={()=>dispatch({op:'reassign',task:t.id,revision:t.revision,fence:t.fence,employee:target,reason:why})}>Confirm handoff</Button>
  </details>;
}
