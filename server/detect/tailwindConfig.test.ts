import { describe, expect, it } from 'vitest';
import { cpuTime } from '../../scripts/cpuTime.ts';
import { exportedObjectAt, readLiteralAt, SKIPPED } from './jsLiteral.ts';
import { parseTailwindConfig } from './tailwindConfig.ts';

const read = (src: string) => {
  const at = exportedObjectAt(src);
  return at === null ? null : readLiteralAt(src, at);
};

describe('readLiteralAt', () => {
  it('reads strings, numbers, arrays and objects, with comments and trailing commas', () => {
    expect(read(`export default { a: 'x', "b": [1, -2.5,], /* c */ d: { e: \`t\` }, // end\n }`)).toEqual({
      a: 'x',
      b: [1, -2.5],
      d: { e: 't' },
    });
  });

  it('skips anything computed and keeps its key', () => {
    const src = `module.exports = {
      a: require('x'),
      b: 'a' + c,
      c: \`\${d}px\`,
      ...rest,
      [key]: 1,
      f() { return { g: 1 }; },
      h,
      i: () => ({ j: 1 }),
      ok: '1rem',
    }`;
    expect(read(src)).toEqual({ a: SKIPPED, b: SKIPPED, c: SKIPPED, f: SKIPPED, h: SKIPPED, i: SKIPPED, ok: '1rem' });
  });

  it('finds the object through defineConfig, a variable and a satisfies clause', () => {
    expect(read(`export default defineConfig({ a: 1 })`)).toEqual({ a: 1 });
    expect(read(`const config = { a: 1 };\nexport default config;`)).toEqual({ a: 1 });
    expect(
      read(
        `/** @type {import('tailwindcss').Config} */\nconst config: Config = { a: 1 } satisfies Config;\nexport default config`,
      ),
    ).toEqual({ a: 1 });
    expect(read('export default {} satisfies Config')).toEqual({});
    expect(read('const x = 1')).toBeNull();
  });

  it('never throws or hangs on broken or hostile text', () => {
    for (const src of [
      "export default { a: '",
      'export default { a: [',
      'export default { ] } , }',
      'export default {{{{',
      'export default { a: `${',
    ]) {
      expect(() => read(src)).not.toThrow();
    }
    expect(cpuTime(() => read(`export default { a: [${'{'.repeat(50_000)}`))).toBeLessThan(500);
    expect(cpuTime(() => read(`export default { ${'a: 1, '.repeat(100_000)} }`))).toBeLessThan(500);
  });
});

describe('parseTailwindConfig', () => {
  it('reads theme and theme.extend lengths and colour names, and what is computed is left out', () => {
    const theme = parseTailwindConfig(`
      const colors = require('tailwindcss/colors');
      module.exports = {
        content: ['./src/**/*.tsx'],
        theme: {
          screens: { tablet: '640px', wide: { min: '1400px' } },
          extend: {
            spacing: { 18: '4.5rem', '4.5': '18px', gutter: 'calc(1rem + 2px)', px: '1px' },
            fontSize: { hero: ['4rem', { lineHeight: '1' }], tiny: '10px', fluid: 'clamp(1rem, 2vw, 2rem)' },
            borderRadius: { DEFAULT: '5px', card: '0.75rem', pill: '9999px' },
            colors: {
              primary: '#123456',
              brand: { DEFAULT: '#111', 50: '#eee', 500: withOpacity('--b') },
              ...colors,
              left_panel: 'red',
            },
          },
        },
        plugins: [],
      }`);
    expect(theme).toEqual({
      spacingKeys: { '18': 72, '4.5': 18, px: 1 },
      text: { hero: 64, tiny: 10 },
      radius: { '': 5, card: 12, pill: 9999 },
      breakpoints: { tablet: 640 },
      colors: expect.arrayContaining(['primary', 'brand', 'brand-50', 'brand-500', 'left_panel']),
    });
  });

  it('lays theme.extend over theme, and reads TypeScript configs', () => {
    expect(
      parseTailwindConfig(`import type { Config } from 'tailwindcss';
        export default {
          theme: { spacing: { 1: '2px' }, colors: { ink: '#000' }, extend: { spacing: { 1: '3px', 2: '5px' }, colors: { sun: '#ff0' } } },
        } satisfies Config;`),
    ).toEqual({ spacingKeys: { '1': 3, '2': 5 }, colors: ['ink', 'sun'], paletteRead: true });
  });

  it('gives nothing for a config with no readable theme', () => {
    expect(parseTailwindConfig('export default { content: [] }')).toEqual({ paletteRead: true });
    expect(parseTailwindConfig('export default { theme: resolveTheme() }')).toEqual({});
    expect(parseTailwindConfig('this is not javascript')).toEqual({});
  });
});

describe('parseTailwindConfig: whether the palette is whole', () => {
  const read = (config: string) => parseTailwindConfig(`export default ${config}`).paletteRead === true;

  it('is whole when every colour is written out and nothing could add one', () => {
    expect(
      read('{ content: [], theme: { extend: { colors: { brand: { 500: "#111" }, ink: "#000" } } }, plugins: [] }'),
    ).toBe(true);
    expect(read('{ theme: { extend: { spacing: { 18: "4.5rem" }, fontSize: { hero: fluid("4rem") } } } }')).toBe(true);
    expect(read('{ theme: { colors: { ink: "#000" } }, presets: [] }')).toBe(true);
  });

  it('is not whole with a plugin or a preset, whatever it is', () => {
    expect(read('{ plugins: [require("daisyui")] }')).toBe(false);
    expect(read('{ plugins: [plugin(function () {})] }')).toBe(false);
    expect(read('{ presets: [require("./preset")] }')).toBe(false);
    expect(read('{ plugins: somePlugins }')).toBe(false);
  });

  it('is not whole when a spread or a call may bring colour names the reader cannot see', () => {
    expect(read('{ ...base }')).toBe(false);
    expect(read('{ theme: { ...base.theme } }')).toBe(false);
    expect(read('{ theme: { extend: { colors: { ...colors, ink: "#000" } } } }')).toBe(false);
    expect(read('{ theme: { extend: { colors: { brand: { ...shades } } } } }')).toBe(false);
    expect(read('{ theme: { extend: { colors: { brand: palette } } } }')).toBe(false);
    expect(read('{ theme: { extend: { colors: { brand: withOpacity("--b") } } } }')).toBe(false);
    expect(read('{ theme: { extend: { colors: ({ theme }) => ({}) } } }')).toBe(false);
    expect(read('{ theme: { colors: tokens } }')).toBe(false);
    expect(read('{ theme: ({ theme }) => ({}) }')).toBe(false);
    expect(read('{ theme: { extend: makeExtend() } }')).toBe(false);
    expect(read('{ [name]: 1 }')).toBe(false);
  });

  it('is not whole when a property has a colour table of its own', () => {
    expect(read('{ theme: { extend: { backgroundColor: { surface: "#fff" } } } }')).toBe(false);
    expect(read('{ theme: { textColor: { muted: "#999" } } }')).toBe(false);
  });

  it('is not whole for a config it cannot find an object in, or one cut off', () => {
    expect(parseTailwindConfig('this is not javascript').paletteRead).toBeUndefined();
    expect(parseTailwindConfig('export default makeConfig()').paletteRead).toBeUndefined();
    expect(parseTailwindConfig('export default { theme: { extend: { colors: { a: "#000"').paletteRead).toBeUndefined();
    const long = `export default { theme: { colors: { ${'a: "#000", '.repeat(6000)} } } }`;
    expect(parseTailwindConfig(long).paletteRead).toBeUndefined();
  });
});
