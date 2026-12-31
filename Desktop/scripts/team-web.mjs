import path from 'node:path';
import esbuild from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const index = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Nexora · Local work orders</title>
<link rel="icon" href="data:,"><link rel="stylesheet" href="/team.css">
<script src="/team.js" defer></script></head>
<body><div id="app"></div><noscript>Enable JavaScript for local team controls.</noscript></body></html>
`;

// One in-memory build for both the CLI and the standalone browser check.
// Never read assets from a directory next to a downloaded CLI.
export async function buildWebClient() {
  const result = await esbuild.build({
    absWorkingDir:root, entryPoints:['src/team-ui/Browser.tsx'],
    platform:'browser', bundle:true, format:'iife', target:'es2022', minify:true,
    define:{'process.env.NODE_ENV':'"production"'}, outfile:'team.js',
    legalComments:'inline', sourcemap:false, write:false,
  });
  const files = { '/': index };
  for (const file of result.outputFiles) {
    const name = '/' + path.basename(file.path);
    if (!['/team.js','/team.css'].includes(name) || Object.hasOwn(files,name) || !file.text.length) {
      throw Error('Unexpected browser bundle output.');
    }
    files[name] = file.text;
  }
  if (Object.keys(files).length !== 3) throw Error('Incomplete browser client.');
  return files;
}
