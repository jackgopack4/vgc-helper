/**
 * Registry entities that one family test proves, per `cov:` tag (M7c C2). A tag shared by several entries needs every gated
 * entity named: either in the title of a test that carries the tag, or here. `family.test.ts` loops over these lists, so
 * an id listed here is asserted, not just claimed.
 */
export const COVERS: Record<string, string[]> = {
  // Secondary effects: each row differs with and without Shield Dust on the target.
  'cov:snarl': ['earthpower', 'flashcannon', 'focusblast', 'icywind', 'liquidation', 'moonblast', 'psychic', 'shadowball', 'spiritbreak', 'strugglebug'],
  'cov:flamethrower': ['blizzard', 'heatwave', 'icebeam', 'icepunch', 'poisonjab', 'scald', 'sludgebomb', 'thunderbolt', 'zapcannon'],
  'cov:iron-head': ['darkpulse', 'rockslide'],
  'cov:recoil': ['bravebird', 'flareblitz', 'headsmash', 'volttackle', 'woodhammer'],
  'cov:drain': ['drainingkiss', 'gigadrain', 'leechlife', 'matchagotcha'],
  'cov:self-stage': ['armorcannon', 'leafstorm', 'makeitrain', 'overheat'],
  'cov:pivot': ['flipturn', 'voltswitch'],
  'cov:mega': ['cameruptite', 'charizarditey', 'delphoxite', 'dragoninite', 'floettite', 'froslassite', 'garchompitez', 'gardevoirite', 'gengarite', 'golisopite', 'metagrossite', 'raichunitex', 'raichunitey', 'salamencite', 'staraptite', 'swampertite', 'tyranitarite'],
  'cov:terrain-seed': ['grassyseed', 'psychicseed'],
};
