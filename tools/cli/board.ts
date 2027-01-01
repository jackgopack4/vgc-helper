/** The board in text: the full `state` command, and the short board after a saved batch. */
import {knownAbility} from '../../packages/vgc-core/src/commands/effects';
import {describeLevels, STATUS_WORDS, type BattleState, type TurnConfig} from '../../packages/vgc-core/src';
import type {MonState, SideFieldState, SideId} from '../../packages/vgc-core/src';

const SIDES: readonly SideId[] = ['me', 'opp'];
const word = (s: SideId): string => (s === 'me' ? 'my' : 'opp');

function sideBits(side: SideId, f: SideFieldState): string[] {
  const timers = ([['tailwind', f.tailwind], ['reflect', f.reflect], ['light screen', f.lightScreen], ['aurora veil', f.auroraVeil]] as const)
    .flatMap(([n, t]) => (t ? [`${word(side)} ${n} (${t.turnsLeft})`] : []));
  const h = f.hazards;
  const hazards = [h?.stealthRock && 'stealth rock', h?.spikes && `spikes ${h.spikes}`, h?.toxicSpikes && `toxic spikes ${h.toxicSpikes}`, h?.stickyWeb && 'sticky web']
    .filter(Boolean) as string[];
  return [...timers, ...(hazards.length ? [`${word(side)} side: ${hazards.join(' ')}`] : [])];
}

export function fieldBits(s: BattleState): string[] {
  const f = s.field;
  return [
    ...(f.weather ? [`weather ${f.weather.name} (${f.weather.turnsLeft})`] : []),
    ...(f.terrain ? [`terrain ${f.terrain.name} (${f.terrain.turnsLeft})`] : []),
    ...(f.trickRoom ? [`trick room (${f.trickRoom.turnsLeft})`] : []),
    ...(f.gravity ? [`gravity (${f.gravity.turnsLeft})`] : []),
    ...(f.magicRoom ? [`magic room (${f.magicRoom.turnsLeft})`] : []),
    ...(f.wonderRoom ? [`wonder room (${f.wonderRoom.turnsLeft})`] : []),
    ...SIDES.flatMap(side => sideBits(side, f.sides[side])),
  ];
}
const header = (s: BattleState): string => {
  const bits = fieldBits(s);
  return `turn ${s.turn}${bits.length ? ` | ${bits.join(', ')}` : ''}`;
};

const hpText = (m: MonState): string => (m.fainted ? 'fainted' : `${Math.round(m.hpPct)}%${m.status ? ` ${STATUS_WORDS[m.status]}` : ''}`);
const boostText = (m: MonState): string[] => Object.entries(m.boosts).flatMap(([k, v]) => (v ? [`${k} ${v > 0 ? '+' : ''}${v}`] : []));

function volatileText(m: MonState): string[] {
  const v = m.volatiles;
  if (!v) return [];
  return [
    v.taunt && `taunted (${v.taunt})`, v.encore && `encored into ${v.encore.move} (${v.encore.turns})`, v.disable && `${v.disable.move} disabled (${v.disable.turns})`,
    v.confusion !== undefined && 'confused', v.substitute && 'substitute', v.leechSeed && 'seeded', v.yawn && 'drowsy', v.perish !== undefined && `perish ${v.perish}`,
    v.charging && `charging ${v.charging.move}`, v.throatChop && 'throat chopped', v.imprison && 'imprison', v.torment && 'torment',
  ].filter(Boolean) as string[];
}

const nameOf = (m: MonState): string => m.form ?? m.species;
/** The item that is gone, by name when it is known. */
const usedItem = (m: MonState): string => `${m.revealed.item ?? m.set?.item ?? m.sheet?.item ?? 'item'} used`;
const shown = (s: BattleState, side: SideId): MonState[] => {
  const team = s.sides[side].team;
  const brought = team.filter(m => m.brought);
  // Before my four are known, my whole team is shown.
  return side === 'me' && !brought.length ? team : brought;
};

/** One line for each Pokémon, with everything that is known about it. */
export function describeState(s: BattleState, cfg: TurnConfig): string[] {
  const lines = [header(s)];
  for (const side of SIDES) {
    const team = s.sides[side].team;
    const mons = side === 'me' ? team : team.filter(m => m.brought);
    if (!mons.length) lines.push(`${side}: (none brought yet)`);
    for (const m of mons) {
      const item = m.revealed.itemConsumed ? usedItem(m) : side === 'me' ? m.held === null ? 'no item' : m.held ?? m.revealed.item ?? m.set?.item : m.revealed.item ?? m.sheet?.item;
      const ability = knownAbility(side, m);
      const moves = m.revealed.moves.length ? `moves seen: ${m.revealed.moves.join(', ')}` : '';
      const bits = [
        m.active ? `slot ${m.slot}` : '', ...boostText(m), ...volatileText(m),
        item ? (m.revealed.itemConsumed || item === 'no item' ? item : `item ${item}`) : '', ability ? `ability ${ability}` : '', moves,
      ].filter(Boolean);
      lines.push(`${side}: ${nameOf(m)} ${hpText(m)}${bits.length ? ` | ${bits.join(' | ')}` : ''}`);
    }
  }
  lines.push(describeLevels(s.levels, cfg));
  return lines;
}

/** An opposing Pokémon with no sheet: what the battle has shown of it. */
function shownText(m: MonState): string {
  const {item, ability, moves} = m.revealed;
  const rest = moves.length >= 4 ? '' : moves.length ? ' (others not revealed)' : 'moves not revealed';
  return `  ${m.species} @ ${item ?? 'item not revealed'} | ${ability ?? 'ability not revealed'} | ${moves.join(', ')}${rest}`;
}

/** Both team sheets: item, ability and moves of every Pokémon. Without an opposing sheet, what has been shown. */
export function teamLines(s: BattleState): string[] {
  const out: string[] = [];
  for (const side of SIDES) {
    out.push(side === 'me' ? 'my team:' : 'opp team:');
    for (const m of s.sides[side].team) {
      const sheet = side === 'me' ? m.set : m.sheet;
      out.push(sheet
        ? `  ${m.species} @ ${sheet.item ?? 'no item'} | ${sheet.ability ?? 'ability not listed'} | ${sheet.moves.join(', ')}`
        : side === 'opp' ? shownText(m) : `  ${m.species} (no team sheet)`);
    }
    if (!s.sides[side].team.length) out.push('  (none yet)');
  }
  return out;
}

const short = (m: MonState): string => [
  nameOf(m), hpText(m), ...boostText(m), ...volatileText(m), ...(m.revealed.itemConsumed ? [usedItem(m)] : []),
].join(' ');

/** At most 8 lines: what the user checks after typing a turn. */
export function board(s: BattleState): string[] {
  const lines = [header(s)];
  for (const side of SIDES) {
    const {team, actives} = s.sides[side];
    const label = side === 'me' ? 'me ' : 'opp';
    const active = actives.map((i, slot) => `[${slot}] ${i === null ? '(empty)' : short(team[i])}`);
    if (actives.some(a => a !== null)) lines.push(`${label} ${active.join('  ')}`);
    const bench = shown(s, side).filter(m => !m.active);
    if (bench.length) lines.push(`${label} bench: ${bench.map(short).join(', ')}`);
    else if (actives.every(a => a === null)) lines.push(`${label} (nobody yet)`);
  }
  return lines;
}
