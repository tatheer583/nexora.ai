import React, { Suspense, lazy, useEffect, useState } from 'react';
import { ArrowUpRight, Download, Menu, X } from 'lucide-react';
import { FeaturesSection } from './components/CliAndFeatures';
import { DownloadsSection, HeroSection } from './components/HeroAndDownloads';
import { FALLBACK_MANIFEST, type ReleasesManifest } from './data/siteData';

const WorkflowBundle = lazy(() =>
  import('./components/InteractiveDemo').then((m) => ({
    default: () => (
      <>
        <m.HowItWorksSection />
        <m.InteractiveDemoSection />
      </>
    ),
  })),
);

const DocsBundle = lazy(() =>
  import('./components/DocsAndFooter').then((m) => ({
    default: ({ manifest }: { manifest: ReleasesManifest }) => (
      <>
        <m.ResourcesHubSection manifest={manifest} />
        <m.Footer manifest={manifest} />
      </>
    ),
  })),
);

const PRIMARY_NAV = [
  { label: 'Product', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Downloads', href: '#downloads' },
  { label: 'Docs', href: '#docs' },
];

export const App: React.FC = () => {
  const [manifest, setManifest] = useState<ReleasesManifest>(
    typeof __INITIAL_RELEASES_MANIFEST__ !== 'undefined' ? __INITIAL_RELEASES_MANIFEST__ : FALLBACK_MANIFEST,
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const url = `${import.meta.env.BASE_URL}releases.json`;
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ReleasesManifest | null) => {
        if (data && data.latestVersion && data.desktop) {
          setManifest(data);
        }
      })
      .catch(() => {
        // Keep embedded build-time manifest when offline
      });
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-white focus:text-black focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>

      {/* Friendly, uncluttered sticky header */}
      <header className="fixed top-0 inset-x-0 z-50 bg-[#09090b]/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <a href="#home" className="flex items-center gap-2.5 font-semibold text-white tracking-tight text-sm shrink-0">
            <span className="w-7 h-7 rounded-lg bg-white text-black font-extrabold inline-flex items-center justify-center text-sm shadow-sm">
              N
            </span>
            <span>Nexora AI</span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[11px] font-medium text-indigo-300 border border-indigo-400/25 bg-indigo-500/10">
              v{manifest.latestVersion}
            </span>
          </a>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-7 text-[13.5px] text-zinc-400">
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
              <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            <a
              href="#downloads"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold bg-white text-black hover:bg-zinc-200 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </div>

          <div className="flex md:hidden items-center gap-2">
            <a
              href="#downloads"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-black"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              className="p-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-white cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="md:hidden px-4 pb-4 pt-2 bg-[#111319] border-b border-white/[0.08] space-y-2 text-sm"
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
        <Suspense fallback={<div className="py-12 text-center text-xs text-zinc-500">Loading walkthrough…</div>}>
          <WorkflowBundle />
        </Suspense>
        <DownloadsSection manifest={manifest} />
        <Suspense fallback={<div className="py-12 text-center text-xs text-zinc-500">Loading help center…</div>}>
          <DocsBundle manifest={manifest} />
        </Suspense>
      </main>
    </div>
  );
};
