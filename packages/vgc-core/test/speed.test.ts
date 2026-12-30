import {describe, it, expect} from 'vitest';
import {effectiveSpeed, movePriority, compareOrder, possibleOrders, type CalcMon} from '../src';

const garchomp: CalcMon = {species: 'Garchomp', nature: 'Jolly', ability: 'Rough Skin', statPoints: {spe: 32}};
const base = effectiveSpeed(garchomp, undefined, 'me');

describe('effectiveSpeed', () => {
  it('cov:speed-items Choice Scarf x1.5', () => {
    expect(effectiveSpeed({...garchomp, item: 'Choice Scarf'}, undefined, 'me')).toBe(Math.floor(base * 1.5));
  });
  it('cov:tailwind-speed Tailwind x2 only for its own side', () => {
    const f = {sides: {me: {tailwind: true}}};
    expect(effectiveSpeed(garchomp, f, 'me')).toBe(base * 2);
    expect(effectiveSpeed(garchomp, f, 'opp')).toBe(base);
  });
  it('paralysis halves, stages scale', () => {
    expect(effectiveSpeed({...garchomp, status: 'par'}, undefined, 'me')).toBe(Math.floor(base / 2));
    expect(effectiveSpeed({...garchomp, boosts: {spe: 1}}, undefined, 'me')).toBe(Math.floor(base * 1.5));
    expect(effectiveSpeed({...garchomp, boosts: {spe: -1}}, undefined, 'me')).toBe(Math.floor((base * 2) / 3));
  });
  it('cov:speed-abilities weather abilities double in their weather only', () => {
    const swimmer = {...garchomp, ability: 'Swift Swim'};
    expect(effectiveSpeed(swimmer, {weather: 'rain'}, 'me')).toBe(base * 2);
    expect(effectiveSpeed(swimmer, {weather: 'sun'}, 'me')).toBe(base);
  });
  it('cov:speed-abilities Swift Swim doubles Speed in rain', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Swift Swim'}, {weather: 'rain'}, 'me')).toBe(base * 2);
  });
  it('cov:speed-abilities Chlorophyll doubles Speed in sun', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Chlorophyll'}, {weather: 'sun'}, 'me')).toBe(base * 2);
    expect(effectiveSpeed({...garchomp, ability: 'Chlorophyll'}, {weather: 'rain'}, 'me')).toBe(base);
  });
  it('cov:speed-abilities Sand Rush doubles Speed in sand', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Sand Rush'}, {weather: 'sand'}, 'me')).toBe(base * 2);
    expect(effectiveSpeed({...garchomp, ability: 'Sand Rush'}, {weather: 'snow'}, 'me')).toBe(base);
  });
  it('cov:speed-abilities Slush Rush doubles Speed in snow', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Slush Rush'}, {weather: 'snow'}, 'me')).toBe(base * 2);
    expect(effectiveSpeed({...garchomp, ability: 'Slush Rush'}, {weather: 'sand'}, 'me')).toBe(base);
  });
  it('cov:speed-abilities Surge Surfer doubles Speed on Electric Terrain', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Surge Surfer'}, {terrain: 'electric'}, 'me')).toBe(base * 2);
    expect(effectiveSpeed({...garchomp, ability: 'Surge Surfer'}, undefined, 'me')).toBe(base);
  });
  it('cov:speed-abilities Quick Feet ignores the paralysis drop and boosts instead', () => {
    expect(effectiveSpeed({...garchomp, ability: 'Quick Feet', status: 'par'}, undefined, 'me')).toBe(Math.floor(base * 1.5));
  });
});

describe('movePriority', () => {
  it('reads known priorities and falls back to the table', () => {
    expect(movePriority(garchomp, 'Fake Out', undefined)).toBe(3);
    expect(movePriority(garchomp, 'Protect', undefined)).toBe(4);
    expect(movePriority(garchomp, 'Trick Room', undefined)).toBe(-7);
    expect(movePriority(garchomp, 'Earthquake', undefined)).toBe(0);
  });
  it('Prankster adds +1 to status moves only', () => {
    const p = {...garchomp, ability: 'Prankster'};
    expect(movePriority(p, 'Tailwind', undefined)).toBe(1);
    expect(movePriority(p, 'Earthquake', undefined)).toBe(0);
  });
  it('cov:grassy-glide Grassy Glide gains priority in Grassy Terrain', () => {
    expect(movePriority(garchomp, 'Grassy Glide', undefined)).toBe(0);
    expect(movePriority(garchomp, 'Grassy Glide', {terrain: 'grassy'})).toBe(1);
  });
});

describe('turn order', () => {
  it('faster moves first, Trick Room reverses, priority beats speed', () => {
    expect(compareOrder({priority: 0, speed: 150}, {priority: 0, speed: 100}, false)).toBe('a');
    expect(compareOrder({priority: 0, speed: 150}, {priority: 0, speed: 100}, true)).toBe('b');
    expect(compareOrder({priority: 1, speed: 50}, {priority: 0, speed: 200}, false)).toBe('a');
    expect(compareOrder({priority: 1, speed: 50}, {priority: 0, speed: 200}, true)).toBe('a');
  });
  it('exact speed ties return tie', () => {
    expect(compareOrder({priority: 0, speed: 120}, {priority: 0, speed: 120}, false)).toBe('tie');
  });
  it('possibleOrders returns every order inside tie groups', () => {
    const acts = [
      {id: 'a', priority: 0, speed: 100},
      {id: 'b', priority: 0, speed: 100},
      {id: 'c', priority: 0, speed: 150},
      {id: 'd', priority: 0, speed: 50},
    ];
    expect(possibleOrders(acts, false).map(o => o.join(''))).toEqual(['cabd', 'cbad']);
    expect(possibleOrders(acts, true).map(o => o.join(''))).toEqual(['dabc', 'dbac']);
    expect(possibleOrders([{id: 'x', priority: 0, speed: 1}], false)).toEqual([['x']]);
  });
});
