/** Every log here is a synthetic, hand-written line sequence, not a real replay. */
import {expect, it} from 'vitest';
import {parseReplay} from '../parse';

const team = 'Incineroar||SitrusBerry|Intimidate|FakeOut,Protect|Adamant|||||50|]Torkoal||Charcoal|Drought|Protect,Eruption|Quiet|||||50|';

it('marks the damage that follows -crit, and only that damage', () => {
  const log = [
    '|player|p1|a|1|1500', '|player|p2|b|2|1480', `|showteam|p1|${team}`, `|showteam|p2|${team}`, '|start',
    '|switch|p1a: Incineroar|Incineroar, L50, M|100/100', '|switch|p1b: Torkoal|Torkoal, L50, M|100/100',
    '|switch|p2a: Incineroar|Incineroar, L50, M|100/100', '|switch|p2b: Torkoal|Torkoal, L50, M|100/100',
    '|turn|1', '|move|p1a: Incineroar|Fake Out|p2a: Incineroar', '|-crit|p2a: Incineroar', '|-damage|p2a: Incineroar|80/100',
    '|move|p1b: Torkoal|Eruption|p2a: Incineroar', '|-damage|p2a: Incineroar|50/100', '|win|a',
  ].join('\n');
  const hits = parseReplay(log).turns.flatMap(t => t.events.p1View).filter(e => e.type === 'HpChanged');
  expect(hits.map(e => e.type === 'HpChanged' && e.crit)).toEqual([true, undefined]);
});
