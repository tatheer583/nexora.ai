import React,{useState} from 'react';
import type {Summary,TeamClient,TriggerKind,MissedRuns,RoutineInput,RoutineReview,WorkOrder} from '../shared/team';
import {Button,PairLine,short,when,message} from './ui';
import type {Dispatch} from './RunView';

const modes:Record<TriggerKind,string>={
  once:'Once',daily:'Daily',weekdays:'Weekdays',weekly:'Weekly',assignment:'On reassignment',
  comment:'On a new owner note',completion:'On owner acceptance',manual:'Manual',api:'Owner API',webhook:'Signed local webhook',
};
function localDate(ms:number|null,zone:string){
  if(ms===null)return '—';
  return new Date(ms).toLocaleString(undefined,{timeZone:zone,timeZoneName:'short',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'});
}
export function ScheduleForm({state,order,client,dispatch}:{state:Summary;order:WorkOrder;client:TeamClient;dispatch:Dispatch}){
  const [name,label]=useState(''),[mode,pick]=useState<TriggerKind>('once');
  const [zone,change]=useState(state.zone||'UTC'),[start,begin]=useState('');
  const [missed,set]=useState<MissedRuns>('skip');
  const [from,quiet]=useState(''),[until,loud]=useState('');
  const [problem,show]=useState(''),[waiting,lock]=useState(false),[done,mark]=useState(false);
  const [preview,review]=useState<RoutineReview>();
  if(state.actor.id!=='local-owner'||order.trigger.startsWith('rt:'))return null;
  const clock=['once','daily','weekdays','weekly'].includes(mode);
  async function inspect(){
    lock(true);show('');
    const input:RoutineInput={name,mode,zone,goal:order.id,missed,
      ...(clock?{start}:{}),...(from||until?{quiet:{from,until}}:{})};
    try{review(await client.request({op:'schedule-preview',input}));}
    catch(e){show(message(e));}
    finally{lock(false);}
  }
  async function approve(p:RoutineReview){
    lock(true);
    const saved=await dispatch({op:'schedule-add',input:p.input,issued:p.issued,digest:p.digest});
    lock(false);review(undefined);mark(saved);
  }
  return <details className="nx-panel">
    <summary>Repeat this brief</summary>
    {!state.policy.schedules?<p>Enable local schedules in Settings to reuse the original products and rates.</p>:
    done?<p role="status">Schedule saved. Manage it in Settings.</p>:
    preview?<div className="nx-stack">
      <p>{preview.input.name} · {modes[preview.input.mode]} · {preview.input.zone}</p>
      <PairLine label="Original brief">{preview.company} · {short(order.id)}</PairLine>
      <PairLine label="Assignments">{preview.staff.join(', ')}</PairLine>
      <PairLine label="First">{preview.first?localDate(preview.first,preview.input.zone):modes[mode]}</PairLine>
      <PairLine label="Missed runs">{preview.input.missed}</PairLine>
      {preview.input.quiet&&<PairLine label="Quiet">{from} – {until}</PairLine>}
      <PairLine label="Decision expires">{when(preview.expires)}</PairLine>
      <small>Each run creates a separate local draft. No sending or automatic approval.</small>
      <div className="nx-actions">
        <Button disabled={waiting} onClick={()=>review(undefined)}>Back</Button>
        <Button disabled={waiting} tone="solid" onClick={()=>approve(preview)}>Approve schedule</Button>
      </div>
    </div>:<div className="nx-stack">
      <p>Only repeats the original brief and assignments. Edits and approvals stay with their own order.</p>
      <label>Name<input value={name} maxLength={72} onChange={e=>label(e.target.value)}/></label>
      <label>When<select value={mode} onChange={e=>pick(e.target.value as TriggerKind)}>
        {Object.entries(modes).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select></label>
      <label>Time zone<input value={zone} maxLength={70} onChange={e=>change(e.target.value)} placeholder="Asia/Dubai"/></label>
      {clock&&<label>First local time<input type="datetime-local" value={start} onChange={e=>begin(e.target.value)}/></label>}
      {mode==='webhook'&&<small>Local terminal permission required. The hook expires when the service closes or after 30 minutes.</small>}
      <label>After sleep or service restart<select value={missed} onChange={e=>set(e.target.value as MissedRuns)}>
        <option value="skip">Skip missed work</option>
        <option value="coalesce">Run latest only</option>
        <option value="last-three">Run up to three missed orders</option>
      </select></label>
      <div className="nx-actions"><label>Quiet from<input type="time" value={from} onChange={e=>quiet(e.target.value)}/></label>
        <label>Until<input type="time" value={until} onChange={e=>loud(e.target.value)}/></label></div>
      {problem&&<small role="alert">{problem}</small>}
      <Button onClick={inspect} disabled={waiting||!name.trim()||!zone.trim()||(clock&&!start)}>Review schedule</Button>
    </div>}
  </details>;
}

export function Routines({state,manage,dispatch,open}:{
  state:Summary;manage:boolean;dispatch:Dispatch;open:(id:string)=>void;
}){
  const enabled=state.policy.schedules;
  return <section className="nx-panel">
    <div className="nx-row"><h3>Schedules</h3>
      {manage&&<Button onClick={()=>dispatch({op:'policy',patch:{schedules:!enabled}})}>{enabled?'Turn schedules off':'Enable local schedules'}</Button>}
    </div>
    <p>{!enabled?'Off. A schedule requires the local owner’s approval.':'Open a work order and choose “Repeat this brief”. Keep Desktop open or the local service running.'}</p>
    <small>Sleep and shutdown stop execution. Missed work follows your chosen recovery policy. Pause a specific schedule to skip its occurrences.</small>
    {state.routines.map(r=>{
      const action=(action:'retire'|'pause'|'resume')=>dispatch({op:'schedule-control',id:r.id,revision:r.revision,action});
      return <details className="nx-fold" key={r.id}>
        <summary>{r.input.name} · {r.state} · {r.input.mode}</summary>
        <p>{r.reason}</p>
        <PairLine label="First order">{r.company} · {short(r.input.goal)}</PairLine>
        <PairLine label="Next local time">{localDate(r.next,r.input.zone)}</PairLine>
        <PairLine label="Last occurrence">{localDate(r.last,r.input.zone)}</PairLine>
        <PairLine label="Time zone">{r.input.zone} · {r.input.missed}</PairLine>
        <PairLine label="Schedule ID"><code>{r.id}</code></PairLine>
        <div className="nx-actions">
          <Button onClick={()=>open(r.input.goal)}>Original</Button>
          {r.lastJob&&<Button onClick={()=>open(r.lastJob!)}>Last run</Button>}
          {manage&&r.state==='active'&&<Button onClick={()=>action('pause')}>Pause</Button>}
          {manage&&enabled&&r.state==='paused'&&<Button onClick={()=>action('resume')}>Resume</Button>}
          {manage&&!['finished','retired'].includes(r.state)&&<Button tone="danger" onClick={()=>action('retire')}>Retire</Button>}
          {enabled&&r.state==='active'&&state.actor.role==='owner'&&r.input.mode===(manage?'manual':'api')&&
            <Button onClick={()=>dispatch({op:'wake',id:r.id,mode:manage?'manual':'api',event:crypto.randomUUID()})}>Create new draft</Button>}
        </div>
      </details>;
    })}
  </section>;
}

export function Notes({state,order,dispatch,canAct}:{state:Summary;order:WorkOrder;dispatch:Dispatch;canAct:boolean}){
  const [note,write]=useState(''),[id,rotate]=useState<string>(()=>crypto.randomUUID()),[filter,search]=useState('');
  const hooked=state.policy.schedules&&state.routines.some(r=>r.state==='active'&&r.input.goal===order.id&&r.input.mode==='comment');
  const notes=state.comments.filter(n=>n.goal===order.id&&n.text.toLowerCase().includes(filter.toLowerCase()));
  async function post(){
    if(await dispatch({op:'comment',goal:order.id,id,text:note})){
      write('');rotate(crypto.randomUUID());
    }
  }
  return <section className="nx-panel nx-stack">
    <h3>Order notes</h3>
    {canAct&&<>
      <label>New note<textarea rows={2} value={note} maxLength={1500} onChange={e=>{write(e.target.value);rotate(crypto.randomUUID());}}/></label>
      {hooked&&<p className="nx-flag">An approved schedule may repeat the original brief when you add a note.</p>}
      <Button disabled={!note.trim()} onClick={post}>Add note</Button>
    </>}
    {!!state.comments.length&&<label>Search recent notes<input type="search" value={filter} onChange={e=>search(e.target.value)}/></label>}
    {!notes.length&&!canAct&&<small>No recent matching notes.</small>}
    {notes.map(n=><div key={n.id}><small>{when(n.at)} · {n.author}</small><p>{n.text}</p></div>)}
  </section>;
}
