import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const initialReleases = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'public', 'releases.json'), 'utf8'),
);

// Configured cleanly for GitHub Pages subpath: https://tatheer583.github.io/nexora.ai/
export default defineConfig({
  base: '/nexora.ai/',
  define: {
    __INITIAL_RELEASES_MANIFEST__: JSON.stringify(initialReleases),
  },
  plugins: [react(), tailwindcss()],
  // Restrict the development portal to its own source, including on Windows.
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.nexora-night/**', '**/*.db*', '**/Desktop/**', '**/CLI/**'] } },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
});
