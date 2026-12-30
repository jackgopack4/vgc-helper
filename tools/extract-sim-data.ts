/**
 * One-time extractor: Showdown mechanics -> packages/vgc-core/data/sim-mechanics.json.
 *
 * Reads Showdown source text at the `ref` pinned in data/legal-mD.json and keeps only the
 * fields the M7b coverage registry and the hand-table checks need. The Champions mod
 * (data/mods/champions) overrides the base data. Source files are data: they are parsed
 * with regexes and never executed.
 *
 * Usage: npm run extract:sim   (needs network; the output is committed)
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {parseEntries} from './data-build/legal-list';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, '..', 'packages', 'vgc-core', 'data');
const ACCURACY_OUT = join(HERE, '..', 'packages', 'vgc-core', 'src', 'turn', 'accuracy.gen.ts');

const STAT_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'];

export interface MoveMech {
  flags: string[];
  priority?: number;
  target?: string;
  selfSwitch?: string;
  forceSwitch?: true;
  secondary?: {chance?: number; status?: string; volatileStatus?: string; boosts?: Record<string, number>; self?: true}[];
  selfBoosts?: Record<string, number>;
  boosts?: Record<string, number>;
  status?: string;
  volatileStatus?: string;
  sideCondition?: string;
  weather?: string;
  terrain?: string;
  pseudoWeather?: string;
  heal?: [number, number];
  drain?: [number, number];
  recoil?: [number, number];
  multihit?: number | [number, number];
  breaksProtect?: true;
  ohko?: true;
  accuracy?: number | true;
  hooks?: string[];
}
export interface ItemMech {
  hooks: string[];
  isBerry?: true;
  fling?: number;
  megaStone?: true;
  boosts?: Record<string, number>;
}
export interface AbilityMech {
  hooks: string[];
  flags: string[];
}
export interface SimMechanics {
  source: string;
  ref: string;
  moves: Record<string, MoveMech>;
  items: Record<string, ItemMech>;
  abilities: Record<string, AbilityMech>;
  /** Champions values for the major statuses and weather chip, with the file each came from. */
  conditions: Record<string, {value: string; from: string}>;
}

const NOISE = /(Priority|Order|SubOrder)$/;

/** Event hook names defined anywhere in an entry body (`onX(` or `onX:`). */
export function hooksOf(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(/^\t+(on[A-Z]\w*)\s*([(:])/gm)) {
    // `onModifyAtkPriority: 1` is an ordering number, not a hook; `onModifyPriority(...)` is a real hook.
    if (NOISE.test(m[1]) && m[2] === ':') continue;
    out.add(m[1]);
  }
  return [...out].sort();
}

function boostsOf(txt: string | undefined): Record<string, number> | undefined {
  if (!txt) return undefined;
  const out: Record<string, number> = {};
  for (const m of txt.matchAll(/(\w+): (-?\d+)/g)) if (STAT_KEYS.includes(m[1])) out[m[1]] = Number(m[2]);
  return Object.keys(out).length ? out : undefined;
}
const top = (body: string, key: string) => new RegExp(`^\\t\\t${key}: ([^\\n]+?),?$`, 'm').exec(body)?.[1];
const topStr = (body: string, key: string) => new RegExp(`^\\t\\t${key}: ["']([^"']+)["']`, 'm').exec(body)?.[1];
const pair = (body: string, key: string): [number, number] | undefined => {
  const m = new RegExp(`^\\t\\t${key}: \\[(\\d+), (\\d+)\\]`, 'm').exec(body);
  return m ? [Number(m[1]), Number(m[2])] : undefined;
};

/** Pull one `\t\t<key>: {` ... `\t\t},` block (single- or multi-line). */
function block(body: string, key: string): string | undefined {
  const one = new RegExp(`^\\t\\t${key}: (\\{[^\\n]*\\}),?$`, 'm').exec(body);
  if (one) return one[1];
  const multi = new RegExp(`^\\t\\t${key}: \\{\\n([\\s\\S]*?)^\\t\\t\\},?$`, 'm').exec(body);
  return multi?.[1];
}

function secondaryOf(body: string): MoveMech['secondary'] {
  const out: NonNullable<MoveMech['secondary']> = [];
  const one = block(body, 'secondary');
  if (one) out.push(parseSecondary(one));
  const many = /^\t\tsecondaries: \[\n([\s\S]*?)^\t\t\],?$/m.exec(body);
  if (many) {
    for (const m of many[1].matchAll(/^\t\t\t\{\n?([\s\S]*?)\},?$/gm)) out.push(parseSecondary(m[1]));
  }
  return out.length ? out : undefined;
}
function parseSecondary(txt: string) {
  const sec: NonNullable<MoveMech['secondary']>[number] = {};
  const chance = /chance: (\d+)/.exec(txt)?.[1];
  if (chance) sec.chance = Number(chance);
  const status = /\bstatus: ["'](\w+)["']/.exec(txt)?.[1];
  if (status) sec.status = status;
  const vs = /volatileStatus: ["'](\w+)["']/.exec(txt)?.[1];
  if (vs) sec.volatileStatus = vs;
  const boosts = boostsOf(/boosts: \{([^}]*)\}/.exec(txt)?.[1]);
  if (boosts) sec.boosts = boosts;
  if (/\bself:/.test(txt)) sec.self = true;
  return sec;
}

export function parseMove(body: string): MoveMech {
  const m: MoveMech = {flags: []};
  const flags = /^\t\tflags: \{([^}]*)\}/m.exec(body)?.[1] ?? '';
  m.flags = [...flags.matchAll(/(\w+): 1/g)].map(x => x[1]).sort();
  const pr = top(body, 'priority');
  if (pr && /^-?\d+$/.test(pr)) m.priority = Number(pr);
  const tg = topStr(body, 'target');
  if (tg) m.target = tg;
  const ss = /^\t\tselfSwitch: (true|["']\w+["'])/m.exec(body)?.[1];
  if (ss) m.selfSwitch = ss.replace(/["']/g, '');
  if (/^\t\tforceSwitch: true/m.test(body)) m.forceSwitch = true;
  const sec = secondaryOf(body);
  if (sec) m.secondary = sec;
  const selfBlock = block(body, 'self');
  const sb = boostsOf(selfBlock ? /boosts: \{([^}]*)\}/.exec(selfBlock)?.[1] : undefined);
  if (sb) m.selfBoosts = sb;
  const b = boostsOf(/^\t\tboosts: \{([^}]*)\}/m.exec(body)?.[1]);
  if (b) m.boosts = b;
  for (const k of ['status', 'volatileStatus', 'sideCondition', 'weather', 'terrain', 'pseudoWeather'] as const) {
    const v = topStr(body, k);
    if (v) m[k] = v;
  }
  const heal = pair(body, 'heal');
  if (heal) m.heal = heal;
  const drain = pair(body, 'drain');
  if (drain) m.drain = drain;
  const recoil = pair(body, 'recoil');
  if (recoil) m.recoil = recoil;
  const mh = top(body, 'multihit');
  if (mh) {
    const arr = /\[(\d+), (\d+)\]/.exec(mh);
    m.multihit = arr ? [Number(arr[1]), Number(arr[2])] : Number(mh);
  }
  if (/^\t\tbreaksProtect: true/m.test(body)) m.breaksProtect = true;
  if (/^\t\tohko: true/m.test(body)) m.ohko = true;
  const acc = top(body, 'accuracy');
  if (acc === 'true') m.accuracy = true;
  else if (acc && /^\d+$/.test(acc)) m.accuracy = Number(acc);
  const hooks = hooksOf(body);
  if (hooks.length) m.hooks = hooks;
  return m;
}

export function parseItem(body: string): ItemMech {
  const it: ItemMech = {hooks: hooksOf(body)};
  if (/^\t\tisBerry: true/m.test(body)) it.isBerry = true;
  const fl = /^\t\tfling: \{\n?\s*basePower: (\d+)/m.exec(body)?.[1];
  if (fl) it.fling = Number(fl);
  if (/^\t\tmegaStone:/m.test(body)) it.megaStone = true;
  const b = boostsOf(/^\t\tboosts: \{([^}]*)\}/m.exec(body)?.[1]);
  if (b) it.boosts = b;
  return it;
}

export function parseAbility(body: string): AbilityMech {
  const flags = /^\t\tflags: \{([^}]*)\}/m.exec(body)?.[1] ?? '';
  return {hooks: hooksOf(body), flags: [...flags.matchAll(/(\w+): 1/g)].map(x => x[1]).sort()};
}

/**
 * Body keys that set each parsed field. An `inherit: true` override changes only the fields its body declares;
 * the parsers always return every field (flags as `[]`), so a plain spread would wipe the base values.
 */
const DECLARED: Record<'moves' | 'items' | 'abilities', Record<string, string>> = {
  moves: {
    flags: 'flags', priority: 'priority', target: 'target', selfSwitch: 'selfSwitch', forceSwitch: 'forceSwitch',
    secondary: 'secondary|secondaries', selfBoosts: 'self', boosts: 'boosts', status: 'status',
    volatileStatus: 'volatileStatus', sideCondition: 'sideCondition', weather: 'weather', terrain: 'terrain',
    pseudoWeather: 'pseudoWeather', heal: 'heal', drain: 'drain', recoil: 'recoil', multihit: 'multihit',
    breaksProtect: 'breaksProtect', ohko: 'ohko', accuracy: 'accuracy',
  },
  items: {isBerry: 'isBerry', fling: 'fling', megaStone: 'megaStone', boosts: 'boosts'},
  abilities: {flags: 'flags'},
};

/**
 * Merge a Champions override over a base entry. A field the override body declares replaces the base field
 * (or removes it when the parser finds no value, for example `secondary: null`). Hooks are the union.
 */
export function mergeOverride<T extends {hooks?: string[]}>(kind: keyof typeof DECLARED, base: T | undefined, over: T, body: string): T {
  if (!base || !inherits(body)) return over;
  const merged = {...base} as Record<string, unknown>;
  for (const [key, pattern] of Object.entries(DECLARED[kind])) {
    if (!new RegExp(`^\\t\\t(?:${pattern}):`, 'm').test(body)) continue;
    const v = (over as Record<string, unknown>)[key];
    if (v === undefined) delete merged[key];
    else merged[key] = v;
  }
  const hooks = [...new Set([...(base.hooks ?? []), ...(over.hooks ?? [])])].sort();
  if (hooks.length) merged.hooks = hooks;
  else delete merged.hooks;
  return merged as T;
}

export const inherits = (body: string) => /^\t\tinherit: true,/m.test(body);

export interface Sources {
  base: Record<'moves' | 'items' | 'abilities' | 'conditions', string>;
  champ: Partial<Record<'moves' | 'items' | 'abilities' | 'conditions', string>>;
}

/** Condition values are read from named patterns; a missing pattern throws so a Showdown rewrite cannot slip by. */
export function conditionValues(src: Sources): SimMechanics['conditions'] {
  const need = (re: RegExp, text: string | undefined, label: string) => {
    if (!text || !re.test(text)) throw new Error(`condition pattern not found: ${label}`);
  };
  const B = src.base.conditions;
  const C = src.champ.conditions;
  need(/par: \{[\s\S]*?randomChance\(1, 4\)/, B, 'base par');
  need(/par: \{[\s\S]*?randomChance\(1, 8\)/, C, 'champions par');
  need(/slp: \{[\s\S]*?sample\(\[2, 3, 3\]\)/, C, 'champions slp');
  need(/frz: \{[\s\S]*?startTime = 3[\s\S]*?randomChance\(1, 4\)/, C, 'champions frz');
  need(/confusion: \{[\s\S]*?randomChance\(33, 100\)/, B, 'base confusion');
  need(/brn: \{[\s\S]*?baseMaxhp \/ 16/, B, 'base brn');
  need(/psn: \{[\s\S]*?baseMaxhp \/ 8/, B, 'base psn');
  need(/tox: \{[\s\S]*?baseMaxhp \/ 16\, 1\) \* this\.effectState\.stage/, B, 'base tox');
  need(/sandstorm: \{[\s\S]*?damage\(target\.baseMaxhp \/ 16\)/, B, 'base sandstorm');
  const snow = /snowscape: \{([\s\S]*?)\n\t\},/.exec(B)?.[1];
  if (snow === undefined) throw new Error('condition pattern not found: snowscape');
  const snowChips = /damage\(/.test(snow);
  return {
    par_fullParaChance: {value: '1/8', from: 'data/mods/champions/conditions.ts par.onBeforeMove (base: 1/4)'},
    slp_startTime: {value: 'sample([2,3,3])', from: 'data/mods/champions/conditions.ts slp.onStart'},
    frz_thaw: {value: '1/4 per turn, forced thaw on the 3rd', from: 'data/mods/champions/conditions.ts frz'},
    confusion_selfHitChance: {value: '33/100', from: 'data/conditions.ts confusion.onBeforeMove'},
    brn_chip: {value: '1/16 max HP', from: 'data/conditions.ts brn.onResidual'},
    psn_chip: {value: '1/8 max HP', from: 'data/conditions.ts psn.onResidual'},
    tox_chip: {value: 'stage/16 max HP', from: 'data/conditions.ts tox.onResidual'},
    sandstorm_chip: {value: '1/16 max HP', from: 'data/conditions.ts sandstorm.onWeather'},
    snow_chip: {value: snowChips ? 'yes' : 'none', from: 'data/conditions.ts snowscape'},
  };
}

export function buildMechanics(src: Sources, ref: string): SimMechanics {
  const out: SimMechanics = {
    source: 'smogon/pokemon-showdown: data/{moves,items,abilities,conditions}.ts + data/mods/champions/*',
    ref,
    moves: {},
    items: {},
    abilities: {},
    conditions: conditionValues(src),
  };
  const kinds = [
    ['moves', parseMove],
    ['items', parseItem],
    ['abilities', parseAbility],
  ] as const;
  for (const [kind, parse] of kinds) {
    const base = parseEntries(src.base[kind]);
    const champ = src.champ[kind] ? parseEntries(src.champ[kind]!) : new Map<string, string>();
    const target = out[kind] as Record<string, any>;
    for (const [id, body] of base) target[id] = parse(body);
    for (const [id, body] of champ) {
      target[id] = mergeOverride(kind, target[id], parse(body), body);
    }
  }
  return out;
}


/**
 * The runtime accuracy table (M7c C1), written next to the turn engine so `src` does not load the 950-entry JSON.
 * Percent points for every move below 100; a move that always hits (`accuracy: true`) or is not listed counts 100.
 * The values already carry the Champions overrides (they come first in `buildMechanics`).
 */
export function renderAccuracyModule(mech: SimMechanics): string {
  const rows = Object.entries(mech.moves)
    .filter(([, m]) => typeof m.accuracy === 'number' && m.accuracy < 100)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, m]) => `  ${id}: ${m.accuracy},`);
  return [
    '// Generated by tools/extract-sim-data.ts (npm run extract:sim) from data/sim-mechanics.json. Do not edit.',
    `// Showdown ref ${mech.ref}; the Champions mod comes before the base data.`,
    '/** Accuracy in percent points for every move below 100. A move that is not listed always hits or has accuracy 100. */',
    'export const ACCURACY_PCT: Readonly<Record<string, number>> = {',
    ...rows,
    '};',
    '',
  ].join('\n');
}

const RAW = (ref: string, path: string) => `https://raw.githubusercontent.com/smogon/pokemon-showdown/${ref}/${path}`;

async function get(ref: string, path: string, optional = false): Promise<string | undefined> {
  const res = await fetch(RAW(ref, path));
  if (res.status === 404 && optional) return undefined;
  if (!res.ok) throw new Error(`fetch ${path}: ${res.status}`);
  return res.text();
}

async function main() {
  const legal = JSON.parse(readFileSync(join(DATA, 'legal-mD.json'), 'utf8')) as {ref: string};
  const ref = legal.ref;
  const kinds = ['moves', 'items', 'abilities', 'conditions'] as const;
  const src: Sources = {base: {} as Sources['base'], champ: {}};
  for (const k of kinds) {
    src.base[k] = (await get(ref, `data/${k}.ts`))!;
    src.champ[k] = await get(ref, `data/mods/champions/${k}.ts`, true);
  }
  const mech = buildMechanics(src, ref);
  writeFileSync(join(DATA, 'sim-mechanics.json'), JSON.stringify(mech, null, 1) + '\n');
  writeFileSync(ACCURACY_OUT, renderAccuracyModule(mech));
  console.log(`moves ${Object.keys(mech.moves).length} items ${Object.keys(mech.items).length} abilities ${Object.keys(mech.abilities).length} @ ${ref}`);
  console.log(`champions overrides: ${kinds.map(k => `${k}=${src.champ[k] ? parseEntries(src.champ[k]!).size : 'none'}`).join(' ')}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
