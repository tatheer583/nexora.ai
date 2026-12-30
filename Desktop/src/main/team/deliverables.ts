import { Worker } from 'node:worker_threads';
import type { Artifact, Brief, Duty, PlanStep } from '../../shared/team';
import { check, hash, TeamError } from './plan';
import type { Capture } from './capture';
import { evidenceBytes } from './store';

export type WorkerInput = { company:string; demo:boolean; products?:Brief['products']; rates?:Brief['rates'] };
export type Execution = {
  session:string; workspace:string; project:string; task:string; step:PlanStep;
  brief:Brief; inputs: Artifact[]; signal:AbortSignal;
};
export type Executor = (ctx:Execution)=>Promise<Artifact[]>;

// Pure template function. The build bundles this trusted entry for dedicated worker
// threads. The user instruction, products and rates are structured data only.
export function renderLocal(input:WorkerInput):Artifact[] {
  const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const money=(fils:number)=>'AED '+(fils/100).toFixed(2);
  if (input.products) {
    const products=input.products.map((p,i)=>`<article data-product="${i}" data-price="${p.fils}">
      <div class="tile"><span>0${i+1}</span><b aria-hidden="true">${esc(p.name.trim().slice(0,1).toUpperCase())}</b></div>
      <div class="copy"><h2>${esc(p.name)}</h2><p>${esc(p.description)}</p><strong>${money(p.fils)}</strong></div></article>`).join('\n');
    const content=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(input.company)} · Catalog</title><style>
*{box-sizing:border-box}body{margin:0;background:#fcf7ec;color:#352314;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:1030px;margin:auto;padding:clamp(20px,5vw,58px)}header{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid #c5ad94;padding-bottom:14px;font:700 11px/1.4 monospace;letter-spacing:1px;text-transform:uppercase}
h1,h2{font-family:Georgia,serif;letter-spacing:-.035em;font-weight:500}h1{font-size:clamp(41px,8vw,80px);line-height:1.05;margin:34px 0}h2{font-size:25px;line-height:1.1;margin:0}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:18px}
article{border:1px solid #ddcdb8;background:#fffdf6;border-radius:16px;overflow:hidden}
.tile{position:relative;display:grid;place-items:center;min-height:155px;background:#f0c08e;color:#7a341c}
.tile span{position:absolute;top:12px;left:12px;font:12px monospace}.tile b{border:1px solid currentColor;border-radius:100%;padding:12px;width:98px;height:98px;text-align:center;font:italic 60px/1.1 Georgia,serif}
article:nth-child(3n+2) .tile{background:#522f25;color:#f7d2aa}article:nth-child(3n) .tile{background:#b8c39d;color:#244232}
.copy{padding:19px}p{color:#665443;font-size:14px;margin:8px 0 14px}strong{font-size:14px;color:#6b3416}footer{margin-top:28px;font-size:12px;color:#665443}
@media(max-width:580px){section{grid-template-columns:1fr;gap:13px}article{display:grid;grid-template-columns:28% minmax(0,1fr)}.tile b{font-size:34px;width:59px;height:59px}.copy{padding:17px 12px}h2{font-size:22px}}
</style></head><body><main><header><span>Product catalog</span><span>${input.demo?'Fictional sample':'Private draft'}</span></header>
<h1>${esc(input.company)}</h1><section>${products}</section><footer>Prices in AED · Preview only · No orders collected</footer></main></body></html>`;
    return [{name:'catalog.html',mime:'text/html',content}];
  }
  if(!input.rates)throw Error('Missing rates.');
  const lines=input.rates.map(r=>({...r,amountFils:r.hours*r.filsPerHour}));
  const totalFils=lines.reduce((sum,r)=>sum+r.amountFils,0);
  const md=(s:string)=>s.replace(/[\r\n]/g,' ').replace(/[\\\[\]()*_<>#\x60!|]/g,'\\$&');
  const proposal=['# Catalog proposal for '+md(input.company),input.demo?'Fictional example. No client commitment.':'Draft for owner review.',
    'Scope: responsive product catalog with item descriptions and prices. No online ordering or deployment.',
    ...lines.map(r=>'- '+md(r.item)+' — '+r.hours+' h × '+money(r.filsPerHour)+' = '+money(r.amountFils)),
    '**Estimated total: '+money(totalFils)+'**','Terms and delivery date require separate agreement.'].join('\n\n');
  return [{name:'breakdown.json',mime:'application/json',content:JSON.stringify({currency:'AED',lines,totalFils},null,2)},
    {name:'proposal.md',mime:'text/markdown',content:proposal}];
}

declare const __TEAM_WORKER__: string;
const workerUrl = () => new URL('data:text/javascript;base64,'+__TEAM_WORKER__);
function runLocal(input:WorkerInput,signal:AbortSignal):Promise<Artifact[]> {
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker = new Worker(workerUrl(), {workerData:input,env:{},execArgv:[],
      resourceLimits:{maxOldGenerationSizeMb:32,maxYoungGenerationSizeMb:8,stackSizeMb:2}});
    let settled=false;
    const finish=(out?:Artifact[])=>{
      if(settled)return;
      settled=true;
      signal.removeEventListener('abort',cancel);
      void worker.terminate();
      if(out) resolve(out); else reject(new TeamError('Local worker stopped. Check available memory before retrying.'));
    };
    const cancel=()=>finish();
    signal.addEventListener('abort',cancel,{once:true});
    worker.once('error',cancel);
    worker.once('exit',cancel);
    worker.once('message',finish);
  });
}

export function workInput(key:Duty,b:Brief): WorkerInput {
  return {company:b.company,demo:b.demo,...(key==='catalog'?{products:b.products}:{rates:b.rates})};
}

export function verifyInputs(b:Brief, files:Artifact[]) {
  const get=(name:string)=>{
    const file=files.find(f=>f.name===name);
    check(file,'Missing evidence: '+name);
    return file.content;
  };
  const html=get('catalog.html');
  check(html === renderLocal(workInput('catalog',b))[0].content, 'Catalog does not match the approved products.');
  check((html.match(/<article data-product=/g)??[]).length===b.products.length &&
    html.includes('name="viewport"') && html.includes('@media(max-width:580px)'),'Missing product or responsive layout.');
  const quote=JSON.parse(get('breakdown.json'));
  check(quote.currency==='AED' && quote.lines.length===b.rates.length, 'Missing quote lines.');
  let amount=0n;
  for (const [i,line] of b.rates.entries()) {
    const subtotal=BigInt(line.hours)*BigInt(line.filsPerHour);
    check(quote.lines[i].item===line.item && BigInt(quote.lines[i].amountFils)===subtotal,'Incorrect line amount.');
    amount+=subtotal;
  }
  check(BigInt(quote.totalFils)===amount && get('proposal.md').includes('AED '+(Number(amount)/100).toFixed(2)),
    'Quote and proposal disagree.');
  return {html,amount:Number(amount)};
}

export function executor(capture:Capture):Executor {
  return async ({step,brief,inputs,signal})=>{
    if(step.key!=='review')return runLocal(workInput(step.key,brief),signal);
    const {html,amount}=verifyInputs(brief,inputs);
    const image=await capture(html,signal);
    const checks={products:brief.products.length,quoteFils:amount,arithmetic:'passed',catalog:'passed',
      viewport:image.viewport,renderer:image.browser,layout:image.layout,
      inputs:inputs.map(f=>({name:f.name,sha256:hash(evidenceBytes(f))}))};
    return [{name:'checks.json',mime:'application/json',content:JSON.stringify(checks,null,2)},
      {name:'mobile.png',mime:'image/png',encoding:'base64',content:image.png.toString('base64')}];
  };
}
