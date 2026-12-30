import esbuild from 'esbuild';
import path from 'node:path';

// Bundle a single trusted entry into the existing main and CLI binaries.
// Neither work orders nor employees can supply executable code.
export async function teamWorker() {
  const result = await esbuild.build({
    absWorkingDir:path.resolve(import.meta.dirname,'..'),
    entryPoints:[path.resolve(import.meta.dirname,'main/team/worker.ts')],
    bundle:true, platform:'node', format:'esm', target:'node22', write:false, minify:true,
  });
  return JSON.stringify(Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
