import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { CLI_COMMANDS, type ReleasesManifest } from '../data/siteData';

export type PlatformKey = 'windows-x64' | 'linux' | 'windows-arm64' | 'macos';

export function detectVisitorPlatform(): PlatformKey {
  if (typeof navigator === 'undefined') return 'windows-x64';
  const ua = `${navigator.userAgent} ${(navigator as unknown as { platform?: string }).platform || ''}`.toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  if (ua.includes('arm64') || ua.includes('aarch64')) return 'windows-arm64';
  return 'windows-x64';
}

const PREVIEW_TABS = [
  {
    id: 'workflow',
    label: 'Workflows',
    file: 'screenshots/desktop-workflow.png',
    caption: 'Guided local workflow pausing at the owner approval gate with zero auto-send.',
  },
  {
    id: 'workspace',
    label: 'Workspace',
    file: 'screenshots/desktop-workspace-chat.png',
    caption: 'Local-first workspace with role routing, safe mode, and approval checkpoints.',
  },
  {
    id: 'onboarding',
    label: 'Setup',
    file: 'screenshots/desktop-onboarding.png',
    caption: 'Guided local workspace setup for offline mode and optional loopback Ollama.',
  },
  {
    id: 'models',
    label: 'Models (HOLD)',
    file: 'screenshots/desktop-models-hub.png',
    caption: 'External APIs & subscription CLIs are held fail-closed (HOLD) in v1.0.1-preview.9; offline engine and optional uncertified loopback Ollama are available.',
  },
  {
    id: 'colab',
    label: 'Colab (JSON)',
    file: 'screenshots/desktop-colab-mcp.png',
    caption: 'Live colab-mcp subprocess execution is on HOLD in Community Preview — data-only JSON job export/import (zero .ipynb) is supported.',
  },
  {
    id: 'security',
    label: 'Security',
    file: 'screenshots/desktop-security-updates.png',
    caption: 'Strict sandboxing, CSP, and OS credential protection; live automatic updates remain disabled (manual install only).',
  },
] as const;

export const HeroSection: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  const baseUrl = import.meta.env.BASE_URL;
  const winAsset = manifest.desktop['windows-x64'];
  const [activeShot, setActiveShot] = useState<(typeof PREVIEW_TABS)[number]['id']>('workflow');
  const currentShot = PREVIEW_TABS.find((t) => t.id === activeShot) ?? PREVIEW_TABS[0];

  return (
    <section id="home" className="relative pt-20 pb-12 sm:pt-22 sm:pb-14 border-b border-white/[0.08] studio-hero-bg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/[0.1] bg-[#0c0d10] text-xs font-mono text-zinc-300 mb-3.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>v{manifest.latestVersion} · Unsigned Community Preview</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-[52px] font-bold tracking-[-0.035em] leading-[1.06] text-white">
            Your AI workforce. One workspace.
          </h1>

          <p className="mt-3 text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed">
            Organize AI agents, run local workflows, and approve every action before it leaves your computer.
            Open-source community preview for Windows, Linux, and your terminal.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {winAsset?.available && winAsset.downloadUrl ? (
              <a
                href={winAsset.downloadUrl}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
              >
                <Download className="w-4 h-4" />
                Download for Windows
              </a>
            ) : (
              <a
                href="#downloads"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
              >
                <Download className="w-4 h-4" />
                Download for Windows
              </a>
            )}
            <a
              href="#downloads"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-sm border border-white/[0.12] bg-[#101116] text-zinc-100 hover:bg-white/[0.08] transition"
            >
              <Monitor className="w-4 h-4 text-zinc-400" />
              Other platforms
            </a>
            <a
              href="https://github.com/tatheer583/nexora.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-medium text-sm border border-white/[0.12] bg-transparent text-zinc-300 hover:text-white hover:bg-white/[0.06] transition"
            >
              View GitHub
              <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400" />
            </a>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <span className="font-mono text-zinc-400">Windows x64 · {winAsset?.sizeLabel ?? '152.5 MB'} · Unsigned .exe</span>
            <span aria-hidden="true">·</span>
            <span>Manual updates only</span>
            <span aria-hidden="true">·</span>
            <a
              href={manifest.releaseTagUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-300 hover:text-white underline underline-offset-4"
            >
              Release notes &amp; SHA-256
            </a>
          </div>
        </div>

        {/* Prominent Desktop Product Preview */}
        <div className="mt-8 sm:mt-10 max-w-5xl mx-auto">
          <div className="rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0a0b0e] shadow-2xl shadow-black/80">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.08] bg-[#0e0f13]">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                </div>
                <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
                  Nexora AI Desktop
                </span>
              </div>

              <div role="tablist" aria-label="Desktop preview screens" className="flex flex-wrap items-center gap-1">
                {PREVIEW_TABS.map((tab) => {
                  const isActive = activeShot === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={isActive}
                      onClick={() => setActiveShot(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        isActive
                          ? 'bg-white text-black font-semibold'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-black">
              <img
                src={`${baseUrl}${currentShot.file}`}
                alt={`Nexora AI Desktop — ${currentShot.label}`}
                width={1280}
                height={800}
                decoding="async"
                className="w-full h-auto block"
              />
            </div>

            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0c0d10] text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2">
              <span>{currentShot.caption}</span>
              <span className="font-mono text-[11px] text-zinc-500">UI reference captured from v1.0.0-preview.8</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export const DownloadsSection: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  const detected = useMemo(() => detectVisitorPlatform(), []);
  const [cliTab, setCliTab] = useState<'windows' | 'unix'>(
    detected === 'linux' || detected === 'macos' ? 'unix' : 'windows',
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const win = manifest.desktop['windows-x64'];
  const linux = manifest.desktop.linux;
  const linuxTar = linux.secondaryPackage;
  const cli = manifest.cli;

  const cliSnippet = cliTab === 'windows' ? cli.installScripts.powershell : cli.installScripts.bash;

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard restricted
    }
  };

  return (
    <section id="downloads" className="py-14 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-indigo-400">Downloads · v{manifest.latestVersion}</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mt-1 text-white">
            Get Nexora AI for your machine
          </h2>
          <p className="text-zinc-400 mt-1.5 max-w-2xl text-sm">
            Unsigned community preview packages with verified SHA-256 checksums. Back up any closed workspace before upgrading — live automatic updates remain disabled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <a
            href={manifest.releaseTagUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/20 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
            Release {manifest.tag}
          </a>
          <a
            href={manifest.checksumsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/20 transition"
          >
            SHA256SUMS.txt
          </a>
        </div>
      </div>

      {/* 3 Clean Platform Cards: Windows, Linux, CLI */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Card 1: Windows Desktop */}
        <article
          className={`min-w-0 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 ${
            detected === 'windows-x64'
              ? 'bg-[#12131a] border border-indigo-400/40'
              : 'studio-card'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-white">Windows</h3>
              <p className="text-xs font-mono text-zinc-400 mt-0.5">
                v{manifest.latestVersion} · x64 Installer (.exe) · {win.sizeLabel}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/30 shrink-0">
              {detected === 'windows-x64' ? 'Recommended' : 'Unsigned'}
            </span>
          </div>

          {win.downloadUrl && (
            <a
              href={win.downloadUrl}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
            >
              <Download className="w-4 h-4" />
              Download Windows (.exe)
            </a>
          )}

          {win.sha256 && (
            <div className="p-3 rounded-xl bg-[#08090c] border border-white/[0.08]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-mono text-emerald-400">SHA-256</span>
                <button
                  type="button"
                  onClick={() => void copyValue('win-sha', win.sha256!)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                >
                  {copiedKey === 'win-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'win-sha' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block text-[11px] font-mono text-zinc-300 break-all">{win.sha256}</code>
            </div>
          )}

          <div className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/25 text-xs text-zinc-300 leading-relaxed space-y-1">
            <div className="font-medium text-amber-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Unsigned preview build</span>
            </div>
            <p>
              Windows SmartScreen may warn or block installation. SHA-256 confirms file integrity only, not publisher identity. Keep Windows Defender and SmartScreen enabled; physical interactive setup remains unverified.
            </p>
          </div>

          <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
            <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
              <span>Verification, prerequisites &amp; notes</span>
              <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-2.5 leading-relaxed">
              <p>{win.requirements}</p>
              <div className="p-2.5 rounded-lg bg-[#08090c] border border-white/[0.08] font-mono text-[11px] text-zinc-200 break-all">
                Get-FileHash .\{win.fileName} -Algorithm SHA256
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-zinc-400">
                {win.installSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <p className="text-zinc-500">
                Windows ARM64 native installer is planned. Windows portable ZIP is not published (inventory-only).
              </p>
            </div>
          </details>
        </article>

        {/* Card 2: Linux Desktop */}
        <article
          className={`min-w-0 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 ${
            detected === 'linux'
              ? 'bg-[#12131a] border border-indigo-400/40'
              : 'studio-card'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-white">Linux</h3>
              <p className="text-xs font-mono text-zinc-400 mt-0.5">
                v{manifest.latestVersion} · x64 .deb · {linux.sizeLabel}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.05] text-zinc-300 border border-white/[0.12] shrink-0">
              {detected === 'linux' ? 'Recommended' : '.deb & .tar.gz'}
            </span>
          </div>

          {linux.downloadUrl && (
            <a
              href={linux.downloadUrl}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
            >
              <Download className="w-4 h-4" />
              Download Debian / Ubuntu (.deb)
            </a>
          )}

          {linux.sha256 && (
            <div className="p-3 rounded-xl bg-[#08090c] border border-white/[0.08]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-mono text-emerald-400">SHA-256 (.deb)</span>
                <button
                  type="button"
                  onClick={() => void copyValue('deb-sha', linux.sha256!)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                >
                  {copiedKey === 'deb-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'deb-sha' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block text-[11px] font-mono text-zinc-300 break-all">{linux.sha256}</code>
            </div>
          )}

          <p className="p-3 rounded-xl bg-[#0c0d10] border border-white/[0.08] text-xs text-zinc-400 leading-relaxed">
            Automated Ubuntu 22.04 x64 (Xvfb + GNOME Keyring) checks passed. Physical Linux desktops, Wayland, and KDE KWallet remain unverified. Keep the Chromium sandbox and OS keyring enabled.
          </p>

          <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
            <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
              <span>Portable .tar.gz, commands &amp; verification</span>
              <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-3 leading-relaxed">
              {linuxTar && (
                <div className="p-3 rounded-xl bg-[#08090c] border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-200 font-medium">{linuxTar.label} ({linuxTar.sizeLabel})</span>
                    <a
                      href={linuxTar.downloadUrl}
                      className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200 font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-emerald-400">SHA-256</span>
                    <button
                      type="button"
                      onClick={() => void copyValue('tar-sha', linuxTar.sha256)}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      {copiedKey === 'tar-sha' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-zinc-400 break-all">{linuxTar.sha256}</code>
                </div>
              )}
              <div className="p-2.5 rounded-lg bg-[#08090c] border border-white/[0.08] font-mono text-[11px] text-zinc-200 overflow-x-auto space-y-1">
                <div>sha256sum {linux.fileName}</div>
                <div>sudo apt install ./{linux.fileName}</div>
              </div>
              <p>{linux.requirements}</p>
            </div>
          </details>
        </article>

        {/* Card 3: Nexora CLI */}
        <article id="cli" className="min-w-0 rounded-2xl p-5 sm:p-6 studio-card flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-indigo-400" />
                Nexora CLI
              </h3>
              <p className="text-xs font-mono text-zinc-400 mt-0.5">
                v{cli.version} · Windows, Linux &amp; macOS · Node ≥ 22.14
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 shrink-0">
              No FFmpeg
            </span>
          </div>

          <div className="rounded-xl bg-[#08090c] border border-white/[0.08] overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-2 border-b border-white/[0.08] bg-[#0e0f13]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCliTab('windows')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer transition ${
                    cliTab === 'windows' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  PowerShell
                </button>
                <button
                  type="button"
                  onClick={() => setCliTab('unix')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer transition ${
                    cliTab === 'unix' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Linux / macOS
                </button>
              </div>
              <button
                type="button"
                onClick={() => void copyValue('cli-cmd', cliSnippet)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                {copiedKey === 'cli-cmd' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'cli-cmd' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 text-[11px] font-mono text-zinc-100 whitespace-pre-wrap break-all leading-relaxed">
              <code>{cliSnippet}</code>
            </pre>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={cli.windowsZip.downloadUrl}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0c0d10] border border-white/[0.08] hover:border-white/25 transition text-xs"
            >
              <div>
                <div className="text-white font-medium">Windows .zip</div>
                <div className="text-[11px] font-mono text-zinc-500">{cli.windowsZip.sizeLabel}</div>
              </div>
              <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            </a>
            <a
              href={cli.unixTarball.downloadUrl}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0c0d10] border border-white/[0.08] hover:border-white/25 transition text-xs"
            >
              <div>
                <div className="text-white font-medium">Unix .tar.gz</div>
                <div className="text-[11px] font-mono text-zinc-500">{cli.unixTarball.sizeLabel}</div>
              </div>
              <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            </a>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Zero third-party npm runtime dependencies. Scripts verify SHA-256 before extracting. Not published on npm.
          </p>

          <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
            <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
              <span>CLI checksums &amp; command reference ({CLI_COMMANDS.length})</span>
              <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-3">
              <div className="space-y-1.5 p-2.5 rounded-lg bg-[#08090c] border border-white/[0.08] font-mono text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-400">Windows .zip SHA-256</span>
                  <button type="button" onClick={() => void copyValue('cli-zip', cli.windowsZip.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                    {copiedKey === 'cli-zip' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <code className="block text-zinc-400 break-all">{cli.windowsZip.sha256}</code>
                <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
                  <span className="text-emerald-400">Unix .tar.gz SHA-256</span>
                  <button type="button" onClick={() => void copyValue('cli-tar', cli.unixTarball.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                    {copiedKey === 'cli-tar' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <code className="block text-zinc-400 break-all">{cli.unixTarball.sha256}</code>
              </div>

              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {CLI_COMMANDS.map((item) => (
                  <div key={item.cmd} className="p-2 rounded-lg bg-[#08090c] border border-white/[0.06]">
                    <code className="text-[11px] font-mono text-zinc-100 block">{item.cmd}</code>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{item.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </details>
        </article>
      </div>

      {/* Compact Trust, Licensing, FFmpeg Source & Limitations Strip */}
      <div className="mt-5 grid md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-xl studio-surface space-y-1.5">
          <div className="font-semibold text-zinc-200">Licensing, Notices &amp; LGPL-2.1 FFmpeg Source</div>
          <p className="text-zinc-400 leading-relaxed">
            Community source (<code className="text-zinc-200">Desktop/</code>, <code className="text-zinc-200">CLI/</code>, 11 docs) is licensed under{' '}
            <a
              href="https://github.com/tatheer583/nexora.ai/blob/v1.0.1-preview.9/COMMUNITY_LICENSE_SCOPE.md"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-200 underline underline-offset-2 hover:text-white"
            >
              Apache-2.0
            </a>
            ; third-party software retains its own licenses (
            <a
              href={manifest.ffmpegNotice?.noticesUrl || 'https://github.com/tatheer583/nexora.ai/releases/download/v1.0.1-preview.9/THIRD_PARTY_NOTICES.md'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-200 underline underline-offset-2 hover:text-white"
            >
              THIRD_PARTY_NOTICES.md
            </a>
            {' · '}
            <a
              href="https://github.com/tatheer583/nexora.ai/blob/v1.0.1-preview.9/sbom-community.json"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-200 underline underline-offset-2 hover:text-white"
            >
              SBOM
            </a>
            ). Desktop dynamically links official non-proprietary Chromium FFmpeg under{' '}
            <a
              href={manifest.ffmpegNotice?.lgplUrl || 'https://github.com/tatheer583/nexora.ai/releases/download/v1.0.1-preview.9/LGPL-2.1.txt'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-200 underline underline-offset-2 hover:text-white"
            >
              GNU LGPL v2.1+
            </a>
            ; matching source:{' '}
            {manifest.ffmpegNotice ? (
              <a
                href={manifest.ffmpegNotice.sourceArchiveUrl}
                className="text-emerald-300 underline underline-offset-2 hover:text-emerald-200 break-all"
              >
                {manifest.ffmpegNotice.sourceArchive} ({manifest.ffmpegNotice.sourceArchiveSizeLabel})
              </a>
            ) : (
              <code className="text-zinc-200">ffmpeg-source-electron-v45.8.2-chromium-9db86ce5.tar.gz</code>
            )}
            .
          </p>
        </div>

        <div className="p-4 rounded-xl studio-surface space-y-1.5">
          <div className="font-semibold text-zinc-200">Current Preview Scope &amp; Limitations</div>
          <p className="text-zinc-400 leading-relaxed">
            Manual installation only — live automatic updates remain disabled (offline manifest:{' '}
            <a href={`${import.meta.env.BASE_URL}community-manifest.json`} className="text-zinc-200 underline underline-offset-2 hover:text-white">
              community-manifest.json
            </a>
            ; legacy <code className="text-zinc-300">update-manifest.json</code> stays on <code className="text-zinc-300">preview.8</code>).
            External AI providers and live <code className="text-zinc-300">colab-mcp</code> remain on <strong className="text-amber-300">HOLD</strong>, Google Colab is JSON-only, optional loopback Ollama is uncertified, and{' '}
            <a href="?mobile" className="text-zinc-200 underline underline-offset-2 hover:text-white">
              Phone tasks (?mobile)
            </a>{' '}
            stores notes in local browser storage only (no Desktop sync).
          </p>
        </div>
      </div>

      {/* Expandable Planned Platforms & Source Build Notes */}
      <details className="mt-4 rounded-xl studio-surface p-4 text-xs text-zinc-400 group">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
          <span>Planned desktop platforms (macOS, Windows ARM64) &amp; FFmpeg source checksum</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 pt-3 border-t border-white/[0.08] grid md:grid-cols-3 gap-4 leading-relaxed">
          <div>
            <div className="text-zinc-200 font-medium mb-1">macOS Desktop (Planned)</div>
            <p>{manifest.desktop.macos.requirements}</p>
          </div>
          <div>
            <div className="text-zinc-200 font-medium mb-1">Windows ARM64 (Planned)</div>
            <p>{manifest.desktop['windows-arm64'].requirements}</p>
          </div>
          <div>
            <div className="text-zinc-200 font-medium mb-1">FFmpeg Corresponding Source SHA-256</div>
            {manifest.ffmpegNotice && (
              <code className="block font-mono text-[11px] text-zinc-300 break-all">
                {manifest.ffmpegNotice.sourceArchiveSha256}
              </code>
            )}
          </div>
        </div>
      </details>
    </section>
  );
};
