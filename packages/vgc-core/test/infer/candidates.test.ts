import {describe, it, expect} from 'vitest';
import {buildMonInference, monMoveProbs, candidateMoveProbs, INFER_CONFIG, usageFor, usageSources, type Candidate, type MonInference} from '../../src';

const closed = (sp: string, cfg = INFER_CONFIG) => buildMonInference(sp, undefined, cfg).mon;
const sumW = (m: MonInference) => m.candidates.reduce((a, c) => a + c.w, 0);
const scarfW = (m: MonInference) => m.candidates.filter(c => c.item === 'Choice Scarf').reduce((a, c) => a + c.w, 0);

describe('closed candidates', () => {
  it('stay within K, sum to 1, and are deterministic', () => {
    for (const sp of ['Incineroar', 'Charizard', 'Garchomp', 'Kingambit']) {
      const a = closed(sp);
      expect(a.mode).toBe('closed');
      expect(a.candidates.length).toBeLessThanOrEqual(INFER_CONFIG.maxCandidates);
      expect(sumW(a)).toBeCloseTo(1, 12);
      expect(closed(sp)).toEqual(a);
      expect(new Set(a.candidates.map(c => c.key)).size).toBe(a.candidates.length);
      expect(a.candidates.every(c => c.w > 0 && Number.isFinite(c.w))).toBe(true);
    }
  });

  it('Charizard at preview includes Mega-Y and Mega-X formes, calculated as Charizard until it evolves', () => {
    const m = closed('Charizard');
    const formes = new Set(m.candidates.map(c => c.forme));
    expect(formes.has('Charizard-Mega-Y')).toBe(true);
    expect(formes.has('Charizard-Mega-X')).toBe(true);
    for (const c of m.candidates) expect(c.baseForme).toBe('Charizard');
    for (const c of m.candidates.filter(c => c.forme.includes('Mega'))) expect(c.item).toMatch(/^Charizardite/);
  });

  it('keeps a Scarf candidate for a species with a small Scarf share (Pelipper)', () => {
    const share = usageFor('Pelipper')!.items.find(i => i[0] === 'Choice Scarf')![1];
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.3);
    expect(scarfW(closed('Pelipper'))).toBeGreaterThan(0);
  });

  it('covers every top spread and every item or ability with at least 3% share', () => {
    const m = closed('Incineroar');
    const e = usageFor('Incineroar')!;
    for (const s of e.spreads) expect(m.candidates.some(c => c.nature === s.nature && c.sp.join() === s.sp.join()), `${s.nature} ${s.sp}`).toBe(true);
    const items = e.items.slice(0, 4);
    const t = items.reduce((a, i) => a + i[1], 0);
    for (const [i, w] of items) if (w / t >= 0.03) expect(m.candidates.some(c => c.item === i), i).toBe(true);
    expect(m.candidates.some(c => c.ability === 'Intimidate')).toBe(true);
  });

  it('the candidate set never has a generic spread without the 66-point cap', () => {
    for (const c of closed('Garchomp').candidates) expect(c.sp.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(66);
  });

  it('Scarf with a Speed-lowering nature is multiplied by scarfSlowPenalty in the prior', () => {
    const big = {...INFER_CONFIG, maxCandidates: 2000};
    const pen = closed('Staraptor', big);
    const flat = closed('Staraptor', {...big, scarfSlowPenalty: 1});
    const ratio = (m: MonInference, k1: string, k2: string) => m.candidates.find(c => c.key === k1)!.w / m.candidates.find(c => c.key === k2)!.w;
    const slow = pen.candidates.find(c => c.item === 'Choice Scarf' && c.nature === 'Brave' && c.forme === 'Staraptor')!;
    const ref = pen.candidates.find(c => c.item === 'Choice Scarf' && c.nature === 'Jolly' && c.forme === 'Staraptor' && c.ability === slow.ability)!;
    expect(ratio(pen, slow.key, ref.key) / ratio(flat, slow.key, ref.key)).toBeCloseTo(INFER_CONFIG.scarfSlowPenalty, 9);
  });
});

describe('Staraptor prior mixes its two usage entries', () => {
  const src = usageSources('Staraptor');
  const base = src.find(s => !s.entry.isMega)!;
  const baseScarf = base.entry.items.find(i => i[0] === 'Choice Scarf')![1];
  it('total Scarf weight is P(base) x the base Scarf share (not the base share for the whole species)', () => {
    const exact = {...INFER_CONFIG, maxCandidates: 2000, scarfSlowPenalty: 1};
    const m = closed('Staraptor', exact);
    // Items in the data are the top 4 renormalized; Scarf's renormalized share is slightly above its raw share.
    const top4 = base.entry.items.slice(0, 4).reduce((a, i) => a + i[1], 0);
    expect(scarfW(m)).toBeCloseTo(base.weight * (baseScarf / top4), 6);
    expect(scarfW(m)).toBeLessThan(0.15);
  });
  it('stays well below the base share at the default K', () => {
    const m = closed('Staraptor');
    expect(scarfW(m)).toBeGreaterThan(0.02);
    expect(scarfW(m)).toBeLessThan(baseScarf / 3);
    expect(m.candidates.filter(c => c.forme === 'Staraptor-Mega').every(c => c.item === 'Staraptite')).toBe(true);
  });
});

describe('open sheet candidates', () => {
  const sheet = {species: 'Garchomp', ability: 'Rough Skin', item: 'Life Orb', moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect'], nature: 'Jolly'};
  it('every candidate matches the sheet item, ability and nature, and only spreads vary', () => {
    const {mon} = buildMonInference('Garchomp', sheet, INFER_CONFIG);
    expect(mon.mode).toBe('open');
    expect(mon.candidates.length).toBeGreaterThan(1);
    for (const c of mon.candidates) {
      expect(c.item).toBe('Life Orb');
      expect(c.ability).toBe('Rough Skin');
      expect(c.nature).toBe('Jolly');
    }
    expect(new Set(mon.candidates.map(c => c.sp.join('/'))).size).toBe(mon.candidates.length);
    expect(sumW(mon)).toBeCloseTo(1, 12);
    expect(mon.sheetMoves).toEqual(['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect']);
    expect(mon.lowConfidence).toBe(false);
  });
  it('a nature missing from the usage spreads falls back to generic spreads with a flag', () => {
    const usageNatures = new Set(usageFor('Garchomp')!.spreads.map(s => s.nature));
    expect(usageNatures.has('Lonely')).toBe(false);
    const {mon} = buildMonInference('Garchomp', {...sheet, nature: 'Lonely'}, INFER_CONFIG);
    expect(mon.candidates).toHaveLength(3);
    expect(mon.candidates.every(c => c.generic && c.nature === 'Lonely')).toBe(true);
    expect(mon.lowConfidence).toBe(true);
    expect(mon.flags).toContain('NatureNotInUsage');
    expect(sumW(mon)).toBeCloseTo(1, 12);
  });
  it('without a nature the natures are enumerated and item and ability stay fixed', () => {
    const {mon} = buildMonInference('Garchomp', {...sheet, nature: undefined}, INFER_CONFIG);
    expect(new Set(mon.candidates.map(c => c.nature)).size).toBeGreaterThan(1);
    expect(mon.candidates.every(c => c.item === 'Life Orb' && c.ability === 'Rough Skin')).toBe(true);
  });
  it('a Mega Stone on the sheet gives the Mega forme with the base forme for the calc', () => {
    const {mon} = buildMonInference('Charizard', {species: 'Charizard', ability: 'Blaze', item: 'Charizardite Y', moves: ['Heat Wave'], nature: 'Timid'}, INFER_CONFIG);
    expect(mon.candidates.every(c => c.forme === 'Charizard-Mega-Y' && c.baseForme === 'Charizard')).toBe(true);
  });
});

describe('species without usage data', () => {
  it('gets default mode: three spreads, a neutral nature, the first ability, a low-confidence flag', () => {
    const m = closed('Cobalion');
    expect(m.mode).toBe('default');
    expect(m.candidates).toHaveLength(3);
    expect(m.candidates.every(c => c.nature === 'Hardy' && c.generic)).toBe(true);
    expect(m.candidates.every(c => c.ability === 'Justified')).toBe(true);
    expect(m.lowConfidence).toBe(true);
    expect(m.flags).toContain('NoUsageData');
    expect(m.guessMoves).toHaveLength(4);
    expect(sumW(m)).toBeCloseTo(1, 12);
  });
  it('an unknown species still has one valid candidate set and warns', () => {
    const {mon, warnings} = buildMonInference('Not A Real Mon', undefined, INFER_CONFIG);
    expect(mon.candidates.length).toBeGreaterThan(0);
    expect(mon.flags).toContain('UnknownSpecies');
    expect(warnings[0].code).toBe('UnknownEntity');
  });
});

describe('move probabilities', () => {
  it('sum to about 4 and put revealed moves at 1', () => {
    const m = closed('Incineroar');
    const p = monMoveProbs(m);
    const total = Object.values(p).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(3.8);
    expect(total).toBeLessThanOrEqual(4.0001);
    const r = {...m, revealedMoves: ['Fake Out']};
    expect(monMoveProbs(r)['Fake Out']).toBe(1);
  });
  it('a Choice or Assault Vest candidate cannot have Protect', () => {
    const m = closed('Kingambit');
    const scarf: Candidate = {...m.candidates[0], item: 'Choice Scarf'};
    expect(candidateMoveProbs(m, scarf).Protect ?? 0).toBe(0);
    const sitrus: Candidate = {...m.candidates[0], item: 'Sitrus Berry'};
    expect(candidateMoveProbs(m, sitrus)['Sucker Punch']).toBeGreaterThan(0);
  });
  it('open sheet moves are certain and default guesses are not', () => {
    const o = buildMonInference('Garchomp', {species: 'Garchomp', moves: ['Earthquake'], nature: 'Jolly'}, INFER_CONFIG).mon;
    expect(monMoveProbs(o)).toEqual({Earthquake: 1});
    const d = closed('Cobalion');
    for (const p of Object.values(monMoveProbs(d))) expect(p).toBeLessThan(1);
  });
});
