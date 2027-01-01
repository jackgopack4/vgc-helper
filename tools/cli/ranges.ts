/**
 * The damage ranges of one pair of plays: each attack from its lowest to its highest roll, with the chance that it knocks out
 * alone or on a second use. The range is for that attack alone, on the board as it stands plus any Intimidate that switches
 * in. Turn order is not worked out here: beside it stand the engine's own figures, and a range they disagree with is marked.
 */
import type {BattleState, JointAction} from '../../packages/vgc-core/src';
import {formChoices} from '../../packages/vgc-core/src/infer/calcmon';
import {candidatesOf, expectedDamage} from '../../packages/vgc-core/src/infer/query';
import {currentForme, toFieldState} from '../../packages/vgc-core/src/state/select';
import {gen} from '../../packages/vgc-core/src/dex';
import {accuracyOf, moveId} from '../../packages/vgc-core/src/turn/movedata';
import {megaFormeOf} from '../../packages/vgc-core/src/turn';
import {INTIMIDATE_RESPONSE} from '../../packages/vgc-core/src/turn/movedata';
import {oppAbilities} from '../../packages/vgc-core/src/turn/oppability';
import {sumUniformTail} from '../../packages/vgc-core/src/turn/order';
import {ITEM_FX} from '../../packages/vgc-core/src/turn/itemfx';
import {SELF_SWITCH} from '../../packages/vgc-core/src/turn/pivot';
import {moveCategory} from '../../packages/vgc-core/src/infer/rules';
import type {Action, OppAction} from '../../packages/vgc-core/src/turn/types';
import {plain, sideName} from './names';

const GUARDS = new Set(['Armor Tail', 'Queenly Majesty', 'Dazzling']);
const PROTECTS = new Set(['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark']);
/**
 * A line that reads as a likely knockout is marked when the engine's chance is this much lower, once accuracy is counted. A
 * smaller gap is the ordinary spread between a hit on its own and the whole turn.
 */
const LIKELY_KO = 0.5;
const KO_GAP = 0.25;
type Side = 'me' | 'opp';
type Act = Action | OppAction;
const other = (s: Side): Side => (s === 'me' ? 'opp' : 'me');

/** The team index in `slot` once the switches are done; undefined when it is empty or not seen yet. */
function indexAt(s: BattleState, side: Side, slot: 0 | 1, acts: readonly Act[]): number | undefined {
  const a = acts[slot];
  if (a.kind === 'switch') return a.to === 'unknown' ? undefined : a.to;
  return s.sides[side].actives[slot] ?? undefined;
}

const percent = (p: number): string => (p > 0.995 ? '100%' : p < 0.01 ? 'under 1%' : `${Math.round(100 * p)}%`);
const percent0 = (p: number): string => (p <= 0.0005 ? '0%' : percent(p));

/** The engine's figures for one pair of plays, by slot: average damage and KO chance, on their side and on mine. */
export interface EngineFigures {dealt: readonly number[]; koOpp: readonly number[]; taken: readonly number[]; koMe: readonly number[]}

export function rangeLines(s: BattleState, mine: JointAction, theirs: readonly OppAction[], engine?: EngineFigures): string[] {
  const acts: Record<Side, readonly Act[]> = {me: mine.actions, opp: theirs};
  const name = (side: Side, i: number): string => sideName(s, side, currentForme(s.sides[side].team[i]));
  const priorityOf = (move: string): number => gen.moves.get(moveId(move) as never)?.priority ?? 0;
  /** The slot a single-target move lands on: Ally Switch swaps the two first, and Follow Me or Rage Powder draws it. */
  const landsOn = (side: Side, slot: 0 | 1, attacker: number, move: string): 0 | 1 => {
    const used = (id: string): 0 | 1 | undefined => ([0, 1] as const).find(x => { const a = acts[side][x]; return a.kind === 'move' && moveId(a.move) === id; });
    // Ally Switch has priority 2, and needs a partner.
    const both = ([0, 1] as const).every(x => { const i = indexAt(s, side, x, acts[side]); return i !== undefined && !s.sides[side].team[i].fainted; });
    if (used('allyswitch') !== undefined && both && priorityOf(move) <= 2) return slot === 0 ? 1 : 0;
    const follow = used('followme');
    if (follow !== undefined) return follow;
    const powder = used('ragepowder');
    const m = s.sides[other(side)].team[attacker];
    if (powder !== undefined && !(gen.species.get(moveId(currentForme(m)) as never)?.types as readonly string[] | undefined)?.includes('Grass')
      && ability(other(side), attacker) !== 'Overcoat' && (m.set?.item ?? m.sheet?.item ?? m.revealed.item) !== 'Safety Goggles') return powder;
    return slot;
  };
  const out: string[] = [];
  const ability = (side: Side, i: number): string => { const m = s.sides[side].team[i]; return (m.set?.ability ?? m.sheet?.ability ?? m.revealed.ability ?? '') as string; };
  const guarded = (side: Side): boolean => ([0, 1] as const).some(x => {
    const i = indexAt(s, side, x, acts[side]);
    return i !== undefined && !s.sides[side].team[i].fainted && GUARDS.has(ability(side, i));
  });
  /** How many Pokémon with Intimidate switch in on `side`. */
  const intimidates = (side: Side): number => ([0, 1] as const).filter(x => {
    const a = acts[side][x];
    if (a.kind !== 'switch' || a.to === 'unknown') return false;
    return side === 'me' || ability(side, a.to) ? ability(side, a.to) === 'Intimidate' : (oppAbilities(s, a.to)['Intimidate'] ?? 0) >= 0.5;
  }).length;
  /** The stat stages those add to the attacker. A White Herb undoes one of them. */
  const afterIntimidate = (side: Side, i: number): {atk?: number; spa?: number} | undefined => {
    const m = s.sides[side].team[i];
    let n = intimidates(other(side));
    if (n && (m.set?.item ?? m.sheet?.item ?? m.revealed.item) === 'White Herb' && !m.revealed.itemConsumed) n--;
    if (!n) return undefined;
    const r = INTIMIDATE_RESPONSE[ability(side, i)] ?? {atk: -1};
    return {atk: n * r.atk, ...(r.spa ? {spa: n * r.spa} : {})};
  };
  const abilityOfForme = (f: string): string => (gen.species.get(moveId(f) as never)?.abilities as Record<string, string> | undefined)?.['0'] ?? '';
  /** No Guard now (`is`), or after a Mega Evolution the opponent has not made yet (`may`). */
  const noGuard = (side: Side, i: number): 'is' | 'may' | undefined => {
    const m = s.sides[side].team[i];
    const now = currentForme(m);
    if ((now === plain(now) ? ability(side, i) : abilityOfForme(now)) === 'No Guard') return 'is';
    if (side === 'me') return undefined;
    return candidatesOf(s, i).some(c => formChoices(s, i, c, 'attack').some(f => abilityOfForme(f) === 'No Guard')) ? 'may' : undefined;
  };
  /** A Fake Out that gets through: it moves first, so its target does not attack. */
  const flinched = (side: Side, slot: 0 | 1): boolean => {
    const i = indexAt(s, side, slot, acts[side]);
    const own = acts[side][slot];
    if (i === undefined || own.kind !== 'move' || moveId(own.move) === 'fakeout' || PROTECTS.has(moveId(own.move))) return false;
    const m = s.sides[side].team[i];
    if (ability(side, i) === 'Inner Focus' || ability(side, i) === 'Shield Dust' || (m.set?.item ?? m.sheet?.item ?? m.revealed.item) === 'Covert Cloak' || guarded(side)) return false;
    return acts[other(side)].some(a => a.kind === 'move' && moveId(a.move) === 'fakeout' && a.target.kind === 'foe' && a.target.slot === slot);
  };
  for (const side of ['me', 'opp'] as const) {
    // `side` is hit; `from` attacks.
    const from = other(side);
    for (const slot of [0, 1] as const) {
      const idx = indexAt(s, side, slot, acts[side]);
      if (idx === undefined) continue;
      const mon = s.sides[side].team[idx];
      const hp = mon.hpPct;
      const hits: {who: string; lo: number; hi: number; acc: number; ko: number}[] = [];
      /** What in this turn can keep the engine's figures from the ranges, for the attacks on this target. */
      const causes: string[] = [];
      /** This target's lines, by position in `out`: the engine's figures go on all of them once the hits are summed. */
      const mineAt: number[] = [];
      for (const s2 of [0, 1] as const) {
        const a = acts[from][s2];
        if (a.kind !== 'move') continue;
        const t = a.target;
        const user = indexAt(s, from, s2, acts[from]);
        if (user === undefined) continue;
        if (!((t.kind === 'foe' && landsOn(side, t.slot, user, a.move) === slot) || t.kind === 'spreadFoes' || t.kind === 'spreadAll')) continue;
        // A Protect stops the hit, and Wide Guard on either Pokémon stops a spread move.
        const guard = acts[side][slot];
        if (guard.kind === 'move' && PROTECTS.has(moveId(guard.move))) continue;
        if ((t.kind === 'spreadFoes' || t.kind === 'spreadAll') && acts[side].some(x => x.kind === 'move' && moveId(x.move) === 'wideguard')) continue;
        // Armor Tail and the abilities like it stop priority moves aimed at either Pokémon on their side.
        if (priorityOf(a.move) > 0 && guarded(side)) continue;
        const attacker = user;
        const field = toFieldState(s);
        const partner = acts[from][s2 === 0 ? 1 : 0];
        if (partner.kind === 'move' && partner.move === 'Helping Hand') field.sides = {...field.sides, [from]: {...field.sides?.[from], helpingHand: true}};
        const alive = ([0, 1] as const).filter(x => { const i = indexAt(s, side, x, acts[side]); return i === undefined || !s.sides[side].team[i].fainted; }).length;
        const d = expectedDamage(s, {side: from, idx: attacker}, a.move, {side, idx}, {
          field, targets: t.kind === 'foe' ? 1 : alive > 1 ? 2 : 1, boost: afterIntimidate(from, attacker),
          ...(from === 'me' && 'mega' in a && a.mega ? {myForm: megaFormeOf(s.sides.me.team[attacker])} : {}),
        });
        if (d.maxPct <= 0) continue;
        const their = acts[side][slot];
        if (moveId(a.move) === 'suckerpunch' && !(their.kind === 'move' && moveCategory(their.move) !== 'Status')) causes.push(`Sucker Punch fails, as ${name(side, idx)} is not attacking`);
        if (acts[other(from)].some(x => x.kind === 'move' && moveId(x.move) === 'encore' && x.target.kind === 'foe' && x.target.slot === s2)) causes.push(`Encore on ${name(from, attacker)}`);
        const item = mon.set?.item ?? mon.sheet?.item ?? mon.revealed.item;
        // A second use: Sitrus Berry heals after a first hit that takes the holder to its threshold.
        const heal = item === 'Sitrus Berry' && !mon.revealed.itemConsumed && hp > ITEM_FX.sitrus.at && hp - d.meanPct <= ITEM_FX.sitrus.at ? ITEM_FX.sitrus.heal * 100 : 0;
        const twice = d.koProb >= 0.995 ? 0 : sumUniformTail(hp + heal, [d.minPct, d.maxPct], [d.minPct, d.maxPct]);
        const who = `${name(from, attacker)} ${a.move}`;
        const chances = [
          ...(d.koProb > 0 ? [`OHKO ${percent(d.koProb)}`] : []),
          ...(twice > 0 && d.koProb <= 0 ? [`2HKO ${percent(twice)}`] : []),
        ];
        const line = `${who} → ${name(side, idx)} ${Math.round(d.minPct)}-${Math.round(d.maxPct)}%`;
        mineAt.push(out.length);
        if (flinched(from, s2)) { out.push(`${line}, but Fake Out flinches ${name(from, attacker)}`); continue; }
        // The chances are for a hit that connects.
        const acc = accuracyOf(a.move, {weather: field.weather ?? undefined});
        const sure = [noGuard(from, attacker), noGuard(side, idx)];
        if (acc < 1 && !sure.includes('is')) chances.push(`hits ${percent(acc)}${sure.includes('may') ? ' unless Mega Evolved' : ''}`);
        out.push(`${line}${chances.length ? ` (${chances.join(', ')})` : ''}`);
        hits.push({who, ko: d.koProb, lo: d.minPct, hi: d.maxPct, acc: sure.includes('is') ? 1 : acc});
      }
      if (engine && mineAt.length) {
        const avg = (side === 'opp' ? engine.dealt : engine.taken)[slot];
        const ko = (side === 'opp' ? engine.koOpp : engine.koMe)[slot];
        // A miss lowers the average, and the line already says how often the move hits. Damage past the HP left is not dealt.
        const lo = hits.reduce((t, h) => t + Math.min(h.lo, hp) * h.acc, 0), hi = hits.reduce((t, h) => t + h.hi, 0);
        // The engine's average can only sit outside the hits when something else in the turn changes them.
        // The 1% that a Focus Sash leaves is inside that margin, so a knockout the engine does not believe is checked on its own.
        const doubted = hits.some(h => h.ko >= LIKELY_KO && ko < h.ko * h.acc - KO_GAP);
        const differs = doubted || avg < Math.min(lo, hp) - 1 || avg > Math.min(hi, hp) + 1 || (ko > 0.005 && hi < hp - 1);
        const held = mon.revealed.itemConsumed ? undefined : mon.set?.item ?? mon.sheet?.item ?? mon.revealed.item;
        // From full HP a Focus Sash or Sturdy leaves 1 HP after a hit that would knock out.
        const survives = held === 'Focus Sash' ? held : ability(side, idx) === 'Sturdy' ? 'Sturdy' : undefined;
        if (survives && hp >= 100 && hi >= hp) causes.push(survives);
        const their = acts[side][slot];
        if (their.kind === 'move' && SELF_SWITCH.has(moveId(their.move)) && avg < lo - 1) causes.push(`${name(side, idx)} may leave first`);
        const why = causes.length ? `: ${[...new Set(causes)].join('; ')}` : '';
        for (const at of mineAt) out[at] += ` | engine: ${Math.round(avg)}% avg, KO ${percent0(ko)}${differs ? ` (range is before other effects${why})` : ''}`;
      }
      if (hits.length < 2) continue;
      const lo = hits[0].lo + hits[1].lo, hi = hits[0].hi + hits[1].hi;
      if (hi < hp) continue;
      const berry = (mon.set?.item ?? mon.sheet?.item) === 'Sitrus Berry' && !mon.revealed.itemConsumed ? ', unless Sitrus Berry heals between them' : '';
      out.push(`${name(side, idx)}: both hits ${Math.round(lo)}-${Math.round(hi)}% of the ${Math.round(hp)}% left, can be knocked out${berry}`);
    }
  }
  return out;
}
