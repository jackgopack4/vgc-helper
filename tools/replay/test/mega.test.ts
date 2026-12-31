import {describe, expect, it} from 'vitest';
import {parseReplay} from '../parse';

// Synthetic sequence (hand-written, not a real battle): a Mega Evolution whose user cannot move.
const HEAD = [
  '|poke|p1|Charizard, L50, M|', '|poke|p2|Incineroar, L50, M|',
  '|switch|p1a: Zard|Charizard, L50, M|100/100', '|switch|p2a: Incin|Incineroar, L50, M|100/100',
  '|turn|1', '|-mega|p1a: Zard|Charizard|Charizardite Y', '|detailschange|p1a: Zard|Charizard-Mega-Y, L50, M', '|cant|p1a: Zard|flinch', '|upkeep',
  '|turn|2', '|move|p1a: Zard|Heat Wave|p2a: Incin', '|upkeep',
];

describe('the Mega flag belongs to the turn of the Mega Evolution', () => {
  it('a move on a later turn is not marked as a Mega choice', () => {
    const r = parseReplay(HEAD.join('\n'));
    expect(r.turns[2].observed.p1.slots[0]).toMatchObject({kind: 'move', move: 'Heat Wave', mega: false});
  });

  it('a replacement in the same slot does not inherit it', () => {
    const r = parseReplay([
      ...HEAD.slice(0, 7), '|faint|p1a: Zard', '|upkeep', '|switch|p1a: King|Kingambit, L50, M|100/100',
      '|turn|2', '|move|p1a: King|Protect|p1a: King', '|upkeep',
    ].join('\n'));
    expect(r.turns[2].observed.p1.slots[0]).toMatchObject({mega: false});
  });
});
