# Nexora AI — Community Preview Source, Desktop, CLI & Release Portal

> **Local-first AI workforce workbench, multi-step workflow studio, immutable approval queue, and token accounting ledger.**  
> Operated by **Muhammad Tatheer** (individual operator, Pakistan; working brand *Nexora Digital Labs*) — cross-platform for **Windows**, **Linux**, and your **terminal**.

[![Live Website](https://img.shields.io/badge/Website-Live_on_GitHub_Pages-000000?style=flat-square&logo=github)](https://tatheer583.github.io/nexora.ai/)
[![Releases](https://img.shields.io/badge/Releases-Windows_%2B_Linux_%2B_CLI-ffffff?style=flat-square&logo=github)](https://github.com/tatheer583/nexora.ai/releases)
[![Community Source License](https://img.shields.io/badge/Community_Source-Apache--2.0-blue?style=flat-square)](./COMMUNITY_LICENSE_SCOPE.md)
[![Security](https://img.shields.io/badge/Downloads-SHA--256_Verified-4ade80?style=flat-square)](./SECURITY.md)

---

## Repository Scope & Open-Core Boundary

This repository contains two clearly separated scopes (see [COMMUNITY_LICENSE_SCOPE.md](./COMMUNITY_LICENSE_SCOPE.md)):

1. **Community Preview Source Tree (`Desktop/`, `CLI/`, and 11 community docs in `docs/`)** — Licensed under **Apache License 2.0** (`Copyright 2026 Muhammad Tatheer`; see [LICENSE-COMMUNITY-APACHE-2.0](./LICENSE-COMMUNITY-APACHE-2.0), [Desktop/LICENSE](./Desktop/LICENSE), [CLI/LICENSE](./CLI/LICENSE), and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)).
2. **Pre-Existing Release Portal Website (`src/`, `public/`, `index.html`, prior release binaries, and website media)** — Excluded from the Apache-2.0 source grant (all rights reserved by Muhammad Tatheer unless separately noted). Brand names and icons are governed separately by [TRADEMARKS.md](./TRADEMARKS.md).

---

## Community Preview Feature Posture (Honest Scope)

Nexora AI runs as a **local-first, offline-capable Electron 45 desktop app and Node 24 CLI** backed by crash-safe WAL SQLite:

- **Offline Deterministic Engine & Workflow Studio:** Multi-step DAG validation (cycle & duplicate-ID rejection), AI Employee Studio (inactive-by-default templates, role ceilings, version rollback, mid-run revocation), immutable version-bound owner approval gates (**Zero Auto-Send**), scoped company memory with prompt-injection stripping, multi-currency integer-cents finance ledger, and exact token accounting.
- **Optional Local Ollama (Loopback Only):** Restricted to `127.0.0.1` / `localhost` / `[::1]` with `/api/show` local metadata checks rejecting `:cloud` tags and remote-host aliases. *(Optional and user-verified; live local Ollama hardware egress testing has not yet been certified — set `OLLAMA_NO_CLOUD=1` on your Ollama server for strict offline use.)*
- **Google Colab Data-Only JSON Exchange:** Export strictly allowlisted plain `.json` job packages (zero `.ipynb` notebooks) and import validated result JSON with GPU runtime minutes separated from AI tokens and forged approval flags stripped.
- **Desktop Preview.10 source** supports opt-in ChatGPT through Codex, OpenAI, Gemini and Anthropic API keys, and compatible chat endpoints including Groq, OpenRouter and DeepSeek. [Set up a provider](docs/CUSTOM_AI_PROVIDERS.md). Account access and model availability vary. No automatic fallback. Existing Preview.9 downloads do not include these changes.
- **Still on HOLD** — Claude Code subscription automation, Antigravity and T3 host bridges, live Colab MCP, automatic updates and unattended schedules. Use an Anthropic API key for Claude models.

---

## Desktop chat shortcuts (source build)

Use the **/** button or type a command and press Enter. These controls run locally without submitting a prompt. Use `//` to begin a normal message with a slash.

| Command | Action |
| --- | --- |
| `/model add` | Save a named profile with your own model ID and provider. |
| `/model` | Pick a profile for this conversation. You can also enter a unique label or model ID. |
| `/model offline` or `/model default` | Choose templates or follow the workspace default. |
| `/usage` | View recorded workspace usage. Provider subscription balances are separate. |
| `/agent new` | Write a brief or create a named agent with custom instructions. Review permissions and activate it in Employee Studio. |
| `/agent` or `/agent Nova Finch` | Pin an active agent for this chat session. The pin takes priority over mentions. Use `/agent off` to unpin. |

A saved profile does not install a model. Offline mode uses templates. New chats use the workspace default. For [Codex account sign-in](docs/models-codex-cli.md), choose **Connections → OpenAI Codex → Sign in with ChatGPT**. This source change does not update previously published installers.

## Project Hierarchy & Operational Workflow

Every task inside Nexora AI flows from the **Founder / Workspace Owner** through the **Company Manager (Orchestrator)** to scoped **AI Employee roles**, passes code-enforced permission and safety checks, and **pauses at an immutable Owner Approval Gate** before any draft can be copied or exported.

```mermaid
flowchart TD
    Founder["Founder / Workspace Owner
    Sets goals, company facts, budgets & final approvals"]
    Manager["Company Manager & AI Orchestrator
    Loads workspace SQLite context, validates DAG & routes steps"]

    subgraph Workforce["AI Employee Studio (13 Seeded Roles — Inactive Until Reviewed & Activated)"]
        direction LR
        Discovery["Discovery & Analysis
        Opportunity Researcher
        Eligibility Checker
        Business Analyst"]
        Build["Proposal & Delivery
        Proposal Writer
        Technical Architect
        UI/UX, Frontend & Backend"]
        Control["Quality, Security & Finance
        QA Reviewer
        Security & DevOps
        Finance Manager"]
    end

    Guards["Code-Enforced Policy Guards
    Live tool checks per step · Mid-run revocation halt
    Secret redaction · Injection stripping · Atomic budget caps"]

    Gate{"Owner Approval Gate
    waiting_for_owner
    Version-bound (proposalId, version)"}

    Edit["Owner Edits Draft
    Increments version & auto-invalidates prior approval"]
    Export["Manual Copy / Export Only
    Zero auto-send · Zero auto-bidding · Zero auto-payments"]
    Delivery["Founder-Confirmed Win → Delivery Project
    Multi-currency integer-cent ledger & private audit log"]

    Founder -->|"1. Objective or workflow run"| Manager
    Manager -->|"2. Scoped handoff (offline or Local Ollama)"| Discovery
    Discovery -->|"Verified evidence & eligible brief"| Build
    Build -->|"Draft plan, scope & pricing"| Control
    Control -->|"Checked deliverable"| Guards
    Guards -->|"Passed checks"| Gate
    Gate -->|"Request changes / edit"| Edit
    Edit -->|"Re-review required"| Gate
    Gate -->|"Approve exact version"| Export
    Export -->|"Owner confirms win"| Delivery
```

### How Each Role Works

| Layer / Role | Responsibility | Enforced Safety Boundary |
| --- | --- | --- |
| **Founder / Owner (CEO Authority)** | Defines company profile, budgets, and goals; activates/pauses/revokes employees; approves proposals and confirms won projects. | Sole authority for approvals, finance ledger writes, workspace resets, and project wins (`role === 'owner'`). |
| **Company Manager (Orchestrator)** | Breaks objectives into validated DAG steps (`OrchestratorService`), chains upstream outputs, attaches scoped memory citations, and tracks runs in SQLite. | Rejects cyclic graphs, enforces delegation depth/retry limits, blocks silent fallback to unapproved providers, and supports temporary non-persisted chats. |
| **Discovery & Eligibility Roles** | *Opportunity Researcher*, *Eligibility Checker*, *Business Analyst* — evaluate briefs, deduplicate listings, verify remote eligibility, and separate posted projects from speculative prospects. | Cannot send external outreach; untrusted imported sources have prompt-injection directives stripped and never alter tool permissions. |
| **Proposal, Architecture & Build Roles** | *Proposal Writer*, *Technical Architect*, *UI/UX Designer*, *Frontend/Backend Developers* — draft scoped plans, milestones, and private proposal drafts grounded in owner-supplied facts. | Custom display role labels never elevate system privileges; every step checks `assertEmployeeToolAccess()` live before executing. |
| **QA, Security, DevOps & Finance Roles** | *QA Reviewer*, *Security Engineer*, *DevOps Engineer*, *Finance Manager* — check evidence, surface issues, and support budget/cost tracking. | Demo fixtures and unaccepted invoice drafts are strictly excluded from actual collected revenue; token counts and Colab runtime minutes stay separate. |

> **Community Preview Execution Note:** All 13 seeded employee templates start **inactive** until you inspect their tools and activate them. Workflows execute **only on manual launch** (via Desktop or CLI) using deterministic offline templates or an explicit user-configured loopback **Local Ollama** profile (`OLLAMA_NO_CLOUD=1`). Desktop can also use an explicitly selected provider after owner confirmation. Standalone CLI execution remains local.

---

## Building & Testing Community Source Locally

Requires **Node.js >= 24** (`node:sqlite` built-in). Keep `Desktop/` and `CLI/` as sibling directories:

```bash
# 1. Install Desktop toolchain and run offline Desktop tests
cd Desktop
npm ci --ignore-scripts
npm run typecheck
node scripts/build.mjs
node --test tests/*.test.mjs

# 2. Build and run offline CLI tests
cd ../CLI
node scripts/build.mjs
node --test tests/cli.test.mjs
```

See [Desktop/README.md](./Desktop/README.md), [docs/cli-command-reference.md](./docs/cli-command-reference.md), and [CONTRIBUTING.md](./CONTRIBUTING.md) (DCO `Signed-off-by` required for PRs).

### Testing the download site

From the repository root, run `npm ci`, `npm run typecheck`, `npm run build`, then `npm test`. The tests inspect the generated site. On a fresh checkout they create it if `dist/` is missing. Rebuild after editing the site. Use `npm run preview` and open the printed address under `/nexora.ai/` for local review.

---

## Nexora on Your Phone

[Open My tasks](https://tatheer583.github.io/nexora.ai/?mobile) in a phone browser. Create a task or import a Desktop Markdown export (up to 64 KB). Select ChatGPT, Claude or Gemini for that task. **Copy brief** puts the instructions on your clipboard. Open the chosen app, paste the brief yourself, and verify the answer before marking the task done.

Tasks stay in browser storage on this device. Clearing site data removes them. Export important notes first. Keep confidential information out of this public website. Desktop accounts, model credentials and approvals do not sync to the phone.

<img src="public/screenshots/mobile-tasks.png" width="270" alt="Task progress and filters on a phone"> <img src="public/screenshots/mobile-brief.png" width="270" alt="Editing a mobile task and choosing an AI app">

*Screenshots use sample tasks in Chrome at a 390 px phone viewport.*

---

## Preview Releases & Checksum Verification

### Community Preview 1.0.1-preview.9

The Windows x64 installer, Linux x64 Debian package and portable archive, and both CLI archives use the reviewed [community source](https://github.com/tatheer583/nexora.ai/commit/bfc9703bc5c22768e5e30b32ae176d9a6b730120). Check the version on the [release page](https://github.com/tatheer583/nexora.ai/releases) before downloading. Keep a backup of your closed workspace before upgrading. Update manually. The older preview.8 feed stays separate.

Windows builds are unsigned and may trigger SmartScreen. A matching checksum verifies file integrity only. Keep OS protections enabled. Hosted Windows and Ubuntu 22.04 tests covered installation, upgrade, rollback and data preservation. Interactive Windows setup, physical Linux desktops, Wayland and KDE KWallet remain unverified. Local Ollama is optional and uncertified. External providers remain on HOLD and Colab only exchanges JSON files.

Desktop uses replaceable [FFmpeg](https://ffmpeg.org/) libraries under [LGPL-2.1 or later](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). The matching source archive is named `ffmpeg-source-electron-v45.8.2-chromium-9db86ce5.tar.gz` on the same release. See [third-party notices](./THIRD_PARTY_NOTICES.md) for revisions, compatible replacement and build details. The CLI contains no FFmpeg.

For source builds, use the official [Electron 45.8.2 release](https://github.com/electron/electron/releases/tag/v45.8.2). Extract the matching Chromium FFmpeg archive for the target platform. Set `NEXORA_CHROMIUM_FFMPEG_FILE` to the absolute path of `ffmpeg.dll` or `libffmpeg.so` before packaging. The packaging hook checks the pinned size and SHA-256. The community packaging and documentation updates used AI assistance under maintainer direction.

Preview binaries on [GitHub Releases](https://github.com/tatheer583/nexora.ai/releases) are **unsigned preview builds** — always verify SHA-256 checksums against `SHA256SUMS.txt` before installing (see [SECURITY.md](./SECURITY.md) and [docs/CHECKSUM_VERIFICATION.md](./docs/CHECKSUM_VERIFICATION.md)).

### Windows (x64 Desktop Preview)
1. Download `NexoraAIDesktop-Setup-1.0.1-preview.9-x64.exe` from [Preview 9](https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.1-preview.9) or [the download page](https://tatheer583.github.io/nexora.ai/#downloads).
2. Verify the file using `Get-FileHash .\NexoraAIDesktop-Setup-1.0.1-preview.9-x64.exe -Algorithm SHA256`. Read the [SmartScreen guidance](./docs/WINDOWS_SMARTSCREEN.md) before installing.

### Linux (x64 Desktop Preview — `.deb` & Portable `.tar.gz`)
- **Debian / Ubuntu / Mint / Pop!_OS:**
  ```bash
  sudo apt install ./NexoraAIDesktop-1.0.1-preview.9-linux-amd64.deb
  ```
- **Portable Linux x64:**
  ```bash
  tar -xzf NexoraAIDesktop-1.0.1-preview.9-linux-x64.tar.gz
  ./nexora-ai-desktop/NexoraAIDesktop
  ```

### Nexora CLI (Windows, Linux & macOS · Node.js >= 22.14)
- **Windows PowerShell:**
  ```powershell
  irm https://tatheer583.github.io/nexora.ai/install.ps1 | iex
  ```
- **Linux / macOS:**
  ```bash
  curl -fsSL https://tatheer583.github.io/nexora.ai/install.sh | bash
  ```
- **Inspect the local Community Preview manifest from the repository root**
  ```bash
  nexora update --check --manifest ./public/community-manifest.json
  ```

---

## Governance, Security & Documentation

- **License Scope:** [COMMUNITY_LICENSE_SCOPE.md](./COMMUNITY_LICENSE_SCOPE.md) · [LICENSE-COMMUNITY-APACHE-2.0](./LICENSE-COMMUNITY-APACHE-2.0)
- **Third-Party Notices & SBOM:** [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) · [sbom-community.json](./sbom-community.json)
- **Brand Policy:** [TRADEMARKS.md](./TRADEMARKS.md)
- **Contributing (DCO):** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Security Policy:** [SECURITY.md](./SECURITY.md)
- **Privacy Policy:** [PRIVACY.md](./PRIVACY.md)
- **Community Technical Docs:** [CLI Reference](./docs/cli-command-reference.md) · [Security Architecture](./docs/security-architecture.md) · [SQLite Migrations](./docs/sqlite-schema-migrations.md) · [Workflows & Approvals](./docs/workflows-and-approvals.md) · [Local Ollama](./docs/models-local-ollama.md) · [Colab JSON Exchange](./docs/colab-notebook-schema.md) · [Navigation & Shortcuts](./docs/desktop-navigation-shortcuts.md)
- **Release Portal Guides:** [SHA-256 Verification](./docs/CHECKSUM_VERIFICATION.md) · [Linux Install](./docs/LINUX_INSTALL.md) · [Windows SmartScreen](./docs/WINDOWS_SMARTSCREEN.md)
