import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const Page = new URLSearchParams(location.search).has('mobile')
  ? React.lazy(() => import('./Mobile'))
  : React.lazy(() => import('./App').then(({ App }) => ({ default: App })));

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <React.Suspense fallback={<p>Loading…</p>}><Page /></React.Suspense>
    </React.StrictMode>,
  );
}
