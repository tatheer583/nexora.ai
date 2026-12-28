# Nexora CLI Command Reference

Requires Node.js >= 22.14 (Node 24 recommended, built-in `node:sqlite`). Pass `--db <path>` to target a custom or disposable SQLite database. The CLI cannot persist credentials through Desktop's OS keychain — manage keys in Desktop. Passing `--api-key` in CLI arguments is rejected. Removing a model profile deletes only its dedicated local slot and leaves remote keys and CLI sessions unchanged.

> **Community Preview Provider Policy:** Only deterministic offline mode (`offline_fixture`) and explicit loopback-only Local Ollama (`local_ollama`) are enabled for execution. All external hosted APIs (`gemini_api`, `openai_api`, `anthropic_api`, `openai_compatible`), subscription CLIs (`claude_code`, `codex_cli`, `antigravity`), `t3` MCP, live `colab-mcp`, and live update downloads are on **`HOLD`** and fail closed.

## Core Commands
```bash
nexora --version
nexora init --company "Acme Studio" --timezone "Asia/Karachi"
nexora doctor [--json]
nexora status [--json]
nexora company [--name "Acme"] [--description "..."] [--auto-fill] [--json]
nexora activity [--limit 20] [--json]
```

## AI model profiles
```bash
nexora models list [--json]
nexora models add --connector local_ollama --model qwen2.5:7b --base-url http://127.0.0.1:11434 --label "Local Ollama" --default
nexora models enable <id-or-label>
nexora models disable <id-or-label>
nexora models remove <id-or-label>
```
*(External connectors such as `claude_code`, `codex_cli`, `gemini_api`, `openai_api`, `anthropic_api`, `openai_compatible`, `t3`, and `antigravity` may be stored as local profile entries, but `--default` is restricted to `local_ollama` and external execution remains on **`HOLD`** until cleared.)*

In the repaired source build, `run` and `workflows run` use offline templates unless you explicitly pass `--model-id` with an enabled local Ollama profile ID from `nexora models list --json`. Use the profile ID, not the model tag. For example, replace `PROFILE_ID` in `nexora run "Summarize this task" --model-id PROFILE_ID`. `nexora run` redacts secrets from the full prompt before generating the saved conversation title and cleans up the thread if dispatch fails. Local Ollama requires a running loopback server and an installed model. Live inference remains uncertified. The existing Preview 9 binaries predate this CLI fix.

## Source-Build Business Operations, Unified Inbox & Recovery (`main` / next preview)
*(The commands below are implemented in the `main` community source tree and scheduled for the next preview binary release.)*
```bash
nexora inbox [--json]
nexora sales [list] [--json]
nexora sales add --kind posted --title "Clinic Booking App" --buyer "Al Noor" --country UAE --eligibility confirmed --evidence "Verified RFP"
nexora sales draft <opportunity-id> [--json]
nexora approvals [list] [--json]
nexora approvals show <proposal-id> [--json]
nexora approvals approve <proposal-id> --version 1 --note "Reviewed"
nexora approvals export <proposal-id> --out ./approved-proposal.md
nexora projects [list] [--json]
nexora projects win <opportunity-id> [--json]
nexora projects update <project-id> --status qa_review --add-milestone "QA Sign-Off" --due "Day 12"
nexora projects export <project-id> --out ./project-brief.md
nexora finance [summary] [--json]
nexora finance add --kind invoice_draft --amount 2500.00 --currency USD --ref INV-001
nexora knowledge [list|search "booking"] [--scope owner_fact] [--json]
nexora knowledge add --scope owner_fact --title "Delivery Terms" --content "Milestone sign-off"
nexora knowledge revoke <doc-id>
nexora report [--out ./ceo-report.md] [--json]
nexora backup --out ./nexora-backup.db [--json]
```

## Google Colab (Data-Only JSON), Workflows, Runs, Usage & Offline Manifest Inspection
```bash
nexora agents [list|activate|deactivate|revoke <name>] [--json]
nexora colab status [--json]
nexora colab export --runtime cpu --title "Synthetic job" --out ./job.json
nexora colab import --in ./result.json [--json]
nexora workflows [--json]
nexora workflows run [workflow-id] --input "Review requirements" [--json]
nexora workflows resume <run-id> --note "Owner approved" [--json]
nexora runs [list] [--limit 20] [--json]
nexora runs export <run-id> --out ./run-report.md
nexora runs cancel <run-id>
nexora run --demo [--json]
nexora usage [--fixture] [--json]
nexora license [--json]
nexora update --check --manifest ./public/community-manifest.json [--json]
```
*(Live update checks without `--manifest` and `--apply` are disabled in Community Preview. `nexora colab export --out` writes with exclusive create (`wx`) so existing JSON files are never overwritten.)*

The manifest example assumes you are in the repository root. Square brackets in the reference indicate optional arguments. Omit the brackets when typing a command. The shipped Preview 9 CLI can write sample readings to your selected database. Run `nexora usage --fixture --db ./disposable-example.db` only with a fresh disposable path. The repaired source build keeps these readings in memory.
