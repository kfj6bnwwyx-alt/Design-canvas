import { describe, expect, it } from 'vitest';
import { takesSheet } from './sheetGlobs.ts';

const glob = (pattern: string, more = '') => `const all = import.meta.glob(${pattern}${more});\n`;

describe('takesSheet', () => {
  it.each([
    ['src/router.ts', "'./**/*.tsx'"],
    ['src/router.ts', "'./*.{ts,tsx}'"],
    ['src/pages/all.ts', "'../**/*.tsx'"],
    ['src/router.ts', "'/src/**'"],
    ['src/router.ts', "['./pages/*.tsx', '/**/*.tsx']"],
    ['src/router.ts', "'@/**/*.tsx'"],
    ['src/router.ts', "'./canvas-sheet.tsx'"],
    // Not written out, so it may.
    ['src/router.ts', '`./$' + '{folder}/*.tsx`'],
    ['src/router.ts', 'PATTERN'],
  ])('is so in %s for %s', (file, pattern) => {
    expect(takesSheet(file, glob(pattern))).toBe(true);
  });

  it.each([
    ['src/router.ts', "'./pages/**/*.tsx'"],
    ['src/router.ts', "'./**/*.svg'"],
    ['src/router.ts', "'./**/page.tsx'"],
    ['src/router.ts', "'!./**/*.tsx'"],
    ['src/pages/all.ts', "'./*.tsx'"],
    ['src/i18n.ts', "['./locales/*.json', './more/*.tsx']"],
  ])('is not in %s for %s', (file, pattern) => {
    expect(takesSheet(file, glob(pattern, ', { eager: true }'))).toBe(false);
  });

  it('goes by code, not by what a comment or a string says', () => {
    expect(takesSheet('src/a.ts', "// import.meta.glob('./**/*.tsx')\n")).toBe(false);
    expect(takesSheet('src/a.ts', 'const a = 1;')).toBe(false);
    expect(takesSheet('src/a.ts', "import.meta.glob<Page>('./**/*.tsx')")).toBe(true);
  });
});
