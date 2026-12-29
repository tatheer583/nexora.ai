# Privacy Policy — Nexora AI Community Preview & Release Portal

**Effective Date:** December 26, 2026  
**Operator:** Muhammad Tatheer (individual operator, Pakistan; operating under the working names *Nexora AI* and *Nexora Digital Labs* — no corporate incorporation is asserted)

---

## 1. Public Website & Release Portal (`tatheer583.github.io/nexora.ai`)

- The static documentation and download website is hosted on GitHub Pages.
- It uses **no third-party analytics trackers, advertising pixels, or tracking cookies**.
- Loading pages, scripts, or GitHub Releases downloads is subject to GitHub's standard hosting and network logs (including IP address and request metadata).
- Interactive browser demos and the optional mobile task view (`?mobile`) run locally in your browser using `localStorage` on your device and send nothing to a Nexora server. Do not place confidential secrets in browser storage on a public static site.

---

## 2. Nexora AI Desktop & Nexora CLI (Local-First Community Preview)

### What Stays on Your Device
- **Local SQLite Database:** Workspaces, conversations, AI employee definitions, workflows, runs, approval audit logs, local knowledge notes, token usage ledgers, and data-only Colab job/result records are stored locally in:
  - **Windows:** `%APPDATA%\Nexora AI Desktop\nexora-desktop.db`
  - **Linux:** `~/.config/Nexora AI Desktop/nexora-desktop.db`
- **No Unsolicited Telemetry:** The Community Preview source contains zero crash-reporting beacons, analytics SDKs, advertising scripts, or license phone-home calls.
- **Renderer Network Isolation:** The Desktop UI enforces a strict Content Security Policy (`connect-src 'none'`), so renderer code cannot make direct network requests.
- **Passive Startup & Discovery:** Starting Desktop or running `nexora doctor` does not contact external services or read saved credentials passively. Live update checks and automatic downloads are disabled (`HOLD`) in the Community Preview source build.

### Credential Storage & Protection
- **Windows:** Desktop encrypts stored secrets using Windows DPAPI (`safeStorage`) before saving ciphertext to SQLite (`protected_secrets`). Plaintext secrets are not written to disk.
- **Linux:** Desktop uses OS Secret Service (`gnome_libsecret` / KWallet) when available. When only insecure `basic_text` or an indeterminate backend is available, Desktop **refuses insecure disk persistence**, holds new secrets strictly in process memory for the current session only, and preserves any previously OS-encrypted database row untouched.
- **CLI Secret Hygiene:** The CLI does not have access to Desktop's OS keychain and rejects `--api-key` flags on the command line to avoid leaking secrets in process lists or shell history.
- **Local Data Control:** You can create verified local SQLite backups (`VACUUM INTO`), remove individual model profiles (clearing their dedicated local secret slot transactionally), or wipe local workspace data (which clears workspace tables, employee version history, and session-memory secrets for that workspace). Note that OS credential encryption protects secrets, not the entire SQLite database; protect your device, backups, and exported Markdown/JSON files accordingly. Deleting a local profile does not sign out an external CLI or revoke a key at an upstream provider.

### External Providers, Local Ollama & Google Colab Boundaries
- **External requests in Desktop Preview.10** are opt-in. Saving a profile does not contact the provider. Selecting Test can send its credential to the configured endpoint to check access without generating text. Check the destination before testing. Never put secrets in labels, model names, URLs or chat.
- **Chat and workflows** can send prompts, company context, agent instructions, scoped memory, recent messages, attachment excerpts and intermediate outputs. Selecting a non-Ollama provider requires the owner to allow requests with unknown costs in Connections and confirm each send, workflow launch or resume. Provider charges, policies and retention may apply even in temporary chats. A workflow may make multiple requests. No automatic provider fallback.
- **Codex** uses the installed CLI for browser sign-in and ephemeral read-only turns. It manages its own credentials. Clearing Nexora data does not sign out of Codex. See [Codex setup](docs/models-codex-cli.md).
- **Optional Local Ollama (`local_ollama`):** Restricted to loopback URLs (`127.0.0.1`, `localhost`, `[::1]`). Nexora inspects `/api/show` metadata before sending prompts and rejects `:cloud` tags and remote-host aliases. Because an Ollama server can still be configured upstream, users who opt in to Local Ollama should set `OLLAMA_NO_CLOUD=1` on their Ollama server and independently verify offline operation before processing sensitive material.
- **Google Colab Data-Only JSON Exchange:** Exporting a Colab job writes a plain, strictly allowlisted JSON file locally (zero `.ipynb` notebooks or executable cells). Exporting or importing JSON does not open a network connection by itself. If you choose to upload that JSON file to Google Colab or another tool, Google's or that tool's terms and privacy policy govern the shared text. Review all fields before sharing.

---

## 3. Privacy & Security Inquiries

For security or privacy reports regarding this repository, use **GitHub Private Vulnerability Reporting** (`Security` → `Advisories` → `Report a vulnerability` on `tatheer583/nexora.ai`) — see [SECURITY.md](./SECURITY.md). Do not post API keys, credentials, or confidential personal/client data in public GitHub issues.
