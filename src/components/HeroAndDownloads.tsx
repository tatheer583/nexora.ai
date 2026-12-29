import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, CirclePlay, Copy,
  Download, ExternalLink, HardDrive, Maximize2, Minus, Plus,
  ShieldCheck, Smartphone, Terminal, X,
} from 'lucide-react';
import { CLI_COMMANDS, type ReleasesManifest } from '../data/siteData';
import { detectVisitorPlatform, type VisitorPlatform } from '../platform';
import { navigateTabs, useCopyFeedback } from './interaction';

const PREVIEW_TABS = [
  {
    id: 'workflow', label: 'Workflows', file: 'desktop-workflow',
    alt: 'A proposal run with a sequence of tasks waiting for the owner to review',
    caption: 'Visual workflow paused at the owner approval gate.',
  },
  {
    id: 'workspace', label: 'Chat', file: 'desktop-workspace-chat',
    alt: 'Desktop chat with a list of conversations, messages and a composer',
    caption: 'Local conversation history or temporary private chat.',
  },
  {
    id: 'onboarding', label: 'Setup', file: 'desktop-onboarding',
    alt: 'The workspace setup form from an earlier preview',
    caption: 'Local workspace setup. Works offline out of the box.',
  },
  {
    id: 'models', label: 'Models', file: 'desktop-models-hub',
    alt: 'The older model profile screen, including providers now on hold',
    caption: 'Model setup has changed in Windows Preview 10.',
  },
  {
    id: 'colab', label: 'Colab', file: 'desktop-colab-mcp',
    alt: 'Earlier Colab settings, including a live connection that is unavailable in this preview',
    caption: 'Data-only JSON job exchange. Live MCP stays on HOLD.',
  },
  {
    id: 'security', label: 'Privacy', file: 'desktop-security-updates',
    alt: 'Desktop security preferences and manual update options',
    caption: 'OS keychain storage and manual updates only.',
  },
] as const;

function primaryAction(device: VisitorPlatform, manifest: ReleasesManifest) {
  const win = manifest.desktop['windows-x64'];
  if (device === 'windows-x64' && win.available && win.downloadUrl && win.sha256) {
    return {
      href: win.downloadUrl, Icon: Download, title: 'Download for Windows',
      note: `Windows x64 · ${win.sizeLabel} · Unsigned preview`,
    };
  }
  if (device === 'mobile') {
    return {
      href: '?mobile', Icon: Smartphone, title: 'Open phone tasks',
      note: 'Local browser tasks · No desktop sync',
    };
  }
  if (device === 'linux' && manifest.desktop.linux.available) {
    return {
      href: '#downloads', Icon: Download, title: 'Linux downloads',
      note: 'Linux x64 · .deb or .tar.gz',
    };
  }
  if (device === 'macos') {
    return {
      href: '#cli', Icon: Terminal, title: 'Get the macOS CLI',
      note: 'Terminal CLI · Node.js 22.14+',
    };
  }
  return {
    href: '#downloads', Icon: Download, title: 'See download options',
    note: device === 'windows-arm64' ? 'No native Windows ARM64 build yet' : 'Windows x64, Linux x64, and CLI',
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
        <span className="gallery-version">Preview 8 reference</span>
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
          <span>Windows</span>
          <a href={manifest.releaseTagUrl} target="_blank" rel="noopener noreferrer">
            v{manifest.latestVersion} <ArrowUpRight size={12} />
          </a>
        </div>
        <h1 id="home-heading">Local AI workforce.<br /><span>You control approvals.</span></h1>
        <p className="hero-lead">
          Run multi-role workflows in local SQLite — offline-first, with optional local Ollama.
        </p>
        <div className="hero-actions">
          <a className="hero-main" href={action.href}><action.Icon size={17} />{action.title}</a>
          <a className="hero-demo" href="#demo"><CirclePlay size={17} />Try simulation</a>
        </div>
        <p className="hero-note">{action.note}</p>
        <div className="hero-meta">
          {action.href !== '#downloads' && <a href="#downloads">All downloads</a>}
          <a href="https://github.com/tatheer583/nexora.ai" target="_blank" rel="noopener noreferrer">GitHub <ArrowUpRight size={13} /></a>
        </div>
      </div>
      <ProductGallery />
      <ul className="hero-facts">
        <li><HardDrive size={14} />Local SQLite</li>
        <li><ShieldCheck size={14} />Manual approval</li>
        <li><Check size={14} />Apache-2.0 source</li>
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
      className={`min-w-0 rounded-xl p-5 flex flex-col gap-3.5 studio-card ${
        detected === 'windows-x64' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-white">Windows Desktop</h3>
          <p className="text-[11.5px] text-zinc-400 mt-0.5 font-mono">
            v{manifest.latestVersion} · x64 .exe · {win.sizeLabel} · Unsigned
          </p>
        </div>
        {detected === 'windows-x64' && (
          <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-zinc-100 text-zinc-950 font-semibold shrink-0">
            Recommended
          </span>
        )}
      </div>

      {win.available && win.downloadUrl && win.sha256 && (
        <a
          href={win.downloadUrl}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm bg-zinc-100 text-zinc-950 hover:bg-white transition"
        >
          <Download className="w-4 h-4" />
          Download .exe
        </a>
      )}

      {win.sha256 && (
        <div className="p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10.5px] font-mono text-emerald-400">SHA-256</span>
            <button
              type="button"
              onClick={() => void copyValue('win-sha', win.sha256!)}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
            >
              {copiedKey === 'win-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copyLabel('win-sha')}
            </button>
          </div>
          <code className="block text-[10.5px] font-mono text-zinc-400 break-all">{win.sha256}</code>
        </div>
      )}

      <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
          <span>Verify hash &amp; SmartScreen notes</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2.5 space-y-2 leading-relaxed">
          <p className="text-amber-300/90">Unsigned preview: SmartScreen may prompt. Keep Defender enabled and verify SHA-256.</p>
          <div className="p-2 rounded bg-[#08080a] border border-white/[0.08] font-mono text-[10.5px] text-zinc-200 break-all">
            Get-FileHash .\{win.fileName} -Algorithm SHA256
          </div>
          <p>{win.requirements}</p>
        </div>
      </details>
    </article>
  );

  const linuxCard = (
    <article
      key="linux"
      className={`min-w-0 rounded-xl p-5 flex flex-col gap-3.5 studio-card ${
        detected === 'linux' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-white">Linux Desktop</h3>
          <p className="text-[11.5px] text-zinc-400 mt-0.5 font-mono">
            v{manifest.cli.version} · x64 .deb · {linux.sizeLabel} · Unsigned
          </p>
        </div>
        {detected === 'linux' && (
          <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-zinc-100 text-zinc-950 font-semibold shrink-0">
            Recommended
          </span>
        )}
      </div>

      {linux.available && linux.downloadUrl && linux.sha256 && (
        <a
          href={linux.downloadUrl}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm bg-zinc-100 text-zinc-950 hover:bg-white transition"
        >
          <Download className="w-4 h-4" />
          Download .deb
        </a>
      )}

      {linux.sha256 && (
        <div className="p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10.5px] font-mono text-emerald-400">SHA-256 (.deb)</span>
            <button
              type="button"
              onClick={() => void copyValue('deb-sha', linux.sha256!)}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
            >
              {copiedKey === 'deb-sha' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copyLabel('deb-sha')}
            </button>
          </div>
          <code className="block text-[10.5px] font-mono text-zinc-400 break-all">{linux.sha256}</code>
        </div>
      )}

      <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
          <span>Portable .tar.gz &amp; install notes</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2.5 space-y-2.5 leading-relaxed">
          {linuxTar && (
            <div className="p-2.5 rounded bg-[#08080a] border border-white/[0.08] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-200 font-medium">{linuxTar.label} ({linuxTar.sizeLabel})</span>
                <a href={linuxTar.downloadUrl} className="inline-flex items-center gap-1 text-zinc-100 underline underline-offset-2 hover:text-white">
                  <Download className="w-3 h-3" />
                  Download
                </a>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono">
                <span className="text-emerald-400">SHA-256</span>
                <button type="button" onClick={() => void copyValue('tar-sha', linuxTar.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                  {copyLabel('tar-sha')}
                </button>
              </div>
              <code className="block text-[10.5px] font-mono text-zinc-400 break-all">{linuxTar.sha256}</code>
            </div>
          )}
          <div className="p-2 rounded bg-[#08080a] border border-white/[0.08] font-mono text-[10.5px] text-zinc-200 break-all space-y-1">
            <div>sha256sum {linux.fileName}</div>
            <div>sudo apt install ./{linux.fileName}</div>
          </div>
          <p>Checked on Ubuntu 22.04 (Xvfb + GNOME Keyring). Wayland and KWallet remain unverified.</p>
        </div>
      </details>
    </article>
  );

  const cliCard = (
    <article
      key="cli"
      id="cli"
      className={`min-w-0 rounded-xl p-5 studio-card flex flex-col gap-3.5 ${
        detected === 'macos' ? 'border-white/30' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-zinc-300" />
            Terminal CLI
          </h3>
          <p className="text-[11.5px] text-zinc-400 mt-0.5 font-mono">
            Cross-platform · Node 22.14+
          </p>
        </div>
        <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 shrink-0">
          v{cli.version}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <a
          href={cli.windowsZip.downloadUrl}
          className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] hover:border-white/25 transition text-xs"
        >
          <div>
            <div className="text-white font-medium">Windows .zip</div>
            <div className="text-[10.5px] font-mono text-zinc-500">{cli.windowsZip.sizeLabel}</div>
          </div>
          <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </a>
        <a
          href={cli.unixTarball.downloadUrl}
          className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] hover:border-white/25 transition text-xs"
        >
          <div>
            <div className="text-white font-medium">macOS / Linux</div>
            <div className="text-[10.5px] font-mono text-zinc-500">{cli.unixTarball.sizeLabel}</div>
          </div>
          <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </a>
      </div>

      <details className="group text-xs text-zinc-300">
        <summary className="min-h-10 flex items-center justify-between gap-2 cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
          <span>Install script</span>
          <ChevronDown className="size-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-1.5 rounded-lg bg-[#08080a] border border-white/[0.08] overflow-hidden">
          <div className="flex flex-wrap gap-1 items-center justify-between px-2.5 py-1.5 border-b border-white/[0.08] bg-[#0f0f13]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCliTab('windows')}
                aria-pressed={cliTab === 'windows'}
                className={`min-h-9 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${
                  cliTab === 'windows' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Windows
              </button>
              <button
                type="button"
                onClick={() => setCliTab('unix')}
                aria-pressed={cliTab === 'unix'}
                className={`min-h-9 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${
                  cliTab === 'unix' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                macOS / Linux
              </button>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(commandKey, cliSnippet)}
              className="inline-flex items-center gap-1 min-h-9 px-2 py-1 rounded text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              {copiedKey === commandKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span role="status">{copyLabel(commandKey)}</span>
            </button>
          </div>
          <pre className="p-2.5 text-[11px] font-mono text-zinc-100 whitespace-pre-wrap break-all leading-relaxed">
            <code>{cliSnippet}</code>
          </pre>
        </div>
        <p className="mt-2 text-[11px] text-zinc-400">
          <a
            className="text-zinc-200 underline underline-offset-2 hover:text-white"
            target="_blank"
            rel="noopener noreferrer"
            href={'https://github.com/tatheer583/nexora.ai/blob/main/public/install.' + (cliTab === 'windows' ? 'ps1' : 'sh')}
          >
            Inspect {cliTab === 'windows' ? 'install.ps1' : 'install.sh'}
          </a>{' '}before running. Verifies SHA-256 before extraction.
        </p>
      </details>

      <details className="group mt-auto border-t border-white/[0.08] pt-3 text-xs text-zinc-400">
        <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
          <span>CLI checksums &amp; {CLI_COMMANDS.length} commands</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2.5 space-y-2.5">
          <div className="space-y-1.5 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.08] font-mono text-[10.5px]">
            <div className="flex items-center justify-between">
              <span className="text-emerald-400">Windows .zip</span>
              <button type="button" onClick={() => void copyValue('cli-zip', cli.windowsZip.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                {copyLabel('cli-zip')}
              </button>
            </div>
            <code className="block text-zinc-400 break-all">{cli.windowsZip.sha256}</code>
            <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
              <span className="text-emerald-400">Unix .tar.gz</span>
              <button type="button" onClick={() => void copyValue('cli-tar', cli.unixTarball.sha256)} className="text-zinc-400 hover:text-white cursor-pointer">
                {copyLabel('cli-tar')}
              </button>
            </div>
            <code className="block text-zinc-400 break-all">{cli.unixTarball.sha256}</code>
          </div>

          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            <p className="text-[11px] text-zinc-400 px-1 pb-1">
              Commands marked &ldquo;source build&rdquo; are available on <code className="text-zinc-300">main</code> and scheduled for the next preview release.
            </p>
            {CLI_COMMANDS.map((item) => (
              <div key={item.cmd} className="p-2 rounded bg-[#08080a] border border-white/[0.06]">
                <code className="text-[10.5px] font-mono text-zinc-100 block break-words">{item.cmd}</code>
                <p className="text-[11px] text-zinc-400 mt-0.5">{item.summary}</p>
              </div>
            ))}
          </div>
          <a
            href={`${import.meta.env.BASE_URL}community-manifest.json`}
            download="community-manifest.json"
            className="inline-flex py-1.5 text-xs text-zinc-200 underline underline-offset-2 hover:text-white"
          >
            Download community-manifest.json
          </a>
        </div>
      </details>
    </article>
  );

  const orderedCards = detected === 'linux' ? [linuxCard, cliCard, windowsCard]
    : detected === 'macos' ? [cliCard, windowsCard, linuxCard]
    : [windowsCard, linuxCard, cliCard];

  return (
    <section id="downloads" className="py-14 sm:py-18 studio-band border-b border-white/[0.08]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <p className="section-kicker">04 / Downloads · Manual installs</p>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
              Install Nexora
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={manifest.releaseTagUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/25 transition font-medium"
            >
              <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
              Windows {manifest.tag}
            </a>
            <a
              href={manifest.checksumsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg studio-surface text-zinc-200 hover:text-white hover:border-white/25 transition font-mono"
            >
              Windows SHA-256
            </a>
            <a href={manifest.linuxCliChecksumsUrl} className="rounded-lg studio-surface px-3 py-1.5 font-mono text-zinc-200 hover:text-white">
              Linux &amp; CLI SHA-256
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {orderedCards}
        </div>

        {/* Single calm licensing & scope strip */}
        <div className="mt-4 rounded-xl studio-surface p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <a
              href="https://github.com/tatheer583/nexora.ai/blob/v1.0.2-preview.10/COMMUNITY_LICENSE_SCOPE.md"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-200 hover:text-white underline underline-offset-2"
            >
              Apache-2.0 source
            </a>
            <a
              href={manifest.ffmpegNotice?.noticesUrl || 'https://github.com/tatheer583/nexora.ai/releases/download/v1.0.2-preview.10/THIRD_PARTY_NOTICES.md'}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white"
            >
              Third-Party Notices
            </a>
            {manifest.ffmpegNotice && (
              <a
                href={manifest.ffmpegNotice.sourceArchiveUrl}
                className="text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
              >
                LGPL-2.1 FFmpeg source ({manifest.ffmpegNotice.sourceArchiveSizeLabel})
              </a>
            )}
            <a href="?mobile" className="hover:text-white">
              Phone tasks (?mobile)
            </a>
          </div>
          <span className="font-mono text-[11px] text-zinc-500">Manual updates · Unsigned preview</span>
        </div>

        <details className="mt-3 rounded-xl studio-surface p-3.5 text-xs text-zinc-400 group">
          <summary className="flex items-center justify-between cursor-pointer text-zinc-300 hover:text-white font-medium select-none">
            <span>Planned platforms, preview scope &amp; FFmpeg SHA-256</span>
            <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3 pt-3 border-t border-white/[0.08] grid md:grid-cols-3 gap-4 leading-relaxed">
            <div>
              <div className="text-zinc-200 font-medium mb-1">Preview Scope</div>
              <p>
                Manual manifests for <a href={manifest.windowsManifestUrl} className="text-zinc-200 underline">Windows</a> and <a href={manifest.communityManifestUrl} className="text-zinc-200 underline">Linux &amp; CLI</a>.
                {' '}Windows Preview 10 adds opt-in providers. Approved requests can share context and incur charges. Live access and Ollama are unverified. Colab is JSON-only.
              </p>
            </div>
            <div>
              <div className="text-zinc-200 font-medium mb-1">Planned Platforms</div>
              <p>macOS Desktop and Windows ARM64 Desktop are planned. Use the Terminal CLI on macOS today.</p>
            </div>
            <div>
              <div className="text-zinc-200 font-medium mb-1">FFmpeg Source SHA-256</div>
              {manifest.ffmpegNotice && (
                <code className="block font-mono text-[10.5px] text-zinc-300 break-all">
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
