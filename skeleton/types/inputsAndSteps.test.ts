import { describe, expectTypeOf, it } from 'vitest';
import type { AppRegistration } from '../shell/appRegistry';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from './judging';
import type { IllustrationShape, Item, ItemStep, LessonManifest, PadSpec, ReadoutSpec, StepContext, StepSlot } from './lesson';

// Type-level checks of the generic additions (keys, pad, readout, illustration, event and commit steps, prompt and notice hooks).
describe('generic input, step and hook types', () => {
  it('has key-up and the repeat flag on key inputs', () => {
    type Key = Extract<InterpreterInput, { kind: 'key' }>;
    type KeyUp = Extract<InterpreterInput, { kind: 'key-up' }>;
    expectTypeOf<KeyUp['key']>().toEqualTypeOf<string>();
    expectTypeOf<Key['repeat']>().toEqualTypeOf<true | undefined>();
  });
  it('lets an Interpreter give indicators', () => {
    expectTypeOf<Interpreter<number>['indicators']>().toEqualTypeOf<((state: number) => Readonly<Record<string, boolean>>) | undefined>();
  });
  it('has the event slot, accepts and commit on steps, and support on the context', () => {
    expectTypeOf<'event'>().toMatchTypeOf<StepSlot>();
    expectTypeOf<ItemStep['accepts']>().toEqualTypeOf<readonly StepSlot[] | undefined>();
    expectTypeOf<ItemStep['commit']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<StepContext['support']>().toEqualTypeOf<string | undefined>();
  });
  it('has keys, pad, readout and illustration on the manifest, all optional', () => {
    expectTypeOf<LessonManifest['keys']>().toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf<LessonManifest['pad']>().toEqualTypeOf<PadSpec | undefined>();
    expectTypeOf<LessonManifest['readout']>().toEqualTypeOf<ReadoutSpec | undefined>();
    expectTypeOf<Item['illustration']>().not.toBeAny();
    expectTypeOf<IllustrationShape['on']>().toEqualTypeOf<boolean>();
  });
  it('lets an App register onAppEvent with a context, promptFor and noticeFor', () => {
    expectTypeOf<AppRegistration['onAppEvent']>().toEqualTypeOf<((event: AppEvent, item: Item | null, ctx?: StepContext) => CheckResult | null) | undefined>();
    expectTypeOf<AppRegistration['promptFor']>().toEqualTypeOf<((item: Item, ctx: StepContext) => string | null) | undefined>();
    expectTypeOf<AppRegistration['noticeFor']>().toEqualTypeOf<((event: AppEvent, item: Item | null, ctx?: StepContext) => string | null) | undefined>();
  });
});
