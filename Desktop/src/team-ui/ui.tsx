import React from 'react';
import type { Stage } from '../shared/team';

const paths={
  mark:'M3 19V6a1 1 0 0 1 1.7-.7L15 16V5 M9 19V8l10.3 10.7a1 1 0 0 0 1.7-.7V5',
  work:'M3 5h7v6H3z M14 5h7v14h-7z M3 15h7v4H3z',
  people:'M5 20H2v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2H5z M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a3 3 0 1 1 0 6m1 4a5 5 0 0 1 5 5',
  review:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M7 12l3 3 7-7',
  money:'M4 20V7 M12 20V3 M20 20V11',
  plus:'M5 12h14M12 5v14', next:'M4 12h16m-7 7 7-7-7-7',
  back:'M20 12H4m7 7-7-7 7-7', check:'m4 12 5 5L20 6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
  file:'M6 3h8l5 5v13H5V3h1m8 0v5h5M9 12h6M9 16h6',
  close:'M5 5l14 14M5 19 19 5', key:'M14 14a6 6 0 1 0-4-4L3 17v4h4v-3h3z M17 7h.1',
  stop:'M5 5h14v14H5z', copy:'M9 9h12v12H9zM4 15H3V3h12v1',
  catalog:'M3 5h18v14H3z M3 10h18 M10 10v9',
  estimate:'M5 2h14v20H5z M9 6h6M9 11h.4M15 11h.4M9 16h.4M15 16h.4',
  lock:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4m-4 5v2',
  down:'M4 17v3h16v-3M12 3v12m-5-5 5 5 5-5',
  activity:'M2 13h5l3-9 4 16 3-7h5',
  menu:'M3 7h18M3 12h18M3 17h18',
  edit:'m4 16 12-12 4 4-12 12-5 1 1-5z M13 7l4 4',
  settings:'M4 6h16M4 12h16M4 18h16 M8 4v4m8 2v4m-7 2v4',
  exit:'M9 4H4v16h5m0-8h12m-6-6 6 6-6 6',
};
export type Glyph=keyof typeof paths;
export function Icon({name,size=17}:{name:Glyph;size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export function Brand(){
  return <div className="nx-brand"><span><Icon name="mark" size={24}/></span>Nexora</div>;
}
export function aed(fils:number){return 'AED '+(fils/100).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:2});}
export function fromDecimal(value:string){
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(value.trim()))return NaN;
  return Math.round(Number(value)*100);
}
export const decimal=(amount:number)=>(amount/100).toFixed(2);
export const when=(ms:number)=>new Date(ms).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export const short=(id:string)=>id.slice(0,8);
const friendly:Partial<Record<Stage,string>>={queued:'Queued',awaiting_approval:'Your review',needs_review:'Needs revision',
  succeeded:'Complete',retry_wait:'Retry pending',unknown_remote:'Check provider',leased:'Assigned'};
export function Tag({status}:{status:Stage}){
  return <span className={'nx-tag nx-'+status}>{friendly[status]??status.replaceAll('_',' ')}</span>;
}
export function Blank({label,note,icon='work',children}:{label:string;note:string;icon?:Glyph;children?:React.ReactNode}){
  return <section className="nx-panel nx-blank"><Icon name={icon} size={24}/><h3>{label}</h3><p>{note}</p>{children}</section>;
}
export function Button({icon,children,tone='',className='',...attrs}:React.ButtonHTMLAttributes<HTMLButtonElement>&{icon?:Glyph;tone?:'solid'|'muted'|'danger'|''}){
  return <button type="button" className={['nx-btn',tone?'nx-'+tone:'',className].join(' ')} {...attrs}>{icon&&<Icon name={icon}/>}{children}</button>;
}
export function Stat({label,value,note}:{label:string;value:React.ReactNode;note?:string}){
  return <div className="nx-stat"><span>{label}</span><b>{value}</b>{note&&<small>{note}</small>}</div>;
}
export function PairLine({label,children}:{label:string;children:React.ReactNode}){
  return <div className="nx-kv"><span>{label}</span><span>{children}</span></div>;
}
export const message=(e:unknown)=>e instanceof Error?e.message:'The local service could not finish this request.';
