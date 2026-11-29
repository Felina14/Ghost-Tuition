// The lines an App words for the coach to say and caption: `promptFor` (the text of a step) and `noticeFor` (the text for an App_Event). They are output only: a line
// never decides a result and never changes the Lesson_State. A hook that returns nothing usable, throws or returns an invalid value falls back to the manifest text.
// Pure apart from the diagnostic line. Generic: it names no App.
import { APP_TEXT_MAX_CHARS } from '../constants';
import { diagnostic } from '../diagnostic';
import type { AppEvent } from '../types/judging';
import type { Item, StepContext } from '../types/lesson';

/** A usable line: a string that is not blank and is at most APP_TEXT_MAX_CHARS characters (after trimming). Returns the trimmed text, or why not. */
export function validLine(value: unknown): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly reason: string } {
  if (typeof value !== 'string') return { ok: false, reason: `a line must be text, not ${value === null ? 'null' : typeof value}` };
  const text = value.trim();
  if (text.length === 0) return { ok: false, reason: 'a line must not be blank' };
  const length = Array.from(text).length;
  if (length > APP_TEXT_MAX_CHARS) return { ok: false, reason: `a line must be at most ${APP_TEXT_MAX_CHARS} characters, not ${length}` };
  return { ok: true, text };
}

/**
 * The line to say at a step: the App's `promptFor` when it gives a usable one, otherwise `fallback` (the manifest text, which may be absent). Any other result,
 * including `null` and a throw, uses the fallback and reports why through `diagnostic`, naming the App.
 */
export function promptText(hook: ((item: Item, ctx: StepContext) => string | null) | undefined, appId: string, item: Item, ctx: StepContext, fallback: string | undefined): string | undefined {
  if (hook === undefined) return fallback;
  let value: unknown;
  try {
    value = hook(item, ctx);
  } catch (error) {
    diagnostic('promptFor', appId, `threw: ${error instanceof Error ? error.message : String(error)}`);
    return fallback;
  }
  const line = validLine(value);
  if (line.ok) return line.text;
  diagnostic('promptFor', appId, `gave no usable line for item "${item.id}": ${line.reason}`);
  return fallback;
}

/**
 * The line to say for an App_Event, or null for nothing. `null` from the hook is normal (most events say nothing) and is not reported. A throw or a value that is
 * not a usable line says nothing and is reported through `diagnostic`.
 */
export function noticeText(hook: ((event: AppEvent, item: Item | null, ctx?: StepContext) => string | null) | undefined, appId: string, event: AppEvent, item: Item | null, ctx?: StepContext): string | null {
  if (hook === undefined) return null;
  let value: unknown;
  try {
    value = hook(event, item, ctx);
  } catch (error) {
    diagnostic('noticeFor', appId, `threw: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
  if (value === null) return null;
  const line = validLine(value);
  if (line.ok) return line.text;
  diagnostic('noticeFor', appId, `gave no usable line for event "${event.type}": ${line.reason}`);
  return null;
}
