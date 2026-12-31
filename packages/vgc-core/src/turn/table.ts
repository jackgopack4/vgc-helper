import {calcDamage, fieldKey} from '../calc';
import type {FieldState} from '../calc/types';
import {lookupMove} from '../dex';
import {expectedDamage, expectedOppAllyDamage, type Boost, type DamageSummary} from '../infer/query';
import {megaFormeOf} from './actions';
import {moveId} from './movedata';
import {faintedCount, toFieldState, toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {TurnConfig} from './types';

export interface TableOpts {
  /** Targets of a spread move (default 1). Use 2 only for a spread move while both foe slots are occupied. */
  targets?: 1 | 2;
  /** Helping Hand on the attacker's side. */
  hh?: boolean;
  field?: FieldState;
  /** Calculate my defending mon in this forme (it Mega Evolves this turn). */
  myForm?: string;
  /** Stage changes this turn: Attack and Special Attack on the attacker (Intimidate), Defense and Special Defense on the defender (Commander). */
  boost?: Boost;
  /** The defender has lost its item (Knock Off earlier this turn, M7c C12c). */
  noItem?: boolean;
  /** The defender has used Roost this turn (M7c C12e). */
  roost?: boolean;
}
export interface MineOpts extends Omit<TableOpts, 'myForm'> {
  /** My attacker Mega Evolves this turn. */
  mega?: boolean;
}

const itemKey = (o: {noItem?: boolean; roost?: boolean}): string => (o.noItem ? '|ni' : '') + (o.roost ? '|rs' : '');
const boostKey = (b: Boost | undefined): string => (b && (b.atk || b.spa || b.def || b.spd) ? `|b${b.atk ?? 0},${b.spa ?? 0},${b.def ?? 0},${b.spd ?? 0}` : '');

const sideWith = (f: FieldState, side: 'me' | 'opp', hh: boolean | undefined): FieldState => {
  if (!hh) return f;
  return {...f, sides: {...f.sides, [side]: {...f.sides?.[side], helpingHand: true}}};
};

/**
 * Per-`advise` memo over `expectedDamage` and `calcDamage`. Entries are filled on first use, keyed by
 * attacker, move, defender, targets, Helping Hand and field, so a pair search reads each hit once.
 * `state` should already be the truncated view (`withTopCandidates`).
 */
export class DamageTable {
  private memo = new Map<string, DamageSummary>();
  readonly baseField: FieldState;
  constructor(readonly state: BattleState, readonly cfg: TurnConfig, baseField?: FieldState) {
    this.baseField = baseField ?? toFieldState(state);
  }

  get entries(): number { return this.memo.size; }

  private get<T extends DamageSummary>(key: string, make: () => T): T {
    const hit = this.memo.get(key) as T | undefined;
    if (hit) return hit;
    const v = make();
    this.memo.set(key, v);
    return v;
  }

  /** Opponent Pokémon `i` hits my team mon `myIdx`. */
  opp(i: number, move: string, myIdx: number, o: TableOpts = {}): DamageSummary {
    const field = sideWith(o.field ?? this.baseField, 'opp', o.hh);
    const key = `o${i}|${moveId(move)}|m${myIdx}${o.myForm ? '/' + o.myForm : ''}|${o.targets ?? 1}|${o.hh ? 1 : 0}|${fieldKey(field)}${boostKey(o.boost)}${itemKey(o)}`;
    return this.get(key, () => expectedDamage(this.state, {side: 'opp', idx: i}, move, {side: 'me', idx: myIdx}, {
      targets: o.targets ?? 1, field, forms: this.cfg.view, myForm: o.myForm, boost: o.boost, noItem: o.noItem, roost: o.roost,
    }));
  }

  /** My team mon `j` hits opponent `oppIdx`, or an unseen incoming mon (`'unknown'`: the mean over unseen species). */
  mine(j: number, move: string, oppIdx: number | 'unknown', o: MineOpts = {}): DamageSummary {
    const field = sideWith(o.field ?? this.baseField, 'me', o.hh);
    const form = o.mega ? megaFormeOf(this.state.sides.me.team[j]) : undefined;
    const key = `m${j}${form ? '/' + form : ''}|${moveId(move)}|o${oppIdx}|${o.targets ?? 1}|${o.hh ? 1 : 0}|${fieldKey(field)}${boostKey(o.boost)}${itemKey(o)}`;
    return this.get(key, () => {
      const one = (t: number) => expectedDamage(this.state, {side: 'me', idx: j}, move, {side: 'opp', idx: t}, {
        targets: o.targets ?? 1, field, forms: this.cfg.view, myForm: form, boost: o.boost, noItem: o.noItem, roost: o.roost,
      });
      if (oppIdx !== 'unknown') return one(oppIdx);
      const unseen = this.unseen();
      if (!unseen.length) return {meanPct: 0, minPct: 0, maxPct: 0, koProb: 0, warnings: [{code: 'NoUnseen', message: 'no unseen opponent species'}]};
      const all = unseen.map(one);
      const n = all.length;
      return {
        meanPct: all.reduce((s, x) => s + x.meanPct, 0) / n,
        minPct: Math.min(...all.map(x => x.minPct)), maxPct: Math.max(...all.map(x => x.maxPct)),
        koProb: all.reduce((s, x) => s + x.koProb, 0) / n, hpRatio: all.reduce((s, x) => s + (x.hpRatio ?? 1), 0) / n, warnings: [],
      };
    });
  }

  /** Opponent team indices of species not yet seen, in preview order, at most `maxUnknownBench`. */
  unseen(): number[] {
    const out: number[] = [];
    this.state.sides.opp.team.forEach((m, i) => { if (!m.brought && !m.fainted) out.push(i); });
    return out.slice(0, this.cfg.search.maxUnknownBench);
  }

  /** Opponent team mon `i` hits its own partner with a spread move (M7c C3). */
  oppAlly(i: number, move: string, partner: number, o: Pick<TableOpts, 'targets' | 'field'> = {}): DamageSummary {
    const f = o.field ?? this.baseField;
    const field: FieldState = {weather: f.weather, terrain: f.terrain, trickRoom: f.trickRoom, fairyAura: f.fairyAura, darkAura: f.darkAura, gravity: f.gravity, magicRoom: f.magicRoom, wonderRoom: f.wonderRoom};
    return this.get(`oa${i}|${moveId(move)}|a${partner}|${o.targets ?? 2}|${fieldKey(field)}`, () => expectedOppAllyDamage(this.state, i, move, partner, {targets: o.targets ?? 2, field}));
  }

  /** My team mon `j` hits my own partner (Earthquake and other spread moves). Both sets are known. */
  ally(j: number, move: string, partner: number, o: Pick<TableOpts, 'targets' | 'field'> = {}): DamageSummary {
    const f = o.field ?? this.baseField;
    const field: FieldState = {weather: f.weather, terrain: f.terrain, trickRoom: f.trickRoom, fairyAura: f.fairyAura, darkAura: f.darkAura, gravity: f.gravity, magicRoom: f.magicRoom, wonderRoom: f.wonderRoom};
    const key = `a${j}|${moveId(move)}|a${partner}|${o.targets ?? 2}|${fieldKey(field)}`;
    return this.get(key, () => {
      const me = this.state.sides.me.team;
      const n = faintedCount(this.state, 'me');
      if (!lookupMove(move) || !me[j]?.set || !me[partner]?.set) return {meanPct: 0, minPct: 0, maxPct: 0, koProb: 0, warnings: [{code: 'BadQuery', message: 'no such Pokémon'}]};
      const d = toMyCalcMon(me[partner], {alliesFainted: n});
      const r = calcDamage(toMyCalcMon(me[j], {alliesFainted: n}), move, d, field, {attackerSide: 'me', targets: o.targets ?? 2});
      const hp = Math.max(1, Math.ceil(r.defenderMaxHp * (d.hpPct ?? 100) / 100));
      const pcts = r.rolls.map(x => x / r.defenderMaxHp * 100);
      return {
        meanPct: pcts.reduce((s, x) => s + x, 0) / pcts.length, minPct: pcts[0], maxPct: pcts[pcts.length - 1],
        koProb: r.rolls.filter(x => x >= hp).length / r.rolls.length, hpRatio: r.defenderMaxHp / r.attackerMaxHp, warnings: [],
      };
    });
  }
}
