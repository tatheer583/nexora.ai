import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, TeamError } from './plan';

export type Capture = (html:string,signal:AbortSignal)=>Promise<{
  png: Buffer; browser: string; viewport:string; layout: string;
}>;

export function pngViewport(png:Buffer) {
  check(png.length>=64 && png.length<=3_000_000 && png.subarray(0,8).toString('hex')==='89504e470d0a1a0a' &&
    png.subarray(12,16).toString()==='IHDR','The browser did not produce a valid PNG.');
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  check(width===390 && height===844, 'Unexpected mobile viewport.');
  return width+'×'+height;
}

// Chromium can clamp the outer window to a minimum width even while writing
// a 390px PNG. Constrain the child frame, then measure its actual DOM. The
// escaped catalog is inert, sandboxed and can't grant itself script access.
export function mobileFrame(html:string):string {
  const nonce=randomBytes(16).toString('hex');
  const content=html.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self' about:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<style>html,body{margin:0;padding:0;overflow:hidden}iframe{display:block;border:none;width:390px;height:844px}</style></head>
<body><iframe sandbox="allow-same-origin" srcdoc="${content}"></iframe>
<script nonce="${nonce}">addEventListener('load',()=>{
  const f=document.querySelector('iframe'),d=f.contentDocument;
  const cards=[...d.querySelectorAll('article[data-product]')],w=f.contentWindow.innerWidth;
  const fits=cards.length&&w===390&&f.contentWindow.innerHeight===844&&d.documentElement.scrollWidth<=w&&
    cards.every(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.left>=0&&r.right<=w&&r.height>0&&el.scrollWidth<=el.clientWidth&&
        el.querySelector('strong').textContent.trim().startsWith('AED ');
    });
  if(fits)document.body.dataset.audit=String(cards.length);
});</script></body></html>`;
}
export function layoutReport(count:number,html:string) {
  check(count>0 && count===(html.match(/<article data-product=/g)??[]).length,'Mobile layout verification failed. Check product text and browser support.');
  return count+' visible cards at 390×844, no horizontal overflow';
}

// Desktop and CLI capture. No PATH, shell, inherited provider configuration or user profile.
// Input must be canonical local template output, verified before this call.
export function localBrowser():string | undefined {
  const names=process.platform==='win32' ?
    ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe'] :
    ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/chromium-browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return names.find(p=>existsSync(p));
}
export const captureLocal:Capture=async (html,signal)=>{
  signal.throwIfAborted();
  const file=localBrowser();
  check(file,'Mobile QA requires an installed Chrome, Edge or Chromium browser. The two draft files remain local.');
  const dir=await fs.mkdtemp(join(tmpdir(),'nexora-review-'));
  try {
    const page=join(dir,'catalog.html'),image=join(dir,'mobile.png');
    await fs.writeFile(page,mobileFrame(html),{flag:'wx',mode:0o600});
    const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
      /^(systemroot|windir|systemdrive|programfiles|programfiles\(x86\)|programdata|lang)$/i.test(key)));
    Object.assign(env,{HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,TMPDIR:dir,TEMP:dir,TMP:dir});
    const render=(mode:'measure'|'capture')=>new Promise<string>((resolve,reject)=>{
      let data='';
      const blocked=()=>reject(new TeamError('Mobile capture failed. Check browser availability and system resources, then retry QA.'));
      const child=spawn(file,['--headless','--no-first-run','--no-default-browser-check','--disable-background-networking',
        '--disable-sync','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND',
        '--force-device-scale-factor=1','--window-size=390,844','--hide-scrollbars','--user-data-dir='+join(dir,mode),
        mode==='measure'?'--dump-dom':'--screenshot='+image,pathToFileURL(page).href],
        {env,cwd:dir,shell:false,windowsHide:true,stdio:['ignore','pipe','ignore'],signal,timeout:35000});
      child.stdout.on('data',chunk=>{if(data.length<1024)data+=chunk.toString().slice(0,1024);});
      child.once('error',blocked);
      child.once('close',code=>code===0?resolve(data):blocked());
    });
    const probe=await render('measure');
    const layout=layoutReport(Number(/<body data-audit="(\d+)"/.exec(probe)?.[1]),html);
    signal.throwIfAborted();
    await render('capture');
    const png=await fs.readFile(image);
    return {png,browser:'Headless Chromium',viewport:pngViewport(png),layout};
  } finally {
    await fs.rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
  }
};
