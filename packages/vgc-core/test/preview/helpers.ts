import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parsePaste} from '../../src';

const paste = readFileSync(resolve(__dirname, '../../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
/** Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago. */
export const mySets = parsePaste(paste).sets;
/** The six opponents M5's tests use. */
export const OPP6 = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
