/** A lane as the player sees it: -1 left, 0 centre, 1 right. */
export type Lane = -1 | 0 | 1;

/** What a lane holds in one row. */
export type Cell = 'empty' | 'monster' | 'treasure';

/** The four support levels of Photo Run. */
export type RunLevel = 'L1' | 'L2' | 'L3' | 'L4';

/** One spawn. `cells[0]` is lane -1, `cells[1]` lane 0, `cells[2]` lane 1. `z` is the distance to the player. */
export interface Row {
  readonly id: number;
  readonly z: number;
  readonly cells: readonly [Cell, Cell, Cell];
}

export type RunStatus = 'running' | 'ended';

export interface RunState {
  readonly seed: number;
  /** State of the seeded generator. Part of the state so that `step` is pure and a run can be replayed. */
  readonly rngState: number;
  readonly lane: Lane;
  readonly lives: number;
  /** Seconds left in which a monster costs no life (set after a hit). Part of the state so `step` stays pure and the painter can show it. */
  readonly invulnerableFor: number;
  readonly score: number;
  readonly speed: number;
  /** Seconds the run has been going (the clamped time of every step). No row spawns before READY_S. */
  readonly elapsed: number;
  readonly distance: number;
  /** Distance at which the next row spawns. */
  readonly nextRowAt: number;
  readonly rows: readonly Row[];
  readonly rowsSpawned: number;
  readonly level: RunLevel;
  readonly status: RunStatus;
}

/** A requested lane move for one step: -1 left, 1 right, 0 none. */
export interface RunInput {
  readonly lane: number;
}

export type RunEvent =
  | { readonly kind: 'lane'; readonly lane: Lane }
  | { readonly kind: 'grab'; readonly rowId: number }
  | { readonly kind: 'hit'; readonly rowId: number }
  | { readonly kind: 'ended' };

export interface StepResult {
  readonly state: RunState;
  readonly events: readonly RunEvent[];
}
