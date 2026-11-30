// The deterministic sentence that tells the learner what to do for the current item or step (first-run-fixes 2.14). It comes from lesson data only, never from a
// language model, and it never decides a result. Pure. Generic: it names no App.
import { promptText } from '../session/appText';
import type { Item, StepContext } from '../types/lesson';

export interface InstructionInput {
  readonly item: Item;
  readonly ctx: StepContext;
  readonly coachName: string;
  /** The App's optional `promptFor` hook. A throw or an unusable line falls back, with a diagnostic (the existing rule for the coach's own lines). */
  readonly promptFor?: (item: Item, ctx: StepContext) => string | null;
  /** Index of the current `demo` step, when the item has one. Default 0. */
  readonly demoStep?: number;
  /** Names the App in a diagnostic. */
  readonly appId?: string;
}

const clean = (s: string | undefined): string | undefined => (s !== undefined && s.trim().length > 0 ? s.trim() : undefined);

/**
 * The first usable of: the App's `promptFor` line for the step, the manifest text of the current step, the item's `prompt`, the current `demo` step, and then the
 * generic line "<Coach>: copy me, <label>". Never empty.
 */
export function instructionText(input: InstructionInput): string {
  const { item } = input;
  const stepPrompt = clean(item.steps?.[input.ctx.step]?.prompt);
  const demo = item.demo;
  const demoLine = demo && demo.length > 0 ? clean(demo[Math.max(0, Math.min(input.demoStep ?? 0, demo.length - 1))]) : undefined;
  const fallback = stepPrompt ?? clean(item.prompt) ?? demoLine;
  const line = promptText(input.promptFor, input.appId ?? '', item, input.ctx, fallback);
  return clean(line) ?? `${input.coachName}: copy me, ${clean(item.label) ?? item.id}`;
}
