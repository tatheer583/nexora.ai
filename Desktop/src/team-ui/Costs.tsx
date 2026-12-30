import React,{useEffect,useState} from 'react';
import type {Summary,TeamClient,UsageDimension,UsageReport,BudgetDecision,Limits,Totals} from '../shared/team';
import {Button,message,PairLine,short,Stat,when} from './ui';
import {saveOutput,type Dispatch} from './RunView';

const limitNames:Record<keyof Limits,string>={
  runMicros:'Per run',dailyMicros:'Day',monthlyMicros:'Month',projectMicros:'Project lifetime',
  employeeMicros:'Per employee',companyMicros:'Company lifetime',modelMicros:'Per model',headroomMicros:'Completion reserve',
};
const keys=Object.keys(limitNames) as (keyof Limits)[];
const money=(value:number)=>'$'+(value/1e6).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:6});
const groups:UsageDimension[]=['employee','project','model','provider','goal','activity','day','account','task'];
function LimitsEditor({client,state,dispatch}:{state:Summary;client:TeamClient;dispatch:Dispatch}){
  const [values,update]=useState(()=>Object.fromEntries(keys.map(k=>[k,String(state.policy[k]/1e6)])));
  const [decision,preview]=useState<BudgetDecision>(),[error,problem]=useState(''),[busy,set]=useState(false);
  async function inspect(){
    problem('');set(true);
    try{
      if(keys.some(k=>!/^\d{1,7}(\.\d{1,6})?$/.test(values[k])))throw Error('Use dollars with up to six decimal places.');
      const requested=Object.fromEntries(keys.map(k=>[k,Math.round(Number(values[k])*1e6)])) as Limits;
      preview(await client.request({op:'budget-review',requested}));
    }catch(e){problem(message(e));}
    finally{set(false);}
  }
  async function save(d:BudgetDecision){
    set(true);
    const result=await dispatch({op:'budget-accept',requested:d.requested,digest:d.digest,issued:d.issued});
    set(false);preview(undefined);if(result)problem('Budget limits saved.');
  }
  return <details className="nx-panel">
    <summary>Local limits · USD</summary>
    <p>These limits govern new reservations. They do not authorize paid accounts or change a provider bill. A zero cap permits free tasks only.</p>
    {!decision?<><div className="nx-limit-grid">
      {keys.map(k=><label key={k}>{limitNames[k]}<input inputMode="decimal" value={values[k]}
        onChange={e=>update({...values,[k]:e.target.value})}/></label>)}
    </div><Button onClick={inspect} disabled={busy}>Review limits</Button></>:<>
      {keys.filter(k=>decision.current[k]!==decision.requested[k]).map(k=>
        <PairLine label={limitNames[k]} key={k}>{money(decision.current[k])} → {money(decision.requested[k])}</PairLine>)}
      <p>{decision.scope} · expires {when(decision.expires)}</p>
      <div className="nx-actions">
        <Button onClick={()=>preview(undefined)} disabled={busy}>Back</Button>
        <Button onClick={()=>save(decision)} tone="solid" disabled={busy}>Confirm limits</Button>
      </div>
    </>}
    {error&&<p role="status">{error}</p>}
  </details>;
}

function detail(v:Totals){
  return v.count+' attempts · '+v.measuredCash+' priced · '+v.unknown+' unpriced · '+v.unsettled+' pending';
}
export function Costs({state,client,manage,dispatch}:{state:Summary;client:TeamClient;manage:boolean;dispatch:Dispatch}){
  const [error,set]=useState('');
  const [group,choose]=useState<UsageDimension>('employee'),[data,show]=useState<UsageReport>();
  const [limit,page]=useState(20);
  useEffect(()=>{
    let current=true;
    set('');
    client.request({op:'report',group}).then(r=>{if(current)show(r);})
      .catch(e=>{if(current){show(undefined);set(message(e));}});
    return ()=>{current=false;};
  },[client,state.seq,state.workspace,group]);
  async function download(format:'json'|'csv',grouped:boolean){
    try{
      const raw=await client.request({op:'usage',format,...(grouped?{group}:{})});
      saveOutput('team-usage-'+(grouped?group:'attempts')+'.'+format,new Blob([raw],{type:format==='csv'?'text/csv':'application/json'}));
    }catch(e){set(message(e));}
  }
  if(!data)return <p role="status">{error||'Reading usage…'}</p>;
  const total=data.total;
  return <div className="nx-stack">
    <div className="nx-stats">
      <Stat label="Known provider spend" value={money(total.cashMicros)} note={detail(total)}/>
      <Stat label="Reported tokens" value={total.tokens} note={total.missingTokens+' settled attempts missing counts'}/>
      <Stat label="Today" value={money(data.today.cashMicros)} note={'Limit '+money(state.policy.dailyMicros)+' · '+data.zone}/>
    </div>
    {data.warnings.map((warning,i)=><p className="nx-flag" role="status" key={i}>{warning}</p>)}
    <section className="nx-panel">
      <div className="nx-row"><h3>Usage by {group}</h3>
        <select aria-label="Group usage" value={group} onChange={e=>{show(undefined);choose(e.target.value as UsageDimension);page(20);}}>
          {groups.map(k=><option key={k}>{k}</option>)}
        </select>
      </div>
      {data.groups.length===0&&<p>No attempts yet. Local templates use no model tokens.</p>}
      {data.groups.slice(0,limit).map(({name,values:v})=><details key={name} className="nx-fold">
        <summary>{name} · {money(v.cashMicros)} known</summary>
        <p>{detail(v)}</p>
        <PairLine label="Tokens">{v.input} in + {v.output} out · {v.cached} cached and {v.reasoning} reasoning already included where reported</PairLine>
        <PairLine label="Execution time">{v.computeMinutes.toFixed(3)} min · {v.missingCompute} unknown</PairLine>
        <PairLine label="Subscription usage">{v.subscription} reported units · {v.missingSubscription} unknown</PairLine>
        <PairLine label="Reserved">{money(v.pending)} pending · {money(v.unpricedReserve)} unpriced</PairLine>
      </details>)}
      {limit<data.groups.length&&<Button onClick={()=>page(limit+20)}>Show more</Button>}
      <div className="nx-actions">
        <Button icon="down" onClick={()=>download('csv',true)}>Group CSV</Button>
        <Button icon="down" onClick={()=>download('json',true)}>Group JSON</Button>
      </div>
    </section>
    <details className="nx-panel">
      <summary>Forecast &amp; coverage</summary>
      <PairLine label="This month">{money(data.month.cashMicros)} known · {money(state.policy.monthlyMicros)} limit</PairLine>
      <PairLine label="Unpriced">{money(total.unpricedReserve)} retained · {total.unknown} pending reconciliation</PairLine>
      <PairLine label="Pending">{money(total.pending)} reserved</PairLine>
      <PairLine label="Additional forecast">{data.forecast.pendingTasks} steps · {data.forecast.maximumMicros===null?'Unknown':money(data.forecast.maximumMicros)}</PairLine>
      <p>{data.forecast.basis}</p>
      <PairLine label="Over reservation">{money(total.overshoot)}</PairLine>
      <PairLine label="Estimated equivalent">{money(total.estimatedMicros)} reported · {total.missingEstimates} unpriced</PairLine>
      <PairLine label="Retries">{total.retries} retries · {total.cancelled} stopped or expired attempts</PairLine>
      <small>Draft prices, cash received and provider charges are tracked separately. Estimates never authorize spending.</small>
    </details>
    {manage&&<LimitsEditor state={state} client={client} dispatch={dispatch}/>}
    <details className="nx-panel">
      <summary>Individual attempts</summary>
      <p>Recent work orders on this page. Both exports contain the full company history.</p>
      {state.attempts.map(a=><div key={a.session} className="nx-cost">
        <div><b>{a.employee}</b><code>{a.actual??a.requested} · {short(a.session)}</code><small>{a.provider} · {a.account}</small></div>
        <div><b>{!a.cost?'Pending':a.cost.cashMicros===null?'Unknown':money(a.cost.cashMicros)}</b><small>{a.status}</small></div>
      </div>)}
      <div className="nx-actions">
        <Button icon="down" onClick={()=>download('csv',false)}>CSV</Button>
        <Button icon="down" onClick={()=>download('json',false)}>JSON</Button>
      </div>
    </details>
    {error&&<p role="alert">{error}</p>}
  </div>;
}
