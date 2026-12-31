// Times every unit of the turn job under `node --jitless`, which is closer to the device than Node with its JIT.
// Usage: npx tsx tools/stepped/units.ts
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {build} from 'esbuild';

const root = resolve(__dirname, '../..');

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'vgc-units-'));
  const out = join(dir, 'units.js');
  await build({
    entryPoints: [join(root, 'tools/stepped/units-measure.ts')], bundle: true, outfile: out, format: 'cjs', platform: 'node',
    target: 'es2021', logLevel: 'error', define: {__dirname: JSON.stringify(join(root, 'tools/stepped/test'))},
  });
  try {
    execFileSync('node', ['--jitless', out], {stdio: 'inherit'});
  } finally {
    rmSync(dir, {recursive: true});
  }
}

void main();
