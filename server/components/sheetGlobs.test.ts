import { describe, expect, it } from 'vitest';
import { takesSheet } from './sheetGlobs.ts';

const glob = (pattern: string, more = '') => `const all = import.meta.glob(${pattern}${more});\n`;

describe('takesSheet', () => {
  it.each([
    glob("'../.canvas-sheet/*.tsx'"),
    glob("'/.*/**/*.tsx'"),
    glob("['./pages/*.tsx', '/.canvas*/*.tsx']"),
    glob("'/{.canvas-sheet,src}/**/*.tsx'"),
    glob("'/{.c*,src}/**/*.tsx'"),
    // This one takes hidden folders too.
    glob("'/**/*.tsx'", ', { exhaustive: true }'),
    `export const go = (n) => import(\`../.\${n}/sheet.tsx\`);`,
    "export const go = (n) => import('../.' + n + '/sheet.tsx');",
    `export const at = (n) => new URL(\`../.\${n}/sheet.tsx\`, import.meta.url);`,
    "import '../.canvas-sheet/sheet.tsx';",
  ])('is so for %s', (text) => {
    expect(takesSheet(text)).toBe(true);
  });

  it.each([
    glob("'./**/*.tsx'"),
    glob("'/**/*.tsx'", ', { eager: true }'),
    glob("['!./**/*.tsx', './*{.ts,.tsx}']"),
    glob("'./.storybook/*.ts'"),
    `export const go = (n) => import(\`../\${n}.tsx\`);`,
    `export const go = (d, n) => import(\`../../\${d}/\${n}.tsx\`);`,
    "export const go = (n) => import('../' + n + '.tsx');",
    "export const go = () => import('./pages/Home');",
    `document.querySelector(\`.\${name}\`); import(\`./\${name}.ts\`);`,
    "// import.meta.glob('/.*/*.tsx')\n",
    'const a = 1;',
  ])('is not for %s', (text) => {
    expect(takesSheet(text)).toBe(false);
  });

  it('takes no longer than the text is long', () => {
    const from = Date.now();
    for (const text of ['import.meta.glob('.repeat(30_000), 'import(`${'.repeat(40_000), 'new URL("'.repeat(50_000)])
      takesSheet(text);
    expect(Date.now() - from).toBeLessThan(5000);
  });
});
