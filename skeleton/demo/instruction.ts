// STUB created by first-run-fixes task 1.5; task 5.5 replaces it. Pure and deterministic when real.
import type { Item, StepContext } from '../types/lesson';

export interface InstructionInput {
  readonly item: Item;
  readonly ctx: StepContext;
  readonly coachName: string;
  readonly promptFor?: (item: Item, ctx: StepContext) => string | null;
  /** Index of the current `demo` step, when the item has one. */
  readonly demoStep?: number;
}

export function instructionText(_input: InstructionInput): string {
  throw new Error('not implemented: instructionText (first-run-fixes task 5.5)');
}
