import {describe, expect, it} from 'vitest';
import {oppPositivePriorityProb} from '../../src/turn/order';
import {resolvePair} from '../../src/turn/resolve';
import {valueOf} from '../../src/turn/value';
import {TURN_CONFIG} from '../../src/turn/config';
import {FOE0, FOE1, SELF, SIDE, ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, scenario, sw} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect', 'Wide Guard', 'Quick Guard', 'Solar Beam', 'Snipe Shot', 'Fake Out']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect', 'Tailwind', 'Rock Slide', 'Earthquake', 'Wide Guard']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const ME = [G, K, S, B];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const BENCH = [{type: 'BroughtRevealed', side: 'opp', species: ['Incineroar']}];
const base = (events: Record<string, unknown>[] = []) => scenario({me: ME, opp: OPP, events: [...BENCH, ...events]});
const run = (s: ReturnType<typeof base>, my: ReturnType<typeof joint>, o0: ReturnType<typeof oppPass>, o1: ReturnType<typeof oppPass>) => resolvePair(ctxOf(s), my, [o0, o1]);

describe('resolvePair (M7 step 7)', () => {
  it('cov:protect an attack into a Protecting mon at streak 0 deals 0', () => {
    const s = base();
    const my = joint(mv(0, 'Moonblast', FOE0), pass(1));
    const open = run(s, my, oppPass(0), oppPass(1));
    const prot = run(s, my, oppMove(s, 0, 'Protect', SELF), oppPass(1));
    expect(open.dealt[0]).toBeGreaterThan(0);
    expect(prot.dealt[0]).toBe(0);
    expect(prot.koOpp[0]).toBe(0);
  });

  it('a switch makes my attack hit the incoming mon with the table value', () => {
    const s = base();
    const ctx = ctxOf(s);
    const my = joint(mv(0, 'Moonblast', FOE0), pass(1));
    const r = resolvePair(ctx, my, [oppSwitch(s, 0, 2), oppPass(1)]);
    const want = Math.min(ctx.table.mine(0, 'Moonblast', 2).meanPct, s.sides.opp.team[2].hpPct);
    expect(r.dealt[0]).toBeCloseTo(want, 9);
  });

  it('cov:wide-guard Wide Guard zeroes my spread move', () => {
    const s = base();
    const my = joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}), pass(1));
    const open = run(s, my, oppPass(0), oppPass(1));
    const wg = run(s, my, oppMove(s, 0, 'Wide Guard', SIDE), oppPass(1));
    expect(open.dealt[0] + open.dealt[1]).toBeGreaterThan(0);
    expect(wg.dealt).toEqual([0, 0]);
    expect(wg.flags.spreadBlockedByWideGuard).toBe(true);
  });

  it('Wide Guard stays certain after two uses, and a Protect after a guard has chance 1/3', () => {
    const guarded = (n: number) => {
      const ev: Record<string, unknown>[] = [];
      for (let t = 0; t < n; t++) ev.push({type: 'MoveUsed', side: 'me', species: 'Gardevoir', move: 'Wide Guard'}, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Rock Slide'}, {type: 'TurnEnded'});
      return base(ev);
    };
    const s2 = guarded(2);
    expect(s2.sides.me.team[0].protectStreak).toBe(2);
    const wg = run(s2, joint(mv(0, 'Wide Guard', SIDE), pass(1)), oppMove(s2, 0, 'Rock Slide', {kind: 'spreadFoes'}), oppPass(1));
    expect(wg.taken).toEqual([0, 0]);
    const s1 = guarded(1);
    expect(s1.sides.me.team[0].protectStreak).toBe(1);
    const prot = run(s1, joint(mv(0, 'Protect', SELF), pass(1)), oppMove(s1, 0, 'Moonblast', FOE0), oppPass(1));
    const open = run(s1, joint(mv(0, 'Wide Guard', SIDE), pass(1)), oppMove(s1, 0, 'Moonblast', FOE0), oppPass(1));
    expect(open.taken[0]).toBeGreaterThan(0);
    expect(prot.taken[0]).toBeCloseTo(open.taken[0] * (1 - 1 / 3), 9);
  });

  it('cov:redirect Follow Me moves damage from the partner to the redirector, and Snipe Shot ignores it', () => {
    const s = base();
    const plain = run(s, joint(mv(0, 'Moonblast', FOE0), pass(1)), oppPass(0), oppMove(s, 1, 'Follow Me', SELF));
    expect(plain.dealt[1]).toBeGreaterThan(plain.dealt[0]);
    expect(plain.flags.redirected).toBe(true);
    const snipe = run(s, joint(mv(0, 'Snipe Shot', FOE0), pass(1)), oppPass(0), oppMove(s, 1, 'Follow Me', SELF));
    expect(snipe.dealt[0]).toBeGreaterThan(0);
    expect(snipe.dealt[1]).toBe(0);
  });

  it('cov:fake-out a Fake Out that surely lands flinches my attacker, which then deals 0', () => {
    const s = scenario({me: ME, opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler']});
    const r = run(s, joint(mv(0, 'Moonblast', FOE0), pass(1)), oppMove(s, 0, 'Fake Out', FOE0), oppPass(1));
    expect(r.flags.flinchMe[0]).toBeGreaterThan(0.99);
    expect(r.dealt[0] + r.dealt[1]).toBeLessThan(1e-6);
    expect(r.taken[0]).toBeGreaterThan(0);
  });

  it('cov:sucker-punch Sucker Punch into Protect or a status move deals 0, and into an attack it deals damage', () => {
    const sk = scenario({me: [K, G, S, B], opp: OPP, events: BENCH});
    const j = joint(mv(0, 'Sucker Punch', FOE0), pass(1));
    expect(run(sk, j, oppMove(sk, 0, 'Protect', SELF), oppPass(1)).dealt[0]).toBe(0);
    expect(run(sk, j, oppMove(sk, 0, 'Tailwind', SIDE), oppPass(1)).dealt[0]).toBe(0);
    expect(run(sk, j, oppMove(sk, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)).dealt[0]).toBeGreaterThan(0);
  });

  it('cov:charge Solar Beam without sun deals 0; in sun it deals damage', () => {
    const j = joint(mv(0, 'Solar Beam', FOE0), pass(1));
    const none = base();
    const sun = base([{type: 'FieldChanged', kind: 'weather', value: 'Sun'}]);
    expect(run(none, j, oppPass(0), oppPass(1)).dealt[0]).toBe(0);
    expect(run(sun, j, oppPass(0), oppPass(1)).dealt[0]).toBeGreaterThan(0);
  });

  it('a faster KO lowers the KO\'d mon\'s damage on me', () => {
    const lowHp = [{type: 'HpChanged', side: 'opp', species: 'Rillaboom', hpPct: 1}];
    const fast = scenario({me: [S, K, G, B], opp: ['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], events: lowHp.map(e => ({...e, species: 'Rillaboom'}))});
    const slow = scenario({me: [S, K, G, B], opp: ['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], events: [...lowHp, {type: 'FieldChanged', kind: 'trickroom', value: true}]});
    const mine = joint(mv(0, 'Close Combat', FOE0), pass(1));
    const rFast = resolvePair(ctxOf(fast), mine, [oppMove(fast, 0, 'Wood Hammer', FOE0), oppPass(1)]);
    const rSlow = resolvePair(ctxOf(slow), mine, [oppMove(slow, 0, 'Wood Hammer', FOE0), oppPass(1)]);
    expect(rFast.taken[0]).toBeLessThan(rSlow.taken[0]);
  });

  it('Quick Guard with nothing to block changes nothing', () => {
    const s = base();
    const guard = run(s, joint(mv(0, 'Quick Guard', SIDE), pass(1)), oppMove(s, 0, 'Moonblast', FOE0), oppPass(1));
    const idle = run(s, joint(pass(0), pass(1)), oppMove(s, 0, 'Moonblast', FOE0), oppPass(1));
    expect(guard.taken).toEqual(idle.taken);
    expect(guard.taken[0]).toBeGreaterThan(0);
  });

  it('cov:unseen-fist Mega Golurk (Unseen Fist) breaks Protect for 1/4 damage, and only once it Mega Evolves', () => {
    const Gk = mkSet('Golurk-Mega', 'Adamant', [0, 32, 0, 0, 0, 0], {item: 'Golurkite', ability: 'Unseen Fist', moves: ['Drain Punch', 'Protect']});
    const s = scenario({me: [Gk, K, S, B], opp: OPP, events: BENCH});
    const my = (mega?: true) => joint(mv(0, 'Drain Punch', FOE0, mega), pass(1));
    const open = run(s, my(true), oppPass(0), oppPass(1));
    const hit = (mega?: true) => run(s, my(mega), oppMove(s, 0, 'Protect', SELF), oppPass(1));
    expect(hit().dealt[0]).toBe(0);
    expect(open.dealt[0]).toBeGreaterThan(0);
    expect(open.dealt[0]).toBeLessThan(100);
    expect(hit(true).dealt[0]).toBeCloseTo(open.dealt[0] * 0.25, 6);
    expect(hit(true).koOpp[0]).toBeLessThanOrEqual(open.koOpp[0]);
  });

  it('cov:piercing-drill Mega Excadrill (Piercing Drill) goes through Protect and Quick Guard at 1/4 damage; a non-contact move does not', () => {
    const Ex = mkSet('Excadrill-Mega', 'Adamant', [0, 32, 0, 0, 0, 0], {item: 'Excadrite', ability: 'Piercing Drill', moves: ['Iron Head', 'Fake Out', 'Rock Slide', 'Protect']});
    const s = scenario({me: [Ex, K, S, B], opp: OPP, events: BENCH});
    const j = (move: string, mega?: true) => joint(mv(0, move, FOE0, mega), pass(1));
    const open = run(s, j('Iron Head', true), oppPass(0), oppPass(1)).dealt[0];
    const prot = (mega?: true) => run(s, j('Iron Head', mega), oppMove(s, 0, 'Protect', SELF), oppPass(1)).dealt[0];
    expect(prot()).toBe(0);
    expect(prot(true)).toBeCloseTo(open * 0.25, 6);
    // Rock Slide has no contact flag, so Protect still stops it.
    const rock = run(s, joint(mv(0, 'Rock Slide', {kind: 'spreadFoes'}, true), pass(1)), oppMove(s, 0, 'Protect', SELF), oppPass(1));
    expect(rock.dealt[0]).toBe(0);
    // Quick Guard: a Mega Fake Out is only partly stopped without the ability, and goes through with it.
    const fo = (mega?: true) => run(s, j('Fake Out', mega), oppMove(s, 1, 'Quick Guard', SIDE), oppPass(0)).dealt[0];
    const foOpen = run(s, j('Fake Out', true), oppPass(0), oppPass(1)).dealt[0];
    expect(fo(true)).toBeGreaterThanOrEqual(fo());
    expect(fo(true)).toBeLessThan(foOpen + 1e-9);
  });

  it('cov:quick-guard Quick Guard blocks part of an opposing Fake Out, by who is first', () => {
    const s = base();
    const fo = oppMove(s, 1, 'Fake Out', FOE0);
    const idle = run(s, joint(pass(0), pass(1)), oppPass(0), fo);
    const guard = run(s, joint(mv(0, 'Quick Guard', SIDE), pass(1)), oppPass(0), fo);
    expect(idle.taken[0]).toBeGreaterThan(0);
    expect(guard.taken[0]).toBeLessThan(idle.taken[0]);
  });

  it('cov:prankster cov:gale-wings opponent priority counts the holder ability: Gale Wings is stopped by Quick Guard, Prankster is read', () => {
    const s = scenario({me: ME, opp: ['Talonflame', 'Klefki', 'Incineroar', 'Sneasler'], events: BENCH});
    const bb = oppMove(s, 0, 'Brave Bird', FOE0);
    const idle = run(s, joint(pass(0), pass(1)), bb, oppPass(1));
    const guard = run(s, joint(mv(0, 'Quick Guard', SIDE), pass(1)), bb, oppPass(1));
    expect(idle.taken[0]).toBeGreaterThan(0);
    expect(guard.taken[0]).toBeLessThan(idle.taken[0] * 0.5);
    expect(oppPositivePriorityProb(s, 1, 'Thunder Wave')).toBeGreaterThan(0.9);
    expect(oppPositivePriorityProb(s, 1, 'Flash Cannon')).toBe(0);
    expect(oppPositivePriorityProb(s, 0, 'Fake Out')).toBe(1);
    expect(oppPositivePriorityProb(s, 2, 'Thunder Wave')).toBe(0);
  });

  describe('abilities that change who is hit or whether a move works (step 10e)', () => {
    const mine = (species: string, ability: string, moves: string[]) => mkSet(species, 'Modest', [0, 0, 0, 32, 0, 32], {ability, moves});
    const T0 = mine('Gardevoir', 'Synchronize', ['Thunderbolt', 'Thunder Wave', 'Focus Blast', 'Protect']);
    const scn = (opp: string[], me = [T0, K, S, B]) => scenario({me, opp, events: opp.includes('Incineroar') ? BENCH : []});
    const j0 = (move: string, tgt = FOE0) => joint(mv(0, move, tgt), pass(1));

    it('cov:draw-ability Lightning Rod on the partner draws my Electric move away from the target', () => {
      const plain = scn(['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler']);
      const rod = scn(['Incineroar', 'Pikachu', 'Garchomp', 'Sneasler']);
      const open = run(plain, j0('Thunderbolt'), oppPass(0), oppPass(1)).dealt[0];
      const drawn = run(rod, j0('Thunderbolt'), oppPass(0), oppPass(1));
      expect(open).toBeGreaterThan(0);
      expect(drawn.dealt[0]).toBeLessThan(open * 0.1);
      expect(drawn.dealt[1]).toBeLessThan(2);
    });

    it('cov:draw-ability the opponent\'s own Lightning Rod partner draws its Electric move away from me (M7c C10)', () => {
      const hit = (partnerSpecies: string) => {
        const s = scn(['Garchomp', partnerSpecies, 'Incineroar', 'Sneasler']);
        return run(s, joint(pass(0), pass(1)), oppMove(s, 0, 'Thunderbolt', FOE0), oppPass(1)).taken[0];
      };
      const plain = hit('Rillaboom'), rod = hit('Pikachu');
      expect(plain).toBeGreaterThan(0);
      expect(rod).toBeLessThan(plain * 0.9);
    });

    it('my own Lightning Rod partner draws my Electric move', () => {
      const rodK = mine('Kingambit', 'Lightning Rod', ['Protect']);
      const s = scn(['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'], [T0, rodK, S, B]);
      expect(run(s, j0('Thunderbolt'), oppPass(0), oppPass(1)).dealt[0]).toBe(0);
    });

    it('cov:stalwart Stalwart ignores the draw', () => {
      const stal = mine('Gardevoir', 'Stalwart', ['Thunderbolt', 'Protect']);
      const s = scn(['Incineroar', 'Pikachu', 'Garchomp', 'Sneasler'], [stal, K, S, B]);
      expect(run(s, j0('Thunderbolt'), oppPass(0), oppPass(1)).dealt[0]).toBeGreaterThan(0);
    });

    it('cov:good-as-gold Prankster Thunder Wave fails against a Dark-type, and Good as Gold stops status moves', () => {
      const prank = mine('Gardevoir', 'Prankster', ['Thunder Wave', 'Protect']);
      const val = (opp: string[], me = [prank, K, S, B], tgt = FOE0) => run(scn(opp, me), j0('Thunder Wave', tgt), oppPass(0), oppPass(1)).statusValue;
      expect(val(['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'])).toBeGreaterThan(0);
      expect(val(['Incineroar', 'Garchomp', 'Rillaboom', 'Sneasler'])).toBeCloseTo(0, 9);
      // Without Prankster the Dark-type is paralysed as usual.
      expect(val(['Incineroar', 'Garchomp', 'Rillaboom', 'Sneasler'], [T0, K, S, B])).toBeGreaterThan(0);
      expect(val(['Gholdengo', 'Garchomp', 'Rillaboom', 'Sneasler'], [T0, K, S, B])).toBeCloseTo(0, 9);
    });

    it('cov:no-guard cov:accuracy No Guard makes Focus Blast certain', () => {
      const ng = mine('Gardevoir', 'No Guard', ['Focus Blast', 'Protect']);
      const s0 = scn(['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], [T0, K, S, B]);
      const s1 = scn(['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], [ng, K, S, B]);
      const a = run(s0, j0('Focus Blast'), oppPass(0), oppPass(1)).dealt[0];
      const b = run(s1, j0('Focus Blast'), oppPass(0), oppPass(1)).dealt[0];
      expect(a).toBeGreaterThan(0);
      expect(b / a).toBeCloseTo(1 / 0.7, 4);
    });
  });

  describe('weather, terrain and Mega Sol (step 10f)', () => {
    const wet = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Synchronize', moves: ['Hydro Pump', 'Fake Out', 'Protect']});
    const scn = (opp: string[]) => scenario({me: [wet, K, S, B], opp});
    const hit = (s: ReturnType<typeof scn>, move: string, tgt: typeof FOE0, o0: ReturnType<typeof oppPass>) =>
      run(s, joint(mv(0, move, tgt), pass(1)), o0, oppPass(1));

    it('cov:field-setter an opposing switch-in with Drought halves my Water move', () => {
      const s = scn(['Incineroar', 'Garchomp', 'Torkoal', 'Sneasler']);
      const calm = hit(s, 'Hydro Pump', FOE1, oppPass(0)).dealt[1];
      const sun = hit(s, 'Hydro Pump', FOE1, oppSwitch(s, 0, 2)).dealt[1];
      expect(calm).toBeGreaterThan(0);
      expect(sun).toBeLessThan(calm * 0.6);
    });

    it('cov:field-setter a Psychic Surge switch-in blocks my priority move against a grounded foe', () => {
      const s = scn(['Incineroar', 'Rillaboom', 'Indeedee', 'Sneasler']);
      const calm = hit(s, 'Fake Out', FOE1, oppPass(0)).dealt[1];
      const terrain = hit(s, 'Fake Out', FOE1, oppSwitch(s, 0, 2)).dealt[1];
      expect(calm).toBeGreaterThan(0);
      expect(terrain).toBeLessThan(calm * 0.1);
    });

    it('cov:mega-sol Mega Sol lets Solar Beam skip its charge turn, only once Meganium Mega Evolves', () => {
      const Mg = mkSet('Meganium', 'Modest', [0, 0, 0, 32, 0, 32], {item: 'Meganiumite', ability: 'Overgrow', moves: ['Solar Beam', 'Protect']});
      const s = scenario({me: [Mg, K, S, B], opp: ['Garchomp', 'Incineroar', 'Rillaboom', 'Sneasler'], events: BENCH});
      const sb = (mega?: true) => run(s, joint(mv(0, 'Solar Beam', FOE0, mega), pass(1)), oppPass(0), oppPass(1)).dealt[0];
      expect(sb()).toBe(0);
      expect(sb(true)).toBeGreaterThan(0);
    });
  });

  describe('Intimidate (step 10g)', () => {
    const atk = (ability: string) => mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability, moves: ['Iron Head', 'Protect']});
    const scn = (ability: string) => scenario({me: [G, atk(ability), S, B], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'], events: BENCH});
    const hit = (s: ReturnType<typeof scn>, o0: ReturnType<typeof oppPass>) => run(s, joint(pass(0), mv(1, 'Iron Head', FOE1)), o0, oppPass(1)).dealt[1];
    const ratio = (ability: string) => {
      const s = scn(ability);
      return hit(s, oppSwitch(s, 0, 2)) / hit(s, oppSwitch(s, 0, 3));
    };

    it('cov:intimidate an Intimidate switch-in lowers my physical damage by one stage', () => {
      expect(ratio('Supreme Overlord')).toBeCloseTo(2 / 3, 1);
    });
    it('cov:intimidate-response Defiant turns the drop into a net gain', () => {
      expect(ratio('Defiant')).toBeGreaterThan(1.3);
    });
    it('Inner Focus blocks the drop', () => {
      expect(ratio('Inner Focus')).toBeCloseTo(1, 2);
    });
  });

  describe('Commander (step 10i)', () => {
    const cmd = [{type: 'AbilityRevealed', side: 'opp', species: 'Tatsugiri', ability: 'Commander'}];
    const s = scenario({me: ME, opp: ['Tatsugiri', 'Dondozo', 'Incineroar', 'Sneasler'], events: cmd});
    it('cov:commander a single-target move at a commanding Tatsugiri fails, and one at Dondozo lands', () => {
      const into = (f: typeof FOE0) => run(s, joint(mv(0, 'Moonblast', f), pass(1)), oppPass(0), oppPass(1)).dealt;
      expect(into(FOE0)).toEqual([0, 0]);
      expect(into(FOE1)[1]).toBeGreaterThan(0);
    });
    it('a spread move skips the commanding Tatsugiri', () => {
      const r = run(s, joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}), pass(1)), oppPass(0), oppPass(1)).dealt;
      expect(r[0]).toBe(0);
      expect(r[1]).toBeGreaterThan(0);
    });
    it('without a Commander ability the Tatsugiri is hit', () => {
      const free = scenario({me: ME, opp: ['Tatsugiri', 'Dondozo', 'Incineroar', 'Sneasler'], events: [{type: 'AbilityRevealed', side: 'opp', species: 'Tatsugiri', ability: 'Storm Drain'}]});
      expect(run(free, joint(mv(0, 'Moonblast', FOE0), pass(1)), oppPass(0), oppPass(1)).dealt[0]).toBeGreaterThan(0);
    });
  });

  describe('Hospitality (step 10j)', () => {
    const Sin = mkSet('Sinistcha', 'Calm', [32, 0, 0, 0, 0, 0], {ability: 'Hospitality', moves: ['Matcha Gotcha', 'Protect']});
    const hurt = (pct: number) => scenario({me: [G, K, Sin, B], opp: OPP, events: [...BENCH, {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: pct}]});
    const heal = (s: ReturnType<typeof hurt>) => run(s, joint(sw(0, 2), pass(1)), oppPass(0), oppPass(1)).statusValue;

    it('cov:hospitality a Hospitality switch-in heals the ally that stays, up to 25 percent', () => {
      expect(heal(hurt(50))).toBeCloseTo(25, 6);
      expect(heal(hurt(90))).toBeCloseTo(10, 6);
    });
    it('gives nothing when the ally is at full HP or the holder lacks the ability', () => {
      expect(heal(hurt(100))).toBe(0);
      const plain = scenario({me: [G, K, S, B], opp: OPP, events: [...BENCH, {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 50}]});
      expect(run(plain, joint(sw(0, 2), pass(1)), oppPass(0), oppPass(1)).statusValue).toBe(0);
    });
  });

  it('cov:mega a Mega twin of my move deals more and an invalid slot gives zeros', () => {
    const C = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32], {item: 'Charizardite Y', moves: ['Heat Wave', 'Protect']});
    const s = scenario({me: [C, K, S, B], opp: OPP});
    const base0 = run(s, joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}), pass(1)), oppPass(0), oppPass(1));
    const mega = run(s, joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}, true), pass(1)), oppPass(0), oppPass(1));
    expect(mega.dealt[0] + mega.dealt[1]).toBeGreaterThan(base0.dealt[0] + base0.dealt[1]);
    const idle = run(s, joint(pass(0), pass(1)), oppPass(0), oppPass(1));
    expect(idle.dealt).toEqual([0, 0]);
  });
});

describe('valueOf (M7 step 7)', () => {
  it('matches a hand outcome exactly', () => {
    const o = {
      dealt: [30, 10] as [number, number], taken: [20, 0] as [number, number], koOpp: [1, 0] as [number, number], koMe: [0, 0.5] as [number, number], koBefore: {me: [0, 0] as [number, number], opp: [0, 0] as [number, number]},
      fieldDelta: {tailwind: 0.5, trickRoom: 0}, statusValue: 10,
      flags: {spreadBlockedByWideGuard: false, redirected: false, koNeedsOutspeed: false, flinchMe: [0, 0] as [number, number], protectFailsLast: [false, false] as [boolean, boolean]},
    };
    // hp 1 * (40 - 20) + ko 40 * (1 - 0.5) + field 1 * (12 * 0.5) + status 1 * 10
    expect(valueOf(o, TURN_CONFIG.value)).toBe(20 + 20 + 6 + 10);
  });
});
