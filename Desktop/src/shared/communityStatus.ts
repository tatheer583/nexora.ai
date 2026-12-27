import type { UserModelProfile } from './types';

/** A saved profile is not proof that its provider can run in this build. */
export function defaultLocalProfile(profiles: UserModelProfile[]) {
  return profiles.find(profile => profile.enabled && profile.isDefault && profile.connector === 'local_ollama');
}

/** Local capabilities only. Never authorize a hosted operation from this value. */
export function communityStatus() {
  return {
    valid: true,
    tier: 'community_preview',
    mode: 'community_preview',
    reason: 'Community preview. Local capabilities only.',
    seats: 1,
    maxActiveEmployees: 13,
    expiresAt: null,
    features: {
      offlineWorkspace: true,
      employeeStudio: true,
      tokenAccounting: true,
      colabExchange: true,
      teamSync: false,
      enterpriseAuditExport: false,
      priorityAutoUpdateChannel: false,
    },
  } as const;
}
