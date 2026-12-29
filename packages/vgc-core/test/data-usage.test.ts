import {describe, it, expect} from 'vitest';
import raw from '../data/usage-regmc.json';
import {bulkFor, usageFor, usageSources, usageWarnings, isLegalSpread, canonicalName, type UsageFile} from '../src';

const file = raw as unknown as UsageFile;

describe('usage data layer', () => {
  it('every usage name resolves or was reported as UnknownEntity', () => {
    const warned = new Set(usageWarnings().filter(w => w.code === 'UnknownEntity').map(w => (w as unknown as {name: string}).name));
    for (const [species, s] of Object.entries(file.species)) {
      expect(usageFor(species), species).toBeDefined();
      const kinds: ['moves' | 'items' | 'abilities', 'move' | 'item' | 'ability'][] = [['moves', 'move'], ['items', 'item'], ['abilities', 'ability']];
      for (const [field, kind] of kinds) {
        for (const [name] of s[field]) expect(canonicalName(kind, name) !== undefined || warned.has(name), `${species} ${kind} ${name}`).toBe(true);
      }
    }
  });

  it('canonicalizes ids to display names', () => {
    const inc = usageFor('Incineroar')!;
    expect(inc.items[0][0]).toBe('Sitrus Berry');
    expect(inc.moves.map(m => m[0])).toContain('Fake Out');
    expect(inc.abilities[0][0]).toBe('Intimidate');
  });

  it('every bulk pick is at most 32 per stat and 66 in total', () => {
    for (const [species, s] of Object.entries(file.species)) {
      const picks = [s.bulk.any, ...Object.values(s.bulk.byNature)].flatMap(b => [b.phys, b.spec]);
      for (const p of picks) expect(isLegalSpread(p.sp), `${species} ${p.n} ${p.sp.join('/')}`).toBe(true);
    }
    expect(usageWarnings().filter(w => w.code === 'InvalidBulkPick')).toEqual([]);
  });

  describe('bulkFor', () => {
    it('uses byNature when the nature is present', () => {
      const r = bulkFor('Incineroar', 'Jolly', 'Physical');
      const want = file.species.Incineroar.bulk.byNature.Jolly.phys;
      expect(r.nature).toBe('Jolly');
      expect([r.statPoints.hp, r.statPoints.atk, r.statPoints.def, r.statPoints.spa, r.statPoints.spd, r.statPoints.spe]).toEqual(want.sp);
      expect(r.lowConfidence).toBe(false);
    });
    it('falls back to any when the nature is absent or not given', () => {
      const any = file.species.Incineroar.bulk.any.spec;
      for (const nat of [undefined, 'Quirky-not-a-nature']) {
        const r = bulkFor('Incineroar', nat, 'Special');
        expect(r.nature).toBe(any.n);
        expect(r.statPoints.spd).toBe(any.sp[4]);
      }
    });
    it('returns a legal synthetic worst case for a species without usage data', () => {
      const phys = bulkFor('Cobalion', undefined, 'Physical');
      const spec = bulkFor('Not A Real Mon', 'Timid', 'Special');
      for (const r of [phys, spec]) {
        expect(r.lowConfidence).toBe(true);
        expect(isLegalSpread([r.statPoints.hp, r.statPoints.atk, r.statPoints.def, r.statPoints.spa, r.statPoints.spd, r.statPoints.spe])).toBe(true);
      }
      expect(phys.nature).toBe('Bold');
      expect(phys.statPoints.def).toBe(32);
      expect(spec.nature).toBe('Calm');
      expect(spec.statPoints.spd).toBe(32);
    });
  });

  describe('usageSources', () => {
    it('mixes the base entry with its Mega entries, weighted by usage', () => {
      const src = usageSources('Charizard');
      const names = src.map(s => s.entry.species).sort();
      expect(names).toEqual(['Charizard', 'Charizard-Mega-X', 'Charizard-Mega-Y']);
      expect(src.reduce((a, s) => a + s.weight, 0)).toBeCloseTo(1, 12);
      const total = src.reduce((a, s) => a + s.entry.usage, 0);
      for (const s of src) expect(s.weight).toBeCloseTo(s.entry.usage / total, 12);
    });
    it('a species without a Mega entry has one source of weight 1', () => {
      const src = usageSources('Incineroar');
      expect(src.map(s => s.entry.species)).toEqual(['Incineroar']);
      expect(src[0].weight).toBe(1);
    });
    it('does not mix formes that only share a base species', () => {
      const names = usageSources('Rotom-Wash').map(s => s.entry.species);
      expect(names).toEqual(['Rotom-Wash']);
    });
    it('uses the stone mapping: Meowstic gets only its own Mega, and each Mega entry knows its stone', () => {
      expect(usageSources('Meowstic').map(s => s.entry.species).sort()).toEqual(['Meowstic', 'Meowstic-M-Mega']);
      expect(usageFor('Charizard-Mega-Y')!.stone).toBe('Charizardite Y');
      expect(usageFor('Charizard')!.stone).toBeUndefined();
    });
    it('is empty for a species without usage data', () => {
      expect(usageSources('Cobalion')).toEqual([]);
      expect(usageSources('Not A Real Mon')).toEqual([]);
    });
    it('keeps each source with its own item shares (Staraptor)', () => {
      const src = usageSources('Staraptor');
      const base = src.find(s => !s.entry.isMega)!;
      const mega = src.find(s => s.entry.isMega)!;
      expect(base.entry.items[0]).toEqual(['Choice Scarf', expect.any(Number)]);
      expect(mega.entry.items[0][0]).toBe('Staraptite');
      expect(base.weight).toBeLessThan(0.2);
    });
  });
});
