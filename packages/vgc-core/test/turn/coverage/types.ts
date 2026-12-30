/** Coverage registry types (M7b D1). Test-only; nothing here ships in the bundle. */
export type Cover =
  | 'calc' //     damage-only, and @smogon/calc applies it (a probe test proves it for weight > 0)
  | 'handled' //  the turn engine models it; `where` names the table or function, `test` a `cov:` tag
  | 'partial' //  modelled with a stated limit
  | 'gap' //      has a turn effect, not modelled
  | 'inert' //    no effect in a depth-1 doubles turn
  | 'deferred'; // a gap the user agreed to leave; needs `milestone`, `reason` and `agreed`

export interface Entry {
  cover: Cover;
  note: string;
  /** `<module under src/>#<export>`, e.g. `turn/movedata#SPEED_CONTROL`. */
  where?: string;
  /** A `cov:<id>` tag that appears in the title of a test. */
  test?: string;
  /** A `lim:<id>` tag (M7c C12a): the title of a test that asserts the limit stated in `note` still holds. A gated `partial` needs one. */
  limit?: string;
  milestone?: string;
  /** Date and source of the user decision that leaves a `deferred` entry open, e.g. `2026-12-30 user: hazards later`. Without it a `deferred` entry counts as a `gap` in the gate. */
  agreed?: string;
  reason?: string;
  /** True when no one has read the Showdown code for this entry: the classifier's suggestion stands. */
  auto?: boolean;
}

export type Kind = 'ability' | 'item' | 'move';

/** An entity with at least this share of all Pokémon may not be a `gap`, a `deferred` without `agreed`, or a `partial` that values nothing (M7b D1, M7c C2). */
export const GAP_GATE = 0.005;

export const toId = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
