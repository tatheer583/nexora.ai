# Linux Installation & Data Storage (`.deb` & Portable `.tar.gz`)

Download one x64 package from [Preview 9](https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.1-preview.9), [check its SHA-256](CHECKSUM_VERIFICATION.md), and open a terminal in the download directory. Close Nexora and back up your workspace before upgrading.

## Debian or Ubuntu x64
```bash
sudo apt install ./NexoraAIDesktop-1.0.1-preview.9-linux-amd64.deb
```

## Portable Linux x64
```bash
tar -xzf NexoraAIDesktop-1.0.1-preview.9-linux-x64.tar.gz
cd nexora-ai-desktop
./NexoraAIDesktop
```

Run as your normal desktop user with the sandbox enabled. The optional `./install-desktop-entry.sh` adds a launcher for the extracted copy. Keep that directory in place if you use it. Physical Wayland and KDE KWallet behavior remains unverified.

## Local Data, Keyring & Offline Update Posture
- **SQLite Workspace:** Stored safely outside the install directory at `~/.config/Nexora AI Desktop/nexora-desktop.db` across upgrades and package removals.
- **Credential Protection:** Uses OS Secret Service (`gnome_libsecret` / KWallet) when available. When only insecure `basic_text` is available, Desktop refuses insecure disk persistence and falls back to session-only memory while preserving previously OS-encrypted secrets.
- **Manual updates only.** From the repository root, inspect the local Preview 9 manifest with `nexora update --check --manifest ./public/community-manifest.json`. The older `update-manifest.json` is a separate legacy feed.
