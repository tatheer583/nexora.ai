import {safeText,TeamError} from './plan';

// Only trusted adapters may attach retry metadata. Text from a process, model,
// connector or remote payload must never decide to replay an effect.
export type FailureKind='transient'|'quota'|'auth'|'permission'|'project'|'detached'|'invalid';
const guidance:Record<FailureKind,string>={
  transient:'Temporary failure. Review resources before retrying.',
  quota:'Capacity unavailable. Wait for the authorized reset.',
  auth:'Sign-in is required. Review the configured account.',
  permission:'Permission denied. Review the approved scope.',
  project:'Project unavailable. Select a valid checkout.',
  detached:'Execution outcome unknown. Reconcile the original attempt first.',
  invalid:'Invalid response. Check the worker and supplied inputs.',
};
export class WorkerFault extends Error{
  constructor(readonly kind:FailureKind,readonly resetAt?:number){
    super(guidance[kind]);
  }
}
export function failurePlan(error:unknown,now:number,attempt:number,deadline:number,jitter=Math.random()){
  const fallback='Local task failed. Review inputs, browser and system resources.';
  if(error instanceof WorkerFault&&Object.hasOwn(guidance,error.kind)){
    const reason=guidance[error.kind];
    if((error.kind==='transient'||error.kind==='quota')&&attempt<2){
      const delayed=now+Math.floor(1000*2**Math.min(attempt,6)+500*Math.min(1,Math.max(0,jitter)));
      const reset=error.resetAt;
      if(error.kind==='quota'&&(reset===undefined||!Number.isSafeInteger(reset)||reset<=now))return {reason,at:null};
      const at=Math.max(delayed,reset??now);
      if(Number.isSafeInteger(at)&&at<deadline)return {reason,at};
    }
    return {reason,at:null};
  }
  if(error instanceof TeamError){
    try{return {reason:safeText(error.message,256,'error'),at:null};}catch{ /* Discard unsafe details. */ }
  }
  return {reason:fallback,at:null};
}
