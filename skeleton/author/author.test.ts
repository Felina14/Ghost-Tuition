import { readdirSync, readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import type { Clock } from '../clock';
import { RECORDING_FRAME_RATE_HZ } from '../constants';
import { parseRecording } from '../recorder/parse';
import type { TimerHost } from '../tracker/camera';
import type { DeliveredFrame } from '../tracker/runner';
import type { LandmarkFrame } from '../types/frame';
import type { LessonManifest } from '../types/lesson';
import { configOfApp, configOfChoice, downloadText, ITEM_NAME_REQUIRED, recordingFileName, trimItemName, validateItemName, type DownloadDocument, type DownloadWindow } from './logic';
import { createAuthorRecording } from './recording';

const manifest = (): LessonManifest => ({
  id: 'demo', title: 'Demo App', description: 'd', order: 1, landmarkers: ['pose', 'hands'], normalisation: 'body', requiredHands: ['left'], supportLevels: ['full'],
  items: [{ id: 'hello', label: 'Hello', recording: 'r/hello.json', pass: { consecutiveCorrect: 1 } }, { id: 'thank-you', label: 'Thank you', recording: 'r/t.json', pass: { consecutiveCorrect: 1 } }],
  levels: [{ id: 'L1', items: ['hello', 'thank-you'] }],
});

describe('item name rules (Req 24.4 to 24.6)', () => {
  it('trims leading and trailing whitespace only', () => {
    expect(trimItemName('  Hello World \t\n')).toBe('Hello World');
    expect(trimItemName('a b')).toBe('a b');
    fc.assert(fc.property(fc.string(), (s) => trimItemName(trimItemName(s)) === trimItemName(s) && trimItemName(s) === s.trim()));
  });
  it('an empty or blank name is rejected with "Item name is required", with or without an App', () => {
    for (const raw of ['', '   ', '\t\n ']) {
      expect(validateItemName(raw, null)).toEqual({ ok: false, error: ITEM_NAME_REQUIRED });
      expect(validateItemName(raw, manifest())).toEqual({ ok: false, error: 'Item name is required' });
    }
  });
  it('without an App any non-empty name is accepted, trimmed', () => {
    expect(validateItemName('  my move ', null)).toEqual({ ok: true, name: 'my move' });
  });
  it('with an App the trimmed name must be an item id, and the error names the item name', () => {
    expect(validateItemName('  hello  ', manifest())).toEqual({ ok: true, name: 'hello' });
    const r = validateItemName(' goodbye ', manifest());
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain('"goodbye"');
      expect(r.error).toContain('hello, thank-you');
    }
    expect(validateItemName('Hello', manifest()).ok).toBe(false); // ids are case-sensitive
  });
  it('property: an accepted name is always the trimmed input and, with an App, always an item id', () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (raw, withApp) => {
        const r = validateItemName(raw, withApp ? manifest() : null);
        if (!r.ok) return r.error.length > 0 && (raw.trim() === '' ? r.error === ITEM_NAME_REQUIRED : withApp && r.error.includes(`"${raw.trim()}"`));
        return r.name === raw.trim() && r.name.length > 0 && (!withApp || ['hello', 'thank-you'].includes(r.name));
      }),
    );
  });
});

describe('file name (Req 24.10)', () => {
  it('lowercases the trimmed name, replaces anything outside [a-z0-9._-] with "-", and adds .json', () => {
    expect(recordingFileName('  Hello World  ')).toBe('hello-world.json');
    expect(recordingFileName('Thank You!')).toBe('thank-you-.json');
    expect(recordingFileName('a/b\\c:d')).toBe('a-b-c-d.json');
    expect(recordingFileName('keep.these_chars-ok.9')).toBe('keep.these_chars-ok.9.json');
    expect(recordingFileName('É')).toBe('-.json');
  });
  it('property: always a safe name made of the allowed characters, ending in .json, with the same length as the trimmed input plus 5', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const f = recordingFileName(s);
        const blank = s.trim().length === 0;
        return /^[a-z0-9._-]+\.json$/.test(f) && f === recordingFileName(` ${s} `) && f.length === (blank ? 'recording'.length : s.trim().length) + 5;
      }),
    );
  });
  it('a blank name still gives a visible file name', () => {
    expect(recordingFileName('   ')).toBe('recording.json');
  });
});

describe('author set-up (Req 24.2, 24.3)', () => {
  it('an App supplies its landmarkers, mode and required hands', () => {
    expect(configOfApp(manifest())).toEqual({ declared: ['pose', 'hands'], mode: 'body', requiredHands: ['left'] });
  });
  it('a free choice is checked by the manifest parser\'s own rules', () => {
    expect(configOfChoice(['pose'], 'body')).toEqual({ ok: true, config: { declared: ['pose'], mode: 'body' } });
    const none = configOfChoice([], 'body');
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.errors.map((e) => e.path)).toContain('landmarkers');
    const noMode = configOfChoice(['pose'], undefined);
    expect(noMode.ok === false && noMode.errors.map((e) => e.path)).toEqual(['normalisation']);
    const hand = configOfChoice(['pose'], 'hand');
    expect(hand.ok === false && hand.errors[0]?.message).toContain('`hands`');
    const body = configOfChoice(['hands'], 'body');
    expect(body.ok === false && body.errors[0]?.message).toContain('`pose`');
  });
});

// ---- Recording session ------------------------------------------------------------------------

function world() {
  let t = 0;
  let nextTimer = 1;
  const clock: Clock = { now: () => t };
  const intervals = new Map<number, () => void>();
  const timers: TimerHost = { setInterval: (fn) => (intervals.set(nextTimer, fn), nextTimer++), clearInterval: (h) => void intervals.delete(h) };
  let active = true;
  const rec = createAuthorRecording({ clock, timers, mode: 'body', manifest: null, gateActive: () => active });
  const frame = (x: number): DeliveredFrame => ({
    raw: { t, aspect: 1, confidence: 1, lowConfidence: false } as unknown as LandmarkFrame,
    normalised: { mode: 'body', t, confidence: 1, pose: [{ x, y: 0, z: 0 }] },
  });
  /** Advances by one sampling period and fires the timers. */
  const tick = (x?: number): void => {
    t += 1000 / RECORDING_FRAME_RATE_HZ;
    if (x !== undefined) rec.onDeliver(frame(x));
    for (const fn of intervals.values()) fn();
  };
  return { rec, tick, intervals, setActive: (b: boolean) => void (active = b), clock };
}

describe('author recording session', () => {
  it('a rejected name starts nothing: no recorder, no timer, and finish says it is not recording', () => {
    const w = world();
    expect(w.rec.begin('  ')).toEqual({ ok: false, error: ITEM_NAME_REQUIRED });
    expect(w.rec.recording()).toBe(false);
    expect(w.intervals.size).toBe(0);
    expect(w.rec.finish()).toEqual({ ok: false, error: 'Not recording' });
    const withApp = createAuthorRecording({ clock: w.clock, timers: { setInterval: vi.fn(), clearInterval: vi.fn() }, mode: 'body', manifest: manifest(), gateActive: () => true });
    const r = withApp.begin('nope');
    expect(r.ok).toBe(false);
    expect(withApp.recording()).toBe(false);
  });

  it('recording needs an Active gate, so calibration frames are never recorded', () => {
    const w = world();
    w.setActive(false);
    const r = w.rec.begin('hello');
    expect(r.ok).toBe(false);
    expect(w.rec.recording()).toBe(false);
  });

  it('captures sampled frames, reports count, duration, mode and no gap, and builds the file name and text', () => {
    const w = world();
    expect(w.rec.begin('  Hello World ')).toEqual({ ok: true, itemName: 'Hello World' });
    expect(w.rec.begin('again')).toEqual({ ok: false, error: 'Already recording' });
    for (let i = 0; i < 10; i++) w.tick(i);
    const r = w.rec.finish();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.captured).toMatchObject({ frameCount: 10, hasGap: false, fileName: 'hello-world.json', itemName: 'Hello World' });
    expect(r.captured.durationMs).toBe(500);
    expect(r.captured.recording).toMatchObject({ formatVersion: 1, mode: 'body', frameRate: RECORDING_FRAME_RATE_HZ });
    expect(w.intervals.size).toBe(0); // the sampling timer is gone
    expect(w.rec.recording()).toBe(false);
  });

  it('an empty recording is an error', () => {
    const w = world();
    w.rec.begin('x');
    w.tick(); // no frame was delivered
    const r = w.rec.finish();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Recording is empty');
  });

  it('a pause discards frames and marks a gap', () => {
    const w = world();
    w.rec.begin('x');
    w.tick(1);
    w.tick(2);
    w.rec.onGateEffect({ type: 'pause' });
    w.tick(3);
    w.tick(4);
    w.rec.onGateEffect({ type: 'resume' });
    w.tick(5);
    const r = w.rec.finish();
    expect(r.ok && r.captured.hasGap).toBe(true);
    expect(r.ok && r.captured.recording.frames.map((f) => f.pose?.[0]?.x)).toEqual([1, 2, 5]);
  });

  it('24.13: the saved text parses back to exactly the captured recording', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -5, max: 5, noNaN: true }).map((x) => (Object.is(x, -0) ? 0 : x)), { minLength: 1, maxLength: 30 }), fc.boolean(), (xs, pause) => {
        const w = world();
        w.rec.begin('item');
        xs.forEach((x, i) => {
          if (pause && i === 1) w.rec.onGateEffect({ type: 'pause' });
          if (pause && i === 2) w.rec.onGateEffect({ type: 'resume' });
          w.tick(x);
        });
        const r = w.rec.finish();
        if (!r.ok) return true; // everything was dropped by the pause: nothing to save
        const parsed = parseRecording(r.captured.text);
        return parsed.ok && JSON.stringify(parsed.recording) === JSON.stringify(r.captured.recording) && r.captured.fileName === 'item.json';
      }),
    );
  });
});

// ---- Local download only (Req 24.11) ----------------------------------------------------------

describe('save as a local download', () => {
  function fakes() {
    const calls: string[] = [];
    const anchor = { href: '', download: '', hidden: false, click: () => void calls.push('click'), remove: () => void calls.push('remove') };
    const doc: DownloadDocument = { createElement: () => anchor, body: { append: () => void calls.push('append') } };
    const timeouts: (() => void)[] = [];
    class FakeBlob {
      constructor(readonly parts: string[], readonly options: { type: string }) {}
    }
    const win: DownloadWindow = {
      Blob: FakeBlob as unknown as typeof Blob,
      URL: { createObjectURL: (b: Blob) => (calls.push(`url:${(b as unknown as FakeBlob).parts.join('')}:${(b as unknown as FakeBlob).options.type}`), 'blob:fake'), revokeObjectURL: (u: string) => void calls.push(`revoke:${u}`) },
      setTimeout: (fn) => timeouts.push(fn),
    };
    return { anchor, doc, win, calls, flush: () => timeouts.splice(0).forEach((f) => f()) };
  }

  it('builds a Blob, a temporary link with the download name, clicks it, removes it and releases the URL', () => {
    const f = fakes();
    downloadText(f.doc, f.win, 'hello.json', '{"a":1}\n');
    expect(f.anchor).toMatchObject({ href: 'blob:fake', download: 'hello.json', hidden: true });
    expect(f.calls).toEqual(['url:{"a":1}\n:application/json', 'append', 'click', 'remove']);
    f.flush();
    expect(f.calls.at(-1)).toBe('revoke:blob:fake');
  });

  it('makes no network call', () => {
    const f = fakes();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      downloadText(f.doc, f.win, 'x.json', '{}');
      f.flush();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('the Author Mode code has no network, socket or beacon calls at all', () => {
    const dir = new URL('.', import.meta.url);
    const files = readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'));
    expect(files.sort()).toEqual(['confusionPanel.ts', 'confusionView.ts', 'logic.ts', 'recording.ts', 'screen.ts', 'takeBook.ts', 'takesPanel.ts']);
    for (const n of files) {
      const code = readFileSync(new URL(n, dir), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*')).join('\n');
      expect(code, n).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|navigator\./);
    }
  });
});
