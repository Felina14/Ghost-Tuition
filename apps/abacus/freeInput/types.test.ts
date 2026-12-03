// Type-level checks of the free-input types. The Skeleton knows none of them: its `extras` hook is generic.
import { describe, expectTypeOf, it } from 'vitest';
import type { AppRegistration, InterpreterInput, Item, JsonObject, LessonExtras } from '../../../skeleton/index';
import type { FreeInput, FreeInputRequest, FreeInputResult, FreePracticeView } from './types';

describe('free input types', () => {
  it('has the resolve function, a label and a hint', () => {
    expectTypeOf<FreeInput['resolve']>().toEqualTypeOf<(req: FreeInputRequest) => FreeInputResult>();
    expectTypeOf<FreeInput['label']>().toEqualTypeOf<string>();
    expectTypeOf<FreeInput['hint']>().toEqualTypeOf<string>();
  });

  it('has exactly three result kinds, with no `any`', () => {
    expectTypeOf<FreeInputResult['kind']>().toEqualTypeOf<'item' | 'message' | 'ignore'>();
    expectTypeOf<Extract<FreeInputResult, { kind: 'item' }>['item']>().toEqualTypeOf<Item>();
    expectTypeOf<Extract<FreeInputResult, { kind: 'message' }>['message']>().toEqualTypeOf<string>();
    expectTypeOf<FreeInputRequest['source']>().toEqualTypeOf<'typed' | 'speech'>();
    expectTypeOf<FreeInputRequest['explicit']>().toEqualTypeOf<boolean>();
    expectTypeOf<FreePracticeView['item']>().not.toBeAny();
  });

  it('has the context input with the item target unchanged', () => {
    type Context = Extract<InterpreterInput, { kind: 'context' }>;
    expectTypeOf<Context['target']>().toEqualTypeOf<JsonObject>();
    expectTypeOf<Context['reason']>().toEqualTypeOf<'start' | 'retry' | 'support'>();
    expectTypeOf<Context['supportLevel']>().toEqualTypeOf<string>();
  });

  it('is added to a lesson through the generic `extras` field of the registration', () => {
    expectTypeOf<AppRegistration['extras']>().toEqualTypeOf<LessonExtras | undefined>();
  });
});
