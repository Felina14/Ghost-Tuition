// Felina's review after task 7, part B: no learner-facing message contains an Item id, a part label followed by a colon, or a doubled full stop. Over
// every item of every hub App's lesson and every outcome (correct, mistake, uncertain), the words Bones would show are built the way the lesson screen
// builds them: the caption of the voice event (captionFor), the App's own notice, and the Look bar bubble lines. It lives in the host `tests/` folder
// because it reads the real Apps.
import { describe, expect, it } from 'vitest';
import '../apps/abacus/index';
import '../apps/run/index';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { LOOK_ONCE_MORE, LOOK_YOUR_TURN } from '../skeleton/shell/lessonScreen';
import type { AppEvent, CheckResult, JsonObject } from '../skeleton/types/judging';
import type { Item } from '../skeleton/types/lesson';
import { captionFor } from '../skeleton/captions/captions';
import { eventFromEffect, lessonStartEvent, notVisibleEvent } from '../skeleton/captions/builders';

const reg = discoverRegistry();
const hubApps = reg.apps.filter((a) => a.manifest.hidden !== true);
// The ids of the hub Apps' items that look like ids (a digit, a hyphen or an underscore), so plain words such as "more" in another App are not counted.
const allIds = new Set(reg.apps.filter((a) => a.manifest.hidden !== true).flatMap((a) => a.manifest.items.map((i) => i.id)).filter((id) => /[-\d_]/.test(id)));

/** The App events that give each outcome for an item, per App. Built from each App's own event shapes (its tests use the same ones). */
function eventsFor(appId: string, item: Item): readonly AppEvent[] {
  const target = (item.target ?? {}) as JsonObject;
  if (appId === 'abacus') {
    const answer = typeof target['answer'] === 'number' ? target['answer'] : 0;
    return [
      { type: 'attempt-end-input', payload: { value: answer, state: [], how: 'enter' } }, // correct
      { type: 'attempt-end-input', payload: { value: answer === 0 ? 1 : answer - 1, state: [], how: 'enter' } }, // a wrong value
      { type: 'attempt-end-input', payload: { value: 'x', state: [], how: 'enter' } }, // unreadable: uncertain
      { type: 'move-rejected', payload: { reason: 'wrong-rod', rod: 2 } }, // a wrong rod
      { type: 'move-rejected', payload: { reason: 'ambiguous' } }, // uncertain
    ];
  }
  if (appId === 'run') {
    return [
      { type: 'run_clean', payload: { hits: 0, score: 40 } },
      { type: 'run_failed', payload: { hits: 3, score: 10, reason: 'lives' } },
      { type: 'run_failed', payload: { hits: 2, score: 12, reason: 'hits' } },
      { type: 'run_failed', payload: { score: 12 } }, // unreadable: uncertain
    ];
  }
  throw new Error(`no events for ${appId}: add them here when an App joins the hub`);
}

/** Every line Bones would show for one result of one item. */
function linesFor(appId: string, item: Item, event: AppEvent): { outcome: string; lines: string[] } {
  const r = getAppRegistration(appId);
  const result: CheckResult | null = r?.onAppEvent ? r.onAppEvent(event, item) : null;
  const lines: string[] = [];
  const outcome = result?.status ?? 'none';
  if (result?.status === 'correct') {
    for (const streak of [1, 2]) lines.push(captionFor(eventFromEffect({ type: 'success', item: item.id, streak } as never) as never));
  } else if (result?.status === 'mistake') {
    lines.push(captionFor(eventFromEffect({ type: 'mistake', item: item.id, mistake: result.mistake } as never) as never));
  } else if (result?.status === 'uncertain') {
    const nv = notVisibleEvent(item.id, [{ bodyPart: 'right hand' } as never]);
    if (nv) lines.push(captionFor(nv));
  }
  const notice = r?.noticeFor?.(event, item);
  if (typeof notice === 'string') lines.push(notice);
  return { outcome, lines };
}

describe('no learner-facing message has an Item id, a "part:" label or a doubled full stop', () => {
  it('there are hub Apps with items to check', () => {
    expect(hubApps.map((a) => a.id)).toEqual(['abacus', 'run']);
  });

  for (const app of hubApps) {
    it(`${app.id}: every item, every outcome`, () => {
      const seen = new Set<string>();
      for (const item of app.manifest.items) {
        const label = item.label;
        const bubble = [`${LOOK_YOUR_TURN}: ${label}`, `${LOOK_ONCE_MORE}: ${label}`, label, captionFor(lessonStartEvent(app.id, item.id))];
        const all: { outcome: string; text: string }[] = bubble.map((text) => ({ outcome: 'bubble', text }));
        for (const ev of eventsFor(app.id, item)) {
          const r = linesFor(app.id, item, ev);
          seen.add(r.outcome);
          for (const text of r.lines) all.push({ outcome: r.outcome, text });
        }
        const result = getAppRegistration(app.id)?.onAppEvent?.(eventsFor(app.id, item)[1] as AppEvent, item);
        const part = result?.status === 'mistake' ? result.mistake.bodyPart : null;
        for (const { outcome, text } of all) {
          const where = `${app.id} ${item.id} ${outcome}: "${text}"`;
          for (const id of allIds) expect(new RegExp(`(^|[^\\w-])${id.replace(/[-]/g, '\\-')}([^\\w-]|$)`).test(text), `${where} names the item id ${id}`).toBe(false);
          expect(/(?<!\.)\.\.(?!\.)/.test(text), `${where} has a doubled full stop`).toBe(false);
          if (part) expect(text.includes(`${part}:`), `${where} has the part label "${part}:"`).toBe(false);
          expect(/^Almost! /.test(text)).toBe(false);
        }
      }
      expect([...seen].sort()).toEqual(['correct', 'mistake', 'uncertain']);
    });
  }

  it('the brief\'s wrong answer reads exactly "Almost. I expected 1 and saw 2. Try again."', () => {
    const abacus = hubApps.find((a) => a.id === 'abacus');
    const item = abacus?.manifest.items.find((i) => (i.target as JsonObject | undefined)?.['answer'] === 1 && (i.target as JsonObject)['kind'] === 'show') as Item;
    const r = getAppRegistration('abacus')?.onAppEvent?.({ type: 'attempt-end-input', payload: { value: 2, state: [], how: 'enter' } }, item);
    expect(r?.status).toBe('mistake');
    if (r?.status === 'mistake') expect(captionFor(eventFromEffect({ type: 'mistake', item: item.id, mistake: r.mistake } as never) as never)).toBe('Almost. I expected 1 and saw 2. Try again.');
    expect(captionFor(eventFromEffect({ type: 'success', item: item.id, streak: 1 } as never) as never)).toBe('Correct! Nice work.');
  });
});
