import { navigateTabs, useCopyFeedback } from './interaction';
import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Laptop,
  Lock,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
    label: 'Guided Workflows',
    file: 'screenshots/desktop-workflow.png',
    caption: 'Follow every step as your AI roles research, check work, and pause for your approval.',
  },
  {
    id: 'workspace',
    label: 'Workspace Chat',
    file: 'screenshots/desktop-workspace-chat.png',
    caption: 'Chat with specialized roles in one calm workspace with Safe Mode on by default.',
  },
  {
    id: 'onboarding',
    label: 'Simple Setup',
    file: 'screenshots/desktop-onboarding.png',
    caption: 'Set up your workspace locally — works offline right away or with optional local Ollama.',
  },
  {
    id: 'models',
    label: 'AI Models',
    file: 'screenshots/desktop-models-hub.png',
    caption: 'External cloud APIs & CLI logins are paused (HOLD) in this preview; offline engine and optional uncertified loopback Ollama are available.',
  },
  {
    id: 'colab',
    label: 'Colab Export',
    file: 'screenshots/desktop-colab-mcp.png',
    caption: 'Export and import clean JSON files for Google Colab (live colab-mcp stays on HOLD; zero .ipynb notebooks).',
  },
  {
    id: 'security',
    label: 'Safety & Privacy',
    file: 'screenshots/desktop-security-updates.png',
    caption: 'Sandboxed app, OS-protected secrets, and manual updates only (automatic background updates are off).',
  },
] as const;

const HERO_HIGHLIGHTS = [
  { icon: HardDrive, title: '100% local files', sub: 'Your data stays on your device' },
  { icon: ShieldCheck, title: 'Zero auto-send', sub: 'Nothing goes out without your click' },
  { icon: Lock, title: 'Free & open source', sub: 'Apache-2.0 community preview' },
  { icon: Laptop, title: 'Windows, Linux & CLI', sub: 'Works offline from day one' },
];

export const HeroSection: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  const baseUrl = import.meta.env.BASE_URL;
  const winAsset = manifest.desktop['windows-x64'];
  const [activeShot, setActiveShot] = useState<(typeof PREVIEW_TABS)[number]['id']>('workflow');
  const currentShot = PREVIEW_TABS.find((t) => t.id === activeShot) ?? PREVIEW_TABS[0];

  return (
    <section id="home" className="relative pt-20 pb-12 sm:pt-24 sm:pb-16 border-b border-white/[0.08] studio-hero-bg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-400/25 bg-indigo-500/10 text-xs text-indigo-200 mb-4">
            <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
            <span>Community Preview v{manifest.latestVersion} · Free &amp; Local-First (Unsigned)</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-bold tracking-[-0.035em] leading-[1.06] text-white">
            Your AI workforce.{' '}
            <span className="text-indigo-300">One workspace.</span>
          </h1>

          <p className="mt-3.5 text-base sm:text-lg text-zinc-300 max-w-2xl mx-auto leading-relaxed">
            Plan projects, draft proposals, and organize specialized AI roles on your own computer — with your approval required before anything ever leaves.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {winAsset?.available && winAsset.downloadUrl ? (
              <a
                href={winAsset.downloadUrl}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download for Windows
              </a>
            ) : (
              <a
                href="#downloads"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download for Windows
              </a>
            )}
            <a
              href="#downloads"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-medium text-sm border border-white/[0.14] bg-white/[0.04] text-white hover:bg-white/[0.09] transition"
            >
              <Monitor className="w-4 h-4 text-zinc-300" />
              Other platforms
            </a>
            <a
              href="https://github.com/tatheer583/nexora.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl font-medium text-sm text-zinc-300 hover:text-white hover:bg-white/[0.06] transition"
            >
              View GitHub
              <ArrowUpRight className="w-4 h-4 text-zinc-400" />
            </a>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-zinc-400">
            <span>Windows x64 ({winAsset?.sizeLabel ?? '152.5 MB'}, unsigned preview)</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>Manual updates</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <a
              href={manifest.releaseTagUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-300 hover:text-indigo-200 underline underline-offset-4"
            >
              Release notes &amp; SHA-256
            </a>
          </div>
        </div>

        {/* Polished Interactive Product Showcase */}
        <div className="mt-8 sm:mt-10 max-w-5xl mx-auto">
          <div className="rounded-2xl overflow-hidden border border-white/[0.13] bg-[#0c0e13] shadow-2xl shadow-black/75">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08] bg-[#12141c]">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                </div>
                <span className="text-xs font-medium text-zinc-300 hidden sm:inline">
                  Nexora AI Desktop
                </span>
              </div>

              <div role="tablist" onKeyDown={navigateTabs} aria-label="Desktop preview screens" className="flex flex-wrap items-center gap-1">
                {PREVIEW_TABS.map((tab) => {
                  const isActive = activeShot === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      id={'shot-' + tab.id}
                      aria-controls="screenshot-panel"
                      tabIndex={isActive ? 0 : -1}
                      aria-selected={isActive}
                      onClick={() => setActiveShot(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        isActive
                          ? 'bg-indigo-500 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-black" role="tabpanel" id="screenshot-panel" aria-labelledby={'shot-' + activeShot}>
              <img
                src={`${baseUrl}${currentShot.file}`}
                alt={`Nexora AI Desktop — ${currentShot.label}`}
                width={1280}
                height={800}
                decoding="async"
                className="w-full h-auto block"
              />
            </div>

            <div className="px-4 py-3 border-t border-white/[0.08] bg-[#111319] text-xs sm:text-sm text-zinc-300 flex flex-wrap items-center justify-between gap-2">
              <span>{currentShot.caption}</span>
              <span className="text-[11px] text-zinc-500">Screenshot from v1.0.0-preview.8 reference</span>
            </div>
          </div>

          {/* 4 Quick Everyday Reassurance Strip */}
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {HERO_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="px-4 py-3.5 rounded-xl studio-surface flex items-center gap-3">
                  <span className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-400/20 text-indigo-300 shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-white truncate">{item.title}</div>
                    <div className="text-[11px] sm:text-xs text-zinc-400 truncate">{item.sub}</div>
                  </div>
                </div>
              );
            })}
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
  const { copyValue, copyLabel, copiedKey } = useCopyFeedback();

  const win = manifest.desktop['windows-x64'];
  const linux = manifest.desktop.linux;
  const linuxTar = linux.secondaryPackage;
  const cli = manifest.cli;

  const cliSnippet = cliTab === 'windows' ? cli.installScripts.powershell : cli.installScripts.bash;

  return (
    <section id="downloads" className="py-16 sm:py-20 studio-band border-b border-white/[0.08]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Download · v{manifest.latestVersion}</p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] mt-1 text-white">
              Ready to try Nexora?
            </h2>
            <p className="text-zinc-400 mt-2 max-w-2xl text-sm sm:text-base">
              Pick your platform below. Every download includes a SHA-256 checksum to verify your file. Updates are manual — please back up your closed workspace before upgrading.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={manifest.releaseTagUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/20 transition font-medium"
            >
              <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
              Release {manifest.tag}
            </a>
            <a
              href={manifest.checksumsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/20 transition font-mono"
            >
              SHA256SUMS.txt
            </a>
          </div>
        </div>

        {/* 3 Clean Platform Cards: Windows, Linux, CLI */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {/* Card 1: Windows Desktop */}
          <article
            className={`min-w-0 rounded-2xl p-6 flex flex-col gap-4 ${
              detected === 'windows-x64'
                ? 'studio-card border-indigo-400/45'
                : 'studio-card'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-white">Windows Desktop</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  v{manifest.latestVersion} · 64-bit Installer (.exe) · {win.sizeLabel}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-200 border border-indigo-400/30 shrink-0">
                {detected === 'windows-x64' ? 'Recommended' : 'Unsigned'}
              </span>
            </div>

            {win.downloadUrl && (
              <a
                href={win.downloadUrl}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
              >
                <Download className="w-4 h-4" />
                Download for Windows
              </a>
            )}

            {win.sha256 && (
              <div className="p-3 rounded-xl bg-[#090a0f] border border-white/[0.08]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-medium text-emerald-400">SHA-256 Checksum</span>
                  <button
                    type="button"
                    onClick={() => void copyValue('win-sha', win.sha256!)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {copiedKey === 'win-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copyLabel('win-sha')}
                  </button>
                </div>
                <code className="block text-[11px] font-mono text-zinc-400 break-all">{win.sha256}</code>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-amber-500/[0.07] border border-amber-500/25 text-xs text-zinc-300 leading-relaxed space-y-1">
              <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Heads-up: Unsigned preview</span>
              </div>
              <p>
                Windows SmartScreen may show a warning because this preview isn&apos;t code-signed yet. Keep Windows security enabled and check the SHA-256 hash (integrity only). Physical interactive setup remains unverified.
              </p>
            </div>

            <details className="group mt-auto border-t border-white/[0.08] pt-3.5 text-xs text-zinc-400">
              <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
                <span>How to verify &amp; system requirements</span>
                <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 space-y-2.5 leading-relaxed">
                <p>{win.requirements}</p>
                <div className="p-2.5 rounded-lg bg-[#090a0f] border border-white/[0.08] font-mono text-[11px] text-zinc-200 break-all">
                  Get-FileHash .\{win.fileName} -Algorithm SHA256
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-zinc-400">
                  {win.installSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <p className="text-zinc-500">
                  Windows ARM64 is planned. Windows portable ZIP is not published.
                </p>
              </div>
            </details>
          </article>

          {/* Card 2: Linux Desktop */}
          <article
            className={`min-w-0 rounded-2xl p-6 flex flex-col gap-4 ${
              detected === 'linux'
                ? 'studio-card border-indigo-400/45'
                : 'studio-card'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-white">Linux Desktop</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  v{manifest.latestVersion} · Debian / Ubuntu (.deb) · {linux.sizeLabel}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.06] text-zinc-300 border border-white/[0.12] shrink-0">
                {detected === 'linux' ? 'Recommended' : '.deb & .tar.gz'}
              </span>
            </div>

            {linux.downloadUrl && (
              <a
                href={linux.downloadUrl}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm bg-white text-black hover:bg-zinc-200 transition"
              >
                <Download className="w-4 h-4" />
                Download for Linux (.deb)
              </a>
            )}

            {linux.sha256 && (
              <div className="p-3 rounded-xl bg-[#090a0f] border border-white/[0.08]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-medium text-emerald-400">SHA-256 (.deb)</span>
                  <button
                    type="button"
                    onClick={() => void copyValue('deb-sha', linux.sha256!)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {copiedKey === 'deb-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copyLabel('deb-sha')}
                  </button>
                </div>
                <code className="block text-[11px] font-mono text-zinc-400 break-all">{linux.sha256}</code>
              </div>
            )}

            <p className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs text-zinc-300 leading-relaxed">
              Verified on hosted Ubuntu 22.04 (Xvfb + GNOME Keyring). Physical Linux desktops, Wayland, and KDE KWallet remain unverified. Keep Chromium sandbox and OS keyring enabled.
            </p>

            <details className="group mt-auto border-t border-white/[0.08] pt-3.5 text-xs text-zinc-400">
              <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
                <span>Portable .tar.gz, commands &amp; verification</span>
                <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 space-y-3 leading-relaxed">
                {linuxTar && (
                  <div className="p-3 rounded-xl bg-[#090a0f] border border-white/[0.08] space-y-2">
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
                        {copyLabel('tar-sha')}
                      </button>
                    </div>
                    <code className="block text-[11px] font-mono text-zinc-400 break-all">{linuxTar.sha256}</code>
                  </div>
                )}
                <div className="p-2.5 rounded-lg bg-[#090a0f] border border-white/[0.08] font-mono text-[11px] text-zinc-200 break-all space-y-1">
                  <div>sha256sum {linux.fileName}</div>
                  <div>sudo apt install ./{linux.fileName}</div>
                </div>
                <p>{linux.requirements}</p>
              </div>
            </details>
          </article>

          {/* Card 3: Nexora CLI */}
          <article id="cli" className="min-w-0 rounded-2xl p-6 studio-card flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-sky-400" />
                  Terminal CLI
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  v{cli.version} · Windows, Linux &amp; macOS · Node ≥ 22.14
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 shrink-0">
                Lightweight
              </span>
            </div>

            <div className="rounded-xl bg-[#090a0f] border border-white/[0.08] overflow-hidden">
              <div className="flex items-center justify-between px-2.5 py-2 border-b border-white/[0.08] bg-[#12141c]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCliTab('windows')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition ${
                      cliTab === 'windows' ? 'bg-indigo-500 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Windows
                  </button>
                  <button
                    type="button"
                    onClick={() => setCliTab('unix')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition ${
                      cliTab === 'unix' ? 'bg-indigo-500 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    macOS / Linux
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void copyValue('cli-cmd', cliSnippet)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  {copiedKey === 'cli-cmd' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copyLabel('cli-cmd')}
                </button>
              </div>
              <pre className="p-3 text-[11px] font-mono text-sky-200 whitespace-pre-wrap break-all leading-relaxed">
                <code>{cliSnippet}</code>
              </pre>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={cli.windowsZip.downloadUrl}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0c0e13] border border-white/[0.08] hover:border-white/25 transition text-xs"
              >
                <div>
                  <div className="text-white font-medium">Windows .zip</div>
                  <div className="text-[11px] text-zinc-500">{cli.windowsZip.sizeLabel}</div>
                </div>
                <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              </a>
              <a
                href={cli.unixTarball.downloadUrl}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0c0e13] border border-white/[0.08] hover:border-white/25 transition text-xs"
              >
                <div>
                  <div className="text-white font-medium">Unix .tar.gz</div>
                  <div className="text-[11px] text-zinc-500">{cli.unixTarball.sizeLabel}</div>
                </div>
                <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              </a>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              No FFmpeg or external runtime dependencies. Install scripts check SHA-256 automatically before extracting. Not published on npm.
            </p>

            <details className="group mt-auto border-t border-white/[0.08] pt-3.5 text-xs text-zinc-400">
              <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
                <span>CLI checksums &amp; all {CLI_COMMANDS.length} commands</span>
                <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5 p-2.5 rounded-lg bg-[#090a0f] border border-white/[0.08] font-mono text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-400">Windows .zip SHA-256</span>
                    <button type="button" onClick={() => void copyValue('cli-zip', cli.windowsZip.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                      {copyLabel('cli-zip')}
                    </button>
                  </div>
                  <code className="block text-zinc-400 break-all">{cli.windowsZip.sha256}</code>
                  <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
                    <span className="text-emerald-400">Unix .tar.gz SHA-256</span>
                    <button type="button" onClick={() => void copyValue('cli-tar', cli.unixTarball.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                      {copyLabel('cli-tar')}
                    </button>
                  </div>
                  <code className="block text-zinc-400 break-all">{cli.unixTarball.sha256}</code>
                </div>

                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {CLI_COMMANDS.map((item) => (
                    <div key={item.cmd} className="p-2 rounded-lg bg-[#090a0f] border border-white/[0.06]">
                      <code className="text-[11px] font-mono text-zinc-100 block break-words">{item.cmd}</code>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{item.summary}</p>
                    </div>
                  ))}
                </div>
                <a href={`${import.meta.env.BASE_URL}community-manifest.json`} download="community-manifest.json"
                  className="inline-flex py-2 text-xs text-zinc-200 underline underline-offset-2 hover:text-white">
                  Download community-manifest.json for offline checks
                </a>
              </div>
            </details>
          </article>
        </div>

        {/* Calm, Plain-English Good-to-Know Strip (Licenses, FFmpeg Source & Honest Scope) */}
        <div className="mt-5 grid md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl studio-surface space-y-1.5">
            <div className="font-semibold text-zinc-100">Open-Source License &amp; FFmpeg Source</div>
            <p className="text-zinc-400 leading-relaxed">
              Nexora&apos;s community code (<code className="text-zinc-300">Desktop/</code>, <code className="text-zinc-300">CLI/</code>, 11 docs) is under{' '}
              <a
                href="https://github.com/tatheer583/nexora.ai/blob/v1.0.1-preview.9/COMMUNITY_LICENSE_SCOPE.md"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-200 underline underline-offset-2 hover:text-white"
              >
                Apache-2.0
              </a>
              ; third-party software keeps its own licenses (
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
              ). Desktop links official non-proprietary Chromium FFmpeg under{' '}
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
            <div className="font-semibold text-zinc-100">What&apos;s Included vs. Paused in This Preview</div>
            <p className="text-zinc-400 leading-relaxed">
              Updates are manual (live auto-updates stay off; offline check:{' '}
              <a href={`${import.meta.env.BASE_URL}community-manifest.json`} className="text-zinc-200 underline underline-offset-2 hover:text-white">
                community-manifest.json
              </a>
              ; legacy <code className="text-zinc-300">update-manifest.json</code> stays on <code className="text-zinc-300">preview.8</code>).
              External AI APIs, subscription CLIs, and live <code className="text-zinc-300">colab-mcp</code> are on <strong className="text-amber-300">HOLD</strong>, Google Colab is JSON-only, local Ollama is optional and uncertified, and{' '}
              <a href="?mobile" className="text-zinc-200 underline underline-offset-2 hover:text-white">
                Phone tasks (?mobile)
              </a>{' '}
              stays in your phone browser only (no Desktop sync).
            </p>
          </div>
        </div>

        {/* Expandable Planned Platforms & Source Checksum */}
        <details className="mt-4 rounded-xl studio-surface p-4 text-xs text-zinc-400 group">
          <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
            <span>Planned platforms (macOS Desktop, Windows ARM64) &amp; FFmpeg source SHA-256</span>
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
      </div>
    </section>
  );
};
