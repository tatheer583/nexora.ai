import { navigateTabs, useCopyFeedback } from './interaction';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy, Search, Shield } from 'lucide-react';
import { DOC_ARTICLES, FAQ_ITEMS, type DocArticle, type ReleasesManifest } from '../data/siteData';

type ResourceTab = 'docs' | 'faq' | 'changelog';

function currentResource(): ResourceTab | undefined {
  const tab = window.location.hash.slice(1).toLowerCase();
  if (tab === 'faq' || tab === 'docs' || tab === 'changelog') return tab;
}

const REPO_DOC_LINKS = [
  { label: 'CLI Reference', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/cli-command-reference.md' },
  { label: 'Security', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/security-architecture.md' },
  { label: 'SHA-256 Guide', href: 'https://github.com/tatheer583/nexora.ai/blob/main/docs/CHECKSUM_VERIFICATION.md' },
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
    <section id="docs" className="py-14 sm:py-18 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <span id="faq" className="sr-only" aria-hidden="true" />
      <span id="changelog" className="sr-only" aria-hidden="true" />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p className="section-kicker">05 / Docs</p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
            Docs &amp; FAQ
          </h2>
        </div>

        <div role="tablist" onKeyDown={navigateTabs} aria-label="Documentation sections" className="inline-flex p-1 rounded-lg bg-[#0d0d11] border border-white/[0.08] self-start sm:self-auto">
          {(
            [
              { id: 'faq', label: 'FAQ' },
              { id: 'docs', label: 'Guides' },
              { id: 'changelog', label: 'Changelog' },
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
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-zinc-100 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-2 text-xs">
        {REPO_DOC_LINKS.map((item) => (
          <a
            key={item.label}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md studio-surface text-zinc-300 hover:text-white hover:border-white/25 transition"
          >
            <span>{item.label}</span>
            <ArrowUpRight className="w-3 h-3 text-zinc-500" />
          </a>
        ))}
      </div>

      <div role="tabpanel" id="resource-panel" aria-labelledby={'resource-' + activeTab}>
        {activeTab === 'faq' && (
          <div className="max-w-3xl divide-y divide-white/[0.08] rounded-xl border border-white/[0.08] bg-[#0c0c10] overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              const panelId = `faq-panel-${idx}`;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 px-4 py-3.5 text-left cursor-pointer hover:bg-white/[0.02]"
                  >
                    <span className="text-sm font-medium text-white">{item.q}</span>
                    <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div id={panelId} className="px-4 pb-4 text-sm text-zinc-400 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'docs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="min-w-0 lg:col-span-4 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search guides…"
                  aria-label="Search documentation guides"
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0d0d11] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-white/35"
                />
              </div>

              {query.trim() && (
                <p role="status" className="text-[11px] font-mono text-zinc-400 px-1">
                  {filteredDocs.length} matching {filteredDocs.length === 1 ? 'guide' : 'guides'}
                </p>
              )}

              <div className="space-y-1 max-h-[340px] overflow-y-auto pr-1">
                {filteredDocs.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    aria-current={activeDoc?.id === topic.id ? 'true' : undefined}
                    onClick={() => setSelectedDocId(topic.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition cursor-pointer ${
                      activeDoc?.id === topic.id
                        ? 'bg-white/[0.08] border-white/25 text-white'
                        : 'bg-[#0e0e12] border-white/[0.06] text-zinc-400 hover:text-white hover:border-white/15'
                    }`}
                  >
                    <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{topic.category}</div>
                    <div className="text-xs font-medium mt-0.5">{topic.title}</div>
                  </button>
                ))}
              </div>
            </div>

            {!activeDoc ? (
              <p role="status" className="lg:col-span-8 text-sm text-zinc-300 py-2">
                No matching guides.{' '}
                <button type="button" className="underline" onClick={() => setQuery('')}>Clear search</button>.
              </p>
            ) : (
              <article className="min-w-0 lg:col-span-8 p-5 rounded-xl studio-card space-y-3">
                <div className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider">{activeDoc.category}</div>
                <h3 className="text-lg font-semibold tracking-tight text-white">{activeDoc.title}</h3>
                <p className="text-sm text-zinc-200">{activeDoc.summary}</p>
                <div className="space-y-2">
                  {activeDoc.body.map((para, i) => (
                    <p key={i} className="text-sm text-zinc-400 leading-relaxed">{para}</p>
                  ))}
                </div>
                {activeDoc.code && (
                  <div className="mt-2 rounded-lg bg-[#08080a] border border-white/[0.08] overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.08] bg-[#0f0f13]">
                      <span className="text-[11px] font-mono text-zinc-400">Shell</span>
                      <button
                        type="button"
                        onClick={() => void copyValue(activeDoc.id, activeDoc.code!)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white cursor-pointer"
                      >
                        {copiedKey === activeDoc.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copyLabel(activeDoc.id)}
                      </button>
                    </div>
                    <pre className="p-3 text-xs font-mono text-zinc-100 whitespace-pre-wrap break-all">
                      <code>{activeDoc.code}</code>
                    </pre>
                  </div>
                )}
              </article>
            )}
          </div>
        )}

        {activeTab === 'changelog' && (
          <div className="max-w-3xl space-y-3.5">
            {latestRelease && (
              <div className="p-5 rounded-xl studio-card">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-white">v{latestRelease.version}</span>
                    <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-zinc-100 text-zinc-950 font-semibold">
                      Latest
                    </span>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">
                    {latestRelease.date}
                  </span>
                </div>
                <ul className="space-y-1.5 text-sm text-zinc-300 list-disc list-inside">
                  {latestRelease.highlights.map((h, i) => (
                    <li key={i} className="leading-relaxed">{h}</li>
                  ))}
                </ul>
              </div>
            )}

            {earlierReleases.length > 0 && (
              <details className="rounded-xl studio-surface p-3.5 group">
                <summary className="flex items-center justify-between cursor-pointer text-xs font-medium text-zinc-300 hover:text-white select-none">
                  <span>Earlier previews ({earlierReleases.length})</span>
                  <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-2">
                  {earlierReleases.map((rel) => (
                    <div key={rel.version} className="p-3 rounded-lg bg-[#08080a] border border-white/[0.06]">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-xs font-mono">
                        <span className="text-zinc-200 font-semibold">v{rel.version}</span>
                        <span className="text-zinc-500">{rel.date}</span>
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
    <footer className="py-8 max-w-6xl mx-auto px-4 sm:px-6 text-xs text-zinc-400">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="wordmark-tile shrink-0" aria-hidden="true">N</span>
          <div>
            <span className="text-white font-semibold">{manifest.product}</span>
            <span className="text-zinc-500"> · Muhammad Tatheer · Apache-2.0 source</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a href={manifest.releasesUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">Releases</a>
          <a href="?mobile" className="hover:text-white">Phone tasks</a>
          <a href="https://github.com/tatheer583/nexora.ai/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-white">
            <Shield className="w-3.5 h-3.5" />Security
          </a>
          <a href="https://github.com/tatheer583/nexora.ai/blob/main/PRIVACY.md" target="_blank" rel="noopener noreferrer" className="hover:text-white">Privacy</a>
          <a href="https://github.com/tatheer583/nexora.ai/blob/main/COMMUNITY_LICENSE_SCOPE.md" target="_blank" rel="noopener noreferrer" className="hover:text-white">License</a>
          <a href="https://github.com/tatheer583/nexora.ai" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 hover:text-white">
            GitHub<ArrowUpRight className="w-3 h-3" />
          </a>
        </div>
      </div>
    </footer>
  );
};
