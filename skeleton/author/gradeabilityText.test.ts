import { describe, expect, it } from 'vitest';
import { gradeabilityText } from './logic';

describe('gradeabilityText', () => {
  it('says each level in words, naming the features that cannot be graded', () => {
    expect(gradeabilityText({ level: 'full', ungradable: [] })).toContain('fully graded');
    const partial = gradeabilityText({ level: 'partial', ungradable: [{ feature: 'a', bodyPart: 'right hand' }, { feature: 'b', bodyPart: 'right hand' }, { feature: 'c', bodyPart: 'face' }] });
    expect(partial).toContain('partly gradable');
    expect(partial).toContain('right hand, face'); // each body part once
    const demo = gradeabilityText({ level: 'demo-only', ungradable: [{ feature: 'a', bodyPart: 'left hand' }] });
    expect(demo).toContain('demonstration only');
    expect(demo).toContain('left hand');
    expect(gradeabilityText({ level: 'demo-only', ungradable: [] })).toContain('every feature');
  });

  it('says that nothing could be checked when the App lists no features', () => {
    expect(gradeabilityText(null)).toContain('does not list the features');
  });

  it('never relies on colour or symbols alone: every result is a sentence starting with "Grading check:"', () => {
    for (const g of [null, { level: 'full' as const, ungradable: [] }, { level: 'partial' as const, ungradable: [{ feature: 'a', bodyPart: 'hand' }] }, { level: 'demo-only' as const, ungradable: [] }]) {
      expect(gradeabilityText(g)).toMatch(/^Grading check: .+\.$/);
    }
  });
});
