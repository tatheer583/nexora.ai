import React, {useRef,useState} from 'react';
import {SAMPLE_BRIEF,type TeamPlan,type TeamClient,type WorkRequest,type Duty,type Summary} from '../shared/team';
import {aed,Button,Icon,fromDecimal,decimal,message} from './ui';

type Input = {
  company:string; goal:string; demo:boolean;
  products:{name:string;description:string;price:string}[];
  rates:{item:string;hours:string;price:string}[];
};
const blank:Input = {
  company:'',goal:'',demo:false,
  products:[{name:'',description:'',price:''}],rates:[{item:'',hours:'',price:''}],
};
const sample:Input={
  ...SAMPLE_BRIEF,products:SAMPLE_BRIEF.products.map(p=>({...p,price:decimal(p.fils)})),
  rates:SAMPLE_BRIEF.rates.map(r=>({item:r.item,hours:String(r.hours),price:decimal(r.filsPerHour)})),
};
function prepare(form:Input,overrides:WorkRequest['overrides'],assignees:WorkRequest['assignees']):WorkRequest {
  const brief={
    company:form.company.trim(),goal:form.goal.trim(),demo:form.demo,
    products:form.products.map(p=>({name:p.name.trim(),description:p.description.trim(),fils:fromDecimal(p.price)})),
    rates:form.rates.map(r=>({item:r.item.trim(),hours:Number(r.hours),filsPerHour:fromDecimal(r.price)})),
  };
  if(!brief.goal||!brief.company)throw Error('Add a goal and a business name.');
  if(brief.products.some(p=>!p.name||!p.description||!Number.isSafeInteger(p.fils)))throw Error('Check product names, descriptions and AED prices.');
  if(brief.rates.some(r=>!r.item||!Number.isInteger(r.hours)||r.hours<1||!Number.isSafeInteger(r.filsPerHour)||r.filsPerHour<1))
    throw Error('Add a service, whole hours and an hourly price for each rate.');
  return {brief,overrides,...(assignees&&Object.keys(assignees).length?{assignees}:{})};
}
function overridesFor(overrides:WorkRequest['overrides'],k:Duty,value:string) {
  const next={...overrides};
  if(value)next[k]=value;else delete next[k];
  return next;
}

export function Compose({client,state,onRun,onClose,offline}:{
  client:TeamClient;state:Summary;onRun:(id:string)=>void;onClose:()=>void;offline:boolean;
}) {
  const [form,set]=useState<Input>(blank);
  const [assignees,setPeople]=useState<WorkRequest['assignees']>({});
  const [overrides,setOverrides]=useState<WorkRequest['overrides']>({});
  const [view,setView]=useState<{plan:TeamPlan;work:WorkRequest;readOnly:boolean}|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [details,setDetails]=useState(false);
  const trigger=useRef(crypto.randomUUID());
  const heading=useRef<HTMLHeadingElement>(null);
  const owner=state.actor.role==='owner';
  const paused=state.policy.paused||state.globalPaused;
  function update(next:Input){set(next);setError('');setView(null);trigger.current=crypto.randomUUID();}
  function focusTitle(){requestAnimationFrame(()=>heading.current?.focus());}
  async function preview(readOnly:boolean) {
    setBusy(true);setError('');
    try{
      const work=prepare(form,overrides,assignees);
      const plan=await client.request({op:readOnly?'ask':'plan',work});
      setView({plan,work,readOnly});focusTitle();
    }catch(e){setDetails(true);setError(message(e));}
    finally{setBusy(false);}
  }
  async function run(){
    if(!view || busy || view.readOnly || !owner || paused)return;
    setBusy(true);setError('');
    try{
      const result=await client.request({op:'execute',work:view.work,digest:view.plan.digest,trigger:trigger.current});
      onRun(result.id);
    }catch(e){setError(message(e));setBusy(false);}
  }
  const alert=error&&<p className="nx-error" role="alert">{error}</p>;
  if(view)return <section className="nx-panel nx-compose">
    <div className="nx-row"><Button icon="back" tone="muted" disabled={busy} onClick={()=>{setView(null);setError('');focusTitle();}}>Edit brief</Button>
      <span className="nx-kicker">{view.readOnly?'Ask · read only':'Plan · no work started'}</span></div>
    <h2 tabIndex={-1} ref={heading}>{view.readOnly?'What would happen?':view.plan.brief.company+' · review your plan'}</h2>
    <p>{view.plan.brief.goal}</p>
    <div className="nx-plan">{view.plan.steps.map((s,i)=><article key={s.key}>
      <span className="nx-glyph"><Icon name={s.key}/></span><small>{i<2?'In parallel':'After both files arrive'}</small>
      <h3>{s.title}</h3><p>{s.acceptance}</p><b>{s.staff.name}</b><code>{s.profile.model}</code>
      <small>{s.reason} · {s.staff.tools.join(', ')} · limit {s.staff.maxMs/1000}s</small>
    </article>)}</div>
    <div className="nx-row nx-soft"><div><small>Project estimate · {form.demo?'fictional':'draft'}</small><h3>{aed(view.plan.totalFils)}</h3></div>
      <div><small>Model charges</small><h3>$0 · local templates</h3></div></div>
    <p>QA uses an installed Chrome, Edge or Chromium browser to check the mobile layout. Nothing is sent, billed or published.</p>
    {alert}
    <div className="nx-actions">
      {view.readOnly?<Button tone="solid" disabled={offline||busy} onClick={()=>preview(false)}>Review plan</Button>:
        owner&&<Button icon="next" tone="solid" disabled={offline||busy||paused||!state.policy.enabled} onClick={run}>{busy?'Starting…':'Run locally'}</Button>}
      <Button disabled={busy} onClick={onClose}>Cancel</Button>
    </div>
  </section>;
  return <section className="nx-panel nx-compose">
    <div className="nx-row">
      <div><span className="nx-kicker">Catalog &amp; quote · AED</span>
        <h2 tabIndex={-1} ref={heading}>What should your team make?</h2></div>
      <Button tone="muted" icon="close" aria-label="Close brief" onClick={onClose}/>
    </div>
    <p>Turn a product list and your rates into a mobile catalog, estimate and editable proposal. Local templates follow this format.</p>
    <div className="nx-actions">
      <Button icon="catalog" disabled={busy} onClick={()=>{update(sample);setDetails(false);}}>Use bakery example</Button>
      {form.demo&&<><span className="nx-sample">Fictional brief &amp; rates</span><Button tone="muted" onClick={()=>{update(blank);setDetails(true);}}>Start blank</Button></>}
    </div>
    <label>Goal<textarea rows={4} maxLength={1600} placeholder="Describe the catalog, quote and constraints…" value={form.goal} onChange={e=>update({...form,goal:e.target.value})}/></label>
    <label>Business name<input maxLength={80} autoComplete="off" value={form.company} onChange={e=>update({...form,company:e.target.value})}/></label>
    <details className="nx-fold" open={details} onToggle={e=>setDetails(e.currentTarget.open)}>
      <summary>Products &amp; rates <small>{form.products.length} products · {form.rates.length} rates</small></summary>
      {form.products.map((p,i)=><div key={i} className="nx-line">
        <label>Product {i+1}<input maxLength={60} value={p.name} onChange={e=>update({...form,products:form.products.map((s,j)=>i===j?{...p,name:e.target.value}:s)})}/></label>
        <label>Description<input maxLength={160} value={p.description} onChange={e=>update({...form,products:form.products.map((s,j)=>i===j?{...p,description:e.target.value}:s)})}/></label>
        <label>Price (AED)<input inputMode="decimal" value={p.price} onChange={e=>update({...form,products:form.products.map((s,j)=>i===j?{...p,price:e.target.value}:s)})}/></label>
        <Button icon="close" disabled={form.products.length===1} aria-label={'Remove product '+(i+1)} onClick={()=>update({...form,products:form.products.filter((_,j)=>j!==i)})}/>
      </div>)}
      <Button icon="plus" disabled={form.products.length>=24} onClick={()=>update({...form,products:[...form.products,blank.products[0]]})}>Add product</Button>
      {form.rates.map((r,i)=><div key={i} className="nx-line">
        <label>Service {i+1}<input maxLength={80} value={r.item} onChange={e=>update({...form,rates:form.rates.map((s,j)=>i===j?{...r,item:e.target.value}:s)})}/></label>
        <label>Hours<input inputMode="numeric" value={r.hours} onChange={e=>update({...form,rates:form.rates.map((s,j)=>i===j?{...r,hours:e.target.value}:s)})}/></label>
        <label>AED / hour<input inputMode="decimal" value={r.price} onChange={e=>update({...form,rates:form.rates.map((s,j)=>i===j?{...r,price:e.target.value}:s)})}/></label>
        <Button icon="close" disabled={form.rates.length===1} aria-label={'Remove service '+(i+1)} onClick={()=>update({...form,rates:form.rates.filter((_,j)=>j!==i)})}/>
      </div>)}
      <Button icon="plus" disabled={form.rates.length>=20} onClick={()=>update({...form,rates:[...form.rates,blank.rates[0]]})}>Add service</Button>
    </details>
    <details className="nx-fold"><summary>Choose work profiles</summary>
      {state.staff.filter(p=>p.primary!==false).map(base=>{
        const p=state.staff.find(s=>s.duty===base.duty&&s.id===assignees?.[base.duty])??base;
        return <div className="nx-soft" key={base.id}>
        <label>Specialist · {base.duty}
          <select value={assignees?.[base.duty]??''} onChange={e=>{
            setPeople(overridesFor(assignees,base.duty,e.target.value));
            setOverrides(overridesFor(overrides,base.duty,''));update(form);
          }}>
            <option value="">{base.name} · {base.active?'Default':'Inactive'}</option>
            {state.staff.filter(s=>s.duty===base.duty&&s.primary===false&&s.active&&!s.revoked)
              .map(s=><option key={s.id} value={s.id}>{s.name} · v{s.version}</option>)}
          </select>
        </label>
        <label>Profile · {p.name}
        <select value={overrides?.[p.duty]??''} onChange={e=>{setOverrides(overridesFor(overrides,p.duty,e.target.value));update(form);}}>
          <option value="">Employee setting · {p.profile}</option>
          {state.profiles.filter(s=>s.enabled&&p.allowed.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.model}</option>)}
        </select>
        </label>
        </div>;
      })}
    </details>
    {alert}
    <div className="nx-actions"><Button tone="solid" icon="next" disabled={offline||busy} onClick={()=>preview(false)}>Review plan</Button>
      <Button disabled={offline||busy} onClick={()=>preview(true)}>Ask only</Button>
      <small>Nothing runs until you confirm.</small>
    </div>
  </section>;
}
