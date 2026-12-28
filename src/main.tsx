import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const Page = new URLSearchParams(location.search).has('mobile')
  ? React.lazy(() => import('./Mobile'))
  : React.lazy(() => import('./App').then(({ App }) => ({ default: App })));

class PageBoundary extends React.Component<React.PropsWithChildren> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="max-w-lg mx-auto py-16 px-6">
        <h1 className="text-2xl font-semibold" role="alert">Nexora couldn’t load this page</h1>
        <p className="my-4 text-zinc-300">Check your connection and reload the page. If you’re using phone tasks, keep your site data to preserve saved tasks.</p>
        <button className="px-4 py-3 bg-white text-black font-medium rounded-xl" onClick={() => location.reload()}>Reload page</button>
        <a className="block py-4 underline" href="https://github.com/tatheer583/nexora.ai/releases">View releases on GitHub</a>
      </main>
    );
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <PageBoundary>
        <React.Suspense fallback={<p className="p-6 text-zinc-300" role="status">Loading Nexora…</p>}>
          <Page />
        </React.Suspense>
      </PageBoundary>
    </React.StrictMode>,
  );
}
