import React,{useCallback,useEffect,useRef,useState} from 'react';
import type {Summary,TeamClient,TeamCommand,WorkOrder} from '../shared/team';
import {aed,Blank,Brand,Button,Icon,message,PairLine,short,Stat,Tag,when,type Glyph} from './ui';
import {Compose} from './Compose';
import {RunView,saveOutput,type Dispatch} from './RunView';

const sections={work:'Work orders',review:'Reviews',people:'People',money:'Usage',settings:'Settings'} as const;
type Section=keyof typeof sections;
type View=Section|'new'|'run';
const live=['leased','running'];
const lane=(g:WorkOrder)=>g.status==='awaiting_approval'||g.status==='needs_review'?'Review':
  ['succeeded','cancelled','expired'].includes(g.status)?'Closed':'In progress';

function WorkList({state,open,compose,review,more,previous}:{
  state:Summary;open:(id:string)=>void;compose:()=>void;review:boolean;more?:()=>void;previous?:()=>void;
}) {
  const [filter,setFilter]=useState(''),[board,setBoard]=useState(false);
  const goals=state.goals.filter(g=>(!review||lane(g)==='Review') &&
    (g.id+' '+g.plan.brief.company+' '+g.plan.brief.goal+' '+g.status).toLowerCase().includes(filter.toLowerCase()));
  const owner=state.actor.role==='owner';
  const showRow=(g:WorkOrder)=><button type="button" className="nx-order" key={g.id} onClick={()=>open(g.id)}>
    <span className="nx-glyph"><Icon name={g.status==='succeeded'?'check':'catalog'}/></span>
    <span><strong>{g.plan.brief.company}</strong><small>{g.plan.brief.demo?'Sample · ':''}{short(g.id)} · {when(g.updated)}</small></span>
    <span className="nx-estimate">{aed(state.reviews.find(r=>r.goal===g.id)?.quoteFils??g.plan.totalFils)}</span>
    <Tag status={g.status}/><Icon name="next"/>
  </button>;
  if(!review&&!state.goals.length&&!previous)return <section className="nx-panel nx-welcome">
    <div className="nx-copy"><span className="nx-kicker">First work order</span>
      <h2>One brief. Two specialists. Your review.</h2>
      <p>Build a product catalog and quote from your own rates, or try the fictional Dubai bakery example.</p>
      {owner&&<Button tone="solid" icon="plus" onClick={compose}>Create work order</Button>}
      <small>Local templates · No AI account or API spend</small></div>
    <ol className="nx-path">
      {[['catalog','Studio','Responsive product catalog'],['estimate','Estimator','Itemized AED quote'],['review','Quality review','Mobile screenshot & math checks']].map(([icon,name,note])=>
        <li key={icon}><span className="nx-glyph"><Icon name={icon as Glyph}/></span><div><b>{name}</b><small>{note}</small></div></li>)}
    </ol>
  </section>;
  return <>
    <div className="nx-row nx-toolbar">
      <input aria-label="Search these orders" type="search" placeholder="Search this page by goal, name or ID" value={filter} onChange={e=>setFilter(e.target.value)}/>
      {!review&&<div className="nx-switch">{['List','Board'].map((name,i)=><button type="button" key={name} aria-pressed={board===!!i} onClick={()=>setBoard(!!i)}>{name}</button>)}</div>}
    </div>
    {!goals.length?<Blank label={filter?'No matching work orders':review?'Review queue is clear':'No orders here'} note={filter?'Try another name or goal.':'No matching items on this page.'} icon="review"/>:
      board?<div className="nx-board">{['In progress','Review','Closed'].map(k=><section key={k}>
        <h3>{k}</h3>{goals.filter(g=>lane(g)===k).map(showRow)}
      </section>)}</div>:<div className="nx-panel nx-list">{goals.map(showRow)}</div>}
    {(more||previous)&&<div className="nx-row">
      <Button disabled={!previous} onClick={previous}>Newer</Button><Button disabled={!more} onClick={more}>Older</Button>
    </div>}
  </>;
}
function People({state,dispatch,manage}:{state:Summary;dispatch:Dispatch;manage:boolean}){
  return <section className="nx-stack">
    <div className="nx-panel"><span className="nx-kicker">Reporting line</span><h3>Workspace owner → local planner → specialists</h3>
      <p>Every assignment has a separate session. The planner can prepare work and request a review. Only the owner can accept it.</p></div>
    {state.staff.map(p=>{
      const active=state.tasks.find(t=>t.spec.staff.id===p.id&&live.includes(t.status));
      const model=state.profiles.find(m=>m.id===p.profile);
      const recent=state.events.find(e=>e.actor===p.id);
      return <details className="nx-panel nx-person" key={p.id}>
        <summary><span className="nx-glyph"><Icon name={p.duty}/></span><div><b>{p.name}</b>
          <small>{p.profile} · v{p.version}</small></div><span className="nx-tag">{!p.active?'Suspended':active?'Working':'Available'}</span></summary>
        <p>{p.brief}</p>
        <PairLine label="Assignment">{active?.spec.title??'No visible active step'}</PairLine>
        <PairLine label="Selected by">{active?.spec.reason??'Employee binding'}</PairLine>
        <PairLine label="Profile">{model?.instance} · {model?.model}</PairLine>
        <PairLine label="Scope">{p.memory} · {p.tools.join(', ')}</PairLine>
        <PairLine label="Last event">{recent?.detail??'No activity on this page'}</PairLine>
        <PairLine label="Limits">{p.concurrency} at a time · {p.maxMs/1000}s</PairLine>
        {manage&&<Button onClick={()=>dispatch({op:'staff',id:p.id,version:p.version,patch:{active:!p.active}})}>{p.active?'Suspend employee':'Restore employee'}</Button>}
      </details>;
    })}
  </section>;
}
function Costs({state,client}:{state:Summary;client:TeamClient}){
  const [problem,set]=useState('');
  const records=state.attempts;
  const total=records.reduce((sum,a)=>sum+(a.cost?.cashMicros??0),0);
  const tokens=records.reduce((s,a)=>s+(a.cost?.input??0)+(a.cost?.output??0),0);
  const unknown=records.filter(a=>a.cost?.cashMicros==null).length;
  async function download(format:'json'|'csv'){
    try{
      const raw=await client.request({op:'usage',format});
      saveOutput('team-usage.'+format,new Blob([raw],{type:format==='csv'?'text/csv':'application/json'}));
    }catch(e){set(message(e));}
  }
  return <div className="nx-stack">
    <div className="nx-stats"><Stat label="Known provider spend" value={'$'+(total/1000000).toFixed(2)} note={unknown+' unknown or pending'}/>
      <Stat label="Reported tokens" value={tokens} note="No cached subtotals added"/>
      <Stat label="Attempts" value={records.length} note="Includes review and retries"/></div>
    <section className="nx-panel">
      <div className="nx-row"><h3>Work on this page</h3><small>{state.goals.length} orders</small></div>
      <p>Local templates do not use AI tokens. Draft prices are estimates for the owner, separate from provider spend and recorded income.</p>
      {records.map(a=><div key={a.session} className="nx-cost">
        <div><b>{a.employee}</b><code>{a.actual??a.requested} · {short(a.session)}</code><small>{a.provider} · {a.account}</small></div>
        <div><b>{a.cost?.cashMicros==null?'Pending':'$'+(a.cost.cashMicros/1000000).toFixed(2)}</b><small>{a.status}</small></div>
      </div>)}
      <h3>Export all team attempts</h3>
      <div className="nx-actions">
        <Button icon="down" onClick={()=>download('csv')}>CSV</Button>
        <Button icon="down" onClick={()=>download('json')}>JSON</Button>
      </div>{problem&&<p role="alert">{problem}</p>}
    </section>
  </div>;
}
function Settings({state,manage,dispatch}:{state:Summary;manage:boolean;dispatch:Dispatch}){
  const p=state.policy;
  return <section className="nx-panel">
    <h3>Company access</h3>
    <PairLine label="Workspace">{state.company}</PairLine>
    <PairLine label="Your role">{state.actor.role}</PairLine>
    <PairLine label="Provider writes">Off · local work only</PairLine>
    <PairLine label="Browser pairing">{p.web?'Allowed on this device':'Off'}</PairLine>
    <PairLine label="Concurrent tasks">{p.concurrency}</PairLine>
    <PairLine label="Daily provider limit">{'$'+(p.dailyMicros/1e6).toFixed(2)}</PairLine>
    <PairLine label="Automatic schedules">{p.schedules?'Enabled':'Off'}</PairLine>
    <p>{manage?'The browser service starts only from your terminal. A browser needs a one-time pairing code.':'Only the local owner can change these settings.'}</p>
    {manage&&<div className="nx-actions">
      <Button onClick={()=>dispatch({op:'policy',patch:{web:!p.web}})}>{p.web?'Revoke browser access':'Allow browser pairing'}</Button>
      <Button onClick={()=>dispatch({op:'policy',patch:{enabled:!p.enabled}})}>{p.enabled?'Disable work orders':'Enable work orders'}</Button>
    </div>}
  </section>;
}

export function Board({client,desktop=false,logout}:{client:TeamClient;desktop?:boolean;logout?:()=>void}){
  const [state,setState]=useState<Summary>();
  const [view,show]=useState<View>('work');
  const [target,select]=useState<string>();
  const [cursors,page]=useState<number[]>([]);
  const [busy,lock]=useState(false),[offline,stale]=useState(false);
  const [error,report]=useState('');
  const top=useRef<HTMLDivElement>(null);
  const version=useRef(0);
  const fetchState=useCallback(async()=>{
    const seq=++version.current;
    try{
      const result=await client.request({op:'state',before:target?undefined:cursors.at(-1),goal:target});
      if(version.current===seq){setState(result);stale(false);}
    }catch{if(version.current===seq)stale(true);}
  },[client,cursors,target]);

  useEffect(()=>{
    void fetchState();
    const detach=client.subscribe(()=>void fetchState(),()=>stale(true));
    const focus=()=>void fetchState();
    window.addEventListener('focus',focus);
    return ()=>{version.current++;detach();window.removeEventListener('focus',focus);};
  },[fetchState,client]);
  function navigate(to:View,id?:string){
    report('');show(to);select(id);page([]);
    requestAnimationFrame(()=>{top.current?.focus();top.current?.scrollIntoView({block:'start'});});
  }
  async function dispatch(cmd:TeamCommand){
    if(busy||offline)return false;
    lock(true);report('');
    try{await client.request(cmd);await fetchState();return true;}
    catch(e){report(message(e));await fetchState();return false;}
    finally{lock(false);}
  }
  if(!state)return <div className="nx"><div className="nx-panel" role="status">{offline?'Connection unavailable. Reconnect to your local service.':'Loading work orders…'} {offline&&<Button onClick={fetchState}>Retry</Button>}</div></div>;
  const owner=state.actor.role==='owner',manage=desktop&&owner;
  const active=state.policy.enabled,paused=state.policy.paused||state.globalPaused;
  const goal=state.goals.find(g=>g.id===target);
  const pending=target?0:state.reviews.filter(r=>r.state==='pending').length;
  const section=view==='run'||view==='new'?'work':view;
  const workspace=state.company;
  const start=()=>navigate('new');
  return <div className={'nx '+(desktop?'nx-embedded':'nx-web')} ref={top} tabIndex={-1} dir="ltr">
    <header className="nx-head">
      {!desktop&&<Brand/>}
      <div className="nx-company"><b>{workspace}</b><small>{state.actor.role}</small></div>
      <span role="status" className={'nx-status '+(offline?'nx-offline':'')}><i/>{offline?'Offline':paused?'Paused':!active?'Disabled':state.service?'Service online':'Queue idle'}</span>
      {logout&&<Button tone="muted" aria-label="Disconnect this browser" icon="exit" onClick={logout}/>}
    </header>
    <nav aria-label="Team sections" className="nx-nav">{Object.entries(sections).map(([key,label])=>
      <button key={key} type="button" aria-current={key===section?'page':undefined} onClick={()=>navigate(key as Section)}>
        <Icon name={key as Glyph}/>{label}{key==='review'&&pending>0&&<b>{pending}</b>}
      </button>)}
    </nav>
    <div className="nx-body">
      {offline&&<div className="nx-alert" role="status">Showing saved state. Actions pause until the service reconnects.<Button onClick={fetchState}>Reconnect</Button></div>}
      {paused&&<div className="nx-alert">Work is paused. {state.globalPaused?'Use Resume in Desktop.':manage?<Button onClick={()=>dispatch({op:'policy',patch:{paused:false}})}>Resume</Button>:'Ask the local owner to resume.'}</div>}
      {error&&<div role="alert" className="nx-error">{error} <Button onClick={()=>report('')}>Dismiss</Button></div>}
      {view!=='new'&&view!=='run'&&<div className="nx-title">
        <div><span className="nx-kicker">Independent team</span><h1>{sections[view]}</h1></div>
        <div className="nx-actions">
          {manage&&active&&!paused&&<Button disabled={offline||busy} onClick={()=>dispatch({op:'policy',patch:{paused:true}})}>Pause team</Button>}
          {owner&&active&&state.goals.length>0&&view==='work'&&<Button icon="plus" tone="solid" disabled={offline||busy} onClick={start}>New order</Button>}
        </div>
      </div>}
      {!active&&view!=='settings'&&<Blank label="Start with a local team" note="Opt in to two local workers and a quality review. Your existing workflows stay as they are. No cloud account required.">
        {manage?<Button icon="check" tone="solid" disabled={offline||busy} onClick={()=>dispatch({op:'policy',patch:{enabled:true}})}>Enable work orders</Button>
          :<p>Enable work orders in Desktop or with the local CLI.</p>}
      </Blank>}
      {active&&(view==='work'||view==='review')&&<WorkList state={state} review={view==='review'} open={id=>navigate('run',id)} compose={start}
        more={state.nextCursor?()=>page(prev=>[...prev,state.nextCursor!]):undefined}
        previous={cursors.length?()=>page(prev=>prev.slice(0,-1)):undefined}/>}
      {active&&view==='new'&&<Compose client={client} state={state} offline={offline} onClose={()=>navigate('work')} onRun={id=>navigate('run',id)}/>}
      {active&&view==='run'&&(goal?<RunView key={goal.id} state={state} order={goal} client={client} dispatch={dispatch} back={()=>navigate('work')} busy={busy||offline}/>:
        <p role="status">Loading work order…</p>)}
      {active&&view==='people'&&<People state={state} dispatch={dispatch} manage={manage}/>}
      {active&&view==='money'&&<Costs state={state} client={client}/>}
      {view==='settings'&&<Settings state={state} manage={manage} dispatch={dispatch}/>}
    </div>
  </div>;
}
