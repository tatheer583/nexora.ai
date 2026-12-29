import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Download, Menu, X } from 'lucide-react';
import { FeaturesSection } from './components/CliAndFeatures';
import { DownloadsSection, HeroSection } from './components/HeroAndDownloads';
import { HowItWorksSection, InteractiveDemoSection } from './components/InteractiveDemo';
import { ResourcesHubSection, Footer } from './components/DocsAndFooter';

const PRIMARY_NAV = [
  { label: 'Overview', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Downloads', href: '#downloads' },
  { label: 'Docs', href: '#docs' },
];

export const App: React.FC = () => {
  // Vite embeds public/releases.json alongside the UI. A stale CDN response must
  // never replace these checksums or point an installer at another release.
  const manifest = __INITIAL_RELEASES_MANIFEST__;
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    // The browser can resolve a fragment before the React tree is mounted.
    // All landing-page sections mount together, including the guides and demo.
    const id = window.location.hash.slice(1);
    if (!id) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMobileOpen(false);
      menuButton.current?.focus();
    };
    const leaveHeader = (event: Event) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) {
        setMobileOpen(false);
      }
    };
    const desktop = window.matchMedia('(min-width: 48rem)');
    const closeOnResize = () => { if (desktop.matches) setMobileOpen(false); };
    window.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', leaveHeader);
    document.addEventListener('focusin', leaveHeader);
    desktop.addEventListener('change', closeOnResize);
    return () => {
      window.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', leaveHeader);
      document.removeEventListener('focusin', leaveHeader);
      desktop.removeEventListener('change', closeOnResize);
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-[#08080a] text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-white focus:text-black focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>

      {/* Minimal T3-style sticky navigation bar */}
      <header ref={header} className="fixed top-0 inset-x-0 z-50 bg-[#08080a]/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <a onClick={() => setMobileOpen(false)} href="#home" className="flex items-center gap-2.5 font-semibold text-white tracking-tight text-sm shrink-0">
            <span className="wordmark-tile" aria-hidden="true">N</span>
            <span className="text-[15px] tracking-[-0.02em]">Nexora AI</span>
            <span className="hidden lg:inline-block font-mono text-[11px] text-zinc-500 border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 rounded">
              Windows v{manifest.latestVersion}
            </span>
          </a>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-7 text-[13px] text-zinc-400">
            {PRIMARY_NAV.map((item) => (
              <a key={item.href} href={item.href} className="hover:text-white transition-colors">
                {item.label}
              </a>
            ))}
            <a
              href="https://github.com/tatheer583/nexora.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-white transition-colors"
            >
              GitHub
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-2">
            <a
              href="#downloads"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-zinc-100 text-zinc-950 hover:bg-white transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </div>

          <div className="flex md:hidden items-center gap-2">
            <a
              onClick={() => setMobileOpen(false)}
              href="#downloads"
              className="inline-flex min-h-10 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-zinc-100 text-zinc-950"
            >
              <Download size={14} /> Downloads
            </a>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              ref={menuButton}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              aria-controls={mobileOpen ? 'mobile-nav-drawer' : undefined}
              className="grid place-items-center size-11 rounded-lg border border-white/[0.12] bg-white/[0.04] text-white cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="mobile-panel md:hidden px-4 pb-4 pt-2 bg-[#0d0d11] border-b border-white/[0.08] space-y-2 text-sm"
          >
            <div className="flex flex-col gap-1">
              {PRIMARY_NAV.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-2.5 rounded-lg text-zinc-200 hover:text-white hover:bg-white/[0.06]"
                >
                  {item.label}
                </a>
              ))}
              <a
                href="https://github.com/tatheer583/nexora.ai"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-lg text-zinc-200 hover:text-white hover:bg-white/[0.06] inline-flex items-center justify-between"
              >
                <span>GitHub</span>
                <ArrowUpRight className="w-4 h-4 text-zinc-400" />
              </a>
            </div>

            <div className="pt-2.5 border-t border-white/[0.08] flex flex-wrap gap-2 px-1 text-xs text-zinc-300">
              <a href="#demo" onClick={() => setMobileOpen(false)} className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]">
                Interactive Demo
              </a>
              <a href="#cli" onClick={() => setMobileOpen(false)} className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]">
                Terminal CLI
              </a>
              <a href="#changelog" onClick={() => setMobileOpen(false)} className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]">
                What&apos;s New
              </a>
              <a href="#faq" onClick={() => setMobileOpen(false)} className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]">
                FAQ
              </a>
              <a href="?mobile" onClick={() => setMobileOpen(false)} className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]">
                Phone tasks
              </a>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content">
        <HeroSection manifest={manifest} />
        <FeaturesSection />
        <HowItWorksSection />
        <InteractiveDemoSection />
        <DownloadsSection manifest={manifest} />
        <ResourcesHubSection manifest={manifest} />
      </main>
      <Footer manifest={manifest} />
    </div>
  );
};
