import type {StageStat} from './types';

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

/** One secondary effect of a damaging move, in % (Showdown moves.ts `secondary`; the test compares the table with the data). */
export interface Secondary {
  c: number;
  flinch?: true;
  /** Confusion (`volatileStatus: confusion` in the data; only the rows at 30% and above, as for the other secondaries). */
  confusion?: true;
  status?: string;
  /** Stat changes on the target. */
  boosts?: Readonly<Partial<Record<StageStat | 'accuracy' | 'evasion', number>>>;
}

/** Secondary effects on the target by move id. Effects on the user (`self`) are not listed. */
export const SECONDARY: Readonly<Record<string, readonly Secondary[]>> = {
  acid: [{c: 10, boosts: {spd: -1}}],
  acidspray: [{c: 100, boosts: {spd: -2}}],
  airslash: [{c: 30, flinch: true}],
  appleacid: [{c: 100, boosts: {spd: -1}}],
  astonish: [{c: 30, flinch: true}],
  aurorabeam: [{c: 10, boosts: {atk: -1}}],
  barbbarrage: [{c: 50, status: 'psn'}],
  bite: [{c: 30, flinch: true}],
  bittermalice: [{c: 100, boosts: {atk: -1}}],
  blazekick: [{c: 10, status: 'brn'}],
  blazingtorque: [{c: 30, status: 'brn'}],
  bleakwindstorm: [{c: 30, boosts: {spe: -1}}],
  blizzard: [{c: 10, status: 'frz'}],
  blueflare: [{c: 20, status: 'brn'}],
  bodyslam: [{c: 30, status: 'par'}],
  boltstrike: [{c: 20, status: 'par'}],
  boneclub: [{c: 10, flinch: true}],
  axekick: [{c: 30, confusion: true}],
  bounce: [{c: 30, status: 'par'}],
  breakingswipe: [{c: 100, boosts: {atk: -1}}],
  bubble: [{c: 10, boosts: {spe: -1}}],
  bubblebeam: [{c: 10, boosts: {spe: -1}}],
  bugbuzz: [{c: 10, boosts: {spd: -1}}],
  bulldoze: [{c: 100, boosts: {spe: -1}}],
  buzzybuzz: [{c: 100, status: 'par'}],
  chatter: [{c: 100, confusion: true}],
  chillingwater: [{c: 100, boosts: {atk: -1}}],
  combattorque: [{c: 30, status: 'par'}],
  constrict: [{c: 10, boosts: {spe: -1}}],
  crosspoison: [{c: 10, status: 'psn'}],
  crunch: [{c: 20, boosts: {def: -1}}],
  crushclaw: [{c: 50, boosts: {def: -1}}],
  darkpulse: [{c: 20, flinch: true}],
  discharge: [{c: 30, status: 'par'}],
  doubleironbash: [{c: 30, flinch: true}],
  dragonbreath: [{c: 30, status: 'par'}],
  dragonrush: [{c: 20, flinch: true}],
  drumbeating: [{c: 100, boosts: {spe: -1}}],
  dynamicpunch: [{c: 100, confusion: true}],
  earthpower: [{c: 10, boosts: {spd: -1}}],
  electroweb: [{c: 100, boosts: {spe: -1}}],
  ember: [{c: 10, status: 'brn'}],
  energyball: [{c: 10, boosts: {spd: -1}}],
  extrasensory: [{c: 10, flinch: true}],
  fakeout: [{c: 100, flinch: true}],
  fierywrath: [{c: 20, flinch: true}],
  fireblast: [{c: 10, status: 'brn'}],
  firefang: [{c: 10, flinch: true}],
  firelash: [{c: 100, boosts: {def: -1}}],
  firepunch: [{c: 10, status: 'brn'}],
  flamethrower: [{c: 10, status: 'brn'}],
  flamewheel: [{c: 10, status: 'brn'}],
  flareblitz: [{c: 10, status: 'brn'}],
  flashcannon: [{c: 10, boosts: {spd: -1}}],
  floatyfall: [{c: 30, flinch: true}],
  focusblast: [{c: 10, boosts: {spd: -1}}],
  forcepalm: [{c: 30, status: 'par'}],
  freezeshock: [{c: 30, status: 'par'}],
  freezingglare: [{c: 10, status: 'frz'}],
  glaciate: [{c: 100, boosts: {spe: -1}}],
  gravapple: [{c: 100, boosts: {def: -1}}],
  gunkshot: [{c: 30, status: 'psn'}],
  headbutt: [{c: 30, flinch: true}],
  heartstamp: [{c: 30, flinch: true}],
  heatwave: [{c: 10, status: 'brn'}],
  hurricane: [{c: 30, confusion: true}],
  hyperfang: [{c: 10, flinch: true}],
  icebeam: [{c: 10, status: 'frz'}],
  iceburn: [{c: 30, status: 'brn'}],
  icefang: [{c: 10, flinch: true}],
  icepunch: [{c: 10, status: 'frz'}],
  iciclecrash: [{c: 30, flinch: true}],
  icywind: [{c: 100, boosts: {spe: -1}}],
  infernalparade: [{c: 30, status: 'brn'}],
  inferno: [{c: 100, status: 'brn'}],
  ironhead: [{c: 20, flinch: true}],
  irontail: [{c: 30, boosts: {def: -1}}],
  lavaplume: [{c: 30, status: 'brn'}],
  leaftornado: [{c: 50, boosts: {accuracy: -1}}],
  lick: [{c: 30, status: 'par'}],
  liquidation: [{c: 20, boosts: {def: -1}}],
  lowsweep: [{c: 100, boosts: {spe: -1}}],
  luminacrash: [{c: 100, boosts: {spd: -2}}],
  lunge: [{c: 100, boosts: {atk: -1}}],
  lusterpurge: [{c: 50, boosts: {spd: -1}}],
  magicaltorque: [{c: 30, confusion: true}],
  malignantchain: [{c: 50, status: 'tox'}],
  matchagotcha: [{c: 20, status: 'brn'}],
  mirrorshot: [{c: 30, boosts: {accuracy: -1}}],
  mistball: [{c: 50, boosts: {spa: -1}}],
  moonblast: [{c: 10, boosts: {spa: -1}}],
  mortalspin: [{c: 100, status: 'psn'}],
  mountaingale: [{c: 30, flinch: true}],
  mudbomb: [{c: 30, boosts: {accuracy: -1}}],
  muddywater: [{c: 30, boosts: {accuracy: -1}}],
  mudshot: [{c: 100, boosts: {spe: -1}}],
  mudslap: [{c: 100, boosts: {accuracy: -1}}],
  mysticalfire: [{c: 100, boosts: {spa: -1}}],
  needlearm: [{c: 30, flinch: true}],
  nightdaze: [{c: 40, boosts: {accuracy: -1}}],
  noxioustorque: [{c: 30, status: 'psn'}],
  nuzzle: [{c: 100, status: 'par'}],
  octazooka: [{c: 50, boosts: {accuracy: -1}}],
  paleowave: [{c: 20, boosts: {atk: -1}}],
  playrough: [{c: 10, boosts: {atk: -1}}],
  poisonfang: [{c: 50, status: 'tox'}],
  poisonjab: [{c: 30, status: 'psn'}],
  poisonsting: [{c: 30, status: 'psn'}],
  poisontail: [{c: 10, status: 'psn'}],
  polarflare: [{c: 10, status: 'frz'}],
  pounce: [{c: 100, boosts: {spe: -1}}],
  powdersnow: [{c: 10, status: 'frz'}],
  psychic: [{c: 10, boosts: {spd: -1}}],
  pyroball: [{c: 10, status: 'brn'}],
  razorshell: [{c: 50, boosts: {def: -1}}],
  relicsong: [{c: 10, status: 'slp'}],
  rockslide: [{c: 20, flinch: true}],
  rocksmash: [{c: 50, boosts: {def: -1}}],
  rocktomb: [{c: 100, boosts: {spe: -1}}],
  rollingkick: [{c: 30, flinch: true}],
  sacredfire: [{c: 50, status: 'brn'}],
  sandsearstorm: [{c: 20, status: 'brn'}],
  scald: [{c: 30, status: 'brn'}],
  scorchingsands: [{c: 30, status: 'brn'}],
  searingshot: [{c: 30, status: 'brn'}],
  secretpower: [{c: 30, status: 'par'}],
  seedflare: [{c: 40, boosts: {spd: -2}}],
  shadowball: [{c: 20, boosts: {spd: -1}}],
  shadowbone: [{c: 20, boosts: {def: -1}}],
  shadowstrike: [{c: 50, boosts: {def: -1}}],
  shellsidearm: [{c: 20, status: 'psn'}],
  sizzlyslide: [{c: 100, status: 'brn'}],
  skittersmack: [{c: 100, boosts: {spa: -1}}],
  skyattack: [{c: 30, flinch: true}],
  sludge: [{c: 30, status: 'psn'}],
  sludgebomb: [{c: 30, status: 'psn'}],
  sludgewave: [{c: 10, status: 'psn'}],
  smog: [{c: 40, status: 'psn'}],
  snarl: [{c: 100, boosts: {spa: -1}}],
  snore: [{c: 30, flinch: true}],
  spark: [{c: 30, status: 'par'}],
  spiritbreak: [{c: 100, boosts: {spa: -1}}],
  splishysplash: [{c: 30, status: 'par'}],
  springtidestorm: [{c: 30, boosts: {atk: -1}}],
  steameruption: [{c: 30, status: 'brn'}],
  steamroller: [{c: 30, flinch: true}],
  stokedsparksurfer: [{c: 100, status: 'par'}],
  stomp: [{c: 30, flinch: true}],
  strugglebug: [{c: 100, boosts: {spa: -1}}],
  thunder: [{c: 30, status: 'par'}],
  thunderbolt: [{c: 10, status: 'par'}],
  thunderfang: [{c: 10, flinch: true}],
  thunderouskick: [{c: 100, boosts: {def: -1}}],
  thunderpunch: [{c: 10, status: 'par'}],
  thundershock: [{c: 10, status: 'par'}],
  tropkick: [{c: 100, boosts: {atk: -1}}],
  twineedle: [{c: 20, status: 'psn'}],
  twister: [{c: 20, flinch: true}],
  upperhand: [{c: 100, flinch: true}],
  volttackle: [{c: 10, status: 'par'}],
  waterfall: [{c: 20, flinch: true}],
  wickedtorque: [{c: 10, status: 'slp'}],
  wildboltstorm: [{c: 20, status: 'par'}],
  zapcannon: [{c: 100, status: 'par'}],
  zenheadbutt: [{c: 20, flinch: true}],
  zingzap: [{c: 30, flinch: true}],
};

/** Status secondaries by status id: the types that are immune. */
export const SECONDARY_IMMUNE: Readonly<Record<string, readonly string[]>> = {
  brn: ['Fire'], par: ['Electric'], psn: ['Poison', 'Steel'], tox: ['Poison', 'Steel'], slp: [], frz: ['Ice'],
};

/** Dire Claw: 30% for one of poison, paralysis or sleep, equally likely (the `onHit` hook in the data). */
export const DIRE_CLAW = {id: 'direclaw', chance: 30, statuses: ['psn', 'par', 'slp']} as const;

/** Moves that go through Protect, Detect and the guards (`breaksProtect` in the data). */
export const BREAKS_PROTECT = set('feint', 'hyperspacefury', 'hyperspacehole', 'phantomforce', 'shadowforce');
/** Moves that remove Reflect, Light Screen and Aurora Veil before they hit (the `onTryHit` hook in the data). */
export const SCREEN_BREAKERS = set('brickbreak', 'psychicfangs', 'ragingbull');

export const SERENE_GRACE = set('Serene Grace');
/** The holder is not hit by secondary effects. (Covert Cloak is not in the Champions item list.) */
export const SHIELD_DUST = set('Shield Dust');

/** Net stage changes from one stat drop that the holder's ability changes: Clear Body and kin stop it, Contrary flips it, Defiant and Competitive answer it. */
export function dropResponse(ability: string, d: {atk: number; spa: number}): {atk: number; spa: number} {
  if (ability === 'Clear Body' || ability === 'White Smoke' || ability === 'Mirror Armor') return {atk: 0, spa: 0};
  let atk = ability === 'Hyper Cutter' ? 0 : d.atk, spa = d.spa;
  if (ability === 'Contrary') return {atk: -atk, spa: -spa};
  if (atk < 0 || spa < 0) {
    if (ability === 'Defiant') atk += 2;
    if (ability === 'Competitive') spa += 2;
  }
  return {atk, spa};
}

/** Abilities that keep the accuracy stage (Keen Eye and Illuminate; Mind's Eye is not in gen 0): `data/abilities.ts` `onTryBoost` with `accuracy`. */
export const ACCURACY_KEEPERS = set('Keen Eye', 'Illuminate', "Mind's Eye");
/**
 * An accuracy drop of `acc` stages valued as `equiv` times the same drop in Attack and in Special Attack (M7c C6). Clear Body and its
 * family, and the accuracy keepers, stop it; Contrary flips it; Defiant and Competitive answer it as they answer any drop.
 */
export function accuracyStages(ability: string, acc: number, equiv: number): Partial<Record<StageStat, number>> {
  if (ability === 'Clear Body' || ability === 'White Smoke' || ability === 'Mirror Armor' || ACCURACY_KEEPERS.has(ability)) return {};
  const v = acc * equiv * (ability === 'Contrary' ? -1 : 1);
  const out: Partial<Record<StageStat, number>> = {atk: v, spa: v};
  if (acc < 0 && ability !== 'Contrary') {
    if (ability === 'Defiant') out.atk = v + 2;
    if (ability === 'Competitive') out.spa = v + 2;
  }
  return out;
}

/** Net stage changes from drops on the target, for the stats the resolver values (a holder's ability may stop or flip them). */
export function dropStages(ability: string, d: Readonly<Partial<Record<StageStat, number>>>): Partial<Record<StageStat, number>> {
  const out: Partial<Record<StageStat, number>> = {};
  if (ability === 'Clear Body' || ability === 'White Smoke' || ability === 'Mirror Armor') return out;
  const flip = ability === 'Contrary' ? -1 : 1;
  let drop = false;
  for (const k of ['atk', 'def', 'spa', 'spd', 'spe'] as StageStat[]) {
    let v = d[k] ?? 0;
    if (!v || (k === 'atk' && ability === 'Hyper Cutter')) continue;
    v *= flip;
    if (v < 0) drop = true;
    out[k] = v;
  }
  if (drop && ability === 'Defiant') out.atk = (out.atk ?? 0) + 2;
  if (drop && ability === 'Competitive') out.spa = (out.spa ?? 0) + 2;
  return out;
}
