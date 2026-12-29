import {describe, expect, it} from 'vitest';
import {explain, PREVIEW_CONFIG, withPreviewConfig, type PreviewMatrix} from '../../src';
import {scoreAllOptions} from '../../src/preview/rank';
import {handcheck, mkMatrix} from './helpers';

const cfg = PREVIEW_CONFIG;
const optionOf = (m: PreviewMatrix, c = cfg, lead: [number, number] = [0, 1]) =>
  scoreAllOptions(m, c).find(o => o.lead2[0] === lead[0] && o.lead2[1] === lead[1])!;

describe('explain', () => {
  it('E-1 one line starting with the lead names, at most 160 chars', () => {
    const m = handcheck();
    const r = explain(optionOf(m), m, cfg);
    expect(r.startsWith('Lead A + B: ')).toBe(true);
    expect(r).not.toContain('\n');
    expect(r.length).toBeLessThanOrEqual(160);
  });
  it('E-2 the first clause comes from the largest positive contribution', () => {
    const m = handcheck();
    const o = optionOf(m);
    expect(o.contributions.coverage).toBeGreaterThan(o.contributions.speed);
    expect(explain(o, m, cfg)).toBe("Lead A + B: A's attack KOs j0 100%; outspeeds 50% of their threats");
  });
  it('E-3 the risk clause appears at exposure <= -riskMin only', () => {
    const m = handcheck();
    const o = optionOf(m);
    const x = -o.contributions.exposure;
    expect(x).toBeGreaterThan(0);
    const low = withPreviewConfig({riskMin: x - 0.01}).config;
    const high = withPreviewConfig({riskMin: x + 0.01}).config;
    expect(explain(o, m, low)).toContain('risk: ');
    expect(explain(o, m, high)).not.toContain('risk: ');
    expect(explain(o, m, low)).toMatch(/risk: j\d hits [A-D] for \d+%$/);
  });
  it('E-4 low confidence is marked once, when a named opponent is shrunk', () => {
    const m = {...handcheck(), oppShrink: [0.4, 0.4]};
    const r = explain(optionOf(m), m, withPreviewConfig({riskMin: 0.01}).config);
    expect(r.endsWith(' (low confidence)')).toBe(true);
    expect(r.match(/low confidence/g)).toHaveLength(1);
    expect(explain(optionOf(handcheck()), handcheck(), cfg)).not.toContain('low confidence');
  });
  it('E-5 no qualifying term gives the fallback', () => {
    const m = mkMatrix({oppWeight: [1], dealt: Array.from({length: 4}, () => [0]), taken: Array.from({length: 4}, () => [0]), first: 0});
    expect(explain(optionOf(m), m, cfg)).toBe('Lead A + B: best overall score');
  });
  it('E-6 a long line drops whole clauses and never cuts mid-word', () => {
    const long = (c: string) => `Mon ${c.repeat(20)} word`;
    const m = mkMatrix({
      oppWeight: [1], dealt: [[1], [1], [0], [0]], taken: Array.from({length: 4}, () => [0]),
      names: {me: [long('a'), long('b'), 'C', 'D'], opp: [long('o')]},
    });
    const short = explain(optionOf(m), m, cfg);
    expect(short.length).toBeLessThanOrEqual(160);
    expect(short).toContain('KOs');
    expect(short).not.toContain('outspeeds');
    // a single clause that is itself too long is cut at a space
    const huge = (c: string) => Array.from({length: 12}, () => c.repeat(6)).join(' ');
    const m2 = mkMatrix({oppWeight: [1], dealt: [[1], [1], [0], [0]], taken: Array.from({length: 4}, () => [0]), names: {me: [huge('a'), huge('b'), 'C', 'D'], opp: [huge('o')]}});
    const cut = explain(optionOf(m2), m2, cfg);
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut).toMatch(/[a-z]$/);
    const words = new Set(huge('a').split(' ').concat(huge('b').split(' '), huge('o').split(' '), ['Lead', '+', 'KOs', 'hits', "'s", 'attack']));
    for (const w of cut.replace(/[:;]/g, '').split(' ')) {
      if (w.includes("'s")) continue;
      expect([...words].some(x => x === w || x.startsWith(w.replace(/^'s/, '')) || /^\d+%$/.test(w) || w === '')).toBe(true);
    }
  });
  it('names Tailwind, Fake Out and spread clauses with real mons', () => {
    const dealt = [[0.8], [0.8], [0.2], [0.2]];
    const mk = (roles: object[], extra: object = {}) => mkMatrix({oppWeight: [1], dealt, taken: [[0], [0], [0], [0]], first: 0.5, firstTW: 0.9, roles, ...extra});
    const tw = mk([{tailwind: true}, {}, {}, {}]);
    expect(explain(optionOf(tw), tw, cfg)).toContain('Tailwind from A lets 3 of 3 outspeed their threats');
    const fo = mk([{fakeOut: true}, {}, {}, {}]);
    const heavy = withPreviewConfig({weights: {coverage: 0, synergy: 1}}).config;
    expect(explain(optionOf(fo, heavy), fo, heavy)).toContain('Fake Out + B');
    const tr = mk([{redirect: true}, {setup: true}, {}, {}]);
    expect(explain(optionOf(tr, heavy), tr, heavy)).toContain('A redirects for B');
  });
});
