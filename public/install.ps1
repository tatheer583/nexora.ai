# Nexora AI CLI Installer for Windows PowerShell
# Verifies SHA-256 before extracting. Requires Node.js >= 22.14 (built-in node:sqlite).
$ErrorActionPreference = 'Stop'

$Version = '1.0.1-preview.9'
$ZipUrl = "https://github.com/tatheer583/nexora.ai/releases/download/v1.0.1-preview.9/nexora-cli-1.0.1-preview.9.zip"
$ExpectedSha256 = '1BE439D5CF5F97987E4E051652A520156428A09C5D068368990C22ADC0E223ED'
$InstallDir = if ($env:NEXORA_INSTALL_DIR) { $env:NEXORA_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'NexoraCLI' }

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    throw 'Node.js >= 22.14 is required to run Nexora CLI. Install Node.js LTS from https://nodejs.org/ and retry.'
}

$nodeVersion = & node -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or [version]$nodeVersion -lt [version]'22.14.0') {
    throw 'Nexora CLI requires Node.js 22.14 or later.'
}

$tmpZip = Join-Path $env:TEMP ("nexora-cli-" + [guid]::NewGuid().ToString('N') + ".zip")
try {
    Write-Host "Downloading Nexora CLI v$Version..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $ZipUrl -OutFile $tmpZip -UseBasicParsing
    $actualHash = (Get-FileHash -LiteralPath $tmpZip -Algorithm SHA256).Hash.ToUpperInvariant()
    if ($actualHash -ne $ExpectedSha256) {
        throw "SHA-256 mismatch! Expected $ExpectedSha256, got $actualHash. Aborting install."
    }
    Write-Host "SHA-256 verified ($actualHash)" -ForegroundColor Green
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    Expand-Archive -LiteralPath $tmpZip -DestinationPath $InstallDir -Force
} finally {
    Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
}

$InstallDir = (Get-Item -LiteralPath $InstallDir).FullName
& (Join-Path $InstallDir 'nexora.cmd') --version
if ($LASTEXITCODE -ne 0) { throw 'Nexora CLI failed to start. PATH was left unchanged.' }

# Add InstallDir to current user PATH if missing (set NEXORA_SKIP_PATH=1 to skip)
if ($env:NEXORA_SKIP_PATH -ne '1') {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not ($userPath -split ';' | Where-Object { $_.TrimEnd('\') -ieq $InstallDir.TrimEnd('\') })) {
        $newPath = if ($userPath) { "$userPath;$InstallDir" } else { $InstallDir }
        [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
        $env:Path = "$env:Path;$InstallDir"
        Write-Host "Added $InstallDir to your User PATH." -ForegroundColor Yellow
    }
}

Write-Host "`nNexora CLI installed successfully!" -ForegroundColor Green
Write-Host "Try: nexora init   |   nexora doctor   |   nexora run --demo   |   nexora help"
