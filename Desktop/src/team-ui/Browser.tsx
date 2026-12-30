import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {createRoot} from 'react-dom/client';
import type { Actor, TeamClient, TeamCommand } from '../shared/team';
import {Board} from './Board';
import {Brand, Button, Icon, message} from './ui';
import './team.css';

type Session={actor:Actor;csrf:string;expires:number};
const endpoint='/api/v1/';
const headers={'X-Nexora-Client':'browser-v1'};
async function api(route:string,body?:unknown,session?:Session,expired?:()=>void) {
  const response=await fetch(endpoint+route,{
    cache:'no-store', mode:'same-origin', credentials:'same-origin',redirect:'error',
    signal:AbortSignal.timeout(12000),method:body===undefined?'GET':'POST',
    headers:{...headers,...(session?{'X-Nexora-CSRF':session.csrf}:{}),'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
  });
  const data=await response.json();
  if(!response.ok){
    if(response.status===401)expired?.();
    throw Error(data.error??'The local service is unavailable.');
  }
  return data;
}

function browserClient(session:Session, expired:()=>void):TeamClient {
  return {
    request:(cmd:TeamCommand)=>api('command',cmd,session,expired),
    subscribe(change,unavailable) {
      const ctrl=new AbortController();
      let seq=-1,backoff=750,retry=0;
      const poll=window.setInterval(()=>{if(!document.hidden)change();},15000);
      const connect=async()=>{
        try {
          const res=await fetch(endpoint+'events',{mode:'same-origin',credentials:'same-origin',redirect:'error',
            signal:ctrl.signal,cache:'no-store',headers:{...headers,'X-Nexora-CSRF':session.csrf,'Last-Event-ID':String(seq)}});
          if(res.status===401||res.status===403){expired();return;}
          if(!res.ok||!res.body)throw Error('Unavailable');
          const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
          let partial='';
          // Events carry only a cursor. On first load, a gap or reconnect,
          // fetch the authoritative snapshot. Never replay an action.
          change();
          for(;;) {
            const {done,value}=await reader.read();
            if(done)break;
            partial+=value;
            const chunks=partial.split('\n\n');
            partial=chunks.pop()??'';
            for(const chunk of chunks){
              backoff=750;
              const id=/^id: (\d+)$/m.exec(chunk);
              if(id && Number(id[1])!==seq){seq=Number(id[1]);change();}
            }
          }
        }catch { /* A timed refresh remains available without SSE. */ }
        if(ctrl.signal.aborted)return;
        unavailable();
        retry=window.setTimeout(()=>void connect(),backoff);
        backoff=Math.min(30000,backoff*2);
      };
      void connect();
      const offline=()=>unavailable();
      window.addEventListener('offline',offline);
      window.addEventListener('online',change);
      return ()=>{ctrl.abort();clearTimeout(retry);clearInterval(poll);
        window.removeEventListener('offline',offline);window.removeEventListener('online',change);};
    },
  };
}

function LocalApp(){
  const [session,setSession]=useState<Session>();
  const [checking,setChecking]=useState(true);
  const [error,show]=useState('');
  const [busy,setBusy]=useState(false);
  const [code,change]=useState('');
  const expire=useCallback(()=>{setSession(undefined);show('Pair this browser again to continue.');},[]);
  const client=useMemo(()=>session&&browserClient(session,expire),[session,expire]);
  useEffect(()=>{
    void api('session').then(setSession,()=>{}).finally(()=>setChecking(false));
  },[]);
  async function pair(event:React.FormEvent){
    event.preventDefault();
    setBusy(true);show('');
    try{
      const paired:Session=await api('pair',{code:code.trim()});
      const restored=await api('session');
      if(paired.actor.id!==restored.actor.id)throw Error('Allow first-party loopback cookies to pair.');
      setSession(paired);
    }catch(e){show(message(e));}
    finally{change('');setBusy(false);}
  }
  async function logout(){
    try{await api('logout',{},session);show('Disconnected. Use a new code to pair again.');}
    catch{show('Session status unknown. Revoke connections in the local console.');}
    setSession(undefined);
  }
  if(client)return <main><Board client={client} logout={logout}/></main>;
  return <main className="nx nx-login">
    <div className="nx-login-box">
      <Brand/>
      <div className="nx-panel">
        <span className="nx-glyph"><Icon name="key" size={23}/></span>
        <h1>Pair this browser</h1>
        {checking?<p role="status">Checking this device…</p>:<>
          <p>Enter the one-time code from the Nexora terminal on this computer.</p>
          <form onSubmit={pair}>
            <label htmlFor="invite">Pairing code</label>
            <input type="password" id="invite" required maxLength={32} autoComplete="off" autoCapitalize="off"
              spellCheck={false} value={code} onChange={e=>change(e.target.value)}/>
            {error&&<p className="nx-error" role="alert">{error}</p>}
            <Button type="submit" tone="solid" icon="next" disabled={busy||!code.trim()}>{busy?'Pairing…':'Connect'}</Button>
          </form>
          <details><summary>Get a pairing code</summary><p>In the running team console, enter <kbd>o</kbd> for owner or <kbd>v</kbd> for viewer. Each code expires in two minutes.</p></details>
        </>}
      </div>
      <small><Icon name="lock" size={14}/> On this device only · 30-minute session</small>
    </div>
  </main>;
}
createRoot(document.getElementById('app')!).render(<LocalApp/>);
