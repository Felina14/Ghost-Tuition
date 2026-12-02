// Type-level checks of the free-input registration (task 7.2). Generic: no App is named.
import { describe, expectTypeOf, it } from 'vitest';
import type { AppRegistration } from '../shell/appRegistry';
import type * as Api from '../index';
import type { FreeInput, FreeInputRequest, FreeInputResult, FreePracticeView } from './freeInput';
import type { InterpreterInput, JsonObject } from './judging';
import type { Item } from './lesson';

describe('free input types', () => {
  it('has the optional freeInput field on the registration', () => {
    expectTypeOf<AppRegistration['freeInput']>().toEqualTypeOf<FreeInput | undefined>();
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

  it('exports the types from the public API', () => {
    expectTypeOf<Api.FreeInputResult>().toEqualTypeOf<FreeInputResult>();
    expectTypeOf<Api.FreeInputRequest>().toEqualTypeOf<FreeInputRequest>();
    expectTypeOf<Api.FreeInput>().toEqualTypeOf<FreeInput>();
    expectTypeOf<Api.FreePracticeView>().toEqualTypeOf<FreePracticeView>();
  });
});
