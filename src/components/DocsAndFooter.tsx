import { navigateTabs, useCopyFeedback } from './interaction';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Check, ChevronDown, Copy, Search, Shield } from 'lucide-react';
import { DOC_ARTICLES, FAQ_ITEMS, type DocArticle, type ReleasesManifest } from '../data/siteData';

type ResourceTab = 'docs' | 'faq' | 'changelog';

function currentResource(): ResourceTab | undefined {
  const tab = window.location.hash.slice(1).toLowerCase();
  if (tab === 'faq' || tab === 'docs' || tab === 'changelog') return tab;
}

const REPO_DOC_LINKS = [
  { label: 'CLI Reference', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/cli-command-reference.md' },
  { label: 'Security Architecture', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/security-architecture.md' },
  { label: 'SHA-256 Guide', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/CHECKSUM_VERIFICATION.md' },
  { label: 'Windows SmartScreen', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/WINDOWS_SMARTSCREEN.md' },
  { label: 'Linux Install', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/LINUX_INSTALL.md' },
  { label: 'Local Ollama', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/models-local-ollama.md' },
];

export const ResourcesHubSection: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  const [activeTab, setActiveTab] = useState<ResourceTab>(() => currentResource() ?? 'faq');
  const [query, setQuery] = useState('');
  const [selectedDocId, setSelectedDocId] = useState(DOC_ARTICLES[0].id);
  const { copyValue, copyLabel, copiedKey } = useCopyFeedback();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const syncHash = () => {
      const tab = currentResource();
      if (tab) setActiveTab(tab);
    };
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
    };
  }, []);

  function selectTab(tab: ResourceTab) {
    setActiveTab(tab);
    if (currentResource() !== tab) window.history.pushState(null, '', '#' + tab);
  }

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_ARTICLES;
    return DOC_ARTICLES.filter(
      (t: DocArticle) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.body.some((b: string) => b.toLowerCase().includes(q)),
    );
  }, [query]);

  const activeDoc = filteredDocs.find((t: DocArticle) => t.id === selectedDocId) ?? filteredDocs[0];
  const latestRelease = manifest.changelog[0];
  const earlierReleases = manifest.changelog.slice(1);

  return (
    <section id="docs" className="py-16 sm:py-20 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08] lazy-section">
      <span id="faq" className="sr-only" aria-hidden="true" />
      <span id="changelog" className="sr-only" aria-hidden="true" />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Help &amp; Docs</p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] mt-1 text-white">
            Questions, guides &amp; release notes
          </h2>
        </div>

        {/* Friendly Pill Tab Bar */}
        <div role="tablist" onKeyDown={navigateTabs} aria-label="Documentation sections" className="inline-flex p-1 rounded-xl studio-surface self-start sm:self-auto">
          {(
            [
              { id: 'faq', label: `FAQ (${FAQ_ITEMS.length})` },
              { id: 'docs', label: `Guides (${DOC_ARTICLES.length})` },
              { id: 'changelog', label: 'Release History' },
            ] as Array<{ id: ResourceTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              id={'resource-' + tab.id}
              aria-controls="resource-panel"
              onClick={() => selectTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-indigo-500 text-white font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick External Repo Guides */}
      <div className="mb-6 flex flex-wrap gap-2 text-xs">
        {REPO_DOC_LINKS.map((item) => (
          <a
            key={item.label}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg studio-surface text-zinc-300 hover:text-white hover:border-white/20 transition"
          >
            <span>{item.label}</span>
            <ArrowUpRight className="w-3 h-3 text-zinc-500" />
          </a>
        ))}
      </div>

      <div role="tabpanel" id="resource-panel" aria-labelledby={'resource-' + activeTab}>
      {activeTab === 'faq' && (
        <div className="max-w-3xl space-y-2.5">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            const panelId = `faq-panel-${idx}`;
            return (
              <div key={item.q} className="rounded-xl studio-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 p-4 text-left cursor-pointer hover:bg-white/[0.02]"
                >
                  <span className="text-sm font-medium text-white">{item.q}</span>
                  <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div id={panelId} className="px-4 pb-4 text-sm text-zinc-300 leading-relaxed border-t border-white/[0.06] pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Searchable Guides */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="min-w-0 lg:col-span-4 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search guides…"
                aria-label="Search documentation guides"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#111319] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-indigo-400/60"
              />
            </div>

            {query.trim() && (
              <p role="status" className="text-[11px] text-zinc-400 px-1">
                {filteredDocs.length} matching {filteredDocs.length === 1 ? 'guide' : 'guides'}
              </p>
            )}

            <div className="space-y-1 max-h-[360px] overflow-y-auto pr-1">
              {filteredDocs.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  aria-current={activeDoc?.id === topic.id ? 'true' : undefined}
                  onClick={() => setSelectedDocId(topic.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                    activeDoc?.id === topic.id
                      ? 'bg-indigo-500/15 border-indigo-400/45 text-white'
                      : 'bg-[#111319] border-white/[0.06] text-zinc-400 hover:text-white hover:border-white/15'
                  }`}
                >
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">{topic.category}</div>
                  <div className="text-xs font-medium mt-0.5">{topic.title}</div>
                </button>
              ))}
            </div>
          </div>

          {!activeDoc ? (
            <p role="status" className="lg:col-span-8 text-sm text-zinc-300 py-2">
              No matching guides. Try a different search or{' '}
              <button type="button" className="underline" onClick={() => setQuery('')}>clear the search</button>.
            </p>
          ) : (
          <article className="min-w-0 lg:col-span-8 p-5 sm:p-6 rounded-2xl studio-card space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-indigo-300 font-medium">
              <BookOpen className="w-3.5 h-3.5" />
              <span>{activeDoc.category}</span>
            </div>
            <h3 className="text-xl font-semibold tracking-tight text-white">{activeDoc.title}</h3>
            <p className="text-sm text-zinc-200">{activeDoc.summary}</p>
            <div className="space-y-2.5 pt-1">
              {activeDoc.body.map((para, i) => (
                <p key={i} className="text-sm text-zinc-400 leading-relaxed">{para}</p>
              ))}
            </div>
            {activeDoc.code && (
              <div className="mt-3 rounded-xl bg-[#090a0f] border border-white/[0.08] overflow-hidden">
                <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.08] bg-[#12141c]">
                  <span className="text-[11px] font-mono text-zinc-400">Command</span>
                  <button
                    type="button"
                    onClick={() => void copyValue(activeDoc.id, activeDoc.code!)}
                    className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {copiedKey === activeDoc.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copyLabel(activeDoc.id)}
                  </button>
                </div>
                <pre className="p-3.5 text-xs font-mono text-sky-200 whitespace-pre-wrap break-all">
                  <code>{activeDoc.code}</code>
                </pre>
              </div>
            )}
          </article>
          )}
        </div>
      )}

      {/* Tab 3: Release History */}
      {activeTab === 'changelog' && (
        <div className="max-w-3xl space-y-4">
          {latestRelease && (
            <div className="p-5 rounded-2xl studio-card">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-white">v{latestRelease.version}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-200 border border-indigo-400/30">
                    Current Preview
                  </span>
                </div>
                <span className="text-xs text-zinc-400">
                  {latestRelease.date} · {latestRelease.status}
                </span>
              </div>
              <ul className="space-y-2 text-sm text-zinc-300 list-disc list-inside">
                {latestRelease.highlights.map((h, i) => (
                  <li key={i} className="leading-relaxed">{h}</li>
                ))}
              </ul>
            </div>
          )}

          {earlierReleases.length > 0 && (
            <details className="rounded-xl studio-surface p-4 group">
              <summary className="flex items-center justify-between cursor-pointer text-xs font-medium text-zinc-200 hover:text-white select-none">
                <span>Earlier preview releases ({earlierReleases.length} archived)</span>
                <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-2.5">
                {earlierReleases.map((rel) => (
                  <div key={rel.version} className="p-3.5 rounded-xl bg-[#090a0f] border border-white/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-xs font-mono">
                      <span className="text-zinc-200 font-semibold">v{rel.version}</span>
                      <span className="text-zinc-500">{rel.date} · {rel.status}</span>
                    </div>
                    <ul className="space-y-1 text-xs text-zinc-400 list-disc list-inside">
                      {rel.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      </div>
    </section>
  );
};

export const Footer: React.FC<{ manifest: ReleasesManifest }> = ({ manifest }) => {
  return (
    <footer className="py-10 max-w-6xl mx-auto px-4 sm:px-6 text-xs text-zinc-400">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-lg bg-white text-black font-extrabold inline-flex items-center justify-center text-sm shrink-0">
            N
          </span>
          <div>
            <div className="text-white font-semibold">{manifest.product} · {manifest.company}</div>
            <div className="text-zinc-500 mt-0.5">
              Operated by Muhammad Tatheer (Pakistan) · Apache-2.0 Community Source
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a href={manifest.releasesUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">
            Releases
          </a>
          <a href="?mobile" className="hover:text-white">
            Phone tasks
          </a>
          <a href={`${import.meta.env.BASE_URL}releases.json`} className="font-mono hover:text-white">
            releases.json
          </a>
          <a href={`${import.meta.env.BASE_URL}community-manifest.json`} className="font-mono hover:text-white">
            community-manifest.json
          </a>
          <a href={`${import.meta.env.BASE_URL}update-manifest.json`} className="font-mono hover:text-white">
            update-manifest.json (legacy)
          </a>
          <a
            href="https://github.com/tatheer583/nexora.ai/blob/main/COMMUNITY_LICENSE_SCOPE.md"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white"
          >
            License
          </a>
          <a
            href="https://github.com/tatheer583/nexora.ai/blob/main/TRADEMARKS.md"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white"
          >
            Trademarks
          </a>
          <a
            href="https://github.com/tatheer583/nexora.ai/blob/main/SECURITY.md"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white inline-flex items-center gap-1"
          >
            <Shield className="w-3.5 h-3.5" /> Security
          </a>
          <a
            href="https://github.com/tatheer583/nexora.ai/blob/main/PRIVACY.md"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white"
          >
            Privacy
          </a>
        </div>
      </div>
    </footer>
  );
};
