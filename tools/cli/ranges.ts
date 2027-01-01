/**
 * The damage ranges of one pair of plays: each attack from its lowest to its highest roll, with the chance that it knocks out
 * alone or on a second use. The figures are for the board as it stands: nothing that happens earlier in the turn changes them.
 */
import type {BattleState, JointAction} from '../../packages/vgc-core/src';
import {formChoices} from '../../packages/vgc-core/src/infer/calcmon';
import {candidatesOf, expectedDamage} from '../../packages/vgc-core/src/infer/query';
import {currentForme, toFieldState} from '../../packages/vgc-core/src/state/select';
import {gen} from '../../packages/vgc-core/src/dex';
import {accuracyOf, moveId} from '../../packages/vgc-core/src/turn/movedata';
import {megaFormeOf} from '../../packages/vgc-core/src/turn';
import {sumUniformTail} from '../../packages/vgc-core/src/turn/order';
import {ITEM_FX} from '../../packages/vgc-core/src/turn/itemfx';
import type {Action, OppAction} from '../../packages/vgc-core/src/turn/types';

const GUARDS = new Set(['Armor Tail', 'Queenly Majesty', 'Dazzling']);
const PROTECTS = new Set(['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark']);
type Side = 'me' | 'opp';
type Act = Action | OppAction;
const other = (s: Side): Side => (s === 'me' ? 'opp' : 'me');
const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');

/** The team index in `slot` once the switches are done; undefined when it is empty or not seen yet. */
function indexAt(s: BattleState, side: Side, slot: 0 | 1, acts: readonly Act[]): number | undefined {
  const a = acts[slot];
  if (a.kind === 'switch') return a.to === 'unknown' ? undefined : a.to;
  return s.sides[side].actives[slot] ?? undefined;
}

const percent = (p: number): string => (p > 0.995 ? '100%' : p < 0.01 ? 'under 1%' : `${Math.round(100 * p)}%`);

export function rangeLines(s: BattleState, mine: JointAction, theirs: readonly OppAction[]): string[] {
  const acts: Record<Side, readonly Act[]> = {me: mine.actions, opp: theirs};
  const name = (side: Side, i: number): string => plain(currentForme(s.sides[side].team[i]));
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
      const hits: {who: string; lo: number; hi: number}[] = [];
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
          field, targets: t.kind === 'foe' ? 1 : alive > 1 ? 2 : 1,
          ...(from === 'me' && 'mega' in a && a.mega ? {myForm: megaFormeOf(s.sides.me.team[attacker])} : {}),
        });
        if (d.maxPct <= 0) continue;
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
        if (flinched(from, s2)) { out.push(`${line}, but Fake Out flinches ${name(from, attacker)}`); continue; }
        // The chances are for a hit that connects.
        const acc = accuracyOf(a.move, {weather: field.weather ?? undefined});
        const sure = [noGuard(from, attacker), noGuard(side, idx)];
        if (acc < 1 && !sure.includes('is')) chances.push(`hits ${percent(acc)}${sure.includes('may') ? ' unless Mega Evolved' : ''}`);
        out.push(`${line}${chances.length ? ` (${chances.join(', ')})` : ''}`);
        hits.push({who, lo: d.minPct, hi: d.maxPct});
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
