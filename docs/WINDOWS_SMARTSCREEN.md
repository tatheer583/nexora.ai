# Verifying the Windows preview

The [Preview 10 installer](https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.2-preview.10) is unsigned. Microsoft Defender SmartScreen may warn that it does not recognize the app. [Microsoft explains how file and publisher reputation work](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation).

Download `SHA256SUMS.txt` from the same release and open PowerShell in the download directory.

```powershell
Get-FileHash .\NexoraAIDesktop-Setup-1.0.2-preview.10-x64.exe -Algorithm SHA256
```

Compare the entire hash with the entry for that exact filename. A match verifies consistency with the published file. It cannot prove who signed or produced the application.

Keep Defender, SmartScreen and your device policies enabled. Stop if the hash differs, the app is blocked, or you are unsure of the source. If your device requires a verified publisher, wait for a signed release. Updates are manual in this preview.
