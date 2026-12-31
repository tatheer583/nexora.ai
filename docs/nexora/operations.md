# Nexora AI — Operations, Verification, Recovery & Rollback Runbook

> These instructions cover the [work-order source branch](https://github.com/tatheer583/nexora.ai/tree/nexora/hybrid-20261230-144506). The published Windows Preview.10 and Linux and CLI Preview.9 packages predate these changes.

**Low on disk space?** [Open the Colab CPU check](qa/README.md) to verify the reviewed public snapshot using synthetic data. No project checkout, npm install or application build is needed on your computer.

## 1. Prerequisites

- Use Node.js `24.19.0` for the full source checks, including supervised Node test isolation. Use Git for worktree tests.
- Local Chrome, Edge, or Chromium binary for headless `390×844` mobile QA screenshot verification
- Start each command block at the repository root. Install the locked dependencies with lifecycle scripts disabled.
  ```bash
  npm ci --ignore-scripts --no-audit --no-fund
  npm --prefix Desktop ci --ignore-scripts --no-audit --no-fund
  ```

---

## 2. Starting Nexora locally (Windows & Linux)

### A. Build all local bundles

**Windows (PowerShell):**
```powershell
Set-Location Desktop
npm run typecheck
node scripts/build.mjs
npm run build:web
Set-Location ..\CLI
..\Desktop\node_modules\.bin\tsc.cmd --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --skipLibCheck src/nexora.ts
node scripts/build.mjs
Set-Location ..
npm run typecheck
npm run build
```

**Linux (Bash)**
```bash
(cd Desktop && npm run typecheck && node scripts/build.mjs && npm run build:web)
(cd CLI && ../Desktop/node_modules/.bin/tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --skipLibCheck src/nexora.ts && node scripts/build.mjs)
npm run typecheck && npm run build
```

### B. Launch Desktop app

Only the graphical app needs the Electron binary. The first command after changing directories invokes the locked Electron package's installer and may download a large platform archive. Skip this section for CLI, browser or Colab checks. Keep the OS sandbox enabled.

```bash
cd Desktop
node node_modules/electron/install.js
npm start
cd ..
```
Inside Desktop: open **Work orders** → **Enable work orders** → **Create work order** → **Use bakery example** → **Review plan** → **Run locally**.

### C. Launch CLI & paired local browser (loopback `127.0.0.1` only)

For a source build, use the commands below. For a newly built CLI archive, extract it with its notices, open the extracted folder, and replace `node CLI/dist/nexora.mjs` with `node nexora.mjs`. The JavaScript, CSS and HTML come from the CLI bundle. The separate `Desktop/web-dist` output is for comparison during testing.

Use a new database outside the checkout for your first run. In each terminal, set the database path with the line for your shell.

```powershell
$DB = Join-Path $env:LOCALAPPDATA 'Nexora\work-order-practice.db'
```

```bash
DB="$HOME/.local/share/nexora/work-order-practice.db"
```

Run these commands individually. If `init` says the file exists, select another name for practice before enabling the worker. Keep your terminal private while pairing.

```bash
# 1. Initialize a brand-new local database (refuses to overwrite existing files)
node CLI/dist/nexora.mjs team init --db "$DB" --company "My Company"

# 2. Opt in to independent work orders and loopback browser pairing
node CLI/dist/nexora.mjs team enable --db "$DB"
node CLI/dist/nexora.mjs team web-on --db "$DB"

# 3. Preview the sample quote without enqueuing work or calling a provider
node CLI/dist/nexora.mjs team dry-run --sample --db "$DB"

# 4. Start the paired loopback companion in an interactive terminal
#    Open the printed local address and enter the private code within two minutes.
node CLI/dist/nexora.mjs team serve --db "$DB"
```

Interactive terminal controls during `team serve`:
- `o` + Enter: issue a 2-minute **owner** pairing code
- `v` + Enter: issue a 2-minute **viewer** (read-only) pairing code
- `hook <routine-id>` + Enter: issue a 30-minute signed local webhook ID & session secret
- `x` + Enter: immediately revoke all active invites, browser sessions, and webhook secrets
- `q` + Enter (or `Ctrl+C`): gracefully close HTTP server, pause active leases, and release leader lock

---

### D. Review a sample order in the CLI

Use the practice database from section 2C. Close the paired service with `q` if you want this terminal to process the work. First inspect the proposed staff, costs and digest.

```bash
node CLI/dist/nexora.mjs team plan --sample --db "$DB" --json
```

After review, copy the returned digest into `PLAN_SHA`. Bash examples from this point require the named variables. Reuse the same request ID to check for a duplicate. Use a new ID only when you intend to create new work. The `--wait` flag can process other ready orders on the same database.

```bash
node CLI/dist/nexora.mjs team run --sample --id practice-1 --digest "${PLAN_SHA:?}" --wait --db "${DB:?}" --json
node CLI/dist/nexora.mjs team projects --db "${DB:?}" --json
node CLI/dist/nexora.mjs team approvals --db "${DB:?}" --json
```

Inspect the returned status before assuming delivery. Local screenshot verification requires a supported Chromium browser. A blocked job needs investigation, and a pending approval needs the owner's decision.

## 3. Health checks, job inspection & graceful stop

Choose one command at a time. Set `DB` in each terminal. Set each ID, file path, revision and digest from the relevant reviewed result. The Bash `${NAME:?}` syntax stops the command when a value is missing. Never copy a digest from an unrelated order or approve a change automatically.

```bash
# Check SQLite integrity, schema version (v9), leader status, and local Chromium availability
node CLI/dist/nexora.mjs team doctor --db "$DB" --json

# In another terminal while the service runs, require an active lease and integrity
node CLI/dist/nexora.mjs team doctor --require-service --db "$DB" --json

# Inspect active orders, queue, approvals, runtime catalog, routing benchmark, and morning digest
node CLI/dist/nexora.mjs team status --db "$DB"
node CLI/dist/nexora.mjs team evidence --goal "${GOAL_ID:?}" --db "$DB"
node CLI/dist/nexora.mjs team digest --db "$DB"
node CLI/dist/nexora.mjs team adapters --db "$DB" --json
node CLI/dist/nexora.mjs team benchmark --db "$DB" --json
node CLI/dist/nexora.mjs team bridge --db "$DB" --json

# Emergency pause (persists across restarts and immediately fences active local workers)
node CLI/dist/nexora.mjs team pause --db "$DB"

# Stop a specific work order
node CLI/dist/nexora.mjs team stop --goal "${GOAL_ID:?}" --db "$DB"

# Export verified deliverables to a NEW empty directory (checks SHA-256 hashes before writing)
node CLI/dist/nexora.mjs team export --goal "${GOAL_ID:?}" --out "${NEW_EXPORT_DIR:?}" --db "$DB"

# Export a secret-free company portability bundle and dry-run import it into another DB
node CLI/dist/nexora.mjs team export-company --out "${BUNDLE_FILE:?}" --db "$DB"
node CLI/dist/nexora.mjs team import-company-preview --in "${BUNDLE_FILE:?}" --conflict rename --db "${OTHER_DB:?}"

# Author, preview rights, and approve a versioned skill
node CLI/dist/nexora.mjs team skill-preview --in "${SKILL_FILE:?}" --db "$DB"
node CLI/dist/nexora.mjs team skill-draft --in "${SKILL_FILE:?}" --db "$DB"
node CLI/dist/nexora.mjs team skill-control --id "${SKILL_ID:?}" --action approve --digest "${SKILL_DIGEST:?}" --db "$DB"

# Preview & import exported legacy browser phone notes (zero automatic upload)
node CLI/dist/nexora.mjs team phone-import-preview --in "${NOTES_FILE:?}" --conflict skip --db "$DB"
node CLI/dist/nexora.mjs team phone-import-apply --in "${NOTES_FILE:?}" --conflict skip --digest "${NOTES_DIGEST:?}" --db "$DB"

# Inspect and grant only reviewed project files. Set DECISION to accept or reject after checking the current diff.
node CLI/dist/nexora.mjs team coding-state --db "$DB"
node CLI/dist/nexora.mjs team grant-create --in "${GRANT_FILE:?}" --db "$DB"
node CLI/dist/nexora.mjs team merge-decide --job "${JOB_ID:?}" --gate "${GATE_ID:?}" --version "${REVISION:?}" --digest "${DIFF_DIGEST:?}" --choice "${DECISION:?}" --db "$DB"

```

### Read a Paperclip project

This optional connection starts disabled. Only the local workspace owner can configure it. Use an active, unpaused workspace with independent work enabled. Review a settings file containing only `{"paperclip":true}` before opting in. Use a trusted server you are authorized to contact. The CLI can send anonymous reads to that endpoint. Its credential reference is a label and does not sign you in.

Set the Bash variables below to the existing database path, reviewed settings file, server base URL, company ID and project ID. Use HTTPS for a remote endpoint. Plain HTTP is restricted to loopback.

```bash
node CLI/dist/nexora.mjs team settings --db "${DB:?}" --in "${SETTINGS_FILE:?}"
node CLI/dist/nexora.mjs team bridge-probe --endpoint "${SERVER:?}" --company "${COMPANY_ID:?}" --project "${PROJECT_ID:?}" --db "${DB:?}" --json
node CLI/dist/nexora.mjs team bridge --db "${DB:?}" --json
```

Look for `connected_readonly` and `project-read`. A successful health request alone is insufficient. The adapter checks the server version and matches both the project and company. A 401 or 403 needs appropriate server-side access. Keep authentication in place and keep tokens out of commands, URLs and settings files.

To opt out, review and apply `{"paperclip":false}` with the same settings command. This disables remote checks without making remotely owned jobs eligible for local execution.

---

## 4. Verification commands

Run tests serially (`--test-concurrency=1`) on memory-constrained machines:

```bash
# Desktop unit, migration (v1–v8 → v9), API, ledger, schedule, resilience, adapter, coding-worker & Paperclip mock tests
(cd Desktop && node --test --test-concurrency=1 tests/*.test.mjs)

# Real headless Chromium mobile screenshot verification (390×844)
(cd Desktop && node --test tests/team-browser.integration.mjs)

# CLI end-to-end binary tests
(cd CLI && node --test --test-concurrency=1 tests/*.test.mjs)

# Root GitHub Pages portal tests (verifies /nexora.ai/ paths, release checksums, zero secret leaks)
npm test
```

---

## 5. Optional per-user background worker (opt-in only; NOT installed automatically)

Closing the Desktop UI stops embedded workers unless you explicitly run `nexora team worker`. System sleep, hibernate, and power-off always halt execution; when the worker restarts, missed scheduled occurrences obey each schedule's recovery policy (`skip`, `coalesce`, or `last-three`).

### Windows (per-user Task Scheduler — opt-in manual setup)
- **Install**: Create a per-user Scheduled Task running `node.exe "C:\path\to\CLI\dist\nexora.mjs" team worker --minutes 480 --db "C:\path\to\nexora-team.db"` under your normal user account (no elevation).
- **Status**: `schtasks /Query /TN "NexoraLocalWorker" /V /FO LIST`
- **Stop**: `schtasks /End /TN "NexoraLocalWorker"` (or `nexora team pause --db ...`)
- **Uninstall**: `schtasks /Delete /TN "NexoraLocalWorker" /F`

### Linux (`systemd --user` — opt-in manual setup)
Save `~/.config/systemd/user/nexora-worker.service`:
```ini
[Unit]
Description=Nexora AI Local Work Order Worker (Loopback Only)

[Service]
Type=simple
ExecStart=/usr/bin/node /opt/nexora/CLI/dist/nexora.mjs team worker --minutes 480 --db %h/.local/share/nexora/team.db
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
```
- **Enable & start**: `systemctl --user daemon-reload && systemctl --user enable --now nexora-worker.service`
- **Status**: `systemctl --user status nexora-worker.service`
- **Stop**: `systemctl --user stop nexora-worker.service`
- **Uninstall**: `systemctl --user disable --now nexora-worker.service && rm ~/.config/systemd/user/nexora-worker.service`

---

## 6. Optional offline queue worker

This template runs the CLI worker as an unprivileged user with a read-only root filesystem, a persistent SQLite volume and no network or published port. It cannot serve a browser or contact a provider. Use section 2C on the host for a paired browser. The image needs a built CLI bundle. The Docker engine and the first base image download are separate prerequisites.

Build the CLI as in section 2A. The following Bash commands use Docker Compose v2. Omit the optional environment file to use the default one-hour limit, or copy `docs/nexora/local-service.env.example` to `.env` **only if no such file exists** and set a duration of 1 to 480 minutes.

```bash
compose=(docker compose -f docker-compose.loopback.yml)
"${compose[@]}" build
# Only on a fresh volume. An existing file is refused.
"${compose[@]}" run --rm nexora-local-worker init --db /data/nexora-desktop.db --company "My Studio"
# Enable only after reviewing the workspace.
"${compose[@]}" run --rm nexora-local-worker enable --db /data/nexora-desktop.db
"${compose[@]}" up -d
"${compose[@]}" ps
"${compose[@]}" exec nexora-local-worker node /app/CLI/dist/nexora.mjs team doctor --db /data/nexora-desktop.db --require-service --json
"${compose[@]}" down
```

The health check requires a live lease and SQLite integrity. A paused queue can have a healthy worker. A clean stop or the time limit releases the lease. Use `up -d` to start the next session. Keep the named volume when stopping. This template does not install a recurring service.

---

## 7. WAL-aware backup, recovery & schema rollback

1. **Take a WAL-safe backup** (uses SQLite `VACUUM INTO` via `DesktopDatabase.backupTo`, never raw file copies while a writer is open):
   ```bash
   node CLI/dist/nexora.mjs backup --db "$DB" --out "${NEW_BACKUP_FILE:?}"
   ```
2. **Restore from a verified backup**: Stop Desktop and CLI workers first, move the damaged DB (`team.db`, `team.db-wal`, `team.db-shm`) aside, and copy the verified backup into place via `DesktopDatabase.restoreFromBackup(backupPath, targetPath)`.
3. **Resolve an uncertain Paperclip run.** Leave the job paused. As local owner, check its binding with `node CLI/dist/nexora.mjs team bridge-reconcile --id "${BINDING_ID:?}" --db "${DB:?}" --json`. A timeout, missing record, wrong company or HTTP 404 keeps the outcome unknown. Restore read access and verify the actual result. Transfer authority only after the remote status is confirmed and you have reviewed the owner decision. Disabling the bridge does not clear this guard.
4. **Roll back schema from `v9` to legacy `v4`**:
   - First take a WAL-safe backup.
   - `db.rollbackTo(4)` drops `team_*` tables (`v9` down to `v5`) while keeping all `v1–v4` workspaces, employees, workflows, sales opportunities, proposals, projects, finance entries, and encrypted secret references intact.
   - Tested automatically for every starting version `v1..v8` in `Desktop/tests/team-migration.test.mjs`.
