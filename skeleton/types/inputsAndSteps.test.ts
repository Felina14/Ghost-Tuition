import { describe, expectTypeOf, it } from 'vitest';
import type { AppRegistration } from '../shell/appRegistry';
import type { AppEvent, CheckResult, InterpreterInput } from './judging';
import type { IllustrationShape, Item, LessonManifest, StepContext, StepSlot } from './lesson';

// Type-level checks of the generic additions (keys, illustration, the hook context, prompt and notice hooks).
describe('generic input, step and hook types', () => {
  it('has key-up and the repeat flag on key inputs', () => {
    type Key = Extract<InterpreterInput, { kind: 'key' }>;
    type KeyUp = Extract<InterpreterInput, { kind: 'key-up' }>;
    expectTypeOf<KeyUp['key']>().toEqualTypeOf<string>();
    expectTypeOf<Key['repeat']>().toEqualTypeOf<true | undefined>();
  });
  it('has the event slot and support on the hook context', () => {
    expectTypeOf<'event'>().toMatchTypeOf<StepSlot>();
    expectTypeOf<StepContext['support']>().toEqualTypeOf<string | undefined>();
  });
  it('has keys and illustration on the manifest, both optional', () => {
    expectTypeOf<LessonManifest['keys']>().toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf<Item['illustration']>().not.toBeAny();
    expectTypeOf<IllustrationShape['on']>().toEqualTypeOf<boolean>();
  });
  it('lets an App register onAppEvent with a context, promptFor and noticeFor', () => {
    expectTypeOf<AppRegistration['onAppEvent']>().toEqualTypeOf<((event: AppEvent, item: Item | null, ctx?: StepContext) => CheckResult | null) | undefined>();
    expectTypeOf<AppRegistration['promptFor']>().toEqualTypeOf<((item: Item, ctx: StepContext) => string | null) | undefined>();
    expectTypeOf<AppRegistration['noticeFor']>().toEqualTypeOf<((event: AppEvent, item: Item | null, ctx?: StepContext) => string | null) | undefined>();
  });
});
