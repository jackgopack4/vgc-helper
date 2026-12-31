import type {FieldState} from '../calc/types';
import {megaAbility, toFieldState, toMyCalcMon} from '../state/select';
import type {BattleState, MonState} from '../state/types';

const id = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** My set goes through the calc adapter, which knows that a Mega set has its base ability before it Mega Evolves. */
function abilityOf(m: MonState): string {
  if (m.set) { try { return id(toMyCalcMon(m).ability); } catch { return ''; } }
  return id(megaAbility(m.form) ?? m.revealed.ability ?? m.sheet?.ability);
}

/** The field as evidence sees it: `toFieldState` plus the effects of the abilities of the Pokémon on the field. */
export function inferField(state: BattleState): FieldState {
  const on = (['me', 'opp'] as const).flatMap(s => state.sides[s].team.filter(m => m.active && !m.fainted).map(abilityOf));
  const f = toFieldState(state);
  return {
    ...f,
    ...(on.includes('cloudnine') || on.includes('airlock') ? {weather: null} : {}),
    ...(on.includes('fairyaura') ? {fairyAura: true} : {}),
    ...(on.includes('darkaura') ? {darkAura: true} : {}),
  };
}
