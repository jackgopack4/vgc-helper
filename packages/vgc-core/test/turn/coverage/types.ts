/** Coverage registry types (M7b D1). Test-only; nothing here ships in the bundle. */
export type Cover =
  | 'calc' //     damage-only, and @smogon/calc applies it (a probe test proves it for weight > 0)
  | 'handled' //  the turn engine models it; `where` names the table or function, `test` a `cov:` tag
  | 'partial' //  modelled with a stated limit
  | 'gap' //      has a turn effect, not modelled
  | 'inert' //    no effect in a depth-1 doubles turn
  | 'deferred'; // a gap the user agreed to leave; needs `milestone` and `reason`

export interface Entry {
  cover: Cover;
  note: string;
  /** `<module under src/>#<export>`, e.g. `turn/movedata#SPEED_CONTROL`. */
  where?: string;
  /** A `cov:<id>` tag that appears in the title of a test. */
  test?: string;
  milestone?: string;
  reason?: string;
  /** True when no one has read the Showdown code for this entry: the classifier's suggestion stands. */
  auto?: boolean;
}

export type Kind = 'ability' | 'item' | 'move';

/** An entity with at least this share of all Pokémon may not be a `gap` (M7b D1). */
export const GAP_GATE = 0.005;

export const toId = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
