import {ScheduleForm,Notes} from './Routines';
import {HandoffForm} from './People';
import React,{useEffect,useState} from 'react';
import type {Artifact,EvidenceTraceView,FileInfo,Review,Summary,TeamClient,TeamCommand,WorkOrder} from '../shared/team';
import {aed,Button,decimal,fromDecimal,Icon,message,PairLine,short,Stat,Tag,when} from './ui';

export type Dispatch=(command:TeamCommand)=>Promise<boolean>;
export function saveOutput(name:string,blob:Blob) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;link.rel='noopener';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function Evidence({files,client}:{files:FileInfo[];client:TeamClient}) {
  const [name,select]=useState('');
  const [file,set]=useState<(Artifact&FileInfo)|null>(null);
  const [error,show]=useState('');
  const sorted=[...files].sort((a,b)=>b.revision-a.revision||a.name.localeCompare(b.name));
  const chosen=sorted.find(f=>f.id===name)??sorted.find(f=>f.name==='mobile.png')??sorted[0];
  const id=chosen?.id;
  useEffect(()=>{
    let current=true;
    show('');set(null);
    if(id)void client.request({op:'file',id}).then(f=>{if(current)set(f);},e=>{if(current)show(message(e));});
    return ()=>{current=false;};
  },[client,id]);
  if(!files.length)return null;
  function download(){
    if(!file)return;
    const value=file.encoding==='base64'?Uint8Array.from(atob(file.content),ch=>ch.charCodeAt(0)):file.content;
    saveOutput('r'+file.revision+'-'+file.name,new Blob([value],{type:file.mime}));
  }
  return <section className="nx-panel">
    <div className="nx-row"><h3>Files &amp; tests</h3><small>{files.length} saved</small></div>
    <div className="nx-file-list">{sorted.map(f=><button type="button" className="nx-file" key={f.id}
      aria-pressed={chosen.id===f.id} onClick={()=>select(f.id)}>
      <Icon name="file"/><span>{f.name}</span><small>v{f.revision}</small>
    </button>)}</div>
    {error&&<p role="alert" className="nx-error">{error}</p>}
    {file&&file.id===chosen.id&&<>
      <div className="nx-row"><b>{file.name}</b><Button icon="down" tone="muted" onClick={download}>Save file</Button></div>
      {file.mime==='image/png'&&file.encoding==='base64'?<figure><img className="nx-mobile-shot" src={'data:image/png;base64,'+file.content} alt="Mobile rendering of this catalog"/><figcaption>390 × 844 · captured locally</figcaption></figure>
        :<pre tabIndex={0} aria-label={file.name+' text'}>{file.content}</pre>}
      <details><summary>File integrity</summary><p>{file.bytes.toLocaleString()} bytes · SHA-256</p><code>{file.sha256}</code></details>
    </>}
  </section>;
}
function Decision({review:r,previous,dispatch,canAct}:{review:Review;previous?:Review;dispatch:Dispatch;canAct:boolean}){
  const [editing,setEditing]=useState(false);
  const [price,setPrice]=useState(decimal(r.quoteFils)),[copy,setCopy]=useState(r.proposal);
  const [pending,setPending]=useState(false);
  const amount=fromDecimal(price);
  const accept=(choice:boolean)=>dispatch({op:'decide',id:r.id,revision:r.revision,digest:r.digest,accept:choice});
  async function save(){
    setPending(true);
    if(await dispatch({op:'edit',id:r.id,revision:r.revision,quoteFils:amount,proposal:copy}))setEditing(false);
    setPending(false);
  }
  return <section className="nx-panel nx-decision">
    <div className="nx-row"><span className="nx-kicker">Owner review · v{r.revision}</span><span className="nx-tag">{r.state}</span></div>
    <h2>{aed(r.quoteFils)}</h2>
    {previous&&<p className="nx-flag">Previous {aed(previous.quoteFils)} · v{previous.revision} invalidated. The edited price needs a fresh decision.</p>}
    <p>This is a local draft. Accepting it records your decision only.</p>
    {editing?<>
      <label>Quote (AED)<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label>
      <label>Proposal<textarea rows={11} maxLength={12000} value={copy} onChange={e=>setCopy(e.target.value)}/></label>
      <small>The final total is calculated from the Quote field. A change cancels the old approval.</small>
      <div className="nx-actions">
        <Button tone="solid" onClick={save} disabled={pending||!canAct||!Number.isSafeInteger(amount)||amount<=0||!copy.trim()}>Save revision</Button>
        <Button disabled={pending} onClick={()=>setEditing(false)}>Cancel</Button>
      </div>
    </>:<>
      <pre tabIndex={0} aria-label="Current proposal">{r.proposal}</pre>
      <details className="nx-fold"><summary>Decision details</summary>
        <PairLine label="Destination">Local workspace</PairLine>
        <PairLine label="Account">{r.account}</PairLine>
        <PairLine label="Expires">{when(r.expires)}</PairLine>
        {r.decidedBy&&<PairLine label="Decided by">{r.decidedBy}</PairLine>}
        <code>SHA-256 · {r.digest}</code>
        {previous&&<details><summary>Previous proposal</summary><pre>{previous.proposal}</pre></details>}
      </details>
      {canAct&&<div className="nx-actions">
        {r.state==='pending'&&<Button tone="solid" icon="check" onClick={()=>accept(true)}>Accept draft</Button>}
        {r.state!=='invalidated'&&<Button icon="edit" onClick={()=>setEditing(true)}>Edit proposal</Button>}
        {r.state==='pending'&&<Button tone="muted" onClick={()=>accept(false)}>Request changes</Button>}
      </div>}
    </>}
  </section>;
}
export function RunView({state,client,order,dispatch,back,busy}:{state:Summary;client:TeamClient;order:WorkOrder;dispatch:Dispatch;back:()=>void;busy:boolean}){
  const owner=state.actor.role==='owner',canAct=owner&&!busy&&state.policy.enabled&&!state.globalPaused&&!state.policy.paused;
  const tasks=state.tasks.filter(t=>t.goal===order.id);
  const attempts=state.attempts.filter(t=>t.goal===order.id);
  const reviews=state.reviews.filter(r=>r.goal===order.id);
  const files=state.files.filter(f=>f.goal===order.id);
  const events=state.events.filter(e=>e.goal===order.id);
  const finished=tasks.filter(t=>t.status==='succeeded').length;
  const price=reviews[0]?.quoteFils??order.plan.totalFils;
  const known=attempts.filter(a=>a.cost?.cashMicros!=null);
  const amount=known.reduce((sum,t)=>sum+(t.cost?.cashMicros??0),0);
  const [filter,search]=useState('');
  const [trace,setTrace]=useState<EvidenceTraceView|null>(null);
  useEffect(()=>{
    let alive=true;
    client.request({op:'evidence',goal:order.id}).then(r=>{if(alive)setTrace(r);}).catch(()=>{if(alive)setTrace(null);});
    return ()=>{alive=false;};
  },[client,order.id,state.seq]);
  return <>
    <div className="nx-row">
      <Button icon="back" tone="muted" onClick={back}>Work orders</Button>
      <div className="nx-actions">
        {order.status==='blocked'&&canAct&&<Button onClick={()=>dispatch({op:'retry',goal:order.id})}>Retry blocked steps</Button>}
        {owner&&!['succeeded','cancelled','expired'].includes(order.status)&&<Button tone="danger" icon="stop" disabled={busy} onClick={()=>dispatch({op:'stop',goal:order.id})}>Stop run</Button>}
      </div>
    </div>
    <div className="nx-title">
      <div><span className="nx-kicker">{order.plan.brief.demo?'Fictional sample':'Local work order'} · {short(order.id)}</span>
        <h1>{order.plan.brief.company}</h1></div><Tag status={order.status}/>
    </div>
    <p role="status" className="nx-sub">{order.reason}</p>
    <div className="nx-stats">
      <Stat label="Tasks checked" value={finished+' / '+tasks.length}/>
      <Stat label="Draft estimate" value={aed(price)} note="No income recorded"/>
      <Stat label="Provider spend" value={known.length===attempts.length?'$'+(amount/1000000).toFixed(2):'Pending'} note={known.length+' of '+attempts.length+' attempts settled'}/>
    </div>
    <div className="nx-columns">
      <div className="nx-stack">
        <section className="nx-panel">
          <div className="nx-row"><h3>Assignments</h3><small>Local templates</small></div>
          {order.plan.steps.map(original=>{
            const t=tasks.find(t=>t.key===original.key);
            if(!t)return null;
            const s=t.spec;
            const taskAttempts=attempts.filter(a=>a.task===t.id);
            return <details className="nx-task" key={t.id}>
              <summary><span className="nx-glyph"><Icon name={s.key}/></span>
                <div><strong>{s.staff.name}</strong><p>{s.title}</p><code>{s.profile.instance} · {s.profile.model}</code></div>
                <Tag status={t.status}/>
              </summary>
              <p>{t.reason}</p>
              <PairLine label="Why">{s.reason}</PairLine>
              <PairLine label="Checks">{s.acceptance}</PairLine>
              <PairLine label="Depends on">{s.depends.join(', ')||'Ready at start'}</PairLine>
              <PairLine label="Allowed tools">{s.staff.tools.join(', ')}</PairLine>
              <PairLine label="Employee">{s.staff.id} · v{s.staff.version}</PairLine>
              <PairLine label="Last event">{events.find(e=>e.task===t.id)?.detail??'Waiting to start'}</PairLine>
              <PairLine label="Verified files">{files.filter(f=>f.task===t.id).map(f=>f.name).join(', ')||'None yet'}</PairLine>
              {canAct&&state.actor.id==='local-owner'&&['queued','blocked','running','leased','retry_wait'].includes(t.status)&&
                <HandoffForm state={state} t={t} dispatch={dispatch} key={t.revision}/>}
              {state.handoffs.filter(h=>h.task===t.id).map(h=><details className="nx-fold" key={h.id}>
                <summary>Handoff · v{h.revision} · {when(h.at)}</summary>
                <p>{h.from} → {h.to} · {h.reason}</p>
                <PairLine label="Verified files">{h.files.map(f=>f.name).join(', ')||'None'}</PairLine>
                <PairLine label="Next">{h.next}</PairLine>
                <PairLine label="Approved tools">{h.scope.join(', ')}</PairLine>
              </details>)}
              {taskAttempts.map(a=><div key={a.session} className="nx-soft">
                <strong>{a.status} · {short(a.session)}</strong>
                <PairLine label="Requested">{a.requested}</PairLine>
                <PairLine label="Actual">{a.actual??'Unconfirmed'}</PairLine>
                <PairLine label="Account">{a.account} · {a.host}</PairLine>
                <PairLine label="Duration">{a.finished!==null?(Math.max(0,a.finished-a.started)/1000).toFixed(2)+'s':'In progress'}</PairLine>
                <PairLine label="Tokens">{a.cost?.input==null||a.cost?.output==null?'Unknown':String(a.cost.input+a.cost.output)}</PairLine>
              </div>)}
            </details>;
          })}
          <details className="nx-fold"><summary>Goal &amp; run ID</summary><p>{order.plan.brief.goal}</p><code data-testid="order-id">{order.id}</code></details>
        </section>
        {reviews[0]&&<Decision key={reviews[0].id} review={reviews[0]} previous={reviews[1]} canAct={canAct} dispatch={dispatch}/>}
        <ScheduleForm state={state} client={client} order={order} dispatch={dispatch}/>
        <Notes state={state} order={order} dispatch={dispatch} canAct={canAct}/>
        <section className="nx-panel">
          <h3>Run timeline</h3>
          <label className="nx-find">Search events<input type="search" value={filter} onChange={e=>search(e.target.value)}/></label>
          <ol className="nx-events">{events.filter(e=>(e.type+' '+e.actor+' '+e.detail).toLowerCase().includes(filter.toLowerCase())).map(e=>
            <li key={e.id}><small>{when(e.at)} · {e.actor}</small><strong>{e.detail}</strong></li>)}</ol>
        </section>
      </div>
      <div className="nx-stack">
        <Evidence files={files} client={client}/>
        {files.length===0&&<div className="nx-panel"><h3>Waiting for files</h3><p>The catalog, estimate and QA report will appear as each step finishes.</p></div>}
        {trace&&<details className="nx-panel">
          <summary>Goal-to-delivery evidence trace</summary>
          <PairLine label="QA verified">{trace.qaEvidence.verified?'Passed · '+(trace.qaEvidence.viewport??'mobile'):'Pending'}</PairLine>
          <PairLine label="Delivery mode">Manual export only · {trace.delivery.automaticExternalSends} automatic sends</PairLine>
          <PairLine label="Draft vs cash">{aed(trace.financialBoundary.draftQuoteFils)} draft · {Object.keys(trace.financialBoundary.recordedCashReceivedCentsByCurrency).length?'Recorded receipts present':'0 cash recorded'}</PairLine>
          <PairLine label="Plan digest"><code>{trace.source.planDigest.slice(0,24)}</code></PairLine>
          {trace.stalledReasons.map((s,i)=><p key={i} className="nx-flag">{s.why} Next: {s.nextAction}</p>)}
          <small>{trace.financialBoundary.note}</small>
        </details>}
      </div>
    </div>
  </>;
}
