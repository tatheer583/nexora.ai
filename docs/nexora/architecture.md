# Nexora AI — Hybrid Local-First Architecture

## 1. Design goals & ownership split

The work-order queue runs locally. The verified example uses deterministic templates. Listing a model or estimating its cost does not establish that it signed in, ran a job or received permission to edit code. The TypeScript service records ownership, task leases, reservations and approvals in SQLite. A model cannot grant itself owner privileges.

```mermaid
flowchart TD
    Owner["Workspace Owner"]
    Desktop["Electron Desktop App (Sandboxed Renderer + Preload IPC)"]
    Browser["Paired Local Browser (127.0.0.1 HTTP + SSE)"]
    CLI["Nexora CLI (nexora team ...)"]
    Core["Deterministic TeamEngine & TeamQueue (Single Leader per DB)"]
    SQLite[("SQLite WAL Database (Schema v1–v9)")]
    LocalWorkers["Local Workers (Templates, Chromium QA, Supervised Git Worktree Coder)"]
    Adapters["Worker Adapter Registry & Intelligent Router"]
    Bridge["Optional Paperclip project and status reads"]

    Owner --> Desktop
    Owner --> Browser
    Owner --> CLI
    Desktop -->|Narrow IPC| Core
    Browser -->|Loopback Auth + CSRF + SSE| Core
    CLI -->|Direct SQLite Leader/Client| Core
    Core <-->|BEGIN IMMEDIATE + WAL| SQLite
    Core --> LocalWorkers
    Core --> Adapters
    Core -.->|Owner enables read access| Bridge
```

### Resource authority table (Standalone & Connected modes)

| Resource | Authoritative Owner | Consistency & Safety Rule |
|---|---|---|
| Business facts, leads, proposals, cash receipts, owner policy | **Nexora** | The Paperclip connection does not publish these records. |
| Local work orders, schedules, and supervised coding grants | **Nexora** | Nexora claims, fences, executes, and accounts locally. Paperclip may store a reference only. |
| Paperclip-owned issues and runs | **Paperclip** | The local queue checks existing bindings at claim time. Turning off the connection does not transfer ownership or authorize a second execution. |
| Owner approvals & outbound writes | **Most restrictive policy (Nexora owner gate)** | External `approval_observed` events never flip `localOwnerApproved = true`. Editing a draft or code diff invalidates prior approvals. |
| Usage & cost accounting | **Canonical execution charge** | One canonical charge per attempt; secondary provider or Paperclip readings link as `observations[]` and are never summed twice. Unknown cost stays distinct from `$0.00`. |

### What crosses the connection

The local owner can opt in to Paperclip project reads. A probe requests `/api/health`, `/api/projects/{id}` and the API description at `/api/openapi.json`. The adapter checks the reviewed version, company and project. An explicit reconciliation reads a project, an issue or a heartbeat run. Stale replies cannot replace a newer binding. Failed or inconclusive reads keep local execution blocked for the affected remote work.

The browser sees connection counts. The endpoint, credential label and individual remote bindings stay with the local owner. The product does not send a stored bearer token from a label. Inbox and outbox records exist for local accounting and adapter contract tests. Remote event publishing requires a test transport and is unavailable from the app.

See the [owner setup and recovery guide](operations.md) and the [verification matrix](feature-parity.md).

---

## 2. Durable task state machine & fencing

Every work order (`team_goals`) and task (`team_tasks`) enforces deterministic transitions inside SQLite transactions (`BEGIN IMMEDIATE`), protected by a single-leader lease (`team_leader`), per-task monotonic fencing tokens (`fence`), and compare-and-swap revisions (`revision`).

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> queued: Owner approves plan digest
    queued --> leased: Leader claims under concurrency & budget caps
    leased --> running: Worker begins in isolated session
    running --> succeeded: Verified artifacts saved atomically
    running --> retry_wait: Transient/quota fault or lost leader lease
    running --> blocked: Auth/permission/budget/max-attempts fault
    running --> unknown_remote: Dropped external callback
    retry_wait --> leased: Backoff elapsed & re-authorized
    unknown_remote --> synced: Explicit remote status reconciliation
    blocked --> queued: Owner retry or audited handoff
    queued --> cancelled: Owner stop
    running --> cancelled: Owner stop or revocation
    queued --> expired: Goal deadline reached
    succeeded --> awaiting_approval: QA join verified all deliverables
    awaiting_approval --> succeeded: Owner accepts current digest
    awaiting_approval --> invalidated: Proposal or diff edited
```

### Key reliability guarantees

1. **Duplicate dispatch immunity**: `team_goals` enforces `UNIQUE(workspace, trigger_id)` with request-hash verification; 100 concurrent replays across separate handles create exactly one job and zero duplicate charges.
2. **Zombie lock & late-write fencing**: Every claim increments `fence` and binds `team_attempts` to `(workspace, task, fence)` plus partial unique indexes `team_active` and `team_accepted`. A crashed or reassigned worker's late result or late error fails compare-and-swap and cannot mutate files, charges, or approvals.
3. **Sleep vs timeout distinction**: `TeamQueue.recover()` checks whether a lost worker's lease expired before its execution timeout so host sleep recovers local work cleanly without misclassifying sleep as runaway execution.
4. **Wall-clock scheduling without wake loops**: `calendar.ts` resolves IANA time zones directly (handling DST folds, skipped minutes, and midnight-crossing quiet hours); `routines.ts` only triggers event routines from explicit owner actions on the original bound goal (never worker status events or child comments).
5. **Budget reservation & strict cost**: `ledger.ts` and `accounting.ts` reserve exposure atomically before dispatch across 7 caps (daily, monthly, company, project, run, employee, model) plus completion headroom. Unpriced settled attempts retain their reservation until reconciled.

---

## 3. Security boundaries

- **Electron Desktop**: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, narrow preload bridge, IPC origin validation, OS keychain secrets, exact 9-file `app.asar` packaging allowlist (`verify-package.mjs`), and official non-proprietary Chromium FFmpeg enforcement.
- **Paired Local Browser (`local-api.ts`)**:
  - Disabled by default (`policy.web === false`). The service binds only to `127.0.0.1`. The standalone CLI serves exactly the bundled index, JavaScript and CSS. No application directory is exposed.
  - Rejects foreign `Host`, `Origin`, `Forwarded`/`X-Forwarded-*`, and `Sec-Fetch-Site !== 'same-origin'`.
  - One-time 2-minute pairing codes issued only on interactive local TTY; sets `__Host-Nexora<port>` cookie (`HttpOnly; SameSite=Strict; Secure; Path=/`), session-bound CSRF header (`X-Nexora-CSRF`), CSP `default-src 'none'; frame-ancestors 'none'`, and 30-minute session TTL.
  - Signed local webhooks (`/api/v1/hook`) verify raw-byte HMAC-SHA256, reject ambient browser cookies/`Origin`, enforce 60-second replay window, and expire after 30 minutes or service exit.
- **Supervised Coding Worker (`coding-worker.ts`)**:
  - Requires an explicit owner-approved `ProjectGrant` (disabled by default).
  - Pre-flight blocks missing, empty, non-git, or home-directory paths before execution.
  - Runs in a dedicated `git worktree` and branch; canonicalizes every target path via `fs.realpathSync`; rejects symlinks, `..` traversal, `.git/`, `.env*`, `.nexora-night/`, private keys, and self-constraint files.
  - The standalone Node worker runs reviewed test files with restricted filesystem reads, a minimal environment, no shell, timeouts and output limits. Use trusted projects only. Node permissions do not provide an OS sandbox or prevent network access.
  - Independent QA verifies the diff and re-runs checks; any edit invalidates prior human merge approvals.
- **Skills & Portability (`portability.ts`)**:
  - Skills preview requested rights before draft/approval, reject forbidden rights (`shell.arbitrary`, `secrets.read`, `external.send_auto`) and prompt-injection patterns, and only approved skills enter task retrieval.
  - Company bundles enforce `secretsIncluded: false`, verify SHA-256 checksums, reject any secret-like fields, remap IDs deterministically on dry-run import, and create imported staff as inactive (`active: false`).

---

## 4. Additive SQLite schema map (`v1` → `v9`)

All migrations in `Desktop/src/main/db.ts` and `Desktop/src/main/team/schema.ts` are additive, transactional, WAL-safe, and reversible down to `v4` without mutating legacy rows.

| Schema Version | Migration Name | Tables Added | Legacy Compatibility |
|---|---|---|---|
| `v1–v4` | Legacy Nexora Desktop | `workspaces`, `employees`, `employee_versions`, `connections`, `workflows`, `runs`, `conversations`, `opportunities`, `proposals`, `projects`, `finance_entries`, `knowledge_docs`, `meter_readings`, `budget_reservations`, `protected_secrets`, `user_ai_models`, `colab_jobs` | Unchanged; all existing rows preserved verbatim. |
| `v5` | `local_work_orders_v1` | `team_config`, `team_leader`, `team_goals`, `team_tasks`, `team_attempts`, `team_files`, `team_reviews`, `team_events` | Independent mode defaults to `enabled: false`. |
| `v6` | `work_order_roster_and_handoffs` | `team_staff_versions`, `team_hires`, `team_handoffs` | Additive. |
| `v7` | `work_order_local_routines` | `team_budget_changes`, `team_routines`, `team_occurrences`, `team_comments` | Schedules default to `false`. |
| `v8` | `work_order_runtime_routing_and_coding_grants` | `team_routing_history`, `team_project_grants`, `team_coding_jobs` | `providerWrites: false`, `routingLearning: false`. |
| `v9` | `work_order_paperclip_bridge_and_skills` | `team_bridge_config`, `team_bridge_bindings`, `team_bridge_inbox`, `team_bridge_outbox`, `team_skills` | `paperclip: false` (standalone mode). |
