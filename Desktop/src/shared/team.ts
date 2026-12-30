/** Local work orders v1. No credentials, native paths or executable arguments cross this contract. */
export const TEAM_VERSION = 1 as const;
export const EXAMPLE_GOAL = 'For a fictional Dubai bakery, turn the supplied brief and fictional sample products into a responsive catalog prototype and a quote in AED. Produce a mobile screenshot, evidence of passing tests, a cost breakdown and a proposal I can edit. Do not publish or send it.';
export type TeamRole = 'owner' | 'admin' | 'manager' | 'member' | 'reviewer' | 'viewer';
export interface Actor { id: string; role: TeamRole; workspace: string }
export type Stage = 'draft' | 'queued' | 'leased' | 'running' | 'blocked' | 'awaiting_approval' | 'retry_wait' | 'needs_review' | 'succeeded' | 'failed' | 'cancelled' | 'expired' | 'unknown_remote';
export type Duty = 'catalog' | 'estimate' | 'review';
export type Spend = { input: number | null; cached: number | null; output: number | null; reasoning: number | null; computeMinutes: number | null; subscription: number | null; cashMicros: number | null; estimatedMicros: number | null; basis: 'measured' | 'estimated' | 'unpriced' | 'local' };
export interface Profile {
  id: string; instance: string; model: string; engine: 'local' | 'ollama' | 'bridge';
  skills: Duty[]; account: string; concurrency: number; enabled: boolean;
}
export interface Staff {
  id: string; name: string; duty: Duty; manager: string; version: number; active: boolean;
  pinned?: boolean; revoked?: boolean; primary?: boolean;
  profile: string; allowed: string[]; brief: string; sourceEmployee: string | null;
  maxMs: number; tools: string[]; memory: 'assigned-inputs'; concurrency: number;
}
export type Product = { name: string; description: string; fils: number };
export type Rate = { item: string; hours: number; filsPerHour: number };
export interface Brief {
  goal: string; company: string; products: Product[]; rates: Rate[]; demo: boolean;
}
export const SAMPLE_BRIEF: Brief = {
  goal: EXAMPLE_GOAL, company: 'Apricot & Rye', demo: true,
  products: [
    { name: 'Cardamom bun', description: 'Orange glaze and crushed pistachio', fils: 1800 },
    { name: 'Date loaf', description: 'Medjool dates and toasted walnuts', fils: 4200 },
    { name: 'Sesame sourdough', description: 'Slow-fermented with tahini', fils: 2800 },
  ],
  rates: [
    { item: 'Catalog design', hours: 4, filsPerHour: 12500 },
    { item: 'Responsive implementation', hours: 8, filsPerHour: 15000 },
    { item: 'Testing and handover', hours: 2, filsPerHour: 10000 },
  ],
};
export interface PlanStep {
  key: Duty; title: string; depends: Duty[]; staff: Staff; requested: string; profile: Profile;
  reason: string; acceptance: string; expected: string[]; maxCashMicros: number | null;
}
export interface TeamPlan { version: 1; mode: 'independent'; brief: Brief; steps: PlanStep[]; constraints: string[]; totalFils: number; digest: string }
export interface WorkOrder {
  id: string; workspace: string; project: string; trigger: string; revision: number; created: number;
  updated: number; deadline: number; priority: number; plan: TeamPlan; status: Stage; reason: string;
}
export interface WorkItem {
  id: string; goal: string; key: Duty; status: Stage; revision: number; fence: number;
  session: string | null; owner: string; leaseUntil: number; attempt: number; started: number | null;
  finished: number | null; nextAt: number; reason: string; spec: PlanStep;
}
export interface Artifact {
  name: string; mime: string; content: string; encoding?: 'base64';
}
export type FileInfo = Omit<Artifact, 'content'> & { id: string; goal: string; task: string; revision: number; bytes: number; sha256: string; created: number };
export interface Review {
  id: string; revision: number; goal: string; digest: string; destination: string; account: string;
  action: 'accept_local_draft'; expires: number; state: 'pending' | 'accepted' | 'rejected' | 'invalidated' | 'expired';
  decidedBy: string | null; decidedAt: number | null; quoteFils: number; proposal: string;
}
export interface Observation { id: number; at: number; goal: string; task: string; type: string; actor: string; detail: string }
export interface Attempt {
  session: string; task: string; goal: string; project?: string; activity?: 'work'|'review'|'planning'; employee: string; version: number; fence: number; revision: number;
  requested: string; actual: string | null; provider: string; host: string; account: string; started: number;
  finished: number | null; status: Stage; cost: Spend | null; reserved: number;
}
export type RoutingPolicy = 'quality' | 'balanced' | 'economy' | 'private_local' | 'pinned';
export type AdapterVerification = 'unavailable' | 'installed' | 'signed_in' | 'listed_model' | 'inference_verified' | 'tooling_verified' | 'write_verified';
export type AdapterSupport = 'native' | 'bridged' | 'experimental' | 'unsupported' | 'missing_credentials';
export interface RuntimeCatalogView {
  id: string; name: string; category: string; support: AdapterSupport; verification: AdapterVerification;
  capabilities: { canInfer: boolean; canUseTools: boolean; canEditFiles: boolean; localOnly: boolean; requiresExplicitProjectGrant: boolean };
  instances: string[]; authSummary: string; billingPolicy: string; limitations: string[]; officialDocsUrl: string;
}
export interface BenchmarkMetricsView {
  strategy: 'baseline_static' | 'intelligent_routing'; sampleSize: number; acceptancePassRate: number;
  invalidEvidenceCount: number; duplicatedEffectsCount: number; meanTimeToFirstOutputMs: number;
  tokensPerAcceptedResult: number; retryRatio: number; humanInterventions: number; totalEstimatedMicros: number;
}
export interface RoutingBenchmarkView {
  environment: 'local-deterministic-fixture'; simulatedLive: false; domains: string[]; sampleSize: number;
  minSamplesThreshold: number; baseline: BenchmarkMetricsView; intelligent: BenchmarkMetricsView; recommendation: string;
}
export interface StalledView {
  scope: 'company' | 'goal' | 'task' | 'employee'; id: string; title: string; status: string; why: string; nextAction: string;
}
export interface MorningDigestView {
  generatedAt: number; workspace: string; company: string;
  verifiedOutcomes: { completedGoals: number; awaitingApprovalGoals: number; verifiedArtifacts: number; qaPassedChecks: number };
  wastedActivity: { retries: number; cancelledOrExpiredAttempts: number; blockedTasks: number; unpricedAttempts: number; unpricedReservedMicros: number };
  queuedDecisions: { pendingProposalReviews: number; pendingHires: number; activeBridgeConflicts: number };
  stalled: StalledView[];
  financialSummary: { knownProviderSpendMicros: number; draftQuotesFilsAed: number; recordedReceiptsByCurrency: Record<string, number>; note: string };
  summaryText: string;
}
export interface EvidenceTraceView {
  goalId: string; company: string; demo: boolean; status: string; createdAt: number; updatedAt: number;
  source: { goalText: string; trigger: string; productCount: number; rateCount: number; planDigest: string };
  assignments: Array<{ duty: string; employeeId: string; employeeName: string; employeeVersion: number; requestedModel: string; actualModel: string | null; provider: string; account: string; selectionReason: string; status: string }>;
  handoffs: Array<{ revision: number; from: string; to: string; reason: string; at: number }>;
  artifacts: Array<{ id: string; name: string; revision: number; bytes: number; sha256: string; mime: string }>;
  qaEvidence: { verified: boolean; arithmetic: string | null; catalog: string | null; viewport: string | null; screenshotSha256: string | null };
  approvals: Array<{ id: string; revision: number; state: string; quoteFils: number; decidedBy: string | null; decidedAt: number | null; digest: string }>;
  delivery: { manualExportOnly: true; automaticExternalSends: 0 };
  usage: Totals;
  financialBoundary: { draftQuoteFils: number; draftCurrency: 'AED'; recordedCashReceivedCentsByCurrency: Record<string, number>; note: string };
  stalledReasons: StalledView[];
}
export interface BridgeStatusView {
  enabled: boolean;
  config: { endpoint: string; serverVersion: string | null; mode: string; state: string; capabilities: string[]; lastHealthAt: number | null; lastError: string | null } | null;
  bindingsCount: number;
  conflictsCount: number;
  pendingOutboxCount: number;
}
export type Policy = {
  enabled: boolean; paused: boolean; schedules: boolean; web: boolean; concurrency: number;
  providerWrites: boolean; remoteAccess: boolean; paperclip: boolean; experimental: boolean;
  routingPolicy: RoutingPolicy; routingLearning: boolean;
  dailyMicros: number; monthlyMicros: number; runMicros: number; projectMicros: number;
  employeeMicros: number; modelMicros: number; companyMicros:number; headroomMicros:number; strict: boolean;
}
export type Limits=Pick<Policy,'dailyMicros'|'monthlyMicros'|'companyMicros'|'projectMicros'|'runMicros'|'employeeMicros'|'modelMicros'|'headroomMicros'>;
export interface BudgetDecision {
  current:Limits; requested:Limits; issued:number; expires:number; digest:string; scope:string;
}
export type UsageDimension='task'|'employee'|'model'|'provider'|'project'|'goal'|'day'|'activity'|'account';
export interface Totals {
  cashMicros:number; estimatedMicros:number; unknown:number; pending:number; tokens:number; missingTokens:number;
  computeMinutes:number; count:number; unpricedReserve:number; measuredCash:number; unsettled:number;
  input:number; output:number; cached:number; reasoning:number; subscription:number; missingSubscription:number;
  missingEstimates:number; missingCompute:number; overshoot:number; cancelled:number; retries:number;
}
export interface UsageReport {
  total:Totals; today:Totals; month:Totals; warnings:string[]; zone:string; asOf:number;
  groups:{name:string;values:Totals}[]; forecast:{maximumMicros:number|null;pendingTasks:number;basis:string};
}
export interface Hire {
  id:string; workspace:string; source:string; version:number; proposal:Staff; digest:string;
  action:'create_inactive_staff'; expires:number; created:number; proposer:string;
  state:'pending'|'accepted'|'rejected'|'expired'; decidedBy?:string; decidedAt?:number;
}
export interface StaffVersion { at:number; actor:string; action:string; record:Staff }
export interface Handoff {
  id:string; workspace:string; goal:string; task:string; at:number; revision:number; from:string; to:string;
  reason:string; scope:string[]; remainingMicros:number; commit:string|null; actor:string; completed:Duty[];
  files:{id:string;name:string;sha256:string}[]; references:string[]; pendingEffects:string[];
  openQuestions:string[]; next:string;
}
export type TriggerKind='once'|'daily'|'weekdays'|'weekly'|'manual'|'assignment'|'completion'|'comment'|'api'|'webhook';
export type MissedRuns='skip'|'coalesce'|'last-three';
export interface RoutineInput{
  name:string; goal:string; mode:TriggerKind; zone:string; start?:string; missed:MissedRuns;
  quiet?:{from:string;until:string};
}
export interface RoutineReview{
  input:RoutineInput; issued:number; expires:number; digest:string; planDigest:string;
  first:number|null; staff:string[]; company:string;
}
export interface Routine extends RoutineReview{
  id:string; workspace:string; project:string; revision:number; owner:string; created:number;
  state:'active'|'paused'|'blocked'|'retired'|'finished';
  next:number|null; last:number|null; lastJob:string|null; reason:string; cursor:number;
}
export interface WakeResult {job:string|null;duplicate:boolean;reason:string}
export interface WorkComment {id:string;goal:string;author:string;at:number;text:string}
export interface Summary {
  version: 1; workspace: string; company: string; actor: Actor; policy: Policy; globalPaused: boolean;
  routines:Routine[]; comments:WorkComment[]; zone:string;
  hires: Hire[]; handoffs: Handoff[];
  now: number; seq: number; profiles: Profile[]; staff: Staff[]; goals: WorkOrder[]; tasks: WorkItem[]; files: FileInfo[];
  reviews: Review[]; events: Observation[]; attempts: Attempt[]; hasMore: boolean; nextCursor: number | null; service: boolean;
}
export type WorkRequest = { brief: Brief; assignees?: Partial<Record<Duty,string>>; overrides?: Partial<Record<Duty, string>>; priority?: number; deadlineMs?: number };
export type TeamCommand =
  | { op: 'state'; before?: number; limit?: number; goal?: string }
  | { op: 'plan' | 'ask'; work: WorkRequest }
  | { op: 'execute'; work: WorkRequest; trigger: string; digest: string }
  | { op: 'policy'; patch: Partial<Policy> }
  | { op:'schedule-preview'; input:RoutineInput }
  | { op:'schedule-add'; input:RoutineInput; issued:number; digest:string }
  | { op:'schedule-control'; id:string; revision:number; action:'pause'|'resume'|'retire' }
  | { op:'wake'; id:string; event:string; mode:'api'|'manual' }
  | { op:'comment'; id:string; goal:string; text:string }
  | { op: 'staff'; id: string; version: number; patch: Partial<Staff> }
  | { op:'staff-control'; id:string; version:number; action:'revoke'|'restore'|'rollback'; target?:number }
  | { op:'test-staff'|'history'; id:string }
  | { op:'propose-hire'; id:string; name:string }
  | { op:'decide-hire'; id:string; digest:string; accept:boolean }
  | { op:'reassign'; task:string; revision:number; fence:number; employee:string; reason:string }
  | { op: 'stop' | 'retry'; goal: string }
  | { op: 'decide'; id: string; revision: number; digest: string; accept: boolean }
  | { op: 'edit'; id: string; revision: number; quoteFils: number; proposal: string }
  | { op: 'file'; id: string }
  | { op: 'usage'; format: 'csv' | 'json'; goal?: string; group?:UsageDimension }
  | { op:'report'; group:UsageDimension; goal?:string }
  | { op:'budget-review'; requested:Limits }
  | { op:'budget-accept'; requested:Limits; issued:number; digest:string }
  | { op:'adapters' }
  | { op:'benchmark' }
  | { op:'digest' }
  | { op:'evidence'; goal:string }
  | { op:'dry-run'; work:WorkRequest }
  | { op:'skills' }
  | { op:'export-company' }
  | { op:'bridge-status' };
export type Reply<C extends TeamCommand> = C extends { op: 'state' } ? Summary :
  C extends { op: 'file' } ? Artifact & FileInfo : C extends {op:'ask'|'plan'} ? TeamPlan :
  C extends {op:'report'} ? UsageReport : C extends {op:'budget-review'} ? BudgetDecision :
  C extends {op:'schedule-preview'} ? RoutineReview :
  C extends {op:'schedule-add'|'schedule-control'} ? Routine : C extends {op:'wake'} ? WakeResult :
  C extends {op:'propose-hire'} ? Hire : C extends {op:'history'} ? StaffVersion[] :
  C extends {op:'test-staff'} ? {status:'profile_checked';instance:string;model:string;invoked:false} :
  C extends {op:'adapters'} ? RuntimeCatalogView[] :
  C extends {op:'benchmark'} ? RoutingBenchmarkView :
  C extends {op:'digest'} ? MorningDigestView :
  C extends {op:'evidence'} ? EvidenceTraceView :
  C extends {op:'dry-run'} ? { dryRun: true; sideEffects: 0; lowCostMode: boolean; company: string; demo: boolean; totalFils: number; formattedAed: string; planDigest: string } :
  C extends {op:'skills'} ? Array<{ id: string; slug: string; version: number; name: string; state: string; duties: Duty[]; requestedRights: string[] }> :
  C extends {op:'export-company'} ? { format: 'nexora-company-bundle-v1'; secretsIncluded: false; bundleSha256: string; sourceCompany: { name: string }; staff: unknown[]; skills: unknown[] } :
  C extends {op:'bridge-status'} ? BridgeStatusView :
  C extends {op:'execute'} ? {id:string; duplicate:boolean} : C extends {op:'usage'} ? string : { ok: true };
export interface TeamClient {
  request<C extends TeamCommand>(command: C): Promise<Reply<C>>;
  subscribe(onUpdate: () => void, onError: () => void): () => void;
}
