import { describe, expect, it } from 'vitest';
import { isThemeWhole, sheetFacts } from './paletteRead.ts';

const sheet = (file: string, css: string) => sheetFacts(`/p/${file}`, css);
const whole = (sheets: ReturnType<typeof sheet>[], limit = false) => isThemeWhole(sheets, limit);

describe('sheetFacts', () => {
  it('finds the Tailwind entry whatever its form, and the code a sheet loads', () => {
    expect(sheet('a.css', '@import "tailwindcss";').entry).toBe(true);
    expect(sheet('a.css', "@import url('tailwindcss/theme.css') layer(theme);").entry).toBe(true);
    expect(sheet('a.css', '@import "tailwindcss-animate";').entry).toBe(false);
    expect(sheet('a.css', '@plugin "daisyui";').code).toBe(true);
    expect(sheet('a.css', '@config "../tailwind.config.js";').code).toBe(true);
    expect(sheet('a.css', '/* @plugin "daisyui"; */ a { color: red }').code).toBe(false);
  });

  it('gives null for an import it cannot read', () => {
    expect(sheet('a.css', '@import url(./b.css);').imports).toBeNull();
    expect(sheet('a.css', '@import "./b.css"; @import "./c.css";').imports).toEqual(['./b.css', './c.css']);
  });
});

describe('isThemeWhole', () => {
  const entry = sheet('app.css', '@import "tailwindcss";\n@theme { --color-brand: red; }');

  it('is whole for a project whose Tailwind is the package and the sheets it names', () => {
    expect(whole([entry])).toBe(true);
    const split = sheet('app.css', '@import "tailwindcss"; @import "./theme.css";');
    expect(whole([split, sheet('theme.css', '@theme { --color-x: red }')])).toBe(true);
    expect(whole([split, sheet('theme.css', '@import "./app.css";')])).toBe(true);
  });

  it('lets a sheet fetched from another site, or one nothing imports, be', () => {
    const fonts = sheet('app.css', '@import "tailwindcss"; @import url("https://fonts.example/css?f=x");');
    expect(whole([fonts, sheet('legacy.css', '@import "bootstrap/dist/css/bootstrap.css"; @plugin "x";')])).toBe(true);
  });

  it('is not whole without a Tailwind entry, or over the limit on sheets', () => {
    expect(whole([])).toBe(false);
    expect(whole([sheet('a.css', '@theme { --color-brand: red }')])).toBe(false);
    expect(whole([entry], true)).toBe(false);
  });

  it('is not whole when a plugin, a config or a package could add colours', () => {
    expect(whole([sheet('app.css', '@import "tailwindcss"; @plugin "daisyui";')])).toBe(false);
    expect(whole([sheet('app.css', '@import "tailwindcss"; @config "./tailwind.config.js";')])).toBe(false);
    expect(whole([sheet('app.css', '@import "tailwindcss"; @import "@acme/ui/theme.css";')])).toBe(false);
    expect(whole([sheet('app.css', '@import "tailwindcss"; @import url(./b.css);')])).toBe(false);
  });

  it('is not whole when an import leads to a sheet that was not read, or one that loads code', () => {
    expect(whole([sheet('app.css', '@import "tailwindcss"; @import "./gone.css";')])).toBe(false);
    const deep = sheet('app.css', '@import "tailwindcss"; @import "./a.css";');
    expect(whole([deep, sheet('a.css', '@import "./b.css";'), sheet('b.css', '@plugin "x";')])).toBe(false);
  });
});
