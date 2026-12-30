/** Writes COVERAGE.md at the repo root from the coverage registry (M7b D1). Run with `npm run coverage:report`. */
import {writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildReport} from '../packages/vgc-core/test/turn/coverage/report';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(root, 'COVERAGE.md'), buildReport());
console.log('wrote COVERAGE.md');
