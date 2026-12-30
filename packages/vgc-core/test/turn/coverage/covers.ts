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
  // Setup and recovery (M7c C5): the family test in `selffx.test.ts` gives each a user and checks the stages or the heal.
  'cov:setup': ['acidarmor', 'agility', 'amnesia', 'bulkup', 'calmmind', 'charge', 'coil', 'cosmicpower', 'cottonguard', 'dragondance', 'growth', 'irondefense', 'noretreat', 'quiverdance', 'rockpolish', 'shellsmash', 'shelter', 'shiftgear'],
  'cov:recover': ['recover', 'roost', 'slackoff', 'milkdrink', 'moonlight', 'synthesis', 'morningsun'],
  // Confusion and accuracy drops (M7c C6): `restrict.test.ts` gives each a user and checks the value or the stages.
  'cov:confusion': ['axekick', 'chatter', 'dynamicpunch', 'hurricane', 'magicaltorque'],
  'cov:accuracy-drop': ['leaftornado', 'mirrorshot', 'mudbomb', 'muddywater', 'mudslap', 'nightdaze', 'octazooka'],
  // Sacrifice moves (M7c C7): `sacrifice.test.ts` checks the user faints for each.
  'cov:ability-change': ['gastroacid', 'worryseed', 'simplebeam', 'entrainment', 'roleplay', 'doodle'],
  'cov:counter': ['counter', 'mirrorcoat', 'metalburst'],
  'cov:ability-swap': ['trace', 'mummy', 'wanderingspirit'],
  'cov:sacrifice': ['explosion', 'selfdestruct', 'mistyexplosion', 'memento', 'finalgambit', 'healingwish'],
  'cov:terrain-seed': ['grassyseed', 'psychicseed'],
};
