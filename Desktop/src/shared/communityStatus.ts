import type { UserModelProfile } from './types';

/** A saved profile is not proof that its provider can run in this build. */
export function defaultLocalProfile(profiles: UserModelProfile[]) {
  return profiles.find(profile => profile.enabled && profile.isDefault && profile.connector === 'local_ollama');
}

// A user who pinned a model must opt in before the route changes. A blank
// selection follows the current default, while Offline Mode stays pinned.
export function resolveChatChoice(profiles: UserModelProfile[], choice: string) {
  if (!choice) return { model: defaultLocalProfile(profiles), unavailable: false };
  if (choice === 'offline_fixture') return { model: undefined, unavailable: false };
  const model = profiles.find(profile => profile.enabled && profile.connector === 'local_ollama'
    && 'um:' + profile.id === choice);
  return { model, unavailable: !model };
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
