import {describe, expect, it} from 'vitest';
import type {OpponentSheet} from '../../src';
import {buildPreviewState} from '../../src/preview/input';
import {mySets, OPP6} from './helpers';

const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
  return o;
};
const codes = (ws: {code: string}[]) => ws.map(w => w.code);
const sheet = (species: string, o: Partial<OpponentSheet> = {}): OpponentSheet =>
  ({species, ability: 'Rough Skin', item: 'Choice Scarf', moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect'], nature: 'Jolly', ...o});

describe('buildPreviewState', () => {
  it('builds a closed 6v6 with capped candidates', () => {
    const r = buildPreviewState({me: mySets, opp: OPP6});
    expect(r.usable).toBe(true);
    expect(r.state.inference!.opp).toHaveLength(6);
    for (const m of r.state.inference!.opp) expect(m.candidates.length).toBeLessThanOrEqual(r.config.candidateCap);
    expect(r.unknownOpp).toEqual(Array(6).fill(false));
  });
  it('profile and explicit config set the cap', () => {
    const dev = buildPreviewState({me: mySets, opp: OPP6}, {profile: 'device'});
    expect(dev.config.candidateCap).toBe(6);
    for (const m of dev.state.inference!.opp) expect(m.candidates.length).toBeLessThanOrEqual(6);
    expect(buildPreviewState({me: mySets, opp: OPP6}, {profile: 'device', config: {candidateCap: 9}}).config.candidateCap).toBe(9);
  });
  it('an open sheet fixes item and ability on every candidate', () => {
    const r = buildPreviewState({me: mySets, opp: OPP6, oppSheets: [sheet('Garchomp', {ability: 'Rough Skin', item: 'Choice Scarf'})]});
    expect(r.state.sides.opp.team[0].sheet?.item).toBe('Choice Scarf');
    const m = r.state.inference!.opp[0];
    expect(m.mode).toBe('open');
    expect(m.candidates.every(c => c.item === 'Choice Scarf' && c.ability === 'Rough Skin')).toBe(true);
    expect(codes(r.warnings)).not.toContain('SheetIgnored');
  });
  it('a sheet for a species not on the team is ignored', () => {
    const r = buildPreviewState({me: mySets, opp: OPP6, oppSheets: [sheet('Pikachu')]});
    expect(codes(r.warnings)).toContain('SheetIgnored');
    expect(r.state.inference!.opp.every(m => m.mode !== 'open')).toBe(true);
    expect(r.usable).toBe(true);
  });
  it('flags an unknown opponent species', () => {
    const r = buildPreviewState({me: mySets, opp: ['Garchomp', 'Notamon']});
    expect(r.unknownOpp).toEqual([false, true]);
    expect(codes(r.warnings)).toContain('UnknownEntity');
    expect(r.usable).toBe(true);
  });
  it('flags my unknown species and keeps the slot', () => {
    const sets = [...mySets];
    sets[2] = {...sets[2], species: 'Notamon'};
    const r = buildPreviewState({me: sets, opp: OPP6});
    expect(r.unusableMe[2]).toBe(true);
    expect(r.unusableMe.filter(Boolean)).toHaveLength(1);
    expect(r.state.sides.me.team).toHaveLength(6);
  });
  it('builds the team from sheets when opp is empty', () => {
    const r = buildPreviewState({me: mySets, opp: [], oppSheets: [sheet('Garchomp'), sheet('Incineroar', {ability: 'Intimidate', item: 'Sitrus Berry', moves: ['Fake Out', 'Flare Blitz', 'Knock Off', 'Parting Shot']})]});
    expect(r.state.sides.opp.team.map(m => m.species)).toEqual(['Garchomp', 'Incineroar']);
    expect(r.usable).toBe(true);
  });
  it('empty opp and no sheets is unusable', () => {
    const r = buildPreviewState({me: mySets, opp: []});
    expect(codes(r.warnings)).toContain('NoOpponent');
    expect(r.usable).toBe(false);
  });
  it('3 sets is too small; 7 sets is truncated', () => {
    const small = buildPreviewState({me: mySets.slice(0, 3), opp: OPP6});
    expect(codes(small.warnings)).toContain('TeamTooSmall');
    expect(small.usable).toBe(false);
    const big = buildPreviewState({me: [...mySets, mySets[0]], opp: OPP6});
    expect(codes(big.warnings)).toContain('TeamTruncated');
    expect(big.state.sides.me.team).toHaveLength(6);
    expect(buildPreviewState({me: mySets, opp: [...OPP6, 'Gengar']}).state.sides.opp.team).toHaveLength(6);
  });
  it('does not mutate frozen input and does not share state between calls', () => {
    const input = deepFreeze({me: structuredClone(mySets), opp: [...OPP6], oppSheets: [sheet('Garchomp')]});
    const a = buildPreviewState(input);
    const b = buildPreviewState(input);
    expect(a.state).not.toBe(b.state);
    expect(a.state.inference).not.toBe(b.state.inference);
    expect(a.state.inference).toEqual(b.state.inference);
  });
  it('warns LowConfidence for a species with no usage data', () => {
    const r = buildPreviewState({me: mySets, opp: ['Heatran', 'Garchomp']});
    expect(r.warnings.filter(w => w.code === 'LowConfidence').map(w => w.index)).toEqual([0]);
  });
});
