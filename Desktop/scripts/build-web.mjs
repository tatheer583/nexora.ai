import fs from 'node:fs';
import path from 'node:path';
import { buildWebClient } from './team-web.mjs';

const root=path.resolve(import.meta.dirname,'..');
const dest=path.join(root,'web-dist');
fs.mkdirSync(dest,{recursive:true});
for (const [route, text] of Object.entries(await buildWebClient())) {
  fs.writeFileSync(path.join(dest, route === '/' ? 'index.html' : route.slice(1)), text);
}
console.log('Built private local web client in Desktop/web-dist');
