import type {CureStatus} from './types';

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

/** Rough Skin hurts a contact attacker by this share of the attacker's max HP (Showdown abilities.ts). */
export const ROUGH_SKIN = set('Rough Skin');
export const ROUGH_SKIN_SHARE = 1 / 8;

/**
 * Abilities that may inflict a status on a contact attacker (M7b A10). Each chance is a share of all contacts. Effect Spore
 * rolls 30%: 11% sleep, 10% poison, 9% paralysis (Showdown abilities.ts). `immune` lists the types that cannot get it.
 */
export const CONTACT_STATUS: Readonly<Record<string, readonly {status: CureStatus; chance: number; immune: readonly string[]}[]>> = {
  'Flame Body': [{status: 'brn', chance: 0.3, immune: ['Fire']}],
  Static: [{status: 'par', chance: 0.3, immune: ['Electric']}],
  'Poison Point': [{status: 'psn', chance: 0.3, immune: ['Poison', 'Steel']}],
  'Effect Spore': [
    {status: 'slp', chance: 0.11, immune: ['Grass']}, {status: 'psn', chance: 0.1, immune: ['Grass', 'Poison', 'Steel']},
    {status: 'par', chance: 0.09, immune: ['Grass', 'Electric']},
  ],
};
/** The holder's own contact moves poison the target 30% of the time. */
export const POISON_TOUCH = set('Poison Touch');
export const POISON_TOUCH_CHANCE = 0.3;
/** Contact with the holder's moves is dropped. */
export const LONG_REACH = set('Long Reach');

/** +1 Attack after the holder KOs a target. */
export const MOXIE = set('Moxie');
/** Sound moves fail against the holder. */
export const SOUNDPROOF = set('Soundproof');
/** Damp stops Explosion, Self-Destruct and Misty Explosion (`data/abilities.ts` damp `onAnyTryMove`). */
export const DAMP = set('Damp');
/** Infiltrator goes through a Substitute (`data/abilities.ts` infiltrator; the `bypasssub` flag does the same for moves). */
export const INFILTRATOR = set('Infiltrator');
/** Sticky Hold keeps its item against Trick and Switcheroo (`data/abilities.ts` stickyhold; breakable). */
export const STICKY_HOLD = set('Sticky Hold');
export const MAGIC_BOUNCE = set('Magic Bounce');
/** Guts: a burn does not halve the holder's Physical damage (Champions `scripts.ts:460-464`). */
export const GUTS = set('Guts');
export const FRIEND_GUARD = set('Friend Guard');
/** The partner of a Friend Guard holder takes 0.75x damage. */
export const MOLD_BREAKER = set('Mold Breaker');
/** Own Tempo stops confusion (`data/abilities.ts` `onTryAddVolatile`; breakable). */
export const OWN_TEMPO = set('Own Tempo');
export const COMPOUND_EYES = set('Compound Eyes');
/** Accuracy multipliers: Compound Eyes 5325/4096, Wide Lens 4505/4096 (Showdown). */
export const COMPOUND_EYES_ACC = 5325 / 4096;
export const WIDE_LENS_ACC = 4505 / 4096;
export const FAIRY_AURA = set('Fairy Aura');
export const DARK_AURA = set('Dark Aura');

/**
 * Status moves Magic Bounce sends back (the `reflectable` flag in `sim-mechanics.json`; the test compares this list with
 * the data).
 */
export const REFLECTABLE: ReadonlySet<string> = set(
  'attract', 'babydolleyes', 'block', 'captivate', 'charm', 'confide', 'confuseray', 'corrosivegas', 'cottonspore', 'darkvoid',
  'defog', 'disable', 'eerieimpulse', 'embargo', 'encore', 'entrainment', 'faketears', 'featherdance', 'flash', 'flatter',
  'floralhealing', 'foresight', 'forestscurse', 'gastroacid', 'glare', 'grasswhistle', 'growl', 'healblock', 'healpulse',
  'hypnosis', 'kinesis', 'leechseed', 'leer', 'lovelykiss', 'magicpowder', 'meanlook', 'metalsound', 'miracleeye', 'nobleroar',
  'odorsleuth', 'partingshot', 'playnice', 'poisongas', 'poisonpowder', 'powder', 'purify', 'roar', 'sandattack', 'sappyseed',
  'scaryface', 'screech', 'simplebeam', 'sing', 'sleeppowder', 'smokescreen', 'soak', 'spicyextract', 'spiderweb', 'spikes',
  'spite', 'spore', 'spotlight', 'stealthrock', 'stickyweb', 'strengthsap', 'stringshot', 'stunspore', 'supersonic', 'swagger',
  'sweetkiss', 'sweetscent', 'tailwhip', 'tarshot', 'taunt', 'tearfullook', 'telekinesis', 'thunderwave', 'tickle',
  'topsyturvy', 'torment', 'toxic', 'toxicspikes', 'toxicthread', 'trickortreat', 'venomdrench', 'whirlwind', 'willowisp',
  'worryseed', 'yawn',
);

/**
 * Abilities Mold Breaker, Teravolt and Turboblaze ignore (the `breakable` flag in `sim-mechanics.json`), limited to the
 * ones the resolver reads. The test checks every name is flagged in the data.
 */
export const BREAKABLE_READ = set(
  'Good as Gold', 'Lightning Rod', 'Storm Drain', 'Armor Tail', 'Queenly Majesty', 'Sturdy', 'Inner Focus', 'Shield Dust',
  'Magic Bounce', 'Friend Guard', 'Soundproof', 'Own Tempo', 'Sticky Hold', 'Suction Cups', 'Guard Dog', 'Clear Body', 'White Smoke', 'Hyper Cutter', 'Mirror Armor', 'Overcoat',
);

/** Mummy and Wandering Spirit (M7c C7): a contact hit on the holder changes the attacker's ability. Showdown base `data/abilities.ts` Mummy :2779, Wandering Spirit :5365. */
export const MUMMY_SET: ReadonlySet<string> = new Set(['Mummy']);
export const WANDERING_SPIRIT_SET: ReadonlySet<string> = new Set(['Wandering Spirit']);
