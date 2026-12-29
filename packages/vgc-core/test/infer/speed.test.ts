import {describe, it, expect} from 'vitest';
import {initBattle, run, inf, weightOf, mkSet, oppAttacker, effectiveSpeed, toFieldState, mySets, type BattleState, type Candidate} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Farigiraf', 'Charizard', 'Staraptor', 'Kingambit'];
const G = 0;
const isScarf = (c: Candidate) => c.item === 'Choice Scarf';
const fresh = (me = mySets) => initBattle({me, opp: OPP});
const leads = (s: BattleState) => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});
const oppMoves = {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'};
const meMoves = {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast'};
const speeds = (s: BattleState) => {
  const f = toFieldState(s);
  return inf(s, G).candidates.map(c => ({c, spe: effectiveSpeed(oppAttacker(s, G, c), f, 'opp')}));
};
const myWhimsicottSpeed = (s: BattleState) => effectiveSpeed({species: 'Whimsicott', nature: 'Timid', statPoints: {hp: 2, spa: 32, spe: 32}, ability: 'Prankster'}, toFieldState(s), 'me');

describe('speed evidence: the Scarf rise', () => {
  const s0 = leads(fresh());
  const prior = weightOf(inf(s0, G), isScarf);

  it('precondition: my Whimsicott outspeeds every non-Scarf Garchomp candidate and not all Scarf ones', () => {
    const mine = myWhimsicottSpeed(s0);
    const sp = speeds(s0);
    expect(sp.filter(x => !isScarf(x.c)).every(x => x.spe < mine)).toBe(true);
    expect(sp.filter(x => isScarf(x.c)).some(x => x.spe > mine)).toBe(true);
  });
  it('the opponent moving first raises total Scarf weight above its prior', () => {
    const s = run(s0, oppMoves, meMoves);
    expect(weightOf(inf(s, G), isScarf)).toBeGreaterThan(prior * 2);
  });
  it('the opponent moving second lowers it', () => {
    const s = run(s0, meMoves, oppMoves);
    expect(weightOf(inf(s, G), isScarf)).toBeLessThan(prior);
  });
  it('needs no ItemRevealed: the Scarf candidates it favors are the fast ones', () => {
    const s = run(s0, oppMoves, meMoves);
    const mine = myWhimsicottSpeed(s0);
    const fastScarf = speeds(s).filter(x => isScarf(x.c) && x.spe > mine).reduce((a, x) => a + x.c.w, 0);
    expect(fastScarf).toBeGreaterThan(0.5);
    expect(s.sides.opp.team[G].revealed.item).toBeUndefined();
  });
  it('speed evidence at confidence 0.5 moves less than at 1', () => {
    const full = weightOf(inf(run(s0, oppMoves, meMoves), G), isScarf);
    const half = weightOf(inf(run(s0, {...oppMoves, confidence: 0.5}, {...meMoves, confidence: 0.5}), G), isScarf);
    expect(half).toBeGreaterThan(prior);
    expect(half).toBeLessThan(full);
  });
});

describe('speed evidence: field and stat effects', () => {
  const s0 = leads(fresh());
  const prior = weightOf(inf(s0, G), isScarf);
  const opp1st = (s: BattleState) => run(s, oppMoves, meMoves);

  it('Trick Room flips the direction', () => {
    const tr = run(s0, {type: 'FieldChanged', kind: 'trickroom', value: true});
    expect(weightOf(inf(opp1st(tr), G), isScarf)).toBeLessThan(prior);
    expect(weightOf(inf(run(tr, meMoves, oppMoves), G), isScarf)).toBeGreaterThan(prior);
  });
  it('Tailwind on their side lets slower candidates explain moving first', () => {
    const plain = weightOf(inf(opp1st(s0), G), isScarf);
    const tw = run(s0, {type: 'FieldChanged', kind: 'tailwind', side: 'opp', value: true});
    expect(weightOf(inf(opp1st(tw), G), isScarf)).toBeLessThan(plain);
  });
  it('a +1 Speed stage on them lets slower candidates explain moving first', () => {
    const plain = weightOf(inf(opp1st(s0), G), isScarf);
    const up = run(s0, {type: 'StatChanged', side: 'opp', species: 'Garchomp', stat: 'spe', delta: 1});
    expect(weightOf(inf(opp1st(up), G), isScarf)).toBeLessThan(plain);
  });
  it('paralysis: moving first contradicts every candidate, so nothing changes and it is flagged', () => {
    const par = run(s0, {type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: 'par'});
    const r = run(par, oppMoves, meMoves);
    expect(inf(r, G).candidates).toEqual(inf(par, G).candidates);
    expect(inf(r, G).flags).toContain('EvidenceContradictsAll');
  });
  it('paralysis: moving second is consistent with every candidate and changes nothing', () => {
    const par = run(s0, {type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: 'par'});
    const r = run(par, meMoves, oppMoves);
    expect(inf(r, G).candidates).toEqual(inf(par, G).candidates);
  });
  it('different priority: no change (my Prankster Tailwind goes first)', () => {
    const before = inf(s0, G).candidates;
    const s = run(s0, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Tailwind'}, oppMoves);
    expect(inf(s, G).candidates).toEqual(before);
  });
  it('opponent-vs-opponent order is not used', () => {
    const before = inf(s0, G).candidates;
    const s = run(s0, oppMoves, {type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Fake Out'});
    expect(inf(s, G).candidates).toEqual(before);
  });
  it('a Pokémon that left the field since is skipped', () => {
    const before = inf(s0, G).candidates;
    const s = run(s0, meMoves, {type: 'SwitchedIn', side: 'me', species: 'Sneasler', replaces: 'Whimsicott'}, oppMoves);
    expect(inf(s, G).candidates).toEqual(before);
  });
});

describe('speed evidence: exact ties', () => {
  it('a candidate with exactly my speed gets half the likelihood of one that is clearly faster', () => {
    const probe = leads(initBattle({me: mySets, opp: OPP}));
    const cands = speeds(probe).filter(x => !isScarf(x.c));
    const tie = cands[0];
    // my Garchomp with the same nature and spread, no item: identical speed.
    const mine = mkSet('Garchomp', tie.c.nature, tie.c.sp, {ability: 'Rough Skin', moves: ['Earthquake']});
    const bench = mySets.filter(m => m.species !== 'Garchomp').slice(0, 5);
    const s0 = run(initBattle({me: [mine, ...bench], opp: OPP}),
      {type: 'SwitchedIn', side: 'me', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});
    const f = toFieldState(s0);
    const mySpeed = effectiveSpeed({species: 'Garchomp', nature: tie.c.nature, statPoints: {hp: tie.c.sp[0], atk: tie.c.sp[1], def: tie.c.sp[2], spa: tie.c.sp[3], spd: tie.c.sp[4], spe: tie.c.sp[5]}}, f, 'me');
    const all = speeds(s0);
    const faster = all.find(x => x.spe > mySpeed)!;
    expect(all.find(x => x.c.key === tie.c.key)!.spe).toBe(mySpeed);
    const s = run(s0, oppMoves, {type: 'MoveUsed', side: 'me', species: 'Garchomp', move: 'Earthquake'});
    const ratio = (key: string) => inf(s, G).candidates.find(c => c.key === key)!.w / inf(s0, G).candidates.find(c => c.key === key)!.w;
    expect(ratio(tie.c.key) / ratio(faster.c.key)).toBeCloseTo(0.5, 1);
  });
});

describe('Mega stone holders in base forme', () => {
  it("another mon's stone holder is calculated with base-forme speed after the opponent used its Mega", () => {
    const s = run(initBattle({me: mySets, opp: OPP}),
      {type: 'SwitchedIn', side: 'opp', species: 'Charizard'}, {type: 'SwitchedIn', side: 'opp', species: 'Staraptor'},
      {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    const star = inf(s, 4).candidates.find(c => c.forme === 'Staraptor-Mega')!;
    expect(star).toBeDefined();
    expect(oppAttacker(s, 4, star).species).toBe('Staraptor');
    const f = toFieldState(s);
    const base = effectiveSpeed({...oppAttacker(s, 4, star), species: 'Staraptor'}, f, 'opp');
    const mega = effectiveSpeed({...oppAttacker(s, 4, star), species: 'Staraptor-Mega'}, f, 'opp');
    expect(effectiveSpeed(oppAttacker(s, 4, star), f, 'opp')).toBe(base);
    expect(base).not.toBe(mega);
  });
});
