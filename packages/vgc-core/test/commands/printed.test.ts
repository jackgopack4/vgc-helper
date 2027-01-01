/** Replay fixes, step 3: names and moves as the output prints them. */
import {describe, expect, it} from 'vitest';
import {parsePlay} from '../../src/commands';
import {mkSet as mk, scenario} from '../turn/helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo'];

const FOE = (slot: 0 | 1) => ({kind: 'foe', slot});
const me = [
  mk('Regieleki', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Transistor', moves: ['Volt Switch', 'Protect', 'Thunderbolt', 'Electroweb']}),
  mk('Floette-Eternal', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Flower Veil', item: 'Floettite', moves: ['Moonblast', 'Protect', 'Dazzling Gleam', 'Light of Ruin']}),
  mk('Incineroar', 'Careful', [32, 0, 0, 0, 32, 0], {ability: 'Intimidate', moves: ['Fake Out', 'Flare Blitz', 'Parting Shot', 'Protect']}),
  mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Unburden', moves: ['Close Combat', 'Dire Claw', 'Protect', 'Fake Out']}),
];
const mega = () => {
  const s = structuredClone(scenario({me, opp: OPP}));
  s.sides.me.team[1].form = 'Floette-Mega';
  return s;
};
const real = (text: string) => {
  const r = parsePlay(mega(), text);
  return r.ok ? r.play.real : r.message;
};

describe('printed names', () => {
  it('takes "Floette" for my Mega Floette-Eternal, as a user and a partner', () => {
    expect(real('Floette: Moonblast → Garchomp')).toEqual([undefined, {kind: 'move', move: 'Moonblast', target: FOE(0), mega: false}]);
    expect(real('Regieleki: Thunderbolt → Floette')[0]).toMatchObject({target: {kind: 'ally'}});
  });
  it('takes a switch to it from the bench', () => {
    const s = mega();
    s.sides.me.actives = [0, 2];
    const r = parsePlay(s, 'Regieleki: Switch to Floette');
    expect(r.ok && r.play.real.find(Boolean)).toEqual({kind: 'switch', to: 1});
  });
});

describe('a move with "Switch" in its name', () => {
  it('is the move, with its target', () => {
    const s = scenario({me, opp: OPP});
    const r = parsePlay(s, 'Regieleki Volt Switch opp Garchomp, Floette-Eternal protect');
    expect(r.ok && r.play.real[0]).toEqual({kind: 'move', move: 'Volt Switch', target: FOE(0)});
  });
  it('still reads a switch', () => {
    const r = parsePlay(scenario({me, opp: OPP}), 'Regieleki switch to Sneasler');
    expect(r.ok && r.play.real[0]).toEqual({kind: 'switch', to: 3});
  });
});

describe('a printed pivot', () => {
  it('reads who comes in and the target', () => {
    const r = parsePlay(scenario({me, opp: OPP}), 'Regieleki: Volt Switch → Sneasler → Garchomp');
    expect(r.ok && r.play.real.find(Boolean)).toEqual({kind: 'move', move: 'Volt Switch', target: FOE(0), then: 3, mega: false});
  });
});

describe('the rest of a printed line', () => {
  it('skips the knockout chance, the value and a pass', () => {
    const r = parsePlay(scenario({me, opp: OPP}), 'Regieleki: Thunderbolt → Garchomp (KO 20-40%) | Floette-Eternal: Pass   EV +12.5');
    expect(r.ok && r.play.real).toEqual([{kind: 'move', move: 'Thunderbolt', target: FOE(0), mega: false}, undefined]);
  });
});
