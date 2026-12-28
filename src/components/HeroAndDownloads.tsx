import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, CirclePlay, Copy,
  Download, ExternalLink, HardDrive, Maximize2, Minus, Plus, ShieldAlert,
  ShieldCheck, Smartphone, Terminal, X,
} from 'lucide-react';
import { CLI_COMMANDS, type ReleasesManifest } from '../data/siteData';
import { detectVisitorPlatform, type VisitorPlatform } from '../platform';
import { navigateTabs, useCopyFeedback } from './interaction';

const PREVIEW_TABS = [
  {
    id: 'workflow', label: 'Workflows', file: 'desktop-workflow',
    alt: 'A proposal run with a sequence of tasks waiting for the owner to review',
    caption: 'Follow a workflow from the first step to the decision that needs your approval.',
  },
  {
    id: 'workspace', label: 'Chat', file: 'desktop-workspace-chat',
    alt: 'Desktop chat with a list of conversations, messages and a composer',
    caption: 'Keep conversation history on your computer or start a temporary chat.',
  },
  {
    id: 'onboarding', label: 'Setup', file: 'desktop-onboarding',
    alt: 'The workspace setup form from an earlier preview',
    caption: 'Set up your business details locally. Built-in templates work without an AI account.',
  },
  {
    id: 'models', label: 'Models', file: 'desktop-models-hub',
    alt: 'The older model profile screen, including providers now on hold',
    caption: 'External providers and CLI sign-in are on HOLD. Local Ollama is optional and uncertified.',
  },
  {
    id: 'colab', label: 'Colab', file: 'desktop-colab-mcp',
    alt: 'Earlier Colab settings, including a live connection that is unavailable in this preview',
    caption: 'Colab supports JSON file exchange only. Live MCP and notebook execution are unavailable.',
  },
  {
    id: 'security', label: 'Privacy', file: 'desktop-security-updates',
    alt: 'Desktop security preferences and manual update options',
    caption: 'Review credential storage on your system. This preview uses manual updates only.',
  },
] as const;

function primaryAction(device: VisitorPlatform, manifest: ReleasesManifest) {
  const win = manifest.desktop['windows-x64'];
  if (device === 'windows-x64' && win.available && win.downloadUrl && win.sha256) {
    return {
      href: win.downloadUrl, Icon: Download, title: 'Download for Windows',
      note: `Windows x64 · ${win.sizeLabel} · Unsigned installer`,
    };
  }
  if (device === 'mobile') {
    return {
      href: '?mobile', Icon: Smartphone, title: 'Open phone tasks',
      note: 'Tasks stay in this browser. No desktop sync.',
    };
  }
  if (device === 'linux' && manifest.desktop.linux.available) {
    return {
      href: '#downloads', Icon: Download, title: 'Linux downloads',
      note: 'Linux x64 · Debian or portable archive',
    };
  }
  if (device === 'macos') {
    return {
      href: '#cli', Icon: Terminal, title: 'Get the macOS CLI',
      note: 'Terminal only on macOS · Requires Node.js 22.14+',
    };
  }
  return {
    href: '#downloads', Icon: Download, title: 'See download options',
    note: device === 'windows-arm64' ? 'Windows ARM64 has no native desktop build.' : 'Windows x64, Linux x64 and CLI',
  };
}

function ProductGallery() {
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const shot = PREVIEW_TABS[index];
  const src = `${import.meta.env.BASE_URL}screenshots/${shot.file}.png`;
  const move = (delta: number) => {
    setZoomed(false);
    viewport.current?.scrollTo(0, 0);
    setIndex(current => (current + delta + PREVIEW_TABS.length) % PREVIEW_TABS.length);
  };
  const toggleZoom = () => {
    if (zoomed) viewport.current?.scrollTo(0, 0);
    else viewport.current?.focus({ preventScroll: true });
    setZoomed(value => !value);
  };

  return (
    <figure className="product-gallery">
      <div className="gallery-shell">
        <div className="gallery-bar">
          <div className="gallery-label">
            <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
            <span>nexora-desktop</span>
          </div>
          <div role="tablist" aria-label="Desktop screenshots" className="gallery-tabs" onKeyDown={navigateTabs}>
            {PREVIEW_TABS.map((item, i) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                id={'shot-' + item.id}
                aria-controls="screenshot-panel"
                tabIndex={index === i ? 0 : -1}
                aria-selected={index === i}
                onClick={() => setIndex(i)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="gallery-number" aria-hidden="true">0{index + 1} / 0{PREVIEW_TABS.length}</span>
        </div>
        <div role="tabpanel" id="screenshot-panel" aria-labelledby={'shot-' + shot.id}>
          <button
            type="button"
            className="gallery-open"
            ref={opener}
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
            aria-label={`Enlarge ${shot.label} screenshot. ${shot.alt}`}
          >
            <img src={src} alt={shot.alt} width={1280} height={800} fetchPriority="high" />
            <span className="gallery-expand"><Maximize2 size={14} /> Enlarge</span>
          </button>
        </div>
      </div>
      <figcaption>
        <span>{shot.caption}</span>
        <span className="gallery-version">Reference capture · Preview 8</span>
      </figcaption>
      <dialog
        ref={dialog}
        className="gallery-viewer"
        aria-labelledby="viewer-title"
        onClose={() => {
          setZoomed(false);
          viewport.current?.scrollTo(0, 0);
          opener.current?.focus({ preventScroll: true });
        }}
        onKeyDown={event => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (zoomed && event.target === viewport.current) return;
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
          event.preventDefault();
          move(event.key === 'ArrowRight' ? 1 : -1);
        }}
      >
        <div className="viewer-header">
          <div id="viewer-title" aria-live="polite"><strong>{shot.label}</strong> <span>{index + 1} / {PREVIEW_TABS.length}</span></div>
          <button type="button" onClick={() => move(-1)} aria-label="Previous screenshot"><ArrowLeft size={18} /></button>
          <button type="button" onClick={() => move(1)} aria-label="Next screenshot"><ArrowRight size={18} /></button>
          <button type="button" onClick={toggleZoom} aria-label={zoomed ? 'Fit to window' : 'Zoom in'}>
            {zoomed ? <Minus size={18} /> : <Plus size={18} />}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close screenshot"><X size={19} /></button>
        </div>
        <div
          ref={viewport}
          className="viewer-image"
          data-zoomed={zoomed}
          tabIndex={0}
          role="region"
          aria-label={zoomed ? 'Zoomed screenshot. Use the arrow keys to pan.' : 'Screenshot'}
        >
          <img src={src} width={1280} height={800} alt={shot.alt} />
        </div>
        <p><strong>Preview 8 reference.</strong> {shot.caption}</p>
      </dialog>
    </figure>
  );
}

export const HeroSection: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  const action = primaryAction(detectVisitorPlatform(), manifest);
  return (
    <section id="home" className="product-hero" aria-labelledby="home-heading">
      <div className="hero-grid-bg" aria-hidden="true" />
      <div className="hero-content">
        <div className="release-kicker">
          <span className="release-dot" aria-hidden="true" />
          <span>Community preview</span>
          <a href={manifest.releaseTagUrl} target="_blank" rel="noopener noreferrer">
            v{manifest.latestVersion} <ArrowUpRight size={12} />
          </a>
        </div>
        <h1 id="home-heading">Your AI workforce.<br /><span>One local workspace.</span></h1>
        <p className="hero-lead">
          Turn a client brief into a structured workflow, review versioned drafts, and keep every record in local SQLite.
          Run offline templates or optional local Ollama.
        </p>
        <div className="hero-actions">
          <a className="hero-main" href={action.href}><action.Icon size={17} />{action.title}</a>
          <a className="hero-demo" href="#demo"><CirclePlay size={17} />Try the simulation</a>
        </div>
        <p className="hero-note">{action.note}</p>
        <div className="hero-meta">
          {action.href !== '#downloads' && <a href="#downloads">Other platforms</a>}
          <a href="https://github.com/tatheer583/nexora.ai" target="_blank" rel="noopener noreferrer">View source on GitHub <ArrowUpRight size={13} /></a>
        </div>
      </div>
      <ProductGallery />
      <ul className="hero-facts">
        <li><HardDrive size={15} />Local SQLite workspace</li>
        <li><ShieldCheck size={15} />Manual owner approval</li>
        <li><Check size={15} />Apache-2.0 community source</li>
      </ul>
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
  const commandKey = 'cli-cmd-' + cliTab;

  const windowsCard = (
    <article
      key="windows"
      className={`min-w-0 rounded-xl p-6 flex flex-col gap-4 studio-card ${
        detected === 'windows-x64' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-white">Windows Desktop</h3>
          <p className="text-xs text-zinc-400 mt-0.5 font-mono">
            v{manifest.latestVersion} · x64 .exe · {win.sizeLabel}
          </p>
        </div>
        <span
          className={`px-2 py-0.5 rounded font-mono text-[10.5px] shrink-0 ${
            detected === 'windows-x64'
              ? 'bg-zinc-100 text-zinc-950 font-semibold'
              : 'bg-white/[0.05] text-zinc-300 border border-white/[0.12]'
          }`}
        >
          {detected === 'windows-x64' ? 'Recommended' : 'Unsigned'}
        </span>
      </div>

      {win.available && win.downloadUrl && win.sha256 && (
        <a
          href={win.downloadUrl}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm bg-zinc-100 text-zinc-950 hover:bg-white transition"
        >
          <Download className="w-4 h-4" />
          Download for Windows
        </a>
      )}

      {win.sha256 && (
        <div className="p-3 rounded-lg bg-[#08080a] border border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-mono text-emerald-400">SHA-256 Checksum</span>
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

      <div className="p-3.5 rounded-lg bg-amber-500/[0.06] border border-amber-500/20 text-xs text-zinc-300 leading-relaxed space-y-1">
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
          <div className="p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] font-mono text-[11px] text-zinc-200 break-all">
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
  );

  const linuxCard = (
    <article
      key="linux"
      className={`min-w-0 rounded-xl p-6 flex flex-col gap-4 studio-card ${
        detected === 'linux' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-white">Linux Desktop</h3>
          <p className="text-xs text-zinc-400 mt-0.5 font-mono">
            v{manifest.latestVersion} · x64 .deb · {linux.sizeLabel}
          </p>
        </div>
        <span
          className={`px-2 py-0.5 rounded font-mono text-[10.5px] shrink-0 ${
            detected === 'linux'
              ? 'bg-zinc-100 text-zinc-950 font-semibold'
              : 'bg-white/[0.05] text-zinc-300 border border-white/[0.12]'
          }`}
        >
          {detected === 'linux' ? 'Recommended' : '.deb & .tar.gz'}
        </span>
      </div>

      {linux.available && linux.downloadUrl && linux.sha256 && (
        <a
          href={linux.downloadUrl}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm bg-zinc-100 text-zinc-950 hover:bg-white transition"
        >
          <Download className="w-4 h-4" />
          Download for Linux (.deb)
        </a>
      )}

      {linux.sha256 && (
        <div className="p-3 rounded-lg bg-[#08080a] border border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-mono text-emerald-400">SHA-256 (.deb)</span>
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

      <p className="p-3.5 rounded-lg bg-white/[0.025] border border-white/[0.08] text-xs text-zinc-300 leading-relaxed">
        Verified on hosted Ubuntu 22.04 (Xvfb + GNOME Keyring). Physical Linux desktops, Wayland, and KDE KWallet remain unverified. Keep Chromium sandbox and OS keyring enabled.
      </p>

      <details className="group mt-auto border-t border-white/[0.08] pt-3.5 text-xs text-zinc-400">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
          <span>Portable .tar.gz, commands &amp; verification</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3 leading-relaxed">
          {linuxTar && (
            <div className="p-3 rounded-lg bg-[#08080a] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-200 font-medium">{linuxTar.label} ({linuxTar.sizeLabel})</span>
                <a
                  href={linuxTar.downloadUrl}
                  className="inline-flex items-center gap-1 text-zinc-100 underline underline-offset-2 hover:text-white font-medium"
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
          <div className="p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] font-mono text-[11px] text-zinc-200 break-all space-y-1">
            <div>sha256sum {linux.fileName}</div>
            <div>sudo apt install ./{linux.fileName}</div>
          </div>
          <p>{linux.requirements}</p>
        </div>
      </details>
    </article>
  );

  const cliCard = (
    <article
      key="cli"
      id="cli"
      className={`min-w-0 rounded-xl p-6 studio-card flex flex-col gap-4 ${
        detected === 'macos' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-zinc-300" />
            Terminal CLI
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5 font-mono">
            v{cli.version} · Win / Linux / macOS · Node ≥ 22.14
          </p>
        </div>
        <span className="px-2 py-0.5 rounded font-mono text-[10.5px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 shrink-0">
          Lightweight
        </span>
      </div>

      <details className="group text-xs text-zinc-300">
        <summary className="min-h-11 flex items-center justify-between gap-2 cursor-pointer hover:text-white">
          Install from the terminal
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="rounded-lg bg-[#08080a] border border-white/[0.08] overflow-hidden">
          <div className="flex flex-wrap gap-1 items-center justify-between px-2.5 py-1.5 border-b border-white/[0.08] bg-[#0f0f13]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCliTab('windows')}
                aria-pressed={cliTab === 'windows'}
                className={`min-h-10 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${
                  cliTab === 'windows' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Windows
              </button>
              <button
                type="button"
                onClick={() => setCliTab('unix')}
                aria-pressed={cliTab === 'unix'}
                className={`min-h-10 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${
                  cliTab === 'unix' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                macOS / Linux
              </button>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(commandKey, cliSnippet)}
              className="inline-flex items-center gap-1 min-h-10 px-2 py-1 rounded text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              {copiedKey === commandKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span role="status">{copyLabel(commandKey)}</span>
            </button>
          </div>
          <pre className="p-3 text-[11px] font-mono text-zinc-100 whitespace-pre-wrap break-all leading-relaxed">
            <code>{cliSnippet}</code>
          </pre>
        </div>
        <p className="mt-3 leading-relaxed">
          This command downloads and runs a script.{' '}
          <a
            className="text-zinc-100 underline underline-offset-2 hover:text-white"
            target="_blank"
            rel="noopener noreferrer"
            href={'https://github.com/tatheer583/nexora.ai/blob/main/public/install.' + (cliTab === 'windows' ? 'ps1' : 'sh')}
          >
            Inspect the {cliTab === 'windows' ? 'PowerShell' : 'shell'} script
          </a>{' '}before running it, or choose an archive below.
        </p>
      </details>

      <div className="grid grid-cols-2 gap-2.5">
        <a
          href={cli.windowsZip.downloadUrl}
          className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#08080a] border border-white/[0.08] hover:border-white/25 transition text-xs"
        >
          <div>
            <div className="text-white font-medium">Windows .zip</div>
            <div className="text-[11px] font-mono text-zinc-500">{cli.windowsZip.sizeLabel}</div>
          </div>
          <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </a>
        <a
          href={cli.unixTarball.downloadUrl}
          className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#08080a] border border-white/[0.08] hover:border-white/25 transition text-xs"
        >
          <div>
            <div className="text-white font-medium">macOS / Linux .tar.gz</div>
            <div className="text-[11px] font-mono text-zinc-500">{cli.unixTarball.sizeLabel}</div>
          </div>
          <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </a>
      </div>

      <p className="text-xs text-zinc-400 leading-relaxed">
        The CLI needs Node.js 22.14 or later. Our scripts verify the archive before extraction. There’s no npm package.
      </p>

      <details className="group mt-auto border-t border-white/[0.08] pt-3.5 text-xs text-zinc-400">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-200 hover:text-white font-medium select-none">
          <span>CLI checksums &amp; all {CLI_COMMANDS.length} commands</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3">
          <div className="space-y-1.5 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] font-mono text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-emerald-400">Windows .zip SHA-256</span>
              <button type="button" onClick={() => void copyValue('cli-zip', cli.windowsZip.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                {copyLabel('cli-zip')}
              </button>
            </div>
            <code className="block text-zinc-400 break-all">{cli.windowsZip.sha256}</code>
            <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
              <span className="text-emerald-400">macOS / Linux .tar.gz SHA-256</span>
              <button type="button" onClick={() => void copyValue('cli-tar', cli.unixTarball.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                {copyLabel('cli-tar')}
              </button>
            </div>
            <code className="block text-zinc-400 break-all">{cli.unixTarball.sha256}</code>
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {CLI_COMMANDS.map((item) => (
              <div key={item.cmd} className="p-2 rounded-lg bg-[#08080a] border border-white/[0.06]">
                <code className="text-[11px] font-mono text-zinc-100 block break-words">{item.cmd}</code>
                <p className="text-[11px] text-zinc-400 mt-0.5">{item.summary}</p>
              </div>
            ))}
          </div>
          <a
            href={`${import.meta.env.BASE_URL}community-manifest.json`}
            download="community-manifest.json"
            className="inline-flex py-2 text-xs text-zinc-200 underline underline-offset-2 hover:text-white"
          >
            Download community-manifest.json for offline checks
          </a>
        </div>
      </details>
    </article>
  );

  const orderedCards = detected === 'linux' ? [linuxCard, cliCard, windowsCard]
    : detected === 'macos' ? [cliCard, windowsCard, linuxCard]
    : [windowsCard, linuxCard, cliCard];

  return (
    <section id="downloads" className="py-16 sm:py-20 studio-band border-b border-white/[0.08]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="section-kicker">04 / Downloads · v{manifest.latestVersion}</p>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
              Install Nexora on your machine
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
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/25 transition font-medium"
            >
              <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
              Release {manifest.tag}
            </a>
            <a
              href={manifest.checksumsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/25 transition font-mono"
            >
              SHA256SUMS.txt
            </a>
          </div>
        </div>

        {/* 3 Clean Monochrome Platform Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {orderedCards}
        </div>

        {/* Licenses, FFmpeg Source & Honest Scope */}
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
