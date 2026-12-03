import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MEDIAPIPE_VERSION, SEGMENTER_DELEGATE } from '../constants';
import { createInteractiveSegmenter, DEFAULT_SEGMENTER_URLS, resolveSegmenterUrls } from './segmenter';

type Load = NonNullable<Parameters<typeof createInteractiveSegmenter>[1]>;

interface Seen {
  wasm?: string;
  options?: { baseOptions: { modelAssetPath: string; delegate: string }; outputConfidenceMasks: boolean; outputCategoryMask: boolean };
}
const fakeLoad = (seen: Seen, inner: object): Load => async () =>
  ({
    FilesetResolver: { forVisionTasks: async (wasm: string) => ((seen.wasm = wasm), { fileset: true }) },
    InteractiveSegmenterLegacy: { createFromOptions: async (_fs: unknown, options: Seen['options']) => ((seen.options = options), inner) },
  }) as unknown as Awaited<ReturnType<Load>>;

describe('P58 createInteractiveSegmenter', () => {
  it('uses the CPU delegate, the given wasm base and model, and asks for confidence masks only', async () => {
    const seen: Seen = {};
    const inner = { segment: () => undefined, close: () => undefined };
    const got = await createInteractiveSegmenter({ wasmBase: 'https://w.example/wasm', model: 'https://m.example/m.tflite' }, fakeLoad(seen, inner));
    expect(got).toBe(inner);
    expect(SEGMENTER_DELEGATE).toBe('CPU');
    expect(seen.wasm).toBe('https://w.example/wasm');
    expect(seen.options).toEqual({ baseOptions: { modelAssetPath: 'https://m.example/m.tflite', delegate: 'CPU' }, outputConfidenceMasks: true, outputCategoryMask: false });
  });
  it('rejects, and does not hang, when the loader rejects', async () => {
    await expect(createInteractiveSegmenter(DEFAULT_SEGMENTER_URLS, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  });
  it('rejects when the wasm files cannot be loaded', async () => {
    const load = (async () => ({ FilesetResolver: { forVisionTasks: () => Promise.reject(new Error('no wasm')) } })) as unknown as Load;
    await expect(createInteractiveSegmenter(DEFAULT_SEGMENTER_URLS, load)).rejects.toThrow('no wasm');
  });
});

describe('P59 resolveSegmenterUrls', () => {
  const blank = fc.constantFrom('', ' ', '   ', '\t', '\n');
  const value = fc.oneof(fc.string({ minLength: 1 }), blank, fc.constant(undefined), fc.constant(null), fc.integer(), fc.boolean());
  it('returns the trimmed env value when it is a non-blank string, else the pinned default, and is never empty', () => {
    fc.assert(
      fc.property(value, value, (wasm, model) => {
        const out = resolveSegmenterUrls({ VITE_MP_WASM_BASE_URL: wasm, VITE_MP_SEGMENTER_MODEL_URL: model });
        const expectOf = (v: unknown, d: string): string => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : d);
        expect(out.wasmBase).toBe(expectOf(wasm, DEFAULT_SEGMENTER_URLS.wasmBase));
        expect(out.model).toBe(expectOf(model, DEFAULT_SEGMENTER_URLS.model));
        expect(out.wasmBase.length).toBeGreaterThan(0);
        expect(out.model.length).toBeGreaterThan(0);
      }),
    );
  });
  it('pins the wasm path to the package version and the model to the magic-touch file', () => {
    expect(DEFAULT_SEGMENTER_URLS.wasmBase).toContain(`@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`);
    expect(DEFAULT_SEGMENTER_URLS.model).toMatch(/magic_touch\.tflite$/);
  });
});
