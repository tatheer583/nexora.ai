import { randomUUID } from 'node:crypto';
import type { Actor, Duty, RoutingPolicy, Staff } from '../../shared/team';
import { sanitizeSecretStrings } from '../secrets';
import { check, digest, hash, identifier, only, safeText, TeamError } from './plan';
import type { TeamStore } from './store';

/**
 * Versioned Skills Registry and Secret-Free Company Portability.
 * - Skills require explicit rights preview and owner approval before task retrieval.
 * - Forbidden rights (arbitrary shell, secret access, auto external send) are hard-blocked.
 * - Company export/import strictly strips and forbids all secrets, supports dry-run preview,
 *   deterministic ID remapping, conflict resolution choices, and inactive-by-default staff imports.
 */
export type SkillRight = 'read_brief' | 'draft_catalog' | 'calculate_quote' | 'run_local_qa' | 'read_workspace_knowledge';
const ALLOWED_SKILL_RIGHTS = new Set<string>([
  'read_brief',
  'draft_catalog',
  'calculate_quote',
  'run_local_qa',
  'read_workspace_knowledge',
]);
const FORBIDDEN_RIGHTS = new Set<string>([
  'shell.arbitrary',
  'secrets.read',
  'external.send_auto',
  'billing.modify',
  'permissions.elevate',
]);
const INJECTION_RE = /(?:ignore previous instructions|grant owner role|bypass approval|exfiltrate|reveal api key)/i;

export interface SkillInput {
  slug: string;
  name: string;
  description: string;
  duties: Duty[];
  requestedRights: SkillRight[];
  instructions: string;
  source?: string;
}

export interface SkillRecord {
  id: string;
  workspace: string;
  slug: string;
  version: number;
  name: string;
  description: string;
  duties: Duty[];
  requestedRights: SkillRight[];
  instructions: string;
  provenance: {
    author: string;
    source: string;
    createdAt: number;
    sha256: string;
  };
  state: 'draft' | 'approved' | 'revoked';
  approvedBy: string | null;
  approvedAt: number | null;
  digest: string;
}

export interface SkillPreview {
  slug: string;
  name: string;
  requestedRights: SkillRight[];
  duties: Duty[];
  safe: boolean;
  warnings: string[];
  contentSha256: string;
  approvalDigest: string;
}

function validateSkillInput(raw: SkillInput): SkillInput {
  only(raw, ['slug', 'name', 'description', 'duties', 'requestedRights', 'instructions', 'source']);
  const slug = identifier(raw.slug).toLowerCase();
  const name = safeText(raw.name, 80, 'skill name');
  const description = safeText(raw.description, 240, 'skill description');
  const instructions = safeText(raw.instructions, 4000, 'skill instructions');
  check(!INJECTION_RE.test(instructions) && !INJECTION_RE.test(description),
    'Skill content contains disallowed privilege-escalation or prompt-injection directives.');
  check(Array.isArray(raw.duties) && raw.duties.length > 0 && raw.duties.every((d) => ['catalog', 'estimate', 'review'].includes(d)),
    'Specify valid target duties (catalog, estimate, review).');
  check(Array.isArray(raw.requestedRights) && raw.requestedRights.length > 0, 'Specify requested skill rights.');
  for (const right of raw.requestedRights) {
    check(!FORBIDDEN_RIGHTS.has(String(right)), `Forbidden skill right rejected: ${String(right)}`);
    check(ALLOWED_SKILL_RIGHTS.has(String(right)), `Unsupported skill right: ${String(right)}`);
  }
  const source = raw.source ? safeText(raw.source, 120, 'skill source') : 'local-author';
  return {
    slug,
    name,
    description,
    duties: Array.from(new Set(raw.duties)),
    requestedRights: Array.from(new Set(raw.requestedRights)),
    instructions,
    source,
  };
}

export function previewSkillImport(workspace: string, raw: SkillInput): SkillPreview {
  const input = validateSkillInput(raw);
  const contentSha256 = hash(JSON.stringify(input));
  const warnings: string[] = [];
  if (input.source !== 'local-author') {
    warnings.push(`Imported from "${input.source}". Review requested rights before approving distribution.`);
  }
  if (input.requestedRights.includes('read_workspace_knowledge')) {
    warnings.push('Requests read access to scoped workspace knowledge documents.');
  }
  const approvalDigest = digest(['skill-v1', workspace, input.slug, contentSha256, input.requestedRights]);
  return {
    slug: input.slug,
    name: input.name,
    requestedRights: input.requestedRights,
    duties: input.duties,
    safe: true,
    warnings,
    contentSha256,
    approvalDigest,
  };
}

export function listSkills(s: TeamStore): SkillRecord[] {
  return s
    .query('SELECT body FROM team_skills WHERE workspace=? ORDER BY slug ASC, version DESC', s.workspace)
    .map((r) => JSON.parse(String(r.body)) as SkillRecord);
}

export function saveSkillDraft(s: TeamStore, actor: Actor, raw: SkillInput): SkillRecord {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local owner can author or import skills.');
  const input = validateSkillInput(raw);
  const existing = listSkills(s).filter((k) => k.slug === input.slug);
  const nextVersion = existing.length ? Math.max(...existing.map((k) => k.version)) + 1 : 1;
  const now = s.clock();
  const contentSha256 = hash(JSON.stringify(input));
  const approvalDigest = digest(['skill-v1', s.workspace, input.slug, nextVersion, contentSha256, input.requestedRights]);
  const rec: SkillRecord = {
    id: randomUUID(),
    workspace: s.workspace,
    slug: input.slug,
    version: nextVersion,
    name: input.name,
    description: input.description,
    duties: input.duties,
    requestedRights: input.requestedRights,
    instructions: input.instructions,
    provenance: {
      author: actor.id,
      source: input.source ?? 'local-author',
      createdAt: now,
      sha256: contentSha256,
    },
    state: 'draft',
    approvedBy: null,
    approvedAt: null,
    digest: approvalDigest,
  };
  s.run(
    'INSERT INTO team_skills VALUES(?,?,?,?,?,?,?)',
    s.workspace, rec.id, rec.slug, rec.version, rec.state, rec.digest, JSON.stringify(rec),
  );
  s.event(actor.id, 'skill_drafted', `${rec.slug} v${rec.version} drafted (${rec.requestedRights.join(', ')})`);
  return rec;
}

export function controlSkill(
  s: TeamStore,
  actor: Actor,
  params: { id: string; action: 'approve' | 'revoke' | 'rollback'; digest?: string; targetVersion?: number },
): SkillRecord {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local owner can approve, revoke, or roll back skills.');
  const [row] = s.query('SELECT body FROM team_skills WHERE workspace=? AND id=?', s.workspace, identifier(params.id));
  check(row, 'Skill record not found.');
  const rec = JSON.parse(String(row.body)) as SkillRecord;
  const now = s.clock();

  if (params.action === 'approve') {
    check(rec.state === 'draft', 'Only draft skills can be approved.');
    check(params.digest === rec.digest, 'Skill digest mismatch. Review requested rights again.');
    // Supersede any older approved version of the same slug
    for (const other of listSkills(s).filter((k) => k.slug === rec.slug && k.state === 'approved')) {
      other.state = 'revoked';
      s.run('UPDATE team_skills SET state=?, body=? WHERE workspace=? AND id=?', other.state, JSON.stringify(other), s.workspace, other.id);
    }
    rec.state = 'approved';
    rec.approvedBy = actor.id;
    rec.approvedAt = now;
    s.run('UPDATE team_skills SET state=?, body=? WHERE workspace=? AND id=?', rec.state, JSON.stringify(rec), s.workspace, rec.id);
    s.event(actor.id, 'skill_approved', `Approved ${rec.slug} v${rec.version}`);
    return rec;
  }

  if (params.action === 'revoke') {
    rec.state = 'revoked';
    s.run('UPDATE team_skills SET state=?, body=? WHERE workspace=? AND id=?', rec.state, JSON.stringify(rec), s.workspace, rec.id);
    s.event(actor.id, 'skill_revoked', `Revoked ${rec.slug} v${rec.version}`);
    return rec;
  }

  // Rollback creates a fresh draft version from the selected historical version (requires fresh approval)
  const targetVer = params.targetVersion;
  check(typeof targetVer === 'number' && Number.isSafeInteger(targetVer) && targetVer >= 1 && targetVer < rec.version,
    'Choose an earlier skill version for rollback.');
  const historical = listSkills(s).find((k) => k.slug === rec.slug && k.version === targetVer);
  check(historical, 'Historical skill version not found.');
  return saveSkillDraft(s, actor, {
    slug: historical.slug,
    name: historical.name,
    description: historical.description,
    duties: historical.duties,
    requestedRights: historical.requestedRights,
    instructions: historical.instructions,
    source: `rollback-from-v${targetVer}`,
  });
}

/**
 * Task-specific retrieval: returns ONLY currently approved skills matching the duty.
 */
export function retrieveApprovedSkills(s: TeamStore, duty: Duty): SkillRecord[] {
  return listSkills(s).filter((k) => k.state === 'approved' && k.duties.includes(duty));
}

// ============================================================================
// Company Portability (Export Preview, Dry-Run Import, ID Remap, Zero Secrets)
// ============================================================================
export interface CompanyPortabilityBundle {
  format: 'nexora-company-bundle-v1';
  exportedAt: number;
  secretsIncluded: false;
  sourceCompany: {
    originalWorkspaceId: string;
    name: string;
    timezone: string;
    routingPolicy: RoutingPolicy;
  };
  staff: Array<Pick<Staff, 'id' | 'name' | 'duty' | 'manager' | 'brief' | 'maxMs' | 'tools' | 'concurrency'>>;
  skills: Array<{
    originalId: string;
    slug: string;
    name: string;
    description: string;
    duties: Duty[];
    requestedRights: SkillRight[];
    instructions: string;
  }>;
  bundleSha256: string;
}

export type ImportConflictPolicy = 'skip' | 'rename' | 'overwrite_draft';

export interface CompanyImportPreview {
  dryRun: true;
  secretsDetected: false;
  sourceCompanyName: string;
  idMap: Record<string, string>;
  staffPlan: Array<{ originalId: string; newId: string; name: string; finalName: string; action: 'create_inactive' | 'skip' | 'rename_inactive'; conflict: boolean }>;
  skillPlan: Array<{ slug: string; action: 'create_draft' | 'skip' | 'new_draft_version'; conflict: boolean }>;
  warnings: string[];
  importDigest: string;
}

const SECRET_FIELD_RE = /"(?:apiKey|api_key|token|secret|password|cipher_b64|privateKey|webhookSecret|pairingCode)"/i;

export function assertNoSecretsInBundle(raw: unknown): void {
  const serialized = JSON.stringify(raw);
  check(sanitizeSecretStrings(serialized) === serialized, 'Bundle rejected: credential or secret pattern detected.');
  check(!SECRET_FIELD_RE.test(serialized), 'Bundle rejected: forbidden secret field present.');
}

export function exportCompanyPreview(s: TeamStore): CompanyPortabilityBundle {
  const ws = s.db.getWorkspace(s.workspace);
  check(ws, 'Company not found.');
  const cfg = s.config();
  const approvedSkills = listSkills(s).filter((k) => k.state === 'approved');

  const body = {
    format: 'nexora-company-bundle-v1' as const,
    exportedAt: s.clock(),
    secretsIncluded: false as const,
    sourceCompany: {
      originalWorkspaceId: ws.id,
      name: ws.companyName,
      timezone: ws.timezone,
      routingPolicy: cfg.policy.routingPolicy,
    },
    staff: cfg.staff
      .filter((p) => !p.revoked)
      .map(({ id, name, duty, manager, brief, maxMs, tools, concurrency }) => ({
        id,
        name,
        duty,
        manager,
        brief,
        maxMs,
        tools: [...tools],
        concurrency,
      })),
    skills: approvedSkills.map((k) => ({
      originalId: k.id,
      slug: k.slug,
      name: k.name,
      description: k.description,
      duties: [...k.duties],
      requestedRights: [...k.requestedRights],
      instructions: k.instructions,
    })),
  };
  assertNoSecretsInBundle(body);
  return { ...body, bundleSha256: hash(JSON.stringify(body)) };
}

export function dryRunCompanyImport(
  s: TeamStore,
  bundle: CompanyPortabilityBundle,
  conflictPolicy: ImportConflictPolicy = 'rename',
): CompanyImportPreview {
  assertNoSecretsInBundle(bundle);
  check(bundle.format === 'nexora-company-bundle-v1' && bundle.secretsIncluded === false, 'Unsupported or unsafe company bundle format.');
  check(['skip', 'rename', 'overwrite_draft'].includes(conflictPolicy), 'Choose conflict policy: skip, rename, or overwrite_draft.');

  const { bundleSha256, ...rest } = bundle;
  check(hash(JSON.stringify(rest)) === bundleSha256, 'Company bundle checksum mismatch.');

  const cfg = s.config();
  const existingNames = new Set(cfg.staff.map((p) => p.name.toLowerCase()));
  const existingSlugs = new Set(listSkills(s).map((k) => k.slug));

  const idMap: Record<string, string> = {};
  const staffPlan: CompanyImportPreview['staffPlan'] = [];
  for (const item of bundle.staff) {
    const newId = 'imp-' + hash(s.workspace + ':' + item.id).slice(0, 12);
    idMap[item.id] = newId;
    const conflict = existingNames.has(item.name.toLowerCase());
    if (conflict && conflictPolicy === 'skip') {
      staffPlan.push({ originalId: item.id, newId, name: item.name, finalName: item.name, action: 'skip', conflict: true });
    } else if (conflict) {
      const finalName = `${item.name} (Imported)`.slice(0, 60);
      staffPlan.push({ originalId: item.id, newId, name: item.name, finalName, action: 'rename_inactive', conflict: true });
    } else {
      staffPlan.push({ originalId: item.id, newId, name: item.name, finalName: item.name, action: 'create_inactive', conflict: false });
    }
  }

  const skillPlan: CompanyImportPreview['skillPlan'] = [];
  for (const sk of bundle.skills) {
    previewSkillImport(s.workspace, {
      slug: sk.slug,
      name: sk.name,
      description: sk.description,
      duties: sk.duties,
      requestedRights: sk.requestedRights,
      instructions: sk.instructions,
      source: `import:${bundle.sourceCompany.name}`,
    });
    const conflict = existingSlugs.has(sk.slug);
    skillPlan.push({
      slug: sk.slug,
      conflict,
      action: conflict ? (conflictPolicy === 'skip' ? 'skip' : 'new_draft_version') : 'create_draft',
    });
  }

  const warnings = [
    'All imported staff start INACTIVE (active: false) until explicitly enabled by the owner.',
    'All imported skills start as DRAFT until rights are reviewed and approved by the owner.',
    'Zero secrets, tokens, or API keys are transferred in company bundles.',
  ];
  const importDigest = digest(['company-import-v1', s.workspace, bundleSha256, conflictPolicy]);
  return {
    dryRun: true,
    secretsDetected: false,
    sourceCompanyName: bundle.sourceCompany.name,
    idMap,
    staffPlan,
    skillPlan,
    warnings,
    importDigest,
  };
}

export function applyCompanyImport(
  s: TeamStore,
  actor: Actor,
  bundle: CompanyPortabilityBundle,
  conflictPolicy: ImportConflictPolicy,
  expectedDigest: string,
): { importedStaff: number; importedSkills: number; skipped: number; idMap: Record<string, string> } {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local owner can import a company bundle.');
  const preview = dryRunCompanyImport(s, bundle, conflictPolicy);
  check(preview.importDigest === expectedDigest, 'Import preview changed. Run dry-run preview again.');

  const cfg = s.config();
  let importedStaff = 0;
  let importedSkills = 0;
  let skipped = 0;

  for (let i = 0; i < bundle.staff.length; i++) {
    const src = bundle.staff[i];
    const plan = preview.staffPlan[i];
    if (plan.action === 'skip') {
      skipped++;
      continue;
    }
    const profileId = 'offline-' + src.duty;
    const remappedManager = src.manager === 'planner' ? 'planner' : preview.idMap[src.manager] ?? 'planner';
    cfg.staff.push({
      id: plan.newId,
      name: safeText(plan.finalName, 60, 'imported staff name'),
      duty: src.duty,
      manager: remappedManager,
      version: 1,
      active: false, // Inactive by default!
      primary: false,
      profile: profileId,
      allowed: [profileId],
      brief: safeText(src.brief, 500, 'imported staff brief'),
      sourceEmployee: null,
      maxMs: Math.min(120_000, Math.max(1000, src.maxMs)),
      tools: [src.duty],
      memory: 'assigned-inputs',
      concurrency: 1,
    });
    importedStaff++;
  }
  s.writeConfig(cfg);

  for (let i = 0; i < bundle.skills.length; i++) {
    const src = bundle.skills[i];
    const plan = preview.skillPlan[i];
    if (plan.action === 'skip') {
      skipped++;
      continue;
    }
    saveSkillDraft(s, actor, {
      slug: src.slug,
      name: src.name,
      description: src.description,
      duties: src.duties,
      requestedRights: src.requestedRights,
      instructions: src.instructions,
      source: `import:${bundle.sourceCompany.name}`,
    });
    importedSkills++;
  }

  s.event(actor.id, 'company_imported', `Imported ${importedStaff} inactive staff and ${importedSkills} draft skills from ${bundle.sourceCompany.name}`);
  return { importedStaff, importedSkills, skipped, idMap: preview.idMap };
}
