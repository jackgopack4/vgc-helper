import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {lookupMove} from '../../src/dex';
import {POWDER_MOVES} from '../../src/turn/movedata';
import {FORCE_SWITCH, SELF_SWITCH} from '../../src/turn/pivot';
import {DRAIN, RECOIL, SELF_STAGE} from '../../src/turn/residual';

/** Hand tables checked against the Showdown data at the Champions ref (M7c C1), in the form of the REFLECTABLE test. */
type Mech = {
  selfSwitch?: string; forceSwitch?: true; recoil?: [number, number]; drain?: [number, number];
  selfBoosts?: Record<string, number>; flags: string[];
};
const data = JSON.parse(readFileSync(join(__dirname, '..', '..', 'data', 'sim-mechanics.json'), 'utf8')).moves as Record<string, Mech>;
const inGen0 = (id: string): boolean => !!lookupMove(id);
const sorted = (xs: Iterable<string>): string[] => [...xs].sort();
const frac = ([n, d]: [number, number]): number => n / d;

describe('hand tables against the Showdown data (M7c C1)', () => {
  it('SELF_SWITCH is the selfSwitch moves of gen 0, except Teleport and Revival Blessing (documented in pivot.ts)', () => {
    const want = Object.entries(data).filter(([id, m]) => m.selfSwitch && inGen0(id) && !['teleport', 'revivalblessing'].includes(id)).map(([id]) => id);
    expect(sorted(SELF_SWITCH)).toEqual(sorted(want));
  });
  it('Teleport and Revival Blessing carry selfSwitch in the data and stay out of SELF_SWITCH on purpose', () => {
    expect(data.teleport.selfSwitch).toBeTruthy();
    expect(data.revivalblessing.selfSwitch).toBeTruthy();
    expect(SELF_SWITCH.has('teleport') || SELF_SWITCH.has('revivalblessing')).toBe(false);
  });
  it('FORCE_SWITCH is the forceSwitch moves of gen 0', () => {
    const want = Object.entries(data).filter(([id, m]) => m.forceSwitch && inGen0(id)).map(([id]) => id);
    expect(sorted(FORCE_SWITCH)).toEqual(sorted(want));
  });
  it('RECOIL is the recoil moves of gen 0, with the data share', () => {
    const want = Object.entries(data).filter(([id, m]) => m.recoil && inGen0(id)).map(([id]) => id);
    expect(sorted(Object.keys(RECOIL))).toEqual(sorted(want));
    for (const [id, share] of Object.entries(RECOIL)) expect(share, id).toBeCloseTo(frac(data[id].recoil!), 10);
  });
  it('DRAIN is the drain moves of gen 0, with the data share', () => {
    const want = Object.entries(data).filter(([id, m]) => m.drain && inGen0(id)).map(([id]) => id);
    expect(sorted(Object.keys(DRAIN))).toEqual(sorted(want));
    for (const [id, share] of Object.entries(DRAIN)) expect(share, id).toBeCloseTo(frac(data[id].drain!), 10);
  });
  it('SELF_STAGE is the self-boost moves with a drop on the user, with the data stages', () => {
    for (const [id, delta] of Object.entries(SELF_STAGE)) expect(data[id].selfBoosts, id).toEqual(delta);
    const dropMoves = Object.entries(data).filter(([id, m]) => inGen0(id) && m.selfBoosts && Object.values(m.selfBoosts).every(v => v < 0)).map(([id]) => id);
    expect(sorted(Object.keys(SELF_STAGE))).toEqual(sorted(dropMoves));
  });
  it('POWDER_MOVES is the powder-flag moves of the data', () => {
    expect(sorted(POWDER_MOVES)).toEqual(sorted(Object.entries(data).filter(([id, m]) => m.flags.includes('powder') && inGen0(id)).map(([id]) => id)));
  });
});
