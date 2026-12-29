import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {initBattle, parsePaste, step, type BattleEvent, type BattleState, type MonInference} from '../../src';
import {lookupMove} from '../../src/dex';

export * from '../../src';
export const lookupMoveTypes = (name: string): string => (lookupMove(name) as {type: string}).type;

const paste = readFileSync(resolve(__dirname, '../../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
/** Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago. */
export const mySets = parsePaste(paste).sets;

export const ev = (e: Record<string, unknown>) => ({source: 'cli', confidence: 1, ...e}) as BattleEvent;
export const fresh = (opp: string[]) => initBattle({me: mySets, opp});

/** Apply events through `step`, throwing on a reducer error. */
export function run(s: BattleState, ...es: Record<string, unknown>[]): BattleState {
  return es.reduce((st, e) => {
    const r = step(st, ev(e));
    if (!r.ok) throw new Error(`${String(e.type)}: ${r.error.code} ${r.error.message}`);
    return r.state;
  }, s);
}
export const inf = (s: BattleState, idx: number): MonInference => s.inference!.opp[idx];
export const sumW = (m: MonInference): number => m.candidates.reduce((a, c) => a + c.w, 0);
export const weightOf = (m: MonInference, pred: (c: MonInference['candidates'][number]) => boolean): number => m.candidates.filter(pred).reduce((a, c) => a + c.w, 0);

import type {PokemonSet, SpreadArr} from '../../src';
/** A full set for my side, with stat points as hp/atk/def/spa/spd/spe. */
export function mkSet(species: string, nature: string, sp: SpreadArr, opts: {item?: string; ability?: string; moves?: string[]} = {}): PokemonSet {
  return {
    species, nature, level: 50, item: opts.item, ability: opts.ability ?? 'Pressure', moves: opts.moves ?? ['Protect'],
    statPoints: {hp: sp[0], atk: sp[1], def: sp[2], spa: sp[3], spd: sp[4], spe: sp[5]},
  };
}
