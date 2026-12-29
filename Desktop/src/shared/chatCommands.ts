import { selectableProfile } from './communityStatus';
import type { EmployeeProfile, UserModelProfile } from './types';

export type ChatAction =
  | { kind: 'help' | 'models' | 'agents' | 'usage' | 'connections' | 'studio' }
  | { kind: 'model' | 'agent' | 'message' | 'error'; value: string };

// Commands are handled locally, before conversation creation, logging or dispatch.
// Use // to send a literal leading slash (including filesystem paths).
export function chatAction(text: string, profiles: UserModelProfile[], agents: EmployeeProfile[]): ChatAction {
  if (!text.startsWith('/') || text.startsWith('//')) {
    return { kind: 'message', value: text.startsWith('//') ? text.slice(1) : text };
  }
  const [command, ...args] = text.split(/\s+/);
  const arg = args.join(' ').trim().toLowerCase();
  const matches = (...names: string[]) => names.some(name => name.toLowerCase() === arg);
  switch (command.toLowerCase()) {
    case '/': case '/help': return { kind: 'help' };
    case '/usage': if (!arg) return { kind: 'usage' }; break;
    case '/model': {
      if (!arg) return { kind: 'models' };
      if (arg === 'add') return { kind: 'connections' };
      if (arg === 'offline') return { kind: 'model', value: 'offline_fixture' };
      if (arg === 'default') return { kind: 'model', value: '' };
      const found = profiles.filter(p => selectableProfile(p) && matches(p.id, p.modelId, p.label));
      return found.length === 1 ? { kind: 'model', value: 'um:' + found[0].id }
        : { kind: 'error', value: found.length ? 'Multiple matches. Pick a profile with /model.' : 'No available match. Use /model to choose a profile.' };
    }
    case '/agent': {
      if (!arg) return { kind: 'agents' };
      if (arg === 'new') return { kind: 'studio' };
      if (arg === 'off') return { kind: 'agent', value: '' };
      const found = agents.filter(a => a.active && !a.revoked && matches(a.id, a.name));
      return found.length === 1 ? { kind: 'agent', value: found[0].id }
        : { kind: 'error', value: found.length ? 'Multiple matches. Pick an agent with /agent.' : 'No active agent found. Use /agent to choose or create one.' };
    }
  }
  return { kind: 'error', value: 'Unknown command. Try /help or type // to send a literal slash.' };
}
