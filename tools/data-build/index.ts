import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {buildLegalList} from './legal-list';
import {buildUsage, type Chaos} from './usage';

const RAW = 'https://raw.githubusercontent.com/smogon/pokemon-showdown/';
const SHA_RE = /^[0-9a-f]{40}$/;

/** SHOWDOWN_REF (a 40-char SHA) pins the build. Without it, resolve master's current head once and record it. */
async function resolveRef(): Promise<string> {
  const pinned = process.env.SHOWDOWN_REF;
  if (pinned) {
    if (!SHA_RE.test(pinned)) throw new Error('SHOWDOWN_REF must be a 40-character commit SHA');
    return pinned;
  }
  const j = JSON.parse(await getText('https://api.github.com/repos/smogon/pokemon-showdown/commits/master')) as {sha?: string};
  if (!j.sha || !SHA_RE.test(j.sha)) throw new Error('could not resolve the master commit SHA');
  return j.sha;
}
const OUT = resolve(__dirname, '../../packages/vgc-core/data');
const DEFAULT_MONTH = '2026-11';

async function getText(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

async function legal() {
  const ref = await resolveRef();
  const [fd, dex] = await Promise.all([getText(`${RAW}${ref}/data/mods/champions/formats-data.ts`), getText(`${RAW}${ref}/data/pokedex.ts`)]);
  const l = buildLegalList(fd, dex, 'smogon/pokemon-showdown: data/mods/champions/formats-data.ts + data/pokedex.ts (Flat Rules)', ref);
  writeFileSync(resolve(OUT, 'legal-mD.json'), JSON.stringify(l, null, 1));
  console.log(`showdown ref ${ref}\nlegal species: ${l.species.length}; not in calc gen 0 (${l.unresolved.length}): ${l.unresolved.join(', ')}`);
}

async function usage(month: string) {
  const url = `https://www.smogon.com/stats/${month}/chaos/gen9championsvgc2026regmc-1500.json`;
  const chaos = JSON.parse(await getText(url)) as Chaos;
  const u = buildUsage(chaos, month);
  const json = JSON.stringify(u);
  writeFileSync(resolve(OUT, 'usage-regmc.json'), json);
  const gz = gzipSync(json).length;
  console.log(`usage ${month}: ${Object.keys(u.species).length} species, ${(json.length / 1024).toFixed(0)} KB raw, ${(gz / 1024).toFixed(0)} KB gzip`);
  console.log(`not in calc gen 0 (${u.unresolved.length}): ${u.unresolved.join(', ')}`);
  if (gz > 300 * 1024) console.warn('WARNING: over the 300 KB gzip target');
}

async function main() {
  const [cmd = 'all', month = DEFAULT_MONTH] = process.argv.slice(2);
  if (cmd === 'legal' || cmd === 'all') await legal();
  if (cmd === 'usage' || cmd === 'all') await usage(month);
}
main().catch(e => { console.error(e); process.exit(1); });
