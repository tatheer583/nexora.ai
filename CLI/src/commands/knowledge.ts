import type { BusinessService, KnowledgeDocument, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

const ALL_SCOPES: KnowledgeDocument['scope'][] = [
  'owner_fact',
  'imported_source',
  'ai_suggestion',
  'restricted_client',
];

export function handleKnowledgeList(
  business: BusinessService,
  workspaceId: string,
  opts: { query?: string; scope?: string },
  asJson: boolean,
): CliResult {
  let scopes = ALL_SCOPES;
  if (opts.scope) {
    const wanted = opts.scope.trim() as KnowledgeDocument['scope'];
    if (!ALL_SCOPES.includes(wanted)) {
      return {
        code: 1,
        stdout: '',
        stderr: `Invalid --scope "${opts.scope}". Choose one of: ${ALL_SCOPES.join(', ')}\n`,
      };
    }
    scopes = [wanted];
  }
  const docs = business.searchKnowledge(workspaceId, opts.query || '', scopes);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(docs, null, 2) + '\n', stderr: '' };
  }
  if (docs.length === 0) {
    return { code: 0, stdout: 'No matching knowledge documents found.\n', stderr: '' };
  }
  const lines = [`Company Memory (${docs.length} document${docs.length === 1 ? '' : 's'}):`];
  for (const d of docs) {
    const flag = d.injectionFlagged ? ' [INJECTION_STRIPPED]' : '';
    lines.push(`  [${d.scope}] ${d.id}  ${d.title} (${d.sourceRef})${flag}`);
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleKnowledgeAdd(
  business: BusinessService,
  workspaceId: string,
  actorRole: WorkspaceRole,
  opts: { scope?: string; title?: string; content?: string; source?: string },
  asJson: boolean,
): CliResult {
  try {
    const doc = business.addKnowledgeDoc(
      workspaceId,
      {
        scope: (opts.scope || 'owner_fact').trim() as KnowledgeDocument['scope'],
        title: opts.title || '',
        content: opts.content || '',
        sourceRef: opts.source || 'cli-manual-entry',
      },
      actorRole,
    );
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(doc, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Saved knowledge document ${doc.id} [${doc.scope}]: ${doc.title}\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}

export function handleKnowledgeRevoke(
  business: BusinessService,
  workspaceId: string,
  docId: string,
  actorRole: WorkspaceRole,
  asJson: boolean,
): CliResult {
  const existing = business.searchKnowledge(workspaceId, '', ALL_SCOPES).find((d) => d.id === docId);
  if (!existing) {
    return { code: 1, stdout: '', stderr: `Active knowledge document not found: ${docId}\n` };
  }
  try {
    business.revokeKnowledgeDoc(workspaceId, docId, actorRole);
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
  if (asJson) {
    return { code: 0, stdout: JSON.stringify({ revoked: true, id: docId, title: existing.title }, null, 2) + '\n', stderr: '' };
  }
  return { code: 0, stdout: `Revoked knowledge document ${docId}: ${existing.title}\n`, stderr: '' };
}
