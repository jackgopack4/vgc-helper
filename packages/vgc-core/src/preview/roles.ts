import {lookupItem, lookupMove} from '../dex';
import {toId} from '../format';
import type {PokemonSet} from '../types';
import type {MoveRoles} from './types';

/**
 * Move-id tables. Gen 0 move data cannot drive role detection: `category` is empty for Tailwind, Trick Room,
 * Wide Guard and Rage Powder, Spotlight is missing, and `target` is set only on spread moves.
 */
export const ROLE_MOVES = {
  fakeOut: ['fakeout'],
  redirect: ['followme', 'ragepowder', 'spotlight'],
  tailwind: ['tailwind'],
  trickRoom: ['trickroom'],
  protect: ['protect', 'detect', 'spikyshield', 'banefulbunker', 'kingsshield', 'silktrap', 'obstruct', 'burningbulwark'],
  wideGuard: ['wideguard'],
  helpingHand: ['helpinghand'],
  setup: ['swordsdance', 'dragondance', 'nastyplot', 'calmmind', 'quiverdance', 'bulkup', 'shellsmash', 'bellydrum', 'coil', 'tidyup'],
  speedDrops: ['icywind', 'electroweb', 'thunderwave', 'glare', 'bulldoze', 'rocktomb', 'lowsweep', 'mudshot', 'scaryface', 'cottonspore', 'toxicthread', 'stunspore', 'bleakwindstorm'],
} as const;

const MEGA_SPECIES = /-Mega(-[XYZ])?$/;

/** Spread detection uses the calc `target`; everything else comes from `ROLE_MOVES`. Pure. */
export function moveRolesOf(set: PokemonSet): MoveRoles {
  const ids = set.moves.map(toId);
  const has = (list: readonly string[]) => ids.some(i => list.includes(i));
  const spreadOf = (target: string) => set.moves.filter(m => {
    const mv = lookupMove(m) as {target?: string; category?: string} | undefined;
    return mv?.target === target && (mv.category === 'Physical' || mv.category === 'Special');
  }).map(m => (lookupMove(m) as {name: string}).name);
  const item = set.item ? (lookupItem(set.item) as {megaStone?: unknown} | undefined) : undefined;
  return {
    fakeOut: has(ROLE_MOVES.fakeOut),
    redirect: has(ROLE_MOVES.redirect),
    tailwind: has(ROLE_MOVES.tailwind),
    trickRoom: has(ROLE_MOVES.trickRoom),
    protect: has(ROLE_MOVES.protect),
    wideGuard: has(ROLE_MOVES.wideGuard),
    helpingHand: has(ROLE_MOVES.helpingHand),
    setup: has(ROLE_MOVES.setup),
    speedDrops: ids.filter(i => (ROLE_MOVES.speedDrops as readonly string[]).includes(i)).length,
    megaHolder: !!item?.megaStone || MEGA_SPECIES.test(set.species),
    spreadFoes: spreadOf('allAdjacentFoes'),
    spreadAll: spreadOf('allAdjacent'),
  };
}
