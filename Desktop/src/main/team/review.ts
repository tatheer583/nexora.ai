import { randomUUID } from 'node:crypto';
import type { Actor, Review, WorkOrder, TeamCommand } from '../../shared/team';
import { check, digest, numberIn, safeText } from './plan';
import type { TeamStore } from './store';

function seal(store:TeamStore,review:Review) {
  const files = store.rows('files','AND goal=? AND revision<=? ORDER BY id',review.goal,review.revision);
  check(files.length>=5,'Evidence incomplete.');
  for(const file of files) store.file(file.id);
  return digest([store.workspace,review.id,review.goal,review.revision,review.action,review.destination,review.account,
    review.expires,review.quoteFils,review.proposal,files.map(f=>[f.id,f.sha256])]);
}
export function requestReview(s:TeamStore, g:WorkOrder, proposal:string,quoteFils:number) {
  const review:Review = {
    id:randomUUID(),revision:g.revision,goal:g.id,digest:'',action:'accept_local_draft',
    destination:'local-draft',account:'workspace-owner',expires:s.clock()+86400000,
    state:'pending',decidedBy:null,decidedAt:null,quoteFils,proposal,
  };
  review.digest=seal(s,review);
  s.review(review);
  g.status='awaiting_approval';
  g.reason='Review the draft. Acceptance saves a local decision only.';
  s.goal(g);
  s.event('team-review','review_requested','Owner review required for revision '+g.revision,g.id);
}
export function decide(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'decide'}>) {
  const r=s.get('reviews',cmd.id),g=s.get('goals',r.goal);
  check(r.state==='pending' && g.status==='awaiting_approval' && g.revision===cmd.revision && r.revision===g.revision,'Review is no longer current.');
  check(typeof cmd.accept==='boolean' && r.digest===cmd.digest && r.digest===seal(s,r),'Review payload changed.');
  check(s.clock()<r.expires,'Review expired. Save a new revision.');
  r.state=cmd.accept?'accepted':'rejected';
  r.decidedBy=actor.id; r.decidedAt=s.clock();
  g.status=cmd.accept?'succeeded':'needs_review';
  g.reason=cmd.accept?'Accepted locally. No external delivery.':'Owner requested a revision.';
  s.review(r); s.goal(g);
  s.event(actor.id,r.state,g.reason,g.id);
}
export function editReview(s:TeamStore,actor:Actor,cmd:Extract<TeamCommand,{op:'edit'}>) {
  const r=s.get('reviews',cmd.id),g=s.get('goals',r.goal);
  check(r.revision===cmd.revision && r.revision===g.revision && r.state!=='invalidated' &&
    ['awaiting_approval','succeeded','needs_review'].includes(g.status),'This revision cannot be edited.');
  const amount=numberIn(cmd.quoteFils,1,1e12);
  let text=safeText(cmd.proposal,12000,'proposal');
  check(text!==r.proposal || amount!==r.quoteFils || r.state==='rejected' || r.state==='expired'||s.clock()>=r.expires,
    'This revision has not changed.');
  const line='**Estimated total: AED '+(amount/100).toFixed(2)+'**';
  const mark=/^\*\*Estimated total: AED [\d.]+\*\*$/gm;
  text=text.replace(mark,'').replace(/^\*Owner adjustment: .*\*$/gm,'').trimEnd();
  if(amount!==g.plan.totalFils) text+='\n\n*Owner adjustment: AED '+((amount-g.plan.totalFils)/100).toFixed(2)+'*';
  text+='\n\n'+line;
  r.state='invalidated'; s.review(r);
  g.revision++;
  const [t]=s.rows('tasks','AND goal=? AND duty=?',g.id,'estimate');
  check(t?.status==='succeeded','Estimate is not ready.');
  s.put(t,{name:'proposal.md',mime:'text/markdown',content:text},g.revision);
  s.put(t,{name:'adjustment.json',mime:'application/json',content:JSON.stringify({
    previous:r.digest,baseFils:g.plan.totalFils,adjustmentFils:amount-g.plan.totalFils,quoteFils:amount,
    note:'Owner edit after QA. Review this revision separately.',
  },null,2)},g.revision);
  s.event(actor.id,'review_invalidated','Previous revision superseded. New owner decision required.',g.id);
  requestReview(s,g,text,amount);
}
export function invalidate(s:TeamStore,g:WorkOrder) {
  for(const r of s.rows('reviews',"AND goal=? AND state='pending'",g.id)){
    r.state='invalidated';s.review(r);
  }
}
export function expire(s:TeamStore) {
  const due=s.rows('reviews',"AND state='pending' AND json_extract(body,'$.expires')<=?",s.clock());
  for(const r of due){
    r.state='expired';s.review(r);
    const g=s.get('goals',r.goal);
    g.status='needs_review';g.reason='Review expired. Create a new revision.';
    s.goal(g);s.event('supervisor','expired',g.reason,g.id);
  }
}
