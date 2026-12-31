# Nexora AI — Hybrid Feature Parity & Verification Matrix

- The [public development branch](https://github.com/tatheer583/nexora.ai/tree/nexora/hybrid-20261230-144506) contains source changes that have not been released as installers.
- **Base source commit**: `a14d08c0aa4a00cfc9acf5387f51aa37d80f62bf`
- **Published community baselines (unchanged)**: Windows `v1.0.2-preview.10`, Linux & CLI `v1.0.1-preview.9`
- **Paperclip functional baseline**: `v2026.1221.0` (`feature-catalog.json` SHA-256 `3383799d5da0bc45a6af0ebd01d70f6d86e662c7e1a5e3973b2f29aad07cd962`)
- **Honesty boundary**: Release packages, local source builds, local loopback mocks, simulated soak tests, and live external provider runs are reported in distinct columns and never conflated.

## What was verified

The [Colab CPU checks](qa/README.md) passed **18 of 18 stages** for [`b27bf82`](https://github.com/tatheer583/nexora.ai/commit/b27bf82d7fad41d5724003a7e53d4d305a7fd0f1) on Linux x64 with Node.js 24.19.0. All 191 tests passed, with no skips, cancellations or pending tests. Earlier revisions have separate results below.

| Revision | Evidence | Limit |
| --- | --- | --- |
| `de60b0a` | Earlier run with 150 Desktop tests, 17 CLI tests, 10 website tests and one headless browser check | Predates the packaging and access changes below |
| `a6f4a74` | Phone imports and duplicate handling with disposable records | Browser-sized viewport, no physical phone |
| `8cf0b4b` | Seven supervised Git fixture cases | Does not grant access to users’ repositories |
| `4833676` | Twenty bridge, local API and queue checks | Test transports and a loopback fixture server |
| `b27bf82` | 10 website, 159 Desktop core, 4 Desktop stress at 10× scale and 18 CLI tests. Both CLI archive formats passed inspection. | Synthetic data. Native installs, graphical browser interaction, Docker and live providers were outside this run. |

## Status legend

| Verdict | Meaning |
|---|---|
| `VERIFIED IN COLAB` | The pinned source passed the specified checks in a temporary Linux x64 CPU environment. This result applies to the source build only. |
| `VERIFIED LOCAL` | Implemented in this source branch and verified by passing automated and/or local interactive tests with synthetic/disposable data (`$0.00` extra spend). Not yet packaged as a public release installer. |
| `MOCK` | Verified against a real local loopback HTTP mock server or injected adapter transport; no live third-party server or paid API was contacted. |
| `SIMULATED` | Verified with deterministic fake clocks or accelerated fault injection (e.g., accelerated 8-hour outage/idle tests). |
| `BLOCKED` | Ready in contract/UI or held by safety policy pending owner authorization (e.g., billing mode, live credentials, or separate OS host). |
| `UNTESTED` | Documented or planned; not executed on this machine (e.g., Linux packaging on Windows host, Docker runtime). |

---

## 1. Core capabilities matrix

| Area | Capability | Preview.10 / `a14d08c` | Target (`v2026.1221.0` + Hybrid) | Ownership | Implementation | Verification & Tests | State | Limitations & Backlog |
|---|---|---|---|---|---|---|---|---|
| **Organization** | Multi-company workspaces & tenant isolation | Legacy workspaces (`v1–v4`) | Scoped companies, composite keys, zero cross-tenant bleed | Native | `Desktop/src/main/team/schema.ts`, `store.ts` | `team.test.mjs`, `team-api.test.mjs`, `stress.test.mjs` | `VERIFIED LOCAL` | Role invites & remote multi-user SSO remain backlog for remote mode |
| **Organization** | Role-based access (`owner/admin/manager/member/reviewer/viewer`) | Owner + basic roles | Service & API-level enforcement; viewer cannot approve | Native | `engine.ts`, `local-api.ts`, `business.ts` | `team-api.test.mjs`, `team.test.mjs` | `VERIFIED LOCAL` | Remote multi-user identity provider deferred to self-host remote backlog |
| **Organization** | 13 legacy employee templates & immutable IDs | Native | Fully preserved alongside opt-in independent team roster | Native | `services/business.ts`, `team/roster.ts` | `business.test.mjs`, `team-migration.test.mjs` | `VERIFIED LOCAL` | Legacy workflows remain default unless independent mode is enabled |
| **Organization** | Versioned staff configs, reporting tree, cycle guard, rollback, revoke | Legacy v1–v4 employee versions | Versioned team staff, cycle check, pin separation, conservative rollback | Native | `team/roster.ts`, `team-ui/People.tsx` | `team-resilience.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | — |
| **Organization** | Hiring requests (inactive by default, expiring owner approval) | None | Propose hire -> owner digest approval -> created inactive | Native | `team/roster.ts`, `team-ui/People.tsx` | `team-resilience.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | — |
| **Organization** | Portable teams & secret-free company export/import | None | Export preview, dry-run import wizard, ID remap, conflict choice, zero secrets | Native | `team/portability.ts`, `GovernancePanel.tsx`, `CLI/src/commands/team.ts` | `team-evidence-portability.test.mjs`, `team-wave8-interactive.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | Imported staff start inactive; imported skills start draft |
| **Work** | Structured planning (`Ask` read-only / `Plan` preview / `Execute`) | Sequential workflows only | DAG validation (cycles, depth, fan-out), plan digest, `Ask/Plan/Execute` | Native | `team/plan.ts`, `team/engine.ts`, `Compose.tsx` | `team.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | LLM-generated free-form DAG decomposition held until live model billing opt-in |
| **Work** | Parallel independent workers & gated join | Sequential only | Concurrent fenced claims, isolated sessions, QA join waits for verified files | Native | `team/queue.ts`, `team/deliverables.ts` | `team.test.mjs`, `journey-report.json` (93 ms overlap) | `VERIFIED LOCAL` | Local deterministic templates verified; live LLM workers held (`BLOCKED`) |
| **Work** | Versioned owner approvals & invalidation on edit | Proposal approvals in legacy | Digest/revision-bound review; editing quote invalidates prior approval | Native | `team/review.ts`, `RunView.tsx` | `team.test.mjs`, `team-browser.integration.mjs`, Electron + Browser QA | `VERIFIED LOCAL` | — |
| **Work** | Searchable task list, Kanban board, notes/comments, timeline | Basic lists | List & Board views, pagination, searchable order notes, ordered event timeline | Native | `team-ui/Board.tsx`, `RunView.tsx`, `Routines.tsx` | Browser responsive QA (320–1280 px), `team-schedules.test.mjs` | `VERIFIED LOCAL` | Multi-reviewer voting / anchored inline doc comments remain P2 backlog |
| **Work** | Audited human handoffs / mid-task reassignment | None | Fences running writer, preserves verified sibling files, logs handoff record | Native | `team/engine.ts`, `team-ui/People.tsx` | `team-resilience.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | — |
| **Work** | Goal-to-delivery evidence trace, dry-run quote, safe replay, morning digest | None | Links goal -> staff -> files/SHA-256 -> QA -> approvals -> usage -> cash boundary | Native | `team/evidence.ts`, `GovernancePanel.tsx`, `RunView.tsx` | `team-evidence-portability.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | — |
| **Execution** | Single-leader SQLite WAL queue, leases, heartbeats, fencing | None | `team_leader` lease + monotonic fencing tokens + CAS version checks | Native | `team/queue.ts`, `team/store.ts` | `team.test.mjs`, `team-resilience.test.mjs` | `VERIFIED LOCAL` | — |
| **Execution** | Opt-in wall-clock & event schedules (IANA TZ, DST folds/gaps, quiet hours) | Legacy basic schedules | `once/daily/weekdays/weekly/assignment/completion/comment/manual/api/webhook` | Native | `team/calendar.ts`, `team/routines.ts`, `Routines.tsx` | `team-schedules.test.mjs`, `team-api.test.mjs` | `VERIFIED LOCAL` | Requires Desktop or `nexora team worker` running; sleep/shutdown pauses execution |
| **Execution** | Signed loopback local webhook intake | None | Raw-byte HMAC-SHA256, 30-min expiry, denies browsers/cookies, dedupes 100 events | Native | `team/local-api.ts`, `team/routines.ts` | `team-api.test.mjs`, `team-schedules.test.mjs` | `VERIFIED LOCAL` | Loopback `127.0.0.1` only |
| **Execution** | Typed error classification, jittered backoff, emergency pause, 8h outage recovery | Basic errors | `WorkerFault` categories, no raw error retry, persistent pause, busy DB recovery | Native | `team/failure.ts`, `team/queue.ts` | `team-resilience.test.mjs` | `SIMULATED` + `VERIFIED LOCAL` | 8-hour outage & idle checks used fake clocks (not real 8h wall soak) |
| **Execution** | Supervised workspace-write coding worker (isolated git worktrees) | None | Per-project owner grant UI/CLI, canonical path/symlink/self-constraint guards, allowlisted `node` checks, QA fix loop, versioned merge gate UI/CLI | Native | `team/coding-worker.ts`, `CodingPanel.tsx`, `CLI/src/commands/team.ts` | `team-coding-worker.test.mjs`, `team-wave8-interactive.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | Disabled by default; requires explicit per-project owner grant; no autonomous push/merge |
| **Costs & Governance** | Atomic pre-dispatch budget reservations & 7-dimension caps | Legacy token budgets | Daily/monthly/company/project/run/employee/model + headroom, 80% alerts, CSV/JSON exports | Native | `team/ledger.ts`, `team/accounting.ts`, `Costs.tsx` | `team-ledger.test.mjs`, `accounting.test.mjs` | `VERIFIED LOCAL` | Strict cost mode blocks unpriced paid work; estimates never enforce provider billing |
| **Costs & Governance** | Unknown cost distinct from `$0.00`, canonical usage reconciliation | Legacy meter readings | Retains unpriced reservations; refunds/aggregates never corrupt canonical charge | Native | `team/ledger.ts`, `team/paperclip-bridge.ts` | `team-ledger.test.mjs`, `team-paperclip-bridge.test.mjs` | `VERIFIED LOCAL` | — |
| **Web, Desktop & CLI** | Shared React UI across Electron Desktop & paired local browser | Desktop only | Sandboxed Electron IPC and a paired HTTP/SSE browser served from the bundled CLI | Native | `team-ui/*`, `team/local-api.ts`, `CLI/src/commands/team.ts` | `team-api.test.mjs`, `CLI/tests/team-web.test.mjs` and [extracted CLI check](qa/standalone.py) | `VERIFIED LOCAL` for the earlier paired UI, `VERIFIED IN COLAB` for the extracted Linux CLI | The loopback service returned matching HTML, JavaScript and CSS, accepted one owner pairing, rejected reuse and shut down cleanly. |
| **Web, Desktop & CLI** | Public GitHub Pages portal & legacy phone-notes import | `v1.0.2-preview.10` site | Portal preserved untouched (`/nexora.ai/`, frozen feed `21d263ee...`) + explicit opt-in phone-notes preview/import wizard with duplicate handling | Native | `src/*`, `team/phone-import.ts`, `GovernancePanel.tsx`, `CLI/src/commands/team.ts` | `npm test` (10/10), `team-wave8-interactive.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | Zero automatic upload of old browser storage; public installer binaries untouched |
| **Skills** | Versioned skills with rights preview, injection guard, rollback & revoke | None | Draft -> rights preview -> owner digest approval -> task retrieval -> rollback/revoke (Desktop/Web UI + CLI) | Native | `team/portability.ts`, `SkillsPanel.tsx`, `CLI/src/commands/team.ts` | `team-evidence-portability.test.mjs`, `team-wave8-interactive.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | — |
| **Bridge** | Optional read-only Paperclip bridge (`v2026.1221.0`) | None | Opt-in probe UI/CLI, resource bindings, single-dispatcher invariant, dedupe, `unknown_remote` reconcile, safe authority transfer | Bridge | `team/paperclip-bridge.ts`, `GovernancePanel.tsx`, `CLI/src/commands/team.ts` | `team-paperclip-bridge.test.mjs`, `team-wave8-interactive.test.mjs` (real loopback HTTP mock) | `MOCK` | No live Paperclip instance contacted. Outbound event delivery is tested only with an injected transport |
| **Intelligence** | Dynamic routing policies (`quality/balanced/economy/private_local/pinned`) + fixture benchmark | Single static route | Filter-first hard invariants + opt-in verified history (`minSamples=5`) + 20-case 4-domain fixture benchmark | Native | `team/routing.ts`, `RuntimePanel.tsx` | `team-adapters-routing.test.mjs`, `CLI/tests/team.test.mjs` | `VERIFIED LOCAL` | Local deterministic fixture measurements only (`simulatedLive: false`) |
| **Nexora Advantages** | Freelancer sales/proposals/projects/finance/Pakistan eligibility | Native (`v1–v4`) | Preserved intact; manual export only; zero auto-outreach/bids/payments; draft quotes never count as receipts | Native | `services/business.ts`, `team/evidence.ts` | `business.test.mjs`, `team-evidence-portability.test.mjs`, `CLI/tests/cli.test.mjs` | `VERIFIED LOCAL` | — |
| **Self-Host** | Isolated Docker Compose queue worker, no published port, no network and a configurable time limit | None | `docker-compose.loopback.yml`, `Dockerfile.local-service`, `docs/nexora/local-service.env.example` | Native | Repo root + `docs/nexora/` | Static inspection; container execution not run on host | `UNTESTED` | Run `docker compose -f docker-compose.loopback.yml config` on a Docker-enabled host |

---

## 2. Runtime adapters & connector catalog

Verification strictly enforces the lattice: `unavailable` < `installed` < `signed_in` < `listed_model` < `inference_verified` < `tooling_verified` < `write_verified`. Listing a model never proves inference or file-edit access.

| Runtime / Connector | Ownership | Support Tier | File Edits (`canEditFiles`) | Verification State | Evidence / Notes | Remaining Ticket |
|---|---|---|---|---|---|---|
| Nexora Local Templates & Chromium QA | Native | `native` | No | `tooling_verified` (`VERIFIED LOCAL`) | `team-browser.integration.mjs` + real Chromium `390×844` capture | — |
| Supervised Local Coding Worker | Native | `native` | Yes (explicit project grant) | `write_verified` (`VERIFIED LOCAL`) | `team-coding-worker.test.mjs`, `team-wave8-interactive.test.mjs` (UI + CLI grant & merge gate verified) | — |
| T3 Code (Outside-Agent MCP: `antigravity`, `codex`, `codex_2`, `codex_3`) | Native | `native` | Yes (grant + T3 host) | `listed_model` (`MOCK` / `BLOCKED`) | Injected MCP tests pass (`adapters.test.mjs`); live billing/per-instance capacity unverified; CLI 0.1.17 vs host 0.1.18 schema gap | Live owner billing opt-in + compatible T3 CLI |
| Codex CLI (Restricted Read-Only Chat) | Native | `native` | No (`--disable shell_tool`) | `installed` (`MOCK` / `VERIFIED LOCAL`) | Legacy chat adapter preserved (`codex-exec.ts`, `adapters.test.mjs`) | — |
| Codex CLI / App Server (Supervised Coding) | Native | `experimental` | Yes (grant required) | `unavailable` (`BLOCKED`) | Kept strictly separate from read-only Codex chat; not live-dispatched | Separate opt-in App Server harness + billing confirmation |
| Google Antigravity CLI (`agy acp` / `agy usage`) | Native | `native` | Yes (grant required) | `unavailable` (`MOCK` / `BLOCKED`) | Quota parser & ACP tests pass (`adapters.test.mjs`); standalone binary held | Live `agy` verification under explicit owner consent |
| Local Ollama (`127.0.0.1` loopback only) | Native | `native` | No (inference only) | `unavailable` (`MOCK`) | Loopback validation & metadata tests pass (`ollama.test.mjs`) | Optional live test when local Ollama daemon runs |
| Direct APIs (OpenAI, Gemini, Anthropic, OpenRouter, Groq, DeepSeek) | Native | `missing_credentials` | No (inference only) | `unavailable` (`MOCK` / `BLOCKED`) | Synthetic provider tests pass (`providers.test.mjs`); zero paid calls in this run | Owner keychain key + explicit cost cap approval |
| Google Colab Exchange (Data-only JSON) | Native | `native` | No | `VERIFIED LOCAL` | Scoped JSON export/import + separate GPU minutes (`adapters.test.mjs`) | Live authenticated Colab compute API deferred pending authorization |
| Paperclip Runtimes: Claude Code, Cursor, OpenCode, Pi, Hermes, OpenClaw, Copilot | Bridge | `bridged` | Yes (via Paperclip) | `unavailable` (`BLOCKED`) | Inventoried honestly in `buildRuntimeCatalog()`; no fake local shim | Live Paperclip instance + per-runtime credentials |
| Paperclip Runtimes: Grok, Kimi | Bridge | `experimental` | No | `unavailable` (`BLOCKED`) | Inventoried honestly in `buildRuntimeCatalog()` | Paperclip bridge + provider credentials |
| Scoped Process / Scoped HTTP Adapters | Bridge / Native | `experimental` | No | `unavailable` (`BLOCKED`) | Generic arbitrary shell & arbitrary remote command endpoints permanently forbidden | Allowlisted manifest runner backlog |
| External Productivity Connectors (GitHub PRs, Google Drive/Gmail/Calendar/Docs/Sheets, CRM, Team Chat) | Backlog | `unsupported` | No | `UNTESTED` | Explicitly kept out of automated tests (zero live external writes) | Per-account OAuth consent + read-only connector wave |

---

## 3. Paperclip `v2026.1221.0` optional / managed / experimental feature-catalog inventory

Verified from the official `v2026.1221.0` `feature-catalog.json` asset (51 flags). Listed separately so experimental, managed, or cloud-only Paperclip flags are never conflated with standalone Nexora guarantees.

| Category | Paperclip `v2026.1221.0` Flags | Nexora Standalone Posture |
|---|---|---|
| **Workspaces & Worktrees (Managed)** | `enableIsolatedWorkspaces`, `enableIsolatedWorkspacesByDefault`, `enableWorktreeRunExecution`, `enableWorkspaceBranchReconcileForward`, `enableWorkspaceDirtyQuarantineRepair`, `remoteWorkspaceStorageEnabled` | Local isolated git worktree worker + dirty-original preservation implemented natively (`coding-worker.ts`); remote workspace storage is `UNTESTED` / backlog. |
| **Planning, Decisions & Artifacts (Managed / Preference)** | `enableArtifactsV1`, `enableDecisions`, `enableFirstTaskPlanProposal`, `enableIssuePlanDecompositions`, `enableCombinedInboxTasks`, `enableResponsibilities`, `enableStatusCards`, `enableSummaries` | Core equivalents implemented natively (`plan.ts`, `review.ts`, `evidence.ts`, `RunView.tsx`, `GovernancePanel.tsx`). |
| **Chat, Spaces & UI Preferences** | `enableAgentChat`, `enableConferenceRoomChat`, `enableClassicTaskInterface`, `enableExperimentalFileViewer`, `enableGoalsSidebarLink`, `enableLegacyComposerSubmit`, `enablePaperclipDeveloperMode`, `enableServerInfoDebugView`, `enableSimplifiedEnglishInteractions`, `enableStreamlinedLeftNavigation`, `enableStreamlinedUi`, `autoRestartDevServerWhenIdle` | Nexora preserves its own Desktop chat & shared Work Orders UI (`Board.tsx`); multi-agent conference rooms are `UNTESTED` / backlog. |
| **Connectors, MCP & External Systems (Managed)** | `enableAiConnectionRouters`, `enableApps`, `enableAwsConnector`, `enableChatConnectors`, `enableEnvironments`, `enableExternalObjects`, `enableGitHubReviewBots`, `enableGoogleWorkspaceConnector`, `enableGoogleWorkspaceSelfManagedConnector`, `enableGrokBot`, `enableMcpAggregators`, `enableMcpTasks`, `enableMemoryConnectors`, `enablePublicMcp`, `enableRecords` | Optional Paperclip bridge (`paperclip-bridge.ts`, `MOCK` verified) maps external objects; direct AWS/Google Workspace/GitHub Review Bot/Records connectors are explicit `UNTESTED` backlog items. |
| **Managed Cloud, Sandboxes & Experimental Runtimes** | `enableAntigravitySwarm`, `enableBetaSkills`, `enableBuiltInAgents`, `enableCloudTrialInference`, `enableFastResponses`, `enableManagedSandboxOnly`, `enableMuse`, `enableNativeRunner`, `enableOpenAiDot`, `enableOwnerInstanceAdmin`, `enablePaperclipNotebook`, `enableRunnerPreviewIngress`, `enableSandboxDuplexBridge`, `enableSmokeLab` | Local versioned skills (`portability.ts`) cover core skill safety; cloud-only Paperclip sandbox/trial/ingress flags are explicitly `unsupported` in standalone local-first Nexora. |
