import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {buildLegalList} from './legal-list';

const RAW = 'https://raw.githubusercontent.com/smogon/pokemon-showdown/master/';
const OUT = resolve(__dirname, '../../packages/vgc-core/data');

async function get(path: string): Promise<string> {
  const r = await fetch(RAW + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.text();
}

async function main() {
  const [fd, dex] = await Promise.all([get('data/mods/champions/formats-data.ts'), get('data/pokedex.ts')]);
  const legal = buildLegalList(fd, dex, 'smogon/pokemon-showdown master: data/mods/champions/formats-data.ts + data/pokedex.ts (Flat Rules)');
  writeFileSync(resolve(OUT, 'legal-mD.json'), JSON.stringify(legal, null, 1));
  console.log(`legal species: ${legal.species.length}`);
  console.log(`not in calc gen 0 (${legal.unresolved.length}): ${legal.unresolved.join(', ')}`);
}
main().catch(e => { console.error(e); process.exit(1); });
