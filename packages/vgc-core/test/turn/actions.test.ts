import {describe, expect, it} from 'vitest';
import {legalActions, legalJoints, jointKey, actionLabel, matchJoint, type Action} from '../../src';
import {TURN_CONFIG} from '../../src/turn/config';
import {mkSet, mySets, scenario} from './helpers';

const cfg = TURN_CONFIG;
const keys = (as: Action[]) => as.map(a => jointKey([a, a]).split('|')[0]);
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];

const A = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Earthquake', 'Heat Wave', 'Protect', 'Tailwind', 'Helping Hand', 'Moonblast', 'Trick Room']});
const B = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Protect']});

describe('legal actions (M7 step 4)', () => {
  it('cov:target-class target codes per class', () => {
    const s = scenario({me: [A, B, mySets[2], mySets[3]], opp: OPP});
    const k = keys(legalActions(s, 0, cfg));
    expect(k).toContain('m:heatwave:sf');
    expect(k).toContain('m:earthquake:sa');
    expect(k).toContain('m:tailwind:side');
    expect(k).toContain('m:trickroom:field');
    expect(k).toContain('m:helpinghand:a');
    expect(k).toContain('m:moonblast:f0');
    expect(k).toContain('m:moonblast:f1');
    expect(k).toContain('m:protect:self');
    expect(k).not.toContain('m:heatwave:f0');
  });

  it('a one-foe field gives one foe target, and a fainted partner removes ally targets', () => {
    let s = scenario({me: [A, B, mySets[2], mySets[3]], opp: OPP, events: [{type: 'Fainted', side: 'opp', species: 'Rillaboom'}]});
    let k = keys(legalActions(s, 0, cfg));
    expect(k).toContain('m:moonblast:f0');
    expect(k).not.toContain('m:moonblast:f1');
    s = scenario({me: [A, B, mySets[2], mySets[3]], opp: OPP, events: [{type: 'Fainted', side: 'me', species: 'Gardevoir'}]});
    k = keys(legalActions(s, 0, cfg));
    expect(k).not.toContain('m:helpinghand:a');
    expect(legalActions(s, 1, cfg)).toEqual([{kind: 'pass', slot: 1}]);
  });

  it('cov:switch switches are my brought, live, benched mons', () => {
    const s = scenario({me: [A, B, mySets[2], mySets[3]], opp: OPP});
    const sw = legalActions(s, 0, cfg).filter(a => a.kind === 'switch').map(a => (a as {to: number}).to);
    expect(sw).toEqual([2, 3]);
    expect(actionLabel(s, {kind: 'switch', slot: 0, to: 2})).toBe('Switch to Kingambit');
  });

  describe('Shadow Tag (step 10h)', () => {
    const GEN = ['Gengar', 'Rillaboom', 'Incineroar', 'Sneasler'];
    const megaGengar = {type: 'MoveUsed', side: 'opp', species: 'Gengar-Mega', move: 'Shadow Ball'};
    const switches = (s: ReturnType<typeof scenario>, slot: 0 | 1) => legalActions(s, slot, cfg).filter(a => a.kind === 'switch');

    it('cov:shadow-tag a Mega Gengar removes my switches', () => {
      const s = scenario({me: [A, B, mySets[2], mySets[3]], opp: GEN, events: [megaGengar]});
      expect(switches(s, 0)).toEqual([]);
      expect(legalActions(s, 0, cfg).some(a => a.kind === 'move')).toBe(true);
    });
    it('a Gengar that has not Mega Evolved does not trap', () => {
      const s = scenario({me: [A, B, mySets[2], mySets[3]], opp: GEN});
      expect(switches(s, 0).length).toBe(2);
    });
    it('a Ghost type, or a Shed Shell carrier, can still switch', () => {
      const ghost = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
      const shell = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {item: 'Shed Shell', moves: ['Moonblast', 'Protect']});
      const s = scenario({me: [ghost, shell, mySets[2], mySets[3]], opp: GEN, events: [megaGengar]});
      expect(switches(s, 0).length).toBe(2);
      expect(switches(s, 1).length).toBe(2);
    });
  });

  describe('Commander (step 10i)', () => {
    const T = mkSet('Tatsugiri', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Commander', moves: ['Muddy Water', 'Protect']});
    const D = mkSet('Dondozo', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Unaware', moves: ['Wave Crash', 'Protect']});
    it('a Tatsugiri beside Dondozo can only pass, and Dondozo still acts', () => {
      const s = scenario({me: [T, D, mySets[2], mySets[3]], opp: OPP});
      expect(legalActions(s, 0, cfg)).toEqual([{kind: 'pass', slot: 0}]);
      expect(legalActions(s, 1, cfg).some(a => a.kind === 'move')).toBe(true);
    });
    it('Tatsugiri without Dondozo acts as usual', () => {
      const s = scenario({me: [T, B, mySets[2], mySets[3]], opp: OPP});
      expect(legalActions(s, 0, cfg).some(a => a.kind === 'move')).toBe(true);
    });
  });

  it('no joint has two Megas or two switches to one index', () => {
    const C1 = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32], {item: 'Charizardite Y', moves: ['Heat Wave', 'Protect']});
    const C2 = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {item: 'Garchompite', moves: ['Earthquake', 'Protect']});
    const s = scenario({me: [C1, C2, mySets[2], mySets[3]], opp: OPP});
    expect(legalActions(s, 0, cfg).some(a => a.kind === 'move' && a.mega)).toBe(true);
    const js = legalJoints(s, cfg);
    expect(js.length).toBeGreaterThan(0);
    for (const j of js) {
      const [x, y] = j.actions;
      expect(x.kind === 'move' && y.kind === 'move' && x.mega && y.mega).toBeFalsy();
      expect(x.kind === 'switch' && y.kind === 'switch' && x.to === y.to).toBeFalsy();
    }
    expect(js.some(j => j.actions[0].kind === 'move' && j.actions[0].mega && j.actions[1].kind === 'move' && !j.actions[1].mega)).toBe(true);
  });

  it('after my Mega, no twins remain on any mon', () => {
    const C1 = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32], {item: 'Charizardite Y', moves: ['Heat Wave', 'Protect']});
    const C2 = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {item: 'Garchompite', moves: ['Earthquake', 'Protect']});
    const s = scenario({me: [C1, C2, mySets[2], mySets[3]], opp: OPP,
      events: [{type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'}]});
    for (const slot of [0, 1] as const) expect(legalActions(s, slot, cfg).some(a => a.kind === 'move' && a.mega)).toBe(false);
  });

  it('cov:choice-lock cov:assault-vest Choice lock leaves one move, Assault Vest removes status moves, Fake Out is pruned after turn one', () => {
    const band = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {item: 'Choice Band', moves: ['Earthquake', 'Rock Slide', 'Protect']});
    const vest = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {item: 'Assault Vest', moves: ['Moonblast', 'Protect', 'Fake Out']});
    let s = scenario({me: [band, vest, mySets[2], mySets[3]], opp: OPP});
    expect(keys(legalActions(s, 1, cfg))).toEqual(expect.arrayContaining(['m:fakeout:f0']));
    expect(keys(legalActions(s, 1, cfg))).not.toContain('m:protect:self');
    s = scenario({me: [band, vest, mySets[2], mySets[3]], opp: OPP, events: [
      {type: 'MoveUsed', side: 'me', species: 'Garchomp', move: 'Rock Slide'}, {type: 'TurnEnded'},
    ]});
    const lock = legalActions(s, 0, cfg).filter(a => a.kind === 'move').map(a => (a as {move: string}).move);
    expect([...new Set(lock)]).toEqual(['Rock Slide']);
    expect(keys(legalActions(s, 1, cfg))).not.toContain('m:fakeout:f0');
  });

  it('jointKey is stable across two runs, and matchJoint treats gaps as wildcards', () => {
    const s = scenario({me: [A, B, mySets[2], mySets[3]], opp: OPP});
    const a = legalJoints(s, cfg).map(j => j.key);
    const b = legalJoints(s, cfg).map(j => j.key);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
    const j = legalJoints(s, cfg).find(x => x.key === 'm:moonblast:f0|m:protect:self')!;
    expect(matchJoint([{kind: 'move', move: 'Moonblast'}, undefined], j)).toBe(true);
    expect(matchJoint([{kind: 'move', move: 'Moonblast', target: {kind: 'foe', slot: 1}}, undefined], j)).toBe(false);
    expect(matchJoint([undefined, {kind: 'switch'}], j)).toBe(false);
    expect(matchJoint([undefined, undefined], j)).toBe(true);
  });
});
