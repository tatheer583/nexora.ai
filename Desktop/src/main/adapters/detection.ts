import type { ConnectionChecks, ConnectorId } from '../../shared/types';
import type { SecretStore } from '../secrets';
import { heldConnection } from './base';

// Passive capabilities only. Startup and doctor must not probe services or inspect credentials.
export async function detectAllConnectors(
  _workspaceId: string,
  _secrets: SecretStore,
  _savedConfigs: Partial<Record<ConnectorId, { endpoint?: string; selectedModel?: string; accessMode?: string }>> = {},
): Promise<Record<ConnectorId, ConnectionChecks>> {
  const now = new Date().toISOString();
  const local_ollama: ConnectionChecks = {
    installed: false, signedIn: 'unknown', modelSelectable: 'unknown',
    tested: false, ready: false, status: 'unknown',
    publisher: 'Local Ollama', prerequisites: ['An installed local model and loopback server'],
    installSummary: 'Test your local Ollama profile to verify access.',
    permissionsSummary: 'Only use a trusted local runtime with cloud features disabled.',
    officialSetupUrl: 'https://ollama.com/download', lastCheckedAt: null,
    detail: 'Local endpoint not probed. Select this model to run it.', models: [],
    capabilities: {
      supportsLaunch: true, supportsStreaming: false, supportsCancel: true,
      supportsPermissionRequests: false, supportsUsageTokens: true,
      supportsQuotaSnapshots: false, supportsRemoteHost: false,
      supportsNotebookExecution: false, unsupportedNotes: [],
    },
  };
  const offline_fixture: ConnectionChecks = {
    installed: true,
    signedIn: 'yes',
    modelSelectable: 'yes',
    tested: true,
    ready: true,
    status: 'ready',
    version: '1.0.0',
    publisher: 'Nexora Digital Labs (Built-In Offline Engine)',
    prerequisites: ['None — works immediately with zero external accounts or API spend'],
    installSummary: 'Built-in deterministic template & labeled fixture verification engine.',
    permissionsSummary: 'Local workspace SQLite only. Zero outbound network calls.',
    officialSetupUrl: 'https://github.com/tatheer583/nexora.ai',
    lastCheckedAt: now,
    detail: 'Ready for offline onboarding tour, deterministic template drafting, and labeled fixture verification ($0.00 spend).',
    models: [
      {
        id: 'offline-template',
        label: 'Offline Deterministic Template Engine ($0)',
        provider: 'Nexora Local',
        connector: 'offline_fixture',
        mode: 'offline',
        executionHost: 'Local Desktop (Offline)',
      },
    ],
    capabilities: {
      supportsLaunch: true,
      supportsStreaming: true,
      supportsCancel: true,
      supportsPermissionRequests: true,
      supportsUsageTokens: false,
      supportsQuotaSnapshots: false,
      supportsRemoteHost: false,
      supportsNotebookExecution: false,
      unsupportedNotes: ['Offline deterministic engine uses zero LLM tokens (unmetered/zero-token template mode).'],
    },
  };


  const manual = (label: string): ConnectionChecks => {
    const status = heldConnection(label);
    const detail = 'Choose a saved profile in Desktop Connections and click Test. No automatic check.';
    return { ...status, detail, capabilities: { ...status.capabilities, unsupportedNotes: [detail] } };
  };
  return {
    offline_fixture, local_ollama,
    colab: {...heldConnection('Colab MCP'), detail: 'Live Colab MCP is on HOLD. Local job JSON exchange is available.'},
    t3: heldConnection('T3 MCP'),
    antigravity: heldConnection('Antigravity'),
    codex_probe: heldConnection('Codex App Server'),
    codex_cli: manual('Codex CLI'),
    claude_code: heldConnection('Claude Code'),
    gemini_api: manual('Gemini API'),
    openai_api: manual('OpenAI API'),
    anthropic_api: manual('Anthropic API'),
    openai_compatible: manual('Custom API'),
  };
}
