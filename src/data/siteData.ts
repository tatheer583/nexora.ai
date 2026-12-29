export interface DesktopPlatformAsset {
  label: string;
  available: boolean;
  preview: boolean;
  signed: boolean;
  fileName: string | null;
  downloadUrl: string | null;
  sizeBytes: number | null;
  sizeLabel: string;
  sha256: string | null;
  secondaryPackage?: {
    label: string;
    fileName: string;
    downloadUrl: string;
    sizeBytes: number;
    sizeLabel: string;
    sha256: string;
  } | null;
  requirements: string;
  installSteps: string[];
}

export interface ReleasesManifest {
  product: string;
  company: string;
  latestVersion: string;
  tag: string;
  releaseStatus: string;
  releaseDate: string;
  releasesUrl: string;
  releaseTagUrl: string;
  checksumsUrl: string;
  communityManifestUrl?: string;
  windowsManifestUrl: string;
  linuxCliChecksumsUrl: string;
  ffmpegNotice?: {
    text: string;
    sourceArchive: string;
    sourceArchiveUrl: string;
    sourceArchiveBytes: number;
    sourceArchiveSizeLabel: string;
    sourceArchiveSha256: string;
    lgplUrl: string;
    noticesUrl: string;
  };
  desktop: Record<'windows-x64' | 'windows-arm64' | 'macos' | 'linux', DesktopPlatformAsset>;
  cli: {
    version: string;
    npmPublished: boolean;
    nodeRequirement: string;
    windowsZip: { fileName: string; downloadUrl: string; sizeBytes: number; sizeLabel: string; sha256: string };
    unixTarball: { fileName: string; downloadUrl: string; sizeBytes: number; sizeLabel: string; sha256: string };
    installScripts: { powershell: string; bash: string };
  };
  changelog: Array<{ version: string; date: string; status: string; highlights: string[] }>;
}

export interface ProductPillar {
  id: 'workflows' | 'agents' | 'approvals' | 'local' | 'tokens' | 'devtools';
  title: string;
  summary: string;
  badge: string;
  badgeTone: 'ready' | 'local' | 'scoped';
}

export const PRODUCT_PILLARS: ProductPillar[] = [
  {
    id: 'workflows',
    title: 'Visual Workflows',
    summary: 'Chain roles, validation checks, and approval gates manually.',
    badge: 'Available',
    badgeTone: 'ready',
  },
  {
    id: 'agents',
    title: '13 AI Roles',
    summary: 'Role templates stay inactive until you enable and scope them.',
    badge: 'Available',
    badgeTone: 'ready',
  },
  {
    id: 'approvals',
    title: 'Owner Approvals',
    summary: 'Version-locked sign-off for manual export. Zero auto-send.',
    badge: 'Zero Auto-Send',
    badgeTone: 'ready',
  },
  {
    id: 'local',
    title: 'Local SQLite',
    summary: 'Workspaces, memory, and OS keychain secrets stay on disk.',
    badge: 'Local-First',
    badgeTone: 'local',
  },
  {
    id: 'tokens',
    title: 'Usage & Finance',
    summary: 'Track tokens, budgets, and Colab minutes without mixing totals.',
    badge: 'Available',
    badgeTone: 'ready',
  },
  {
    id: 'devtools',
    title: 'CLI & JSON Sync',
    summary: 'Node CLI, JSON-only Colab exchange, and optional local Ollama.',
    badge: 'Scoped',
    badgeTone: 'scoped',
  },
];

export interface FeatureItem {
  title: string;
  description: string;
  status: 'Implemented' | 'Optional / User-Verified' | 'On HOLD (Community Source)' | 'Planned';
  category: string;
}

export const PRODUCT_FEATURES: FeatureItem[] = [
  { title: 'Multi-agent workforce', description: 'Coordinate manager, researcher, developer, QA, and proposal roles locally.', status: 'Implemented', category: 'Workforce' },
  { title: 'AI employee studio', description: '13 templates plus custom roles with version rollback and mid-run revocation.', status: 'Implemented', category: 'Workforce' },
  { title: 'Local Ollama (loopback)', description: 'Optional 127.0.0.1 / localhost execution blocking :cloud tags. Set OLLAMA_NO_CLOUD=1.', status: 'Optional / User-Verified', category: 'Models' },
  { title: 'Colab JSON exchange', description: 'Allowlisted plain .json export/import with runtime minutes kept separate.', status: 'Implemented', category: 'Cloud Compute' },
  { title: 'Hosted AI APIs', description: 'Windows Preview 10 supports opt-in API profiles and Codex. Provider charges may apply.', status: 'Optional / User-Verified', category: 'Models' },
  { title: 'Other subscription tools', description: 'Claude Code subscription access, Antigravity and T3 MCP are unavailable.', status: 'On HOLD (Community Source)', category: 'Tools' },
  { title: 'Live Colab MCP', description: 'Spawning live googlecolab/colab-mcp subprocesses stays fail-closed (HOLD).', status: 'On HOLD (Community Source)', category: 'Cloud Compute' },
  { title: 'Local-first architecture', description: 'Crash-safe WAL SQLite, sandboxed Electron renderer, and strict CSP.', status: 'Implemented', category: 'Architecture' },
  { title: 'Manual workflow runs', description: 'Interactive DAG runner with pause, cancel, and resume on manual trigger.', status: 'Implemented', category: 'Workflows' },
  { title: 'Token accounting', description: 'Separates local runs, UTC provider totals, and Colab minutes with coverage labels.', status: 'Implemented', category: 'Analytics' },
  { title: 'Model comparison', description: 'Rank models by known tokens and cost separately, with CSV export.', status: 'Implemented', category: 'Analytics' },
  { title: 'Task routing & DAG builder', description: '@employee chat routing and graph builder with cycle and permission checks.', status: 'Implemented', category: 'Operations' },
  { title: 'Human approval gates', description: 'Edits invalidate prior approval; approval unlocks manual copy/export only.', status: 'Implemented', category: 'Governance' },
  { title: 'Delivery projects', description: 'Owner-confirmed wins open milestone, checklist, and QA project boards.', status: 'Implemented', category: 'Delivery' },
  { title: 'Sales pipeline separation', description: 'Keeps posted projects, speculative prospects, and closed notices separate.', status: 'Implemented', category: 'Sales' },
  { title: 'Scoped company memory', description: 'Trust-scoped notes with prompt-injection stripping and OS keychain secrets.', status: 'Implemented', category: 'Security' },
  { title: 'Multi-currency finance', description: 'Integer-cents ledger separating receipts, expenses, and non-revenue drafts.', status: 'Implemented', category: 'Analytics' },
];

export interface CliCommandDoc {
  cmd: string;
  summary: string;
  sampleOutput: string;
}

export const CLI_COMMANDS: CliCommandDoc[] = [
  { cmd: 'nexora --version', summary: 'Print installed CLI version.', sampleOutput: 'nexora 1.0.1-preview.9' },
  { cmd: 'nexora init', summary: 'Initialize local SQLite workspace and 13 inactive role templates.', sampleOutput: 'Initialized Nexora workspace "My Company"' },
  { cmd: 'nexora doctor', summary: 'Check Node.js, SQLite integrity, and local status passively.', sampleOutput: 'SQLite: integrity=ok | offline_fixture=ready' },
  { cmd: 'nexora agents', summary: 'List AI employees or activate one by name.', sampleOutput: 'AI Employees (13 total, inactive by default)' },
  { cmd: 'nexora run --demo', summary: 'Run the offline fixture demo with zero messages sent.', sampleOutput: 'Run completed [OFFLINE FIXTURE] · External messages: 0' },
  { cmd: 'nexora status', summary: 'Show employees, leads, pending approvals, and recent runs.', sampleOutput: 'Workspace Status · Manual execution only' },
  { cmd: 'nexora sales', summary: 'List, record, or draft proposals for opportunities (source build).', sampleOutput: 'Opportunities listed from local SQLite' },
  { cmd: 'nexora approvals', summary: 'List drafts; approve/reject/export in source build.', sampleOutput: 'Proposal v1 approved (manual export only)' },
  { cmd: 'nexora projects', summary: 'List, update, export, or confirm projects (source build).', sampleOutput: 'Client projects synced with Desktop SQLite' },
  { cmd: 'nexora finance', summary: 'Inspect multi-currency totals or record entries (source build).', sampleOutput: 'Finance summary (demo fixtures excluded)' },
  { cmd: 'nexora knowledge', summary: 'Search, add, or revoke scoped company memory (source build).', sampleOutput: 'Scoped memory search complete' },
  { cmd: 'nexora report', summary: 'Generate an Executive Operations Report from SQLite (source build).', sampleOutput: 'Executive Operations Report generated' },
  { cmd: 'nexora backup --out FILE', summary: 'Create a verified SQLite VACUUM backup (source build).', sampleOutput: 'Verified SQLite backup created (integrity=ok)' },
  { cmd: 'nexora usage', summary: 'Review local runs, provider totals, and Colab minutes.', sampleOutput: 'Nexora Runs · Provider Totals · Colab Minutes' },
  { cmd: 'nexora models list', summary: 'Manage local Ollama profiles (external APIs on HOLD).', sampleOutput: 'User AI Models' },
  { cmd: 'nexora colab status', summary: 'Check JSON job exchange status (live MCP on HOLD).', sampleOutput: 'Data-only JSON ready · Live MCP on HOLD' },
  { cmd: 'nexora license --json', summary: 'Inspect local community capabilities offline.', sampleOutput: '{"tier":"community_preview"}' },
  { cmd: 'nexora update --check --manifest ./community-manifest.json', summary: 'Inspect a local release manifest offline (no install).', sampleOutput: 'Offline manifest inspection complete.' },
  { cmd: 'nexora help', summary: 'Show all commands and global --db / --json flags.', sampleOutput: 'USAGE: nexora <command> [options]' },
];

export interface DocArticle {
  id: string;
  title: string;
  category: 'Getting Started' | 'Connectors' | 'Operations' | 'Maintenance';
  summary: string;
  body: string[];
  code?: string;
}

export const DOC_ARTICLES: DocArticle[] = [
  {
    id: 'introduction',
    title: 'Overview & license scope',
    category: 'Getting Started',
    summary: 'Local-first AI workforce manager operated by Muhammad Tatheer (Pakistan).',
    body: [
      'Desktop/, CLI/, and the 11 community docs are licensed under Apache-2.0 (see COMMUNITY_LICENSE_SCOPE.md). The website and earlier preview.1–preview.8 binaries stay outside Apache-2.0.',
      'Every consequential action — proposals, workflow gates, and exports — requires explicit owner sign-off with zero auto-send.',
    ],
  },
  {
    id: 'system-requirements',
    title: 'System requirements',
    category: 'Getting Started',
    summary: '64-bit Windows or Linux for Desktop; Node.js >= 22.14 for the CLI.',
    body: [
      'Desktop packages (Windows x64 .exe, Linux x64 .deb / .tar.gz) need a 64-bit OS, 4 GB RAM minimum (8 GB recommended), and 450 MB disk space. No Node or Python install is required.',
      'Building from source requires Node.js >= 24 (built-in node:sqlite). Standalone CLI archives require Node.js >= 22.14.',
    ],
  },
  {
    id: 'desktop-installation',
    title: 'Desktop install & source build',
    category: 'Getting Started',
    summary: 'Verify SHA-256 before running unsigned preview binaries, or build locally.',
    body: [
      'Back up your closed workspace first, download the preview package, and verify its SHA-256 hash against SHA256SUMS.txt. Keep Windows SmartScreen and Defender enabled.',
      'Your database lives outside the install directory in %APPDATA%\\Nexora AI Desktop\\ (Windows) or ~/.config/Nexora AI Desktop/ (Linux).',
    ],
    code: 'cd Desktop\nnpm ci --ignore-scripts\nnpm run typecheck\nnode scripts/build.mjs\nnode --test tests/*.test.mjs',
  },
  {
    id: 'cli-installation',
    title: 'CLI installation',
    category: 'Getting Started',
    summary: 'Install the pinned CLI archive with SHA-256 verification.',
    body: [
      'Run the PowerShell or Bash installer from Downloads, or extract the ZIP / tarball manually. Nexora CLI is not published to npm.',
      'To build from source, keep Desktop/ and CLI/ as siblings, run npm ci --ignore-scripts in Desktop/, then run node scripts/build.mjs inside CLI/.',
    ],
    code: 'irm https://tatheer583.github.io/nexora.ai/install.ps1 | iex\nnexora --version\nnexora doctor',
  },
  {
    id: 'first-time-setup',
    title: 'First-time setup',
    category: 'Getting Started',
    summary: 'Create a local workspace and test the offline demo safely.',
    body: [
      'Set your workspace name, timezone, and optional company profile on first launch. Templates work immediately offline with no AI account required.',
    ],
    code: 'nexora init --company "My Studio" --timezone "Asia/Karachi"\nnexora run --demo',
  },
  {
    id: 'connecting-ai-tools',
    title: 'Providers & Local Ollama',
    category: 'Connectors',
    summary: 'Choose a model in Connections. Windows Preview 10 adds optional external providers.',
    body: [
      'On Windows Preview 10, add your API key or connect a supported Codex CLI. Set a provider budget before allowing requests with unknown costs. Check the destination and context before confirming. Linux and CLI Preview 9 keep remote providers disabled.',
      'Optional Local Ollama accepts only 127.0.0.1 / localhost / [::1], checks /api/show metadata, and blocks :cloud tags. Set OLLAMA_NO_CLOUD=1 and verify egress on your machine.',
      'Secrets use Windows DPAPI or Linux Secret Service (refusing insecure basic_text disk storage).',
    ],
  },
  {
    id: 'google-colab-setup',
    title: 'Google Colab JSON exchange',
    category: 'Connectors',
    summary: 'Plain JSON job export and result import; live colab-mcp is on HOLD.',
    body: [
      'Export an allowlisted .json job file (zero .ipynb notebooks) and import validated result JSON back into Desktop.',
      'Mismatched IDs and duplicates are rejected, forged approvals are stripped, and Colab minutes stay separate from AI tokens.',
    ],
  },
  {
    id: 'creating-ai-employees',
    title: 'AI employees',
    category: 'Operations',
    summary: '13 templates that start inactive with scoped tools and version rollback.',
    body: [
      'Enable, customize, or create roles in Employee Studio. Display labels never grant permissions, and every edit saves a rollback snapshot.',
    ],
    code: 'nexora agents\nnexora agents activate "Opportunity Researcher"',
  },
  {
    id: 'building-workflows',
    title: 'Visual workflows',
    category: 'Operations',
    summary: 'Build validated DAG workflows with manual execution and approval pauses.',
    body: [
      'Before saving, Nexora checks for cycles, duplicate IDs, depth limits, and role tool permissions. Workflows run manually — no background scheduler runs in Community Preview.',
    ],
  },
  {
    id: 'managing-token-usage',
    title: 'Token & cost tracking',
    category: 'Operations',
    summary: 'Separate local runs, UTC provider totals, Colab minutes, and finance.',
    body: [
      'Local Nexora runs, UTC provider imports, and Colab minutes are never summed together. Budget reservations use atomic SQLite transactions.',
    ],
    code: 'nexora usage --json\nnexora usage --fixture --db ./disposable-example.db',
  },
  {
    id: 'troubleshooting',
    title: 'Diagnostics',
    category: 'Maintenance',
    summary: 'Run passive local checks with zero outbound network calls.',
    body: [
      'Use nexora doctor to verify Node.js, SQLite integrity, and connector HOLD state. Blocked or missing models fail clearly without silent fallback.',
    ],
    code: 'nexora doctor --json',
  },
  {
    id: 'updating-nexora',
    title: 'Manual updates',
    category: 'Maintenance',
    summary: 'Live auto-updates are off; inspect community-manifest.json offline.',
    body: [
      'Create a verified SQLite backup in Settings and close the app before installing a newer release manually. Live auto-updates remain disabled (HOLD) in Community Preview.',
    ],
    code: 'nexora update --check --manifest ./community-manifest.json',
  },
  {
    id: 'uninstalling-nexora',
    title: 'Uninstalling',
    category: 'Maintenance',
    summary: 'Remove Desktop or CLI while keeping your local database intact.',
    body: [
      'Windows: Settings -> Apps -> Nexora AI Desktop. Linux (.deb): sudo apt remove nexora-ai-desktop. CLI: delete %LOCALAPPDATA%\\NexoraCLI or ~/.local/share/nexora-cli.',
    ],
  },
];

export const FAQ_ITEMS = [
  {
    q: 'Does Nexora ever send messages or spend money automatically?',
    a: 'No. Proposal approval unlocks manual copy and Markdown export only. Workflows run on manual trigger, and there is zero silent paid fallback.',
  },
  {
    q: 'Which AI models work in Community Preview?',
    a: 'Built-in offline templates work immediately, and optional loopback-only Local Ollama is supported (set OLLAMA_NO_CLOUD=1). Windows Preview 10 also supports optional API profiles and Codex. Model access depends on your account.',
  },
  {
    q: 'How does Google Colab integration work?',
    a: 'Data-only JSON job export and validated result import (no .ipynb files). Live colab-mcp subprocess execution stays on HOLD in Community Preview.',
  },
  {
    q: 'Why does Windows SmartScreen warn on the installer?',
    a: 'Preview builds are not yet Authenticode code-signed. Keep Windows security enabled and check the SHA-256 hash against SHA256SUMS.txt before running.',
  },
  {
    q: 'What changed in Windows Preview 10?',
    a: 'Use /model to switch models, /usage to check recorded tokens and /agent new to create an agent. Linux and CLI remain on Preview 9.',
  },
  {
    q: 'Does any workspace data leave my machine?',
    a: 'Offline templates run locally. If you enable and approve an external request on Windows Preview 10, your prompt and selected context can go to that provider and charges may apply. Optional Local Ollama sends prompts only to your configured loopback server (set OLLAMA_NO_CLOUD=1 to block upstream cloud routing), and Colab JSON job files only leave your machine if you upload them manually. Report security issues via GitHub Private Vulnerability Reporting.',
  },
];
