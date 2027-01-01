/** A pivot at a species that both teams have: the move's target is theirs, and who comes in or a switch is mine. */
import {describe, expect, it} from 'vitest';
import {parsePlay} from '../../src/commands';
import {mkSet as mk, scenario} from '../turn/helpers';

const me = [
  mk('Raichu', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Lightning Rod', moves: ['Volt Switch', 'Protect', 'Thunderbolt', 'Fake Out']}),
  mk('Farigiraf', 'Quiet', [32, 0, 0, 32, 0, 0], {ability: 'Armor Tail', moves: ['Ally Switch', 'Trick Room', 'Psychic', 'Protect']}),
  mk('Pelipper', 'Modest', [32, 0, 0, 32, 0, 0], {ability: 'Drizzle', moves: ['Hurricane', 'Weather Ball', 'Tailwind', 'Protect']}),
  mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Unburden', moves: ['Close Combat', 'Dire Claw', 'Protect', 'Fake Out']}),
];
const PELIPPER = 2;
const FOE = (slot: 0 | 1) => ({kind: 'foe', slot});
/** Raichu and Farigiraf against Pelipper and Rillaboom, with my Pelipper on the bench. */
const real = (text: string) => {
  const r = parsePlay(scenario({me, opp: ['Pelipper', 'Rillaboom', 'Incineroar', 'Gholdengo']}), text);
  return r.ok ? r.play.real : r.message;
};
const volt = (more: object = {}) => ({kind: 'move', move: 'Volt Switch', target: FOE(0), ...more});

describe('Volt Switch at a species that both teams have', () => {
  it.each(['Raichu Volt Switch opp Pelipper', 'Raichu Volt Switch Pelipper'])('reads "%s" as the move at theirs', text => {
    expect(real(text)).toEqual([volt(), undefined]);
  });
  it.each(['Raichu: Volt Switch → opp Pelipper', 'Raichu: Volt Switch → Pelipper'])('reads the printed "%s"', text => {
    expect(real(text)).toEqual([volt({mega: false}), undefined]);
  });
});

describe('a printed pivot that brings in my copy of the target', () => {
  it.each([
    'Raichu: Volt Switch → opp Pelipper, then Pelipper comes in',
    'Raichu: Volt Switch → Pelipper, then Pelipper comes in',
    'Raichu: Volt Switch → Pelipper → opp Pelipper',
  ])('reads "%s"', text => {
    expect(real(text)).toEqual([volt({then: PELIPPER, mega: false}), undefined]);
  });
});

describe('beside a partner action', () => {
  it('reads Ally Switch', () => {
    expect(real('Raichu Volt Switch opp Pelipper, Farigiraf Ally Switch'))
      .toEqual([volt(), {kind: 'move', move: 'Ally Switch'}]);
  });
  it.each(['Raichu switch to Pelipper', 'Raichu: Switch to Pelipper'])('keeps "%s" a switch', text => {
    expect(real(text)).toEqual([{kind: 'switch', to: PELIPPER}, undefined]);
  });
});
