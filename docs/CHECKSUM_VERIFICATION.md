# Check a Preview 9 download

Get `SHA256SUMS.txt` and your chosen file from the same GitHub prerelease. Choose [Windows Desktop Preview 10](https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.2-preview.10) or [Linux and CLI Preview 9](https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.1-preview.9). Open a terminal in the folder containing the downloaded files. Run only the command for your file.

## Windows PowerShell

```powershell
Get-FileHash .\NexoraAIDesktop-Setup-1.0.2-preview.10-x64.exe -Algorithm SHA256
Get-FileHash .\nexora-cli-1.0.1-preview.9.zip -Algorithm SHA256
```

## Linux

```sh
sha256sum NexoraAIDesktop-1.0.1-preview.9-linux-amd64.deb
sha256sum NexoraAIDesktop-1.0.1-preview.9-linux-x64.tar.gz
sha256sum nexora-cli-1.0.1-preview.9.tar.gz
```

## macOS CLI

```sh
shasum -a 256 nexora-cli-1.0.1-preview.9.tar.gz
```

Find your exact filename in `SHA256SUMS.txt`. All 64 hexadecimal digits must match, ignoring letter case. Stop if the filename is absent or the hash differs. This check confirms file integrity against the list. It does not authenticate the publisher. Read the [Windows preview warning](WINDOWS_SMARTSCREEN.md) before installing.
