import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = new URL('..', import.meta.url).pathname;

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [p] : [];
  });
}

/** Module specifiers of every import, export-from and dynamic import in a source file (comments removed). */
function imports(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
}

/** A specifier that reaches the Lesson_Engine or the lesson folder (not `types/lesson`, which holds types only). */
const reachesEngine = (spec: string): boolean => /(^|\/)lesson(\/|$)/.test(spec) && !/(^|\/)types\/lesson$/.test(spec);

describe('import graph (Req 9.1, 13.12)', () => {
  it('finds the router sources, so the check below is not vacuous', () => {
    expect(sources(join(root, 'slots')).length).toBeGreaterThan(0);
    expect(imports("import { a } from '../lesson/engine';\nexport * from \"../x\";").sort()).toEqual(['../lesson/engine', '../x']);
    expect(reachesEngine('../lesson/engine')).toBe(true);
    expect(reachesEngine('../types/lesson')).toBe(false);
  });

  for (const dir of ['slots', 'recap']) {
    it(`skeleton/${dir}/ imports no Lesson_Engine code`, () => {
      for (const file of sources(join(root, dir))) {
        for (const spec of imports(readFileSync(file, 'utf8'))) {
          expect(reachesEngine(spec), `${file} imports ${spec}`).toBe(false);
        }
      }
    });
  }

  it('the Lesson_Engine does not import the slot router or the recap either', () => {
    for (const file of sources(join(root, 'lesson'))) {
      for (const spec of imports(readFileSync(file, 'utf8'))) {
        expect(/(^|\/)(slots|recap)(\/|$)/.test(spec), `${file} imports ${spec}`).toBe(false);
      }
    }
  });
});
