import type { UserModelProfile } from './types';

export function supportsProvider(connector: string) {
  return ['local_ollama', 'openai_api', 'anthropic_api', 'gemini_api', 'openai_compatible', 'codex_cli'].includes(connector);
}

export function needsProviderKey(connector: string, baseUrl = '') {
  if (connector === 'openai_compatible') {
    try { return !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseUrl).hostname); }
    catch { return true; }
  }
  return ['openai_api', 'anthropic_api', 'gemini_api'].includes(connector);
}

export function selectableProfile(profile: UserModelProfile) {
  return profile.enabled && supportsProvider(profile.connector) &&
    (!needsProviderKey(profile.connector, profile.baseUrl) || !!profile.hasSecret);
}

/** A saved profile is not proof that its provider can run in this build. */
export function defaultLocalProfile(profiles: UserModelProfile[]) {
  return profiles.find(profile => profile.enabled && profile.isDefault && profile.connector === 'local_ollama');
}

// A user who pinned a model must opt in before the route changes. A blank
// selection follows the current default, while Offline Mode stays pinned.
export function resolveChatChoice(profiles: UserModelProfile[], choice: string) {
  if (!choice) return { model: defaultLocalProfile(profiles), unavailable: false };
  if (choice === 'offline_fixture') return { model: undefined, unavailable: false };
  const model = profiles.find(profile => selectableProfile(profile)
    && 'um:' + profile.id === choice);
  return { model, unavailable: !model };
}

/** Local capabilities only. Never authorize a hosted operation from this value. */
export function communityStatus() {
  return {
    valid: true,
    tier: 'community_preview',
    mode: 'community_preview',
    reason: 'Community preview. External models require explicit approval.',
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
