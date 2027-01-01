// The prompts of the voice reading test. Pure data: no Lens APIs, so the scorer can import it.
// Rule: plans/voice-input-research.md, "The reading test". Change LIST_VERSION when a prompt changes.
//
// Names: the 30 species and 32 moves with the highest usage (Reg M-C, 2026-11), 8 items, 8 abilities and 6 confusable extras.
// Phrases: turn 2 of the logs in fixtures/replays, taken in file name order until there are 30, in the design's grammar
// (p1 is "me"; "their" only when both teams have the species; the number is the HP left, in percent).

export const LIST_VERSION = 1

export type PromptKind = 'species' | 'move' | 'item' | 'ability' | 'phrase'
export type SlotKind = 'actor' | 'move' | 'target' | 'number' | 'result' | 'word' | 'species' | 'item' | 'ability'
/** What a correct reading holds, for the scorer. */
export interface Slot {
  kind: SlotKind
  value: string
  their?: boolean
}
export interface Prompt {
  id: string
  kind: PromptKind
  text: string
  slots: Slot[]
  /** Phrases only: the species a real turn would offer (on the field, or coming in). */
  species?: string[]
  /** Phrases only: the usage moves of the four on the field. */
  moves?: string[]
}

export function namePrompt(kind: 'species' | 'move' | 'item' | 'ability', text: string): Prompt {
  return {id: `${kind}-${text.toLowerCase().replace(/[^a-z0-9]/g, '')}`, kind, text, slots: [{kind, value: text}]}
}
const SPECIES = ['Sneasler', 'Rillaboom', 'Incineroar', 'Kingambit', 'Garchomp', 'Raichu', 'Indeedee', 'Charizard', 'Basculegion', 'Farigiraf', 'Whimsicott', 'Archaludon', 'Pelipper', 'Salamence', 'Gholdengo', 'Staraptor', 'Sinistcha', 'Milotic', 'Floette', 'Tyranitar', 'Golisopod', 'Volcarona', 'Sylveon', 'Gengar', 'Excadrill', 'Primarina', 'Froslass', 'Gardevoir', 'Torkoal', 'Venusaur']
const MOVES = ['Protect', 'Fake Out', 'Close Combat', 'Rock Slide', 'Tailwind', 'Trick Room', 'Heat Wave', 'Hyper Voice', 'Iron Head', 'Flare Blitz', 'Weather Ball', 'Shadow Ball', 'Moonblast', 'Grassy Glide', 'Parting Shot', 'Helping Hand', 'Sucker Punch', 'High Horsepower', 'Wood Hammer', 'Psychic', 'Dire Claw', 'Earth Power', 'Kowtow Cleave', 'Expanding Force', 'Dragon Pulse', 'Follow Me', 'Draco Meteor', 'Encore', 'Wide Guard', 'Calm Mind', 'U-turn', 'Rage Powder', 'Detect', 'Taunt', 'Dark Pulse', 'Terrain Pulse']
const ITEMS = ['Focus Sash', 'Life Orb', 'Sitrus Berry', 'Leftovers', 'Choice Scarf', 'Miracle Seed', 'White Herb', 'Chople Berry']
const ABILITIES = ['Intimidate', 'Grassy Surge', 'Unburden', 'Defiant', 'Prankster', 'Drought', 'Psychic Surge', 'Adaptability', 'Stalwart', 'Sturdy']

export const NAME_PROMPTS: Prompt[] = [
  ...SPECIES.map(x => namePrompt('species', x)),
  ...MOVES.map(x => namePrompt('move', x)),
  ...ITEMS.map(x => namePrompt('item', x)),
  ...ABILITIES.map(x => namePrompt('ability', x)),
]

export const PHRASE_PROMPTS: Prompt[] = [
  {
    id: 'ph-2736801094-t2-1', kind: 'phrase', text: 'Incineroar in for Camerupt',
    slots: [{kind: 'actor', value: 'Incineroar'}, {kind: 'word', value: 'in for'}, {kind: 'target', value: 'Camerupt'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-2', kind: 'phrase', text: 'Incineroar ability Intimidate',
    slots: [{kind: 'actor', value: 'Incineroar'}, {kind: 'word', value: 'ability'}, {kind: 'ability', value: 'Intimidate'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-3', kind: 'phrase', text: 'Volcarona Protect',
    slots: [{kind: 'actor', value: 'Volcarona'}, {kind: 'move', value: 'Protect'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-4', kind: 'phrase', text: 'Farigiraf Ally Switch',
    slots: [{kind: 'actor', value: 'Farigiraf'}, {kind: 'move', value: 'Ally Switch'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-5', kind: 'phrase', text: 'Basculegion Flip Turn Incineroar 81',
    slots: [{kind: 'actor', value: 'Basculegion'}, {kind: 'move', value: 'Flip Turn'}, {kind: 'target', value: 'Incineroar'}, {kind: 'number', value: '81'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-6', kind: 'phrase', text: 'their Incineroar in for Basculegion',
    slots: [{kind: 'actor', value: 'Incineroar', their: true}, {kind: 'word', value: 'in for'}, {kind: 'target', value: 'Basculegion'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-7', kind: 'phrase', text: 'their Incineroar ability Intimidate',
    slots: [{kind: 'actor', value: 'Incineroar', their: true}, {kind: 'word', value: 'ability'}, {kind: 'ability', value: 'Intimidate'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-8', kind: 'phrase', text: 'Farigiraf item White Herb',
    slots: [{kind: 'actor', value: 'Farigiraf'}, {kind: 'word', value: 'item'}, {kind: 'item', value: 'White Herb'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801094-t2-9', kind: 'phrase', text: 'Volcarona 90',
    slots: [{kind: 'actor', value: 'Volcarona'}, {kind: 'number', value: '90'}],
    species: ['Farigiraf', 'Camerupt', 'Basculegion', 'Volcarona', 'Incineroar'],
    moves: ['Trick Room', 'Helping Hand', 'Psychic', 'Protect', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison', 'Earth Power', 'Heat Wave', 'Ancient Power', 'Eruption', 'Flamethrower', 'Fire Blast', 'Flash Cannon', 'Last Respects', 'Aqua Jet', 'Wave Crash', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Struggle Bug', 'Rage Powder', 'Quiver Dance', 'Overheat', 'Tailwind', 'Giga Drain'],
  },
  {
    id: 'ph-2736801428-t2-1', kind: 'phrase', text: 'their Garchomp Protect',
    slots: [{kind: 'actor', value: 'Garchomp', their: true}, {kind: 'move', value: 'Protect'}],
    species: ['Whimsicott', 'Garchomp', 'Annihilape'],
    moves: ['Tailwind', 'Moonblast', 'Encore', 'Protect', 'Charm', 'Sunny Day', 'Fake Tears', 'Taunt', 'Dragon Claw', 'Rock Slide', 'Earthquake', 'Stomping Tantrum', 'Poison Jab', 'Rock Tomb', 'Swords Dance', 'Rage Fist', 'Close Combat', 'Drain Punch', 'Bulk Up', 'Ice Punch', 'Phantom Force'],
  },
  {
    id: 'ph-2736801428-t2-2', kind: 'phrase', text: 'Whimsicott Encore Annihilape',
    slots: [{kind: 'actor', value: 'Whimsicott'}, {kind: 'move', value: 'Encore'}, {kind: 'target', value: 'Annihilape'}],
    species: ['Whimsicott', 'Garchomp', 'Annihilape'],
    moves: ['Tailwind', 'Moonblast', 'Encore', 'Protect', 'Charm', 'Sunny Day', 'Fake Tears', 'Taunt', 'Dragon Claw', 'Rock Slide', 'Earthquake', 'Stomping Tantrum', 'Poison Jab', 'Rock Tomb', 'Swords Dance', 'Rage Fist', 'Close Combat', 'Drain Punch', 'Bulk Up', 'Ice Punch', 'Phantom Force'],
  },
  {
    id: 'ph-2736801428-t2-3', kind: 'phrase', text: 'Garchomp Earth Power their Garchomp blocked',
    slots: [{kind: 'actor', value: 'Garchomp'}, {kind: 'move', value: 'Earth Power'}, {kind: 'target', value: 'Garchomp', their: true}, {kind: 'result', value: 'blocked'}],
    species: ['Whimsicott', 'Garchomp', 'Annihilape'],
    moves: ['Tailwind', 'Moonblast', 'Encore', 'Protect', 'Charm', 'Sunny Day', 'Fake Tears', 'Taunt', 'Dragon Claw', 'Rock Slide', 'Earthquake', 'Stomping Tantrum', 'Poison Jab', 'Rock Tomb', 'Swords Dance', 'Rage Fist', 'Close Combat', 'Drain Punch', 'Bulk Up', 'Ice Punch', 'Phantom Force'],
  },
  {
    id: 'ph-2736801428-t2-4', kind: 'phrase', text: 'Annihilape Rage Fist Whimsicott 33',
    slots: [{kind: 'actor', value: 'Annihilape'}, {kind: 'move', value: 'Rage Fist'}, {kind: 'target', value: 'Whimsicott'}, {kind: 'number', value: '33'}],
    species: ['Whimsicott', 'Garchomp', 'Annihilape'],
    moves: ['Tailwind', 'Moonblast', 'Encore', 'Protect', 'Charm', 'Sunny Day', 'Fake Tears', 'Taunt', 'Dragon Claw', 'Rock Slide', 'Earthquake', 'Stomping Tantrum', 'Poison Jab', 'Rock Tomb', 'Swords Dance', 'Rage Fist', 'Close Combat', 'Drain Punch', 'Bulk Up', 'Ice Punch', 'Phantom Force'],
  },
  {
    id: 'ph-2736801428-t2-5', kind: 'phrase', text: 'Annihilape 46',
    slots: [{kind: 'actor', value: 'Annihilape'}, {kind: 'number', value: '46'}],
    species: ['Whimsicott', 'Garchomp', 'Annihilape'],
    moves: ['Tailwind', 'Moonblast', 'Encore', 'Protect', 'Charm', 'Sunny Day', 'Fake Tears', 'Taunt', 'Dragon Claw', 'Rock Slide', 'Earthquake', 'Stomping Tantrum', 'Poison Jab', 'Rock Tomb', 'Swords Dance', 'Rage Fist', 'Close Combat', 'Drain Punch', 'Bulk Up', 'Ice Punch', 'Phantom Force'],
  },
  {
    id: 'ph-2736802725-t2-1', kind: 'phrase', text: 'Golisopod Sucker Punch Regidrago 58',
    slots: [{kind: 'actor', value: 'Golisopod'}, {kind: 'move', value: 'Sucker Punch'}, {kind: 'target', value: 'Regidrago'}, {kind: 'number', value: '58'}],
    species: ['Raichu', 'Regidrago', 'Golisopod', 'Basculegion'],
    moves: ['Zap Cannon', 'Focus Blast', 'Protect', 'Fake Out', 'Encore', 'Volt Switch', 'Grass Knot', 'Electroweb', 'Leech Life', 'Iron Head', 'Sucker Punch', 'Swords Dance', 'Drill Run', 'Liquidation', 'First Impression'],
  },
  {
    id: 'ph-2736802725-t2-2', kind: 'phrase', text: 'Regidrago Dragon Energy Golisopod 83',
    slots: [{kind: 'actor', value: 'Regidrago'}, {kind: 'move', value: 'Dragon Energy'}, {kind: 'target', value: 'Golisopod'}, {kind: 'number', value: '83'}],
    species: ['Raichu', 'Regidrago', 'Golisopod', 'Basculegion'],
    moves: ['Zap Cannon', 'Focus Blast', 'Protect', 'Fake Out', 'Encore', 'Volt Switch', 'Grass Knot', 'Electroweb', 'Leech Life', 'Iron Head', 'Sucker Punch', 'Swords Dance', 'Drill Run', 'Liquidation', 'First Impression'],
  },
  {
    id: 'ph-2736802725-t2-3', kind: 'phrase', text: 'Raichu Focus Blast their Regidrago',
    slots: [{kind: 'actor', value: 'Raichu'}, {kind: 'move', value: 'Focus Blast'}, {kind: 'target', value: 'Regidrago', their: true}],
    species: ['Raichu', 'Regidrago', 'Golisopod', 'Basculegion'],
    moves: ['Zap Cannon', 'Focus Blast', 'Protect', 'Fake Out', 'Encore', 'Volt Switch', 'Grass Knot', 'Electroweb', 'Leech Life', 'Iron Head', 'Sucker Punch', 'Swords Dance', 'Drill Run', 'Liquidation', 'First Impression'],
  },
  {
    id: 'ph-2736802725-t2-4', kind: 'phrase', text: 'their Regidrago down',
    slots: [{kind: 'actor', value: 'Regidrago', their: true}, {kind: 'word', value: 'down'}],
    species: ['Raichu', 'Regidrago', 'Golisopod', 'Basculegion'],
    moves: ['Zap Cannon', 'Focus Blast', 'Protect', 'Fake Out', 'Encore', 'Volt Switch', 'Grass Knot', 'Electroweb', 'Leech Life', 'Iron Head', 'Sucker Punch', 'Swords Dance', 'Drill Run', 'Liquidation', 'First Impression'],
  },
  {
    id: 'ph-2736802725-t2-5', kind: 'phrase', text: 'their Basculegion in for Regidrago',
    slots: [{kind: 'actor', value: 'Basculegion', their: true}, {kind: 'word', value: 'in for'}, {kind: 'target', value: 'Regidrago'}],
    species: ['Raichu', 'Regidrago', 'Golisopod', 'Basculegion'],
    moves: ['Zap Cannon', 'Focus Blast', 'Protect', 'Fake Out', 'Encore', 'Volt Switch', 'Grass Knot', 'Electroweb', 'Leech Life', 'Iron Head', 'Sucker Punch', 'Swords Dance', 'Drill Run', 'Liquidation', 'First Impression'],
  },
  {
    id: 'ph-2736802994-t2-1', kind: 'phrase', text: 'Gengar Protect',
    slots: [{kind: 'actor', value: 'Gengar'}, {kind: 'move', value: 'Protect'}],
    species: ['Gengar', 'Rillaboom', 'Pelipper', 'Farigiraf'],
    moves: ['Shadow Ball', 'Protect', 'Sludge Bomb', 'Perish Song', 'Disable', 'Substitute', 'Icy Wind', 'Focus Blast', 'Fake Out', 'Grassy Glide', 'Wood Hammer', 'U-turn', 'High Horsepower', 'Superpower', 'Knock Off', 'Hurricane', 'Weather Ball', 'Wide Guard', 'Tailwind', 'Helping Hand', 'Muddy Water', 'Ice Beam', 'Trick Room', 'Psychic', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison'],
  },
  {
    id: 'ph-2736802994-t2-2', kind: 'phrase', text: 'Rillaboom Protect',
    slots: [{kind: 'actor', value: 'Rillaboom'}, {kind: 'move', value: 'Protect'}],
    species: ['Gengar', 'Rillaboom', 'Pelipper', 'Farigiraf'],
    moves: ['Shadow Ball', 'Protect', 'Sludge Bomb', 'Perish Song', 'Disable', 'Substitute', 'Icy Wind', 'Focus Blast', 'Fake Out', 'Grassy Glide', 'Wood Hammer', 'U-turn', 'High Horsepower', 'Superpower', 'Knock Off', 'Hurricane', 'Weather Ball', 'Wide Guard', 'Tailwind', 'Helping Hand', 'Muddy Water', 'Ice Beam', 'Trick Room', 'Psychic', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison'],
  },
  {
    id: 'ph-2736802994-t2-3', kind: 'phrase', text: 'Pelipper Hurricane Rillaboom blocked',
    slots: [{kind: 'actor', value: 'Pelipper'}, {kind: 'move', value: 'Hurricane'}, {kind: 'target', value: 'Rillaboom'}, {kind: 'result', value: 'blocked'}],
    species: ['Gengar', 'Rillaboom', 'Pelipper', 'Farigiraf'],
    moves: ['Shadow Ball', 'Protect', 'Sludge Bomb', 'Perish Song', 'Disable', 'Substitute', 'Icy Wind', 'Focus Blast', 'Fake Out', 'Grassy Glide', 'Wood Hammer', 'U-turn', 'High Horsepower', 'Superpower', 'Knock Off', 'Hurricane', 'Weather Ball', 'Wide Guard', 'Tailwind', 'Helping Hand', 'Muddy Water', 'Ice Beam', 'Trick Room', 'Psychic', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison'],
  },
  {
    id: 'ph-2736802994-t2-4', kind: 'phrase', text: 'Farigiraf Psychic Gengar blocked',
    slots: [{kind: 'actor', value: 'Farigiraf'}, {kind: 'move', value: 'Psychic'}, {kind: 'target', value: 'Gengar'}, {kind: 'result', value: 'blocked'}],
    species: ['Gengar', 'Rillaboom', 'Pelipper', 'Farigiraf'],
    moves: ['Shadow Ball', 'Protect', 'Sludge Bomb', 'Perish Song', 'Disable', 'Substitute', 'Icy Wind', 'Focus Blast', 'Fake Out', 'Grassy Glide', 'Wood Hammer', 'U-turn', 'High Horsepower', 'Superpower', 'Knock Off', 'Hurricane', 'Weather Ball', 'Wide Guard', 'Tailwind', 'Helping Hand', 'Muddy Water', 'Ice Beam', 'Trick Room', 'Psychic', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison'],
  },
  {
    id: 'ph-2736802994-t2-5', kind: 'phrase', text: 'Gengar 58',
    slots: [{kind: 'actor', value: 'Gengar'}, {kind: 'number', value: '58'}],
    species: ['Gengar', 'Rillaboom', 'Pelipper', 'Farigiraf'],
    moves: ['Shadow Ball', 'Protect', 'Sludge Bomb', 'Perish Song', 'Disable', 'Substitute', 'Icy Wind', 'Focus Blast', 'Fake Out', 'Grassy Glide', 'Wood Hammer', 'U-turn', 'High Horsepower', 'Superpower', 'Knock Off', 'Hurricane', 'Weather Ball', 'Wide Guard', 'Tailwind', 'Helping Hand', 'Muddy Water', 'Ice Beam', 'Trick Room', 'Psychic', 'Thunderbolt', 'Hyper Voice', 'Expanding Force', 'Imprison'],
  },
  {
    id: 'ph-2736803956-t2-1', kind: 'phrase', text: 'Basculegion Aqua Jet Charizard 73',
    slots: [{kind: 'actor', value: 'Basculegion'}, {kind: 'move', value: 'Aqua Jet'}, {kind: 'target', value: 'Charizard'}, {kind: 'number', value: '73'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
  {
    id: 'ph-2736803956-t2-2', kind: 'phrase', text: 'Venusaur Leaf Storm Basculegion',
    slots: [{kind: 'actor', value: 'Venusaur'}, {kind: 'move', value: 'Leaf Storm'}, {kind: 'target', value: 'Basculegion'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
  {
    id: 'ph-2736803956-t2-3', kind: 'phrase', text: 'Basculegion down',
    slots: [{kind: 'actor', value: 'Basculegion'}, {kind: 'word', value: 'down'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
  {
    id: 'ph-2736803956-t2-4', kind: 'phrase', text: 'Charizard Weather Ball Conkeldurr',
    slots: [{kind: 'actor', value: 'Charizard'}, {kind: 'move', value: 'Weather Ball'}, {kind: 'target', value: 'Conkeldurr'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
  {
    id: 'ph-2736803956-t2-5', kind: 'phrase', text: 'Conkeldurr down',
    slots: [{kind: 'actor', value: 'Conkeldurr'}, {kind: 'word', value: 'down'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
  {
    id: 'ph-2736803956-t2-6', kind: 'phrase', text: 'Metagross in for Basculegion',
    slots: [{kind: 'actor', value: 'Metagross'}, {kind: 'word', value: 'in for'}, {kind: 'target', value: 'Basculegion'}],
    species: ['Basculegion', 'Conkeldurr', 'Charizard', 'Venusaur', 'Metagross', 'Indeedee'],
    moves: ['Last Respects', 'Aqua Jet', 'Wave Crash', 'Protect', 'Flip Turn', 'Liquidation', 'Soak', 'Psychic Fangs', 'Drain Punch', 'Mach Punch', 'Wide Guard', 'Ice Punch', 'Rock Slide', 'Close Combat', 'Knock Off', 'Heat Wave', 'Weather Ball', 'Solar Beam', 'Ancient Power', 'Hurricane', 'Air Slash', 'Scorching Sands', 'Sludge Bomb', 'Sleep Powder', 'Leaf Storm', 'Earth Power', 'Energy Ball', 'Giga Drain'],
  },
]
