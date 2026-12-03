import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as limits from './limits';

const clientSource = readFileSync(resolve(import.meta.dirname, '../../skeleton/constants.ts'), 'utf8');
const serverSource = readFileSync(resolve(import.meta.dirname, './limits.ts'), 'utf8');

function clientValue(name: string): number {
  const m = new RegExp(`export const ${name}\\s*(?::\\s*number)?\\s*=\\s*([0-9_]+)`).exec(clientSource);
  if (!m || m[1] === undefined) throw new Error(`${name} not found in skeleton/constants.ts`);
  return Number(m[1].replace(/_/g, ''));
}

describe('relay limits for answers and recap', () => {
  it('has the specified values', () => {
    expect(limits.TRANSCRIBE_GRACE_MS).toBe(2000);
    expect(limits.MAX_ANSWER_AUDIO_BYTES).toBe(320000);
    expect(limits.MAX_ANSWER_AUDIO_BYTES).toBe(10 * 16000 * 2);
    expect([...limits.TRANSCRIBE_NO_TAMIL_REGIONS].sort()).toEqual(['af-south-1', 'ap-northeast-1', 'ap-southeast-5', 'ap-southeast-7', 'cn-northwest-1']);
    expect(limits.RECAP_MAX_OUTPUT_TOKENS).toBe(800);
    expect(limits.RECAP_TEMPERATURE).toBe(0.7);
  });
  it('mirrors the client constants', () => {
    for (const name of ['MAX_RECAP_CHARS'] as const) { // the other mirrored client constants went with the voice client (lean-skeleton 4.3)
      expect(limits[name], name).toBe(clientValue(name));
    }
  });
  it('answer audio covers the push-to-talk limit plus the grace period', () => {
    const seconds = (limits.MAX_PUSH_TO_TALK_MS + limits.TRANSCRIBE_GRACE_MS) / 1000;
    expect(limits.MAX_ANSWER_AUDIO_BYTES).toBeGreaterThanOrEqual(seconds * 16000 * 2);
  });
  it('every new constant has a rationale comment', () => {
    for (const name of ['TRANSCRIBE_GRACE_MS', 'MAX_ANSWER_AUDIO_BYTES', 'TRANSCRIBE_NO_TAMIL_REGIONS', 'RECAP_MAX_OUTPUT_TOKENS', 'RECAP_TEMPERATURE', 'MAX_RECAP_CHARS']) {
      const idx = serverSource.indexOf(`export const ${name}`);
      expect(idx, name).toBeGreaterThan(0);
      const before = serverSource.slice(0, idx).trimEnd();
      expect(before.slice(before.lastIndexOf('\n') + 1).startsWith('/**'), name).toBe(true);
    }
  });
});
