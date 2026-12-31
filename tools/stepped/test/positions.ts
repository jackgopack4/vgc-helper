// Every decision state of the replay fixtures, folded as `evaluateSide` folds them, without the advice.
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {initBattle, observe, type BattleEvent, type BattleState, type PreviewInput, type TurnOptions} from '../../../packages/vgc-core/src';
import {OPTS, revealedBring} from '../../cli/eval-replays';
import {parseReplay, type Player} from '../../replay/parse';

export const DEVICE: TurnOptions = {...OPTS, profile: 'device'};
export const CLI: TurnOptions = {...OPTS, profile: 'cli'};

export interface Position {
  /** `<replay> <side> t<turn>`. */
  name: string;
  state: BattleState;
}

const DIR = join(__dirname, '../../../fixtures/replays');
export const replayFiles = (): string[] => readdirSync(DIR).filter(f => f.endsWith('.log')).sort();

/** The team preview of each side of the replays with open sheets, built as `previewRecord` in the eval builds it. */
export function previewInputs(): {name: string; input: PreviewInput}[] {
  const out: {name: string; input: PreviewInput}[] = [];
  for (const file of replayFiles()) {
    const id = file.replace(/\.log$/, '');
    const r = parseReplay(readFileSync(join(DIR, file), 'utf8'), {id});
    if (!r.sheets) continue;
    for (const side of ['p1', 'p2'] as const satisfies readonly Player[]) {
      const foe = r.sheets[side === 'p1' ? 'p2' : 'p1'];
      out.push({name: `${id.split('-').pop()} ${side}`, input: {me: r.sheets[side].sets, opp: foe.sets.map(s => s.species), oppSheets: foe.opp}});
    }
  }
  return out;
}

/** The decision states of the replays whose index (in file name order) passes `pick`. */
export function positions(pick: (replayIndex: number) => boolean = () => true): Position[] {
  const out: Position[] = [];
  replayFiles().forEach((file, index) => {
    if (!pick(index)) return;
    const id = file.replace(/\.log$/, '');
    const r = parseReplay(readFileSync(join(DIR, file), 'utf8'), {id});
    if (!r.sheets) return;
    for (const side of ['p1', 'p2'] as const satisfies readonly Player[]) {
      const sets = r.sheets[side].sets;
      let state = initBattle({me: sets});
      const view = side === 'p1' ? 'p1View' : 'p2View';
      const fold = (ev: BattleEvent): boolean => {
        const x = observe(state, ev, OPTS);
        if (x.ok) state = x.state;
        return x.ok;
      };
      const brought: BattleEvent = {type: 'BroughtRevealed', side: 'me', species: revealedBring(r, side).bring.map(i => sets[i].species), source: 'replay', confidence: 1};
      turns: for (const t of r.turns) {
        if (t.n !== 0 && !t.unreliable) out.push({name: `${id.split('-').pop()} ${side} t${t.n}`, state});
        for (const ev of t.n === 0 ? [...t.events[view], brought] : t.events[view]) if (!fold(ev)) break turns;
      }
    }
  });
  return out;
}
