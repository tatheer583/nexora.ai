import { createHash } from 'node:crypto';
import type { Brief, Duty, PlanStep, Policy, Profile, Staff, TeamPlan, WorkRequest } from '../../shared/team';
import { sanitizeSecretStrings } from '../secrets';

export class TeamError extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TeamError(message);
}
export const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
export const digest = (value: unknown) => hash(JSON.stringify(value));
export function safeText(value: unknown, max: number, what: string): string {
  check(typeof value === 'string' && value.trim() && value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(value), 'Check ' + what + '.');
  const text = value.trim();
  check(sanitizeSecretStrings(text) === text && !/(?:api[_ -]?key|password|access[_ -]?token)\s*[:=]|-----BEGIN .*PRIVATE KEY/i.test(text),
    'Remove credentials from the brief.');
  return text;
}
export function numberIn(value: unknown, min: number, max: number): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'Expected a whole number in range.');
  return value;
}
export function only(obj: unknown, keys: string[]): asserts obj is Record<string, unknown> {
  check(!!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.getPrototypeOf(obj) === Object.prototype &&
    Object.keys(obj).every(k => keys.includes(k)), 'Unsupported fields. Review the request.');
}
export function identifier(s: unknown): string {
  check(typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(s), 'Invalid identifier.');
  return s;
}
export const rules: Policy = { enabled: false, paused: false, web: false, schedules: false, concurrency: 2,
  providerWrites: false, remoteAccess: false, paperclip: false, experimental: false,
  routingPolicy: 'balanced', routingLearning: false,
  dailyMicros: 0, monthlyMicros: 0, runMicros: 0, projectMicros: 0, employeeMicros: 0, modelMicros: 0, companyMicros:0, headroomMicros:0, strict: true };
export const duties: Duty[] = ['catalog', 'estimate', 'review'];
const names = ['Studio', 'Estimator', 'Quality review'];
const responsibilities = [
  'Build a catalog from the supplied products. No publication.',
  'Calculate the labor quote in AED. Draft only.',
  'Check the catalog, responsive layout and estimate before owner review.',
];
export function defaults() {
  const profiles: Profile[] = duties.map(duty => ({
    id: 'offline-' + duty, instance: 'local-' + duty, model: duty + '-template-v1', engine: 'local',
    skills: [duty], account: 'this-device', concurrency: 1, enabled: true,
  }));
  const staff: Staff[] = duties.map((duty, i) => ({
    id: 'team-' + duty, name: names[i], duty, manager: 'planner', version: 1, active: true,
    profile: profiles[i].id, allowed: [profiles[i].id], brief: responsibilities[i], sourceEmployee: null,
    maxMs: duty === 'review' ? 90000 : 30000, tools: [duty], memory: 'assigned-inputs', concurrency: 1,
  }));
  return { staff, profiles, policy: { ...rules } };
}
export type TeamConfig = ReturnType<typeof defaults>;

export function validateGraph(nodes: {key:string;depends:string[]}[], maxDepth = 6) {
  check(Array.isArray(nodes) && nodes.length > 0 && nodes.length <= 32, 'Invalid graph size.');
  const all = new Map(nodes.map(n => [n.key,n.depends]));
  check(all.size === nodes.length, 'Duplicate step ID.');
  const visiting = new Set<string>(), depth = new Map<string,number>(), outgoing = new Map<string,number>();
  const visit = (key:string): number => {
    if (depth.has(key)) return depth.get(key)!;
    const parents = all.get(key);
    check(parents, 'Missing dependency.');
    check(!visiting.has(key), 'Dependency cycle.');
    check(Array.isArray(parents) && new Set(parents).size === parents.length && parents.length <= 8, 'Invalid join.');
    visiting.add(key);
    let d = 1;
    for (const p of parents) {
      outgoing.set(p, 1 + (outgoing.get(p) ?? 0));
      check(outgoing.get(p)! <= 8, 'Maximum fan-out exceeded.');
      d = Math.max(d,visit(p) + 1);
    }
    check(d <= maxDepth, 'Maximum depth exceeded.');
    visiting.delete(key);
    depth.set(key,d);
    return d;
  };
  for (const key of all.keys()) visit(key);
}

export function normalize(input: WorkRequest): WorkRequest {
  only(input,['brief','overrides','assignees','priority','deadlineMs']);
  const b = input.brief;
  only(b,['company','goal','products','rates','demo']);
  check(typeof b.demo === 'boolean', 'Choose sample or own brief.');
  check(Array.isArray(b.products) && b.products.length > 0 && b.products.length <= 24, 'Supply 1 to 24 products.');
  check(Array.isArray(b.rates) && b.rates.length > 0 && b.rates.length <= 20, 'Supply 1 to 20 rates.');
  const brief: Brief = {
    goal: safeText(b.goal, 1600, 'instruction'), company: safeText(b.company, 80, 'business name'), demo: b.demo,
    products: b.products.map(p => {
      only(p,['name','description','fils']);
      return {name:safeText(p.name,60,'product'),description:safeText(p.description,160,'product description'),fils:numberIn(p.fils,0,1e8)};
    }),
    rates: b.rates.map(r => {
      only(r,['item','hours','filsPerHour']);
      return {item:safeText(r.item,80,'service'),hours:numberIn(r.hours,1,1000),filsPerHour:numberIn(r.filsPerHour,1,1e7)};
    }),
  };
  check(new Set(brief.products.map(p=>p.name.toLowerCase())).size === brief.products.length, 'Use unique product names.');
  const overrides: WorkRequest['overrides'] = {};
  if (input.overrides !== undefined) {
    only(input.overrides, duties);
    for (const k of duties) if (Object.hasOwn(input.overrides,k)) overrides[k] = identifier(input.overrides[k]);
  }
  // Omission must retain the canonical hash of v5 requests after upgrade.
  const assignees:WorkRequest['assignees']={};
  if(input.assignees!==undefined){
    only(input.assignees,duties);
    for(const k of duties)if(Object.hasOwn(input.assignees,k))assignees[k]=identifier(input.assignees[k]);
  }
  return {brief, overrides,...(Object.keys(assignees).length?{assignees}:{}), priority:numberIn(input.priority ?? 1,0,3), deadlineMs:numberIn(input.deadlineMs ?? 1800000,10000,86400000)};
}
export function selectProfile(staff: Staff, profiles: Profile[], override?: string, companyDefault?: string) {
  const requested = override ?? (staff.profile || companyDefault);
  const profile = profiles.find(p=>p.id===requested);
  check(!staff.revoked && staff.active && staff.tools.includes(staff.duty), 'Assignment suspended. Review employees.');
  check(profile && profile.enabled && staff.allowed.includes(profile.id) && profile.skills.includes(staff.duty),
    'Selected profile is not available for this employee.');
  check(profile.engine === 'local' && profile.id === 'offline-' + staff.duty, 'This execution route is not authorized.');
  return {profile,requested:profile.id,reason:override !== undefined ? 'Owner override' : staff.profile ? 'Employee binding' : 'Allowed company default'};
}
export function buildPlan(work: WorkRequest, config: TeamConfig): TeamPlan {
  const input = normalize(work);
  const steps = duties.map((key,i): PlanStep => {
    const who=input.assignees?.[key];
    const found = config.staff.find(s=>s.duty===key && (who?s.id===who:s.primary!==false));
    check(found,'No employee assigned.');
    // Pinning only affects display order, never a signed-off plan or running lease.
    const {pinned:_pinned,...staff}=found;
    const remaining=input.deadlineMs!;
    check(remaining>=10000 && staff.maxMs>0 && staff.tools.includes(key),'Check the employee time and tool limits.');
    return {
      key, title:['Build a responsive catalog','Prepare the AED quote','Verify both deliverables'][i],
      depends:key==='review'?['catalog','estimate']:[], staff,
      ...selectProfile(staff,config.profiles,input.overrides?.[key],'offline-'+key),
      acceptance:['One priced card per product','Rate × hours, summed in fils','Check the files, mobile layout and arithmetic'][i],
      expected:[['catalog.html'],['breakdown.json','proposal.md'],['checks.json','mobile.png']][i],maxCashMicros:0,
    };
  });
  validateGraph(steps);
  const totalFils = input.brief.rates.reduce((sum,r)=>sum+r.hours*r.filsPerHour,0);
  const plan = {version:1 as const,mode:'independent' as const,brief:input.brief,steps,totalFils,
    constraints:['Local catalog and estimate only','No data sent or published','Owner review before acceptance']};
  return {...plan,digest:digest([plan,input.priority,input.deadlineMs])};
}
