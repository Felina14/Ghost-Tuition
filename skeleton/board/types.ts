// Counter board types (tasks.md task 15, addition S1). A board has columns, each with one upper counter and up to four lower counters.
// Nothing here knows what a counter is worth or what the board is for: an App's Interpreter commits the JSON and the Skeleton draws it.

/** The counters of one column that the layout needs: whether the upper counter is at the beam, and how many lower counters are. */
export interface CounterColumn {
  readonly upper: 0 | 1;
  readonly lower: 0 | 1 | 2 | 3 | 4;
}

/** One column as an App commits it. `value` is the number the column stands for and `label` its text name. */
export interface BoardColumn extends CounterColumn {
  readonly value: number;
  readonly label: string;
  /**
   * Optional. A short name shown under the column on the Look bar board (at most `BOARD_SHORT_MAX_CHARS`, for example a place value). `label` stays the
   * column's full name: it is what assistive technology hears and what a mistake's `bodyPart` names.
   */
  readonly short?: string;
}

/** The board an App commits (`committed(state).board`). Column 0 is drawn rightmost. */
export interface BoardState {
  readonly columns: readonly BoardColumn[];
  /** How many columns (from column 0) are in use. The others are drawn dimmed and labelled "off". */
  readonly inUse: number;
  /** The column the keyboard is on, or null. */
  readonly selected: number | null;
  /** The column of the latest move, or null. */
  readonly highlight: number | null;
  /**
   * Optional. The number the whole board shows, for the value above the Look bar board, when it is not simply the sum of the column values (for example a
   * place-value board, whose columns give digits). Absent: the sum of every column's `value`.
   */
  readonly total?: number;
}

/** How much of the board is drawn. Taken from the lesson's support level name. */
export type BoardMode = 'visible' | 'faded' | 'outline' | 'invisible';

export type CounterKind = 'upper' | 'lower';

/** One counter on the board: its column, its kind, and its place counted from the beam (the upper counter is 1, lower counters are 1 to 4). */
export interface CounterRef {
  readonly column: number;
  readonly counter: CounterKind;
  readonly index: number;
}

/** A counter and where it is drawn, in board width units (the board is square). */
export interface CounterPos extends CounterRef {
  readonly x: number;
  readonly y: number;
}
