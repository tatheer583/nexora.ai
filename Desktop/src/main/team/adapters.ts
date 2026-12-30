import { localBrowser } from './capture';

/**
 * Common worker adapter contract and runtime catalog for Nexora independent execution.
 * Strictly separates installed, signed_in, listed_model, inference_verified, tooling_verified,
 * and write_verified so model listing or text chat never implies coding write capability.
 */
export type AdapterVerificationState =
  | 'unavailable'
  | 'installed'
  | 'signed_in'
  | 'listed_model'
  | 'inference_verified'
  | 'tooling_verified'
  | 'write_verified';

export type AdapterSupportTier =
  | 'native'
  | 'bridged'
  | 'experimental'
  | 'unsupported'
  | 'missing_credentials';

export type AdapterCategory =
  | 'local_template'
  | 'local_coding'
  | 't3_code'
  | 'codex_cli'
  | 'gemini_google'
  | 'direct_api'
  | 'local_llm'
  | 'paperclip_runtime'
  | 'custom_process'
  | 'custom_http';

export const VERIFICATION_ORDER: readonly AdapterVerificationState[] = [
  'unavailable',
  'installed',
  'signed_in',
  'listed_model',
  'inference_verified',
  'tooling_verified',
  'write_verified',
] as const;

export function verificationRank(state: AdapterVerificationState): number {
  return VERIFICATION_ORDER.indexOf(state);
}

export function isVerifiedFor(
  actual: AdapterVerificationState,
  required: AdapterVerificationState,
): boolean {
  return verificationRank(actual) >= verificationRank(required);
}

export interface AdapterCapabilityFlags {
  canInfer: boolean;
  canUseTools: boolean;
  canEditFiles: boolean;
  canStreamProgress: boolean;
  canCancel: boolean;
  canReconcile: boolean;
  canResume: boolean;
  requiresExplicitProjectGrant: boolean;
  localOnly: boolean;
}

export interface DiscoveredModelVariant {
  id: string;
  label: string;
  reasoningLevels: string[];
  contextTokens: number;
  pricingBasis: 'local_zero' | 'subscription_window' | 'api_metered' | 'unknown';
  estimatedMicrosPerTask: number | null;
  sensitivity: 'local_private' | 'cloud_standard';
  canEditFiles: boolean;
}

export interface AdapterHealthReport {
  ok: boolean;
  checkedAt: number;
  latencyMs: number | null;
  detail: string;
}

export interface AdapterAuthReport {
  state: 'not_required' | 'signed_in' | 'missing_credentials' | 'expired' | 'unknown';
  accountAlias: string;
  billingMode: 'free_local' | 'subscription' | 'api_key' | 'unverified';
  detail: string;
}

export interface AdapterProgressEvent {
  at: number;
  phase: 'starting' | 'running' | 'verifying' | 'completed' | 'cancelled' | 'failed';
  message: string;
}

export interface AdapterUsageSnapshot {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  computeMinutes: number | null;
  cashMicros: number | null;
  basis: 'local' | 'measured' | 'estimated' | 'unpriced';
}

export interface AdapterStartInput {
  sessionId: string;
  workspaceId: string;
  taskId: string;
  modelId: string;
  reasoningLevel?: string;
  prompt: string;
  projectGrantId?: string;
  disposableSmoke?: boolean;
  signal?: AbortSignal;
  onProgress?: (event: AdapterProgressEvent) => void;
}

export interface AdapterRunState {
  sessionId: string;
  remoteId: string | null;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'unknown_remote';
  actualModel: string | null;
  outputSummary: string;
  verifiedWrite: boolean;
  usage: AdapterUsageSnapshot;
  error?: string;
}

export interface WorkerAdapter {
  readonly id: string;
  readonly name: string;
  readonly category: AdapterCategory;
  readonly support: AdapterSupportTier;
  discover(): Promise<{ installed: boolean; version: string | null; detail: string }>;
  capabilities(): AdapterCapabilityFlags;
  health(): Promise<AdapterHealthReport>;
  authStatus(): Promise<AdapterAuthReport>;
  models(): Promise<DiscoveredModelVariant[]>;
  start(input: AdapterStartInput): Promise<AdapterRunState>;
  usage(sessionId: string): Promise<AdapterUsageSnapshot | null>;
  cancel(sessionId: string): Promise<{ requested: boolean; confirmed: boolean; detail: string }>;
  reconcile(sessionId: string): Promise<AdapterRunState>;
  resume?(sessionId: string): Promise<AdapterRunState>;
  cleanup(sessionId: string): Promise<void>;
}

export interface RuntimeCatalogEntry {
  id: string;
  name: string;
  category: AdapterCategory;
  support: AdapterSupportTier;
  verification: AdapterVerificationState;
  capabilities: AdapterCapabilityFlags;
  instances: string[];
  models: DiscoveredModelVariant[];
  authSummary: string;
  billingPolicy: string;
  limitations: string[];
  officialDocsUrl: string;
}

export function buildRuntimeCatalog(options?: {
  chromiumAvailable?: boolean;
  t3Instances?: string[];
}): RuntimeCatalogEntry[] {
  const hasChromium = options?.chromiumAvailable ?? Boolean(localBrowser());
  const t3Instances = options?.t3Instances ?? ['antigravity', 'codex', 'codex_2', 'codex_3'];

  return [
    {
      id: 'local-templates',
      name: 'Nexora Local Templates & QA',
      category: 'local_template',
      support: 'native',
      verification: hasChromium ? 'tooling_verified' : 'installed',
      capabilities: {
        canInfer: false,
        canUseTools: true,
        canEditFiles: false,
        canStreamProgress: true,
        canCancel: true,
        canReconcile: true,
        canResume: false,
        requiresExplicitProjectGrant: false,
        localOnly: true,
      },
      instances: ['local-catalog', 'local-estimate', 'local-review'],
      models: [
        {
          id: 'catalog-template-v1',
          label: 'Deterministic Catalog Template v1',
          reasoningLevels: ['deterministic'],
          contextTokens: 32000,
          pricingBasis: 'local_zero',
          estimatedMicrosPerTask: 0,
          sensitivity: 'local_private',
          canEditFiles: false,
        },
        {
          id: 'estimate-template-v1',
          label: 'Deterministic AED Estimator v1',
          reasoningLevels: ['deterministic'],
          contextTokens: 32000,
          pricingBasis: 'local_zero',
          estimatedMicrosPerTask: 0,
          sensitivity: 'local_private',
          canEditFiles: false,
        },
        {
          id: 'review-template-v1',
          label: 'Local Chromium QA Verifier v1',
          reasoningLevels: ['deterministic'],
          contextTokens: 32000,
          pricingBasis: 'local_zero',
          estimatedMicrosPerTask: 0,
          sensitivity: 'local_private',
          canEditFiles: false,
        },
      ],
      authSummary: 'No external account required.',
      billingPolicy: '$0.00 provider spend. Local machine compute only.',
      limitations: hasChromium
        ? ['Deterministic template execution only; not an LLM.']
        : ['Local Chromium/Edge binary not detected for mobile screenshot QA.'],
      officialDocsUrl: 'https://github.com/tatheer583/nexora.ai',
    },
    {
      id: 'local-supervised-coder',
      name: 'Supervised Workspace-Write Coding Worker',
      category: 'local_coding',
      support: 'native',
      verification: 'write_verified',
      capabilities: {
        canInfer: false,
        canUseTools: true,
        canEditFiles: true,
        canStreamProgress: true,
        canCancel: true,
        canReconcile: true,
        canResume: false,
        requiresExplicitProjectGrant: true,
        localOnly: true,
      },
      instances: ['local-worktree-sandbox'],
      models: [
        {
          id: 'supervised-worktree-v1',
          label: 'Isolated Git Worktree Worker v1',
          reasoningLevels: ['deterministic'],
          contextTokens: 64000,
          pricingBasis: 'local_zero',
          estimatedMicrosPerTask: 0,
          sensitivity: 'local_private',
          canEditFiles: true,
        },
      ],
      authSummary: 'Requires explicit owner-signed per-project grant and path allowlist.',
      billingPolicy: '$0.00 local sandbox harness; human merge approval always required.',
      limitations: [
        'Disabled by default until owner approves a scoped project grant.',
        'Cannot edit its own grant/policy files, access parent checkouts, or push/merge autonomously.',
      ],
      officialDocsUrl: 'https://github.com/tatheer583/nexora.ai',
    },
    {
      id: 't3-code',
      name: 'T3 Code (Outside-Agent MCP)',
      category: 't3_code',
      support: 'native',
      verification: 'listed_model',
      capabilities: {
        canInfer: true,
        canUseTools: true,
        canEditFiles: true,
        canStreamProgress: false,
        canCancel: true,
        canReconcile: true,
        canResume: true,
        requiresExplicitProjectGrant: true,
        localOnly: false,
      },
      instances: t3Instances,
      models: [
        {
          id: 'gemini-4-neon',
          label: 'Gemini Neon (Antigravity via T3)',
          reasoningLevels: ['low', 'medium', 'high', 'xhigh'],
          contextTokens: 1_000_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: true,
        },
        {
          id: 'gemini-4-carbon',
          label: 'Gemini Carbon (Antigravity via T3)',
          reasoningLevels: ['low', 'medium', 'high'],
          contextTokens: 1_000_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: true,
        },
        {
          id: 'gpt-6.3-astra',
          label: 'GPT-6.3 Astra (Codex via T3)',
          reasoningLevels: ['low', 'medium', 'high', 'xhigh'],
          contextTokens: 256_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: true,
        },
        {
          id: 'gpt-6.2-sol',
          label: 'GPT-6.2 Sol (Codex via T3)',
          reasoningLevels: ['low', 'medium', 'high', 'xhigh'],
          contextTokens: 256_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: true,
        },
      ],
      authSummary: 'Uses documented T3 outside-agent MCP endpoint; never assumes internal delegate_task outside T3.',
      billingPolicy: 'Subscription capacity only when owner verifies billing mode and per-instance quota; no account rotation.',
      limitations: [
        'Model listing alone does not verify inference or file-write access.',
        'CLI v0.1.17 cannot inspect v0.1.18 workflow tables; validate live host version at runtime.',
      ],
      officialDocsUrl: 'https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md',
    },
    {
      id: 'codex-cli-readonly',
      name: 'Codex CLI (Restricted Read-Only Chat)',
      category: 'codex_cli',
      support: 'native',
      verification: 'installed',
      capabilities: {
        canInfer: true,
        canUseTools: false,
        canEditFiles: false,
        canStreamProgress: false,
        canCancel: true,
        canReconcile: false,
        canResume: false,
        requiresExplicitProjectGrant: false,
        localOnly: false,
      },
      instances: ['codex-readonly'],
      models: [
        {
          id: 'codex-default',
          label: 'Codex Account Default (Read-Only)',
          reasoningLevels: ['default'],
          contextTokens: 128_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: false,
        },
      ],
      authSummary: 'Separate ChatGPT CLI sign-in (`codex login status`); never copies credentials.',
      billingPolicy: 'Preserves legacy restricted read-only chat adapter (`--disable shell_tool`).',
      limitations: ['Shell, multi-agent, and web search remain explicitly disabled in read-only mode.'],
      officialDocsUrl: 'https://developers.openai.com/codex/noninteractive/',
    },
    {
      id: 'codex-app-server',
      name: 'Codex CLI / App Server (Supervised Coding)',
      category: 'codex_cli',
      support: 'experimental',
      verification: 'unavailable',
      capabilities: {
        canInfer: true,
        canUseTools: true,
        canEditFiles: true,
        canStreamProgress: true,
        canCancel: true,
        canReconcile: true,
        canResume: true,
        requiresExplicitProjectGrant: true,
        localOnly: false,
      },
      instances: ['codex-supervised'],
      models: [],
      authSummary: 'Requires explicit owner opt-in, project grant, and confirmed Codex App Server sign-in.',
      billingPolicy: 'Disabled by default; requires verified billing & quota window before dispatch.',
      limitations: ['Not live-verified in this local build; kept strictly separate from read-only Codex chat.'],
      officialDocsUrl: 'https://developers.openai.com/codex/app-server/',
    },
    {
      id: 'antigravity-acp',
      name: 'Google Antigravity CLI (Direct ACP)',
      category: 'gemini_google',
      support: 'native',
      verification: 'unavailable',
      capabilities: {
        canInfer: true,
        canUseTools: true,
        canEditFiles: true,
        canStreamProgress: true,
        canCancel: true,
        canReconcile: false,
        canResume: false,
        requiresExplicitProjectGrant: true,
        localOnly: false,
      },
      instances: ['agy-standalone'],
      models: [
        {
          id: 'gemini-4-neon',
          label: 'Gemini Neon (Standalone agy)',
          reasoningLevels: ['low', 'medium', 'high', 'xhigh'],
          contextTokens: 1_000_000,
          pricingBasis: 'subscription_window',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: true,
        },
      ],
      authSummary: 'Standalone `agy` sign-in separate from T3 Code; `agy usage --json` keeps % separate from tokens.',
      billingPolicy: 'Never assumes consumer Google subscription grants Gemini API keys.',
      limitations: ['Held until standalone `agy` binary and explicit owner opt-in are verified.'],
      officialDocsUrl: 'https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals',
    },
    {
      id: 'local-ollama',
      name: 'Local Ollama (Loopback 127.0.0.1)',
      category: 'local_llm',
      support: 'native',
      verification: 'unavailable',
      capabilities: {
        canInfer: true,
        canUseTools: false,
        canEditFiles: false,
        canStreamProgress: false,
        canCancel: true,
        canReconcile: false,
        canResume: false,
        requiresExplicitProjectGrant: false,
        localOnly: true,
      },
      instances: ['ollama-loopback'],
      models: [
        {
          id: 'ollama-local-model',
          label: 'Configured Local Ollama Model',
          reasoningLevels: ['standard'],
          contextTokens: 32_768,
          pricingBasis: 'local_zero',
          estimatedMicrosPerTask: 0,
          sensitivity: 'local_private',
          canEditFiles: false,
        },
      ],
      authSummary: 'Loopback-only (`127.0.0.1`); rejects remote hosts, cloud tags, and unknown metadata.',
      billingPolicy: '$0.00 provider spend; suitable for private/local routing policy.',
      limitations: ['Inference only; cannot edit repository files directly.'],
      officialDocsUrl: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/models-local-ollama.md',
    },
    // Direct API inference profiles (distinct from file-editing coding agents)
    ...[
      ['openai-api', 'OpenAI API', 'gpt-4.1-mini', 128_000, 'https://platform.openai.com/docs'],
      ['gemini-api', 'Google Gemini API', 'gemini-2.5-flash', 1_000_000, 'https://ai.google.dev/gemini-api/docs'],
      ['anthropic-api', 'Anthropic API', 'claude-sonnet-4', 200_000, 'https://docs.anthropic.com'],
      ['openrouter-api', 'OpenRouter API', 'openrouter/free', 128_000, 'https://openrouter.ai/docs'],
      ['groq-api', 'Groq API', 'llama-3.3-70b-versatile', 128_000, 'https://console.groq.com/docs'],
      ['deepseek-api', 'DeepSeek API', 'deepseek-chat', 128_000, 'https://api-docs.deepseek.com'],
    ].map(([id, name, modelId, ctx, url]): RuntimeCatalogEntry => ({
      id: id as string,
      name: name as string,
      category: 'direct_api',
      support: 'missing_credentials',
      verification: 'unavailable',
      capabilities: {
        canInfer: true,
        canUseTools: false,
        canEditFiles: false,
        canStreamProgress: false,
        canCancel: true,
        canReconcile: false,
        canResume: false,
        requiresExplicitProjectGrant: false,
        localOnly: false,
      },
      instances: [id as string],
      models: [
        {
          id: modelId as string,
          label: `${name} (${modelId})`,
          reasoningLevels: ['standard'],
          contextTokens: ctx as number,
          pricingBasis: 'api_metered',
          estimatedMicrosPerTask: null,
          sensitivity: 'cloud_standard',
          canEditFiles: false,
        },
      ],
      authSummary: 'Requires owner-saved OS keychain API key and explicit per-profile approval.',
      billingPolicy: 'Metered API; blocked under strict cost mode unless budget & pricing are confirmed.',
      limitations: ['Inference only (`canEditFiles: false`). Never invoked automatically without owner approval.'],
      officialDocsUrl: url as string,
    })),
    // Paperclip runtime catalog (honestly classified — no fake tool support or generic arbitrary shell!)
    ...[
      ['claude-code', 'Claude Code', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['cursor', 'Cursor Agent', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['opencode', 'OpenCode', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['pi', 'Pi Agent', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['hermes', 'Hermes', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['openclaw', 'OpenClaw', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['copilot', 'GitHub Copilot CLI', 'bridged', true, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['grok', 'Grok', 'experimental', false, 'https://docs.paperclip.ing/reference/adapters/overview/'],
      ['kimi', 'Kimi', 'experimental', false, 'https://docs.paperclip.ing/reference/adapters/overview/'],
    ].map(([id, name, support, canEdit, url]): RuntimeCatalogEntry => ({
      id: id as string,
      name: name as string,
      category: 'paperclip_runtime',
      support: support as AdapterSupportTier,
      verification: 'unavailable',
      capabilities: {
        canInfer: true,
        canUseTools: Boolean(canEdit),
        canEditFiles: Boolean(canEdit),
        canStreamProgress: false,
        canCancel: true,
        canReconcile: true,
        canResume: false,
        requiresExplicitProjectGrant: Boolean(canEdit),
        localOnly: false,
      },
      instances: [`paperclip:${id}`],
      models: [],
      authSummary: 'Missing credentials or Paperclip bridge not connected. Bridged runtimes require explicit Paperclip opt-in.',
      billingPolicy: 'External runtime; Paperclip owns delegated attempts and Nexora mirrors events without dual dispatch.',
      limitations: ['Not live-connected in standalone mode; requires verified Paperclip bridge and owner policy grant.'],
      officialDocsUrl: url as string,
    })),
    {
      id: 'scoped-process',
      name: 'Scoped Local Process Adapter',
      category: 'custom_process',
      support: 'experimental',
      verification: 'unavailable',
      capabilities: {
        canInfer: false,
        canUseTools: true,
        canEditFiles: false,
        canStreamProgress: false,
        canCancel: true,
        canReconcile: false,
        canResume: false,
        requiresExplicitProjectGrant: true,
        localOnly: true,
      },
      instances: ['allowlisted-process'],
      models: [],
      authSummary: 'Requires explicit executable allowlist, permission manifest, and owner approval.',
      billingPolicy: 'Local execution only; generic arbitrary shell execution is permanently forbidden.',
      limitations: ['Disabled by default; no ambient environment inheritance or raw shell strings.'],
      officialDocsUrl: 'https://docs.paperclip.ing/reference/adapters/overview/',
    },
    {
      id: 'scoped-http',
      name: 'Scoped Webhook / HTTP Adapter',
      category: 'custom_http',
      support: 'experimental',
      verification: 'unavailable',
      capabilities: {
        canInfer: false,
        canUseTools: false,
        canEditFiles: false,
        canStreamProgress: false,
        canCancel: false,
        canReconcile: true,
        canResume: false,
        requiresExplicitProjectGrant: true,
        localOnly: false,
      },
      instances: ['allowlisted-http'],
      models: [],
      authSummary: 'Requires exact HTTPS/loopback allowlist, server-side secret reference, and owner consent.',
      billingPolicy: 'Disabled by default; generic arbitrary remote command endpoints are forbidden.',
      limitations: ['Read-only or explicit owner-approved payloads only.'],
      officialDocsUrl: 'https://docs.paperclip.ing/reference/adapters/overview/',
    },
  ];
}

export interface AdapterProbeResult {
  id: string;
  name: string;
  support: AdapterSupportTier;
  verification: AdapterVerificationState;
  installed: boolean;
  version: string | null;
  auth: AdapterAuthReport;
  health: AdapterHealthReport;
  models: DiscoveredModelVariant[];
  capabilities: AdapterCapabilityFlags;
}

export class AdapterRegistry {
  private readonly adapters = new Map<string, WorkerAdapter>();
  private readonly verifiedState = new Map<string, AdapterVerificationState>();

  register(adapter: WorkerAdapter, initialState: AdapterVerificationState = 'unavailable'): void {
    this.adapters.set(adapter.id, adapter);
    this.verifiedState.set(adapter.id, initialState);
  }

  get(id: string): WorkerAdapter | undefined {
    return this.adapters.get(id);
  }

  list(): WorkerAdapter[] {
    return Array.from(this.adapters.values());
  }

  getVerification(id: string): AdapterVerificationState {
    return this.verifiedState.get(id) ?? 'unavailable';
  }

  /**
   * Probes discovery, auth, health, and model listing.
   * By contract, probing alone NEVER advances verification past `listed_model`!
   * Only an authorized disposable smoke check (`verifySmoke`) can reach
   * `inference_verified`, `tooling_verified`, or `write_verified`.
   */
  async probe(id: string): Promise<AdapterProbeResult> {
    const adapter = this.adapters.get(id);
    if (!adapter) {
      throw new Error(`Unknown worker adapter: ${id}`);
    }
    const [disc, auth, health] = await Promise.all([
      adapter.discover(),
      adapter.authStatus(),
      adapter.health(),
    ]);
    let models: DiscoveredModelVariant[] = [];
    let state: AdapterVerificationState = 'unavailable';
    if (disc.installed) {
      state = 'installed';
      if (auth.state === 'signed_in' || auth.state === 'not_required') {
        state = 'signed_in';
        if (health.ok) {
          models = await adapter.models();
          if (models.length > 0) state = 'listed_model';
        }
      }
    }
    const previous = this.verifiedState.get(id) ?? 'unavailable';
    const nextState = state === 'unavailable' ? 'unavailable' : verificationRank(previous) > verificationRank(state) ? previous : state;
    this.verifiedState.set(id, nextState);
    return {
      id: adapter.id,
      name: adapter.name,
      support: adapter.support,
      verification: nextState,
      installed: disc.installed,
      version: disc.version,
      auth,
      health,
      models,
      capabilities: adapter.capabilities(),
    };
  }

  /**
   * Runs a tiny disposable smoke verification to prove inference, tool execution,
   * or isolated file-write capability. Never upgrades verification on failed runs.
   */
  async verifySmoke(
    id: string,
    target: 'inference_verified' | 'tooling_verified' | 'write_verified',
    input: Omit<AdapterStartInput, 'disposableSmoke'>,
  ): Promise<{ verified: boolean; state: AdapterVerificationState; run: AdapterRunState }> {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new Error(`Unknown worker adapter: ${id}`);
    const caps = adapter.capabilities();
    if (target === 'write_verified' && !caps.canEditFiles) {
      throw new Error(`Adapter ${id} does not support file editing; cannot mark write_verified.`);
    }
    if (target === 'inference_verified' && !caps.canInfer) {
      throw new Error(`Adapter ${id} does not support model inference; cannot mark inference_verified.`);
    }
    const run = await adapter.start({ ...input, disposableSmoke: true });
    let verified = false;
    if (run.status === 'succeeded') {
      if (target === 'write_verified') verified = run.verifiedWrite === true;
      else verified = true;
    }
    const current = this.verifiedState.get(id) ?? 'unavailable';
    if (verified && verificationRank(target) > verificationRank(current)) {
      this.verifiedState.set(id, target);
    }
    return { verified, state: this.verifiedState.get(id) ?? 'unavailable', run };
  }
}
