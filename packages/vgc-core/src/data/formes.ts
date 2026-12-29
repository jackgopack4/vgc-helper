import {toId} from '../format';

/**
 * Pokémon whose forme changes during battle without a Mega Stone. `preview` is the name team preview
 * shows (not a calc species for Aegislash). `start` is the forme it enters in. `usage` is the forme whose
 * usage entry covers all of them (Smogon lists Aegislash-Shield and -Blade with the same data).
 */
export interface FormeFamily {
  preview: string;
  start: string;
  formes: string[];
  usage: string;
}

export const FORME_FAMILIES: readonly FormeFamily[] = [
  {preview: 'Aegislash', start: 'Aegislash-Shield', formes: ['Aegislash-Shield', 'Aegislash-Blade'], usage: 'Aegislash-Shield'},
  {preview: 'Palafin', start: 'Palafin', formes: ['Palafin', 'Palafin-Hero'], usage: 'Palafin'},
];

const byPreview = new Map(FORME_FAMILIES.map(f => [toId(f.preview), f]));
const byForme = new Map(FORME_FAMILIES.flatMap(f => f.formes.map(x => [toId(x), f] as const)));

/** The family of a preview name or forme name. */
export const formeFamily = (name: string): FormeFamily | undefined => byForme.get(toId(name)) ?? byPreview.get(toId(name));

/** Team preview name -> the forme the Pokémon enters in ('Aegislash' -> 'Aegislash-Shield'). Other names are unchanged. */
export function previewAlias(name: string): string {
  const f = byPreview.get(toId(name));
  return f && !byForme.has(toId(name)) ? f.start : name;
}

/** Forme name -> the forme that owns the usage entry ('Aegislash-Blade' -> 'Aegislash-Shield'). Other names are unchanged. */
export function usageForme(name: string): string {
  const f = byForme.get(toId(name));
  return f ? f.usage : name;
}

const NON_ATTACK = new Set(['kingsshield']);
/**
 * The forme a Pokémon takes by using `move`, or undefined when the move does not change it.
 * Aegislash: Blade on any damaging move (Stance Change acts before damage), Shield on King's Shield.
 * `damaging` is true for Physical and Special moves.
 */
export function formeAfterMove(species: string, move: string, damaging: boolean): string | undefined {
  const f = formeFamily(species);
  if (f?.preview !== 'Aegislash') return undefined;
  if (toId(move) === 'kingsshield') return 'Aegislash-Shield';
  return damaging && !NON_ATTACK.has(toId(move)) ? 'Aegislash-Blade' : undefined;
}

/** The forme a Pokémon has after it leaves the field: Palafin becomes Hero (Zero to Hero), Aegislash goes back to Shield. */
export function formeAfterSwitchOut(species: string): string | undefined {
  const p = formeFamily(species)?.preview;
  return p === 'Palafin' ? 'Palafin-Hero' : p === 'Aegislash' ? 'Aegislash-Shield' : undefined;
}
