// Regenerates fixtures/calc-cases/cases.json from the installed @smogon/calc.
// These are regression snapshots of the library, not independent references: when
// tools/update-calc.sh pulls a new master, a diff here shows which results moved.
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {calcDamage, clearCalcCache, type CalcMon, type DamageOptions, type FieldState} from '../../packages/vgc-core/src';

const mon = (species: string, nature: string, ability: string, statPoints: CalcMon['statPoints'], extra: Partial<CalcMon> = {}): CalcMon =>
  ({species, nature, ability, statPoints, ...extra});

const garchomp = mon('Garchomp', 'Jolly', 'Rough Skin', {atk: 32, spe: 32, hp: 2});
const primarina = mon('Primarina', 'Modest', 'Torrent', {spa: 32, hp: 32, spe: 2});
const rillaboom = mon('Rillaboom', 'Adamant', 'Grassy Surge', {atk: 32, hp: 32, spe: 2});
const incineroar = mon('Incineroar', 'Careful', 'Intimidate', {hp: 32, spd: 32, def: 2});
const kingambit = mon('Kingambit', 'Adamant', 'Defiant', {hp: 32, atk: 32, spd: 2});
const whimsicott = mon('Whimsicott', 'Timid', 'Prankster', {hp: 2, spa: 32, spe: 32});
const sneasler = mon('Sneasler', 'Adamant', 'Unburden', {atk: 32, spe: 32, spd: 2});
const charizard = mon('Charizard-Mega-Y', 'Modest', 'Drought', {hp: 15, def: 18, spa: 1, spe: 32});
const pelipper = mon('Pelipper', 'Bold', 'Drizzle', {hp: 32, def: 32, spa: 2});
const regidrago = mon('Regidrago', 'Modest', "Dragon's Maw", {hp: 2, spa: 32, spe: 32});

type Case = {name: string; attacker: CalcMon; move: string; defender: CalcMon; field?: FieldState; opts: DamageOptions};
const me = 'me' as const;
const cases: Case[] = [
  {name: 'single target physical', attacker: garchomp, move: 'Dragon Claw', defender: incineroar, opts: {attackerSide: me}},
  {name: 'spread move, two targets', attacker: garchomp, move: 'Earthquake', defender: kingambit, opts: {attackerSide: me}},
  {name: 'spread move, one target', attacker: garchomp, move: 'Earthquake', defender: kingambit, opts: {attackerSide: me, targets: 1}},
  {name: 'rain Water', attacker: primarina, move: 'Hydro Pump', defender: incineroar, field: {weather: 'rain'}, opts: {attackerSide: me}},
  {name: 'sun Water', attacker: primarina, move: 'Hydro Pump', defender: incineroar, field: {weather: 'sun'}, opts: {attackerSide: me}},
  {name: 'grassy terrain Grass', attacker: rillaboom, move: 'Wood Hammer', defender: pelipper, field: {terrain: 'grassy'}, opts: {attackerSide: me}},
  {name: 'psychic terrain', attacker: mon('Indeedee-F', 'Modest', 'Psychic Surge', {spa: 32}), move: 'Psychic', defender: garchomp, field: {terrain: 'psychic'}, opts: {attackerSide: me}},
  {name: 'reflect', attacker: kingambit, move: 'Kowtow Cleave', defender: incineroar, field: {sides: {opp: {reflect: true}}}, opts: {attackerSide: me}},
  {name: 'light screen', attacker: primarina, move: 'Moonblast', defender: kingambit, field: {sides: {opp: {lightScreen: true}}}, opts: {attackerSide: me}},
  {name: 'aurora veil, opponent attacking', attacker: kingambit, move: 'Iron Head', defender: primarina, field: {sides: {me: {auroraVeil: true}}}, opts: {attackerSide: 'opp'}},
  {name: 'helping hand', attacker: charizard, move: 'Heat Wave', defender: kingambit, field: {sides: {me: {helpingHand: true}}}, opts: {attackerSide: me}},
  {name: 'friend guard', attacker: kingambit, move: 'Sucker Punch', defender: whimsicott, field: {sides: {opp: {friendGuard: true}}}, opts: {attackerSide: me}},
  {name: 'intimidate -1 atk', attacker: {...sneasler, boosts: {atk: -1}}, move: 'Close Combat', defender: kingambit, opts: {attackerSide: me}},
  {name: 'burned attacker', attacker: {...sneasler, status: 'brn'}, move: 'Close Combat', defender: kingambit, opts: {attackerSide: me}},
  {name: 'critical hit', attacker: sneasler, move: 'Dire Claw', defender: incineroar, opts: {attackerSide: me, isCrit: true}},
  {name: 'defender at 40% HP', attacker: whimsicott, move: 'Moonblast', defender: {...incineroar, hpPct: 40}, opts: {attackerSide: me}},
  {name: 'Choice Band', attacker: {...kingambit, item: 'Choice Band'}, move: 'Iron Head', defender: incineroar, opts: {attackerSide: me}},
  {name: 'Life Orb', attacker: {...regidrago, item: 'Life Orb'}, move: 'Draco Meteor', defender: kingambit, opts: {attackerSide: me}},
  {name: 'resist berry', attacker: sneasler, move: 'Close Combat', defender: {...kingambit, item: 'Chople Berry'}, opts: {attackerSide: me}},
  {name: 'type immunity', attacker: garchomp, move: 'Earthquake', defender: pelipper, opts: {attackerSide: me, targets: 1}},
  {name: 'status move', attacker: whimsicott, move: 'Tailwind', defender: incineroar, opts: {attackerSide: me}},
  {name: 'Mega Charizard Y in sun', attacker: charizard, move: 'Heat Wave', defender: incineroar, field: {weather: 'sun'}, opts: {attackerSide: me}},
  {name: 'Regidrago Dragon Energy', attacker: regidrago, move: 'Dragon Energy', defender: kingambit, opts: {attackerSide: me}},
  {name: 'reflect + spread + helping hand', attacker: garchomp, move: 'Rock Slide', defender: incineroar, field: {sides: {me: {helpingHand: true}, opp: {reflect: true}}}, opts: {attackerSide: me}},
];

clearCalcCache();
const out = cases.map(c => {
  const r = calcDamage(c.attacker, c.move, c.defender, c.field, c.opts);
  return {...c, expected: {min: r.min, max: r.max, koChance: r.koChance, defenderMaxHp: r.defenderMaxHp}};
});
writeFileSync(resolve(__dirname, '../../fixtures/calc-cases/cases.json'), JSON.stringify(out, null, 1));
console.log(`wrote ${out.length} cases`);
