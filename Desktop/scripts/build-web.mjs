import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const root=path.resolve(import.meta.dirname,'..');
const dest=path.join(root,'web-dist');
fs.mkdirSync(dest,{recursive:true});
// Only these three static files may be served. No Vite dev server, API credentials
// or filesystem fallbacks are shipped in the browser bundle.
await esbuild.build({
  absWorkingDir:root,entryPoints:['src/team-ui/Browser.tsx'],
  platform:'browser',bundle:true,format:'iife',target:'es2022',minify:true,
  define:{'process.env.NODE_ENV':'"production"'},outfile:path.join(dest,'team.js'),
  legalComments:'inline',sourcemap:false,
});
fs.writeFileSync(path.join(dest,'index.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Nexora · Local work orders</title>
<link rel="icon" href="data:,"><link rel="stylesheet" href="/team.css">
<script src="/team.js" defer></script></head>
<body><div id="app"></div><noscript>Enable JavaScript for local team controls.</noscript></body></html>
`);
console.log('Built private local web client in Desktop/web-dist');
