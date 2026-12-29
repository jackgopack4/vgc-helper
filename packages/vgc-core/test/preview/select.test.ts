import {describe, expect, it} from 'vitest';
import {contributionsOf, PREVIEW_CONFIG, rankOptions, scoreOf, selectPreview, termsOf, usageFor, withBase, type OpponentSheet} from '../../src';
import {buildPreviewState} from '../../src/preview/input';
import {handcheck, loadSets, mySets, OPP6} from './helpers';

const codes = (ws: {code: string}[]) => ws.map(w => w.code);
const WHIM = 0, SNEA = 3, REGI = 5;

describe('selectPreview', () => {
  it('S-0 Mega holders are scored as Megas: the fixture top 3 are the same as before M7 step 1', () => {
    // Pinned from the run at faf5ce4. If initBattle's base forme leaked into the preview, Charizard would drop out of the third bring-4.
    const top = selectPreview({me: mySets, opp: OPP6}).options.slice(0, 3);
    expect(top.map(o => o.bring4)).toEqual([[0, 3, 4, 5], [0, 2, 4, 5], [0, 1, 4, 5]]);
    expect(top.map(o => o.lead2)).toEqual([[4, 5], [4, 5], [4, 5]]);
    [0.5294, 0.5277, 0.5078].forEach((v, i) => expect(top[i].score).toBeCloseTo(v, 3));
  });
  it('S-1 known best lead: handcheck order, then a real-calc anchor', () => {
    const all = rankOptions(handcheck(), {maxPerBring4: 99}, 6);
    expect(all.map(o => o.lead2)).toEqual([[0, 1], [0, 2], [1, 2], [0, 3], [1, 3], [2, 3]]);
    // Only Whimsicott (Fairy) and Regidrago (Dragon) hit both Garchomp and Dragonite super effectively.
    const r = selectPreview({me: mySets, opp: ['Garchomp', 'Dragonite']});
    const top = r.options[0];
    expect(top.bring4).toContain(WHIM);
    expect(top.bring4).toContain(REGI);
    expect(top.lead2).toContain(REGI);
  });
  it('S-2 Trick Room team: the setter leads, and loses its credit without the move', () => {
    const me = loadSets('preview-trickroom');
    const opp = ['Whimsicott', 'Sneasler', 'Dragonite', 'Staraptor', 'Garchomp', 'Incineroar'];
    const base = selectPreview({me, opp});
    const top = base.options[0];
    expect(top.lead2).toContain(0); // Hatterene
    const noTR = me.map((s, i) => (i === 0 ? {...s, moves: s.moves.map(m => (m === 'Trick Room' ? 'Protect' : m))} : s));
    const after = selectPreview({me: noTR, opp}, {topN: 90, config: {maxPerBring4: 99}});
    const same = after.options.find(o => o.bring4.join() === top.bring4.join() && o.lead2.join() === top.lead2.join())!;
    expect(same.terms.speed).toBeLessThan(top.terms.speed);
  });
  it('S-3 without base rows, two Mega holders pay megaClash exactly and stay out of the top 3', () => {
    const me = loadSets('preview-twomega');
    const full = selectPreview({me, opp: OPP6}, {topN: 90, config: {maxPerBring4: 99}});
    // The flat dead-item cost applies to a matrix built without base rows (one that a caller strips).
    const {base: _base, ...plain} = full.matrix;
    const flat = rankOptions(plain, {maxPerBring4: 99}, 90);
    const both = flat.filter(o => o.bring4.includes(0) && o.bring4.includes(1));
    expect(both.length).toBeGreaterThan(0);
    for (const o of both) expect(o.contributions.megaClash).toBe(-PREVIEW_CONFIG.weights.megaClash);
    for (const o of flat.filter(o => !(o.bring4.includes(0) && o.bring4.includes(1)))) expect(o.contributions.megaClash).toBe(-0);
    expect(flat.slice(0, 3).every(o => !(o.bring4.includes(0) && o.bring4.includes(1)))).toBe(true);
    // With base rows (M7 step 1c) the clash cost is in the rows. Observed: a bring-4 with both holders ranks third
    // (score 0.3145 against 0.3159 for the best), because base Kangaskhan still adds a little. Weights are not tuned for this.
  });
  it('S-3b with base rows every two-holder option picks the better holder and pays no flat clash', () => {
    const me = loadSets('preview-twomega');
    const r = selectPreview({me, opp: OPP6}, {topN: 90, config: {maxPerBring4: 99}});
    const both = r.options.filter(o => o.bring4.includes(0) && o.bring4.includes(1));
    expect(both.length).toBe(36);
    const scoreWith = (mega: number, o: (typeof both)[number]) => {
      const view = withBase(r.matrix, [1 - mega]);
      return scoreOf(contributionsOf(termsOf(view, o.bring4, o.lead2, PREVIEW_CONFIG), PREVIEW_CONFIG));
    };
    for (const o of both) {
      expect(Math.abs(o.contributions.megaClash)).toBe(0);
      expect([0, 1]).toContain(o.mega);
      const s0 = scoreWith(0, o), s1 = scoreWith(1, o);
      expect(o.score).toBeCloseTo(Math.max(s0, s1), 9);
      expect(o.mega).toBe(s1 > s0 + 1e-9 ? 1 : 0);
    }
    for (const o of r.options.filter(o => !(o.bring4.includes(0) && o.bring4.includes(1)))) expect(o.mega === undefined || [0, 1].includes(o.mega)).toBe(true);
  });
  it('S-3c the reason line names the holder that Mega Evolves and stays within 160 chars', () => {
    const me = loadSets('preview-twomega');
    const r = selectPreview({me, opp: OPP6}, {topN: 90, config: {maxPerBring4: 99}});
    const o = r.options.find(x => x.bring4.includes(0) && x.bring4.includes(1))!;
    expect(o.reason).toMatch(/\(Mega (Kangaskhan|Garchomp), (Kangaskhan|Garchomp) stays base\)/);
    expect(r.options.every(x => x.reason.length <= 160)).toBe(true);
  });
  it('S-4 a species with no usage data is flagged, warned and shrunk toward neutral', () => {
    expect(usageFor('Heatran')).toBeUndefined();
    const opp = ['Heatran', 'Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Kingambit'];
    const r = selectPreview({me: mySets, opp});
    const raw = selectPreview({me: mySets, opp}, {config: {lowConfShrink: 0}});
    const s = PREVIEW_CONFIG.lowConfShrink;
    expect(r.matrix.oppFlags[0]).toContain('NoUsageData');
    expect(r.matrix.oppShrink[0]).toBe(s);
    expect(r.warnings.filter(w => w.code === 'LowConfidence').map(w => w.index)).toEqual([0]);
    for (let i = 0; i < 6; i++) {
      expect(r.matrix.dealt[i][0].pressure).toBeCloseTo((1 - s) * raw.matrix.dealt[i][0].pressure + s * PREVIEW_CONFIG.neutral, 9);
      expect(r.matrix.taken[i][0].pressure).toBeCloseTo((1 - s) * raw.matrix.taken[i][0].pressure + s * PREVIEW_CONFIG.neutral, 9);
    }
  });
  it('S-5 an open sheet makes the move list exact and the prior tighter', () => {
    const sheet: OpponentSheet = {species: 'Garchomp', ability: 'Rough Skin', item: 'Choice Scarf', nature: 'Jolly', moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect']};
    const input = {me: mySets, opp: OPP6};
    const open = selectPreview({...input, oppSheets: [sheet]});
    const closed = selectPreview(input);
    for (let i = 0; i < 6; i++) {
      const c = open.matrix.taken[i][0];
      expect(c.moves.length).toBeGreaterThan(0);
      for (const m of c.moves) expect(m.p).toBeCloseTo(1, 9);
      expect(c.pressure).toBeCloseTo(Math.max(...c.moves.map(m => m.pressure)), 9);
    }
    const n = (i: typeof input & {oppSheets?: OpponentSheet[]}) => buildPreviewState(i).state.inference!.opp[0].candidates.length;
    expect(n({...input, oppSheets: [sheet]})).toBeLessThanOrEqual(n(input));
    expect(open.warnings.filter(w => w.code === 'LowConfidence' && w.index === 0)).toEqual([]);
    expect(closed.matrix.taken[0][0].moves.every(m => m.p < 1)).toBe(true);
    const odd = selectPreview({...input, oppSheets: [{...sheet, nature: 'Calm'}]});
    expect(odd.matrix.oppFlags[0]).toContain('NatureNotInUsage');
    expect(odd.matrix.oppShrink[0]).toBeGreaterThan(0);
  });
  it('S-6 a sheet for a species not on the team is ignored', () => {
    const input = {me: mySets, opp: OPP6};
    const bad = selectPreview({...input, oppSheets: [{species: 'Pikachu', moves: ['Thunderbolt']}]});
    expect(codes(bad.warnings)).toContain('SheetIgnored');
    expect(bad.options).toEqual(selectPreview(input).options);
  });
  it('S-7 weight overrides steer the result; a negative weight falls back with BadConfig', () => {
    const syn = selectPreview({me: mySets, opp: OPP6}, {config: {weights: {coverage: 0, exposure: 0, speed: 0, synergy: 1, megaClash: 0}, synergy: {spread: 0, redirect: 0}}});
    expect(syn.options[0].lead2).toContain(SNEA); // the only Fake Out user
    const neg = selectPreview({me: mySets, opp: OPP6}, {config: {weights: {coverage: -1}}});
    expect(codes(neg.warnings)).toContain('BadConfig');
    expect(neg.options).toEqual(selectPreview({me: mySets, opp: OPP6}).options);
  });
  it("S-8 forms 'actual' never scores the top option below 'worst'", () => {
    const w = selectPreview({me: mySets, opp: OPP6}).options[0].score;
    const a = selectPreview({me: mySets, opp: OPP6}, {forms: 'actual'}).options[0].score;
    expect(a).toBeGreaterThanOrEqual(w - 1e-9);
  });
  it('S-9 topN sets the length and keeps the first option', () => {
    const one = selectPreview({me: mySets, opp: OPP6}, {topN: 1});
    const five = selectPreview({me: mySets, opp: OPP6}, {topN: 5});
    expect(one.options).toHaveLength(1);
    expect(five.options).toHaveLength(5);
    expect(five.options[0]).toEqual(one.options[0]);
  });
  it('returns scored count, names and reasons for a normal call', () => {
    const r = selectPreview({me: mySets, opp: OPP6});
    expect(r.optionsScored).toBe(90);
    expect(r.names.me).toHaveLength(6);
    for (const o of r.options) { expect(o.reason.startsWith('Lead ')).toBe(true); expect(o.reason.length).toBeLessThanOrEqual(160); }
  });
});
