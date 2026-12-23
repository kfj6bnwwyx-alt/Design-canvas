// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isOwnSheet } from './embedShield.ts';
import { TokenPreview } from './tokens.ts';
import { readCascade } from './tokenThemes.ts';

vi.mock('./colorTokens.ts', async (original) => ({
  ...(await original<typeof import('./colorTokens.ts')>()),
  resolveColor: () => null,
}));

const page = (css: string) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
};
/** A style rule, layer block or `@layer a, b;` as a browser gives it: happy-dom drops layers and priorities, so they are stated. */
type Fake = Record<string, unknown>;
function rule(selectorText: string, decls: Record<string, string>): Fake {
  const names = Object.keys(decls);
  const value = (n: string) => decls[n]?.replace(/ !important$/, '') ?? '';
  return {
    selectorText,
    style: {
      length: names.length,
      item: (i: number) => names[i],
      getPropertyValue: value,
      getPropertyPriority: (n: string) => (decls[n]?.endsWith('!important') ? 'important' : ''),
    },
  };
}
const block = (name: string, ...cssRules: Fake[]): Fake => ({ name, cssRules });
const order = (...nameList: string[]): Fake => ({ nameList });
function cascadeOf(...cssRules: Fake[]) {
  const { documentElement, body } = document;
  const sheets = { documentElement, body, styleSheets: [], adoptedStyleSheets: [{ disabled: false, cssRules }] };
  return readCascade(sheets as unknown as Document);
}
const winning = (name: string, ...rules: Fake[]) =>
  cascadeOf(...rules)
    .themes.get(name)
    ?.filter((t) => t.applies)
    .at(-1)?.selector;

const previews: TokenPreview[] = [];
const made = () => {
  const preview = new TokenPreview(document);
  previews.push(preview);
  return preview;
};
const sheetValues = (name: string) => {
  const sheet = document.adoptedStyleSheets.find(isOwnSheet);
  return Array.from(sheet?.cssRules ?? []).map((r) => (r as CSSStyleRule).style.getPropertyValue(name));
};

beforeEach(() => {
  document.head.innerHTML = '';
  document.adoptedStyleSheets = [];
  document.body.className = '';
  document.documentElement.className = '';
});
afterEach(() => {
  for (const preview of previews.splice(0)) preview.dispose();
});

beforeEach(() => {
  document.documentElement.className = 'dark contrast';
});

describe('two themes that both match', () => {
  it('takes the heavier selector, not the later one', () => {
    expect(winning('--a', rule(':root.dark', { '--a': '2px' }), rule('.contrast', { '--a': '3px' }))).toBe(
      ':root.dark',
    );
  });

  it('takes an unlayered one over a later layered one, and a later layer over an earlier', () => {
    const contrast = rule('.contrast', { '--x': '2px' });
    expect(winning('--x', rule('.dark', { '--x': '1px' }), block('b', contrast))).toBe('.dark');
    const later = [order('a', 'b'), block('b', rule('.dark', { '--x': '1px' })), block('a', contrast)];
    expect(winning('--x', ...later)).toBe('.dark');
  });

  it('takes an `!important` one over the others, and among important ones the earlier layer', () => {
    const dark = rule(':root.dark', { '--a': '2px' });
    expect(winning('--a', dark, rule('.contrast', { '--a': '3px !important' }))).toBe('.contrast');
    const layered = block('a', rule('.dark', { '--a': '1px !important' }));
    expect(winning('--a', layered, rule('.contrast', { '--a': '3px !important' }))).toBe('.dark');
  });

  it('says a theme the base rule beats doesn’t apply', () => {
    const dark = block('theme', rule('.dark', { '--a': '2px' }));
    const read = cascadeOf(dark, rule(':root', { '--a': '1px' }));
    expect(read.themes.get('--a')).toEqual([{ selector: '.dark', declared: '2px', applies: false }]);
  });

  it('keeps the strongest of a selector’s two declarations', () => {
    const read = cascadeOf(rule('.dark', { '--a': '1px !important' }), rule('.dark', { '--a': '2px' }));
    expect(read.themes.get('--a')).toEqual([{ selector: '.dark', declared: '1px', applies: true }]);
  });
});

describe('two body rules that both match', () => {
  it('weighs layers and `!important` before the selector’s weight', () => {
    document.body.className = 'night';
    const rules = [
      block('a', rule('body.night', { '--b': '2px', '--c': '2px !important' })),
      rule('body', { '--b': '3px', '--c': '3px' }),
    ];
    expect(winning('--b', ...rules)).toBe('body');
    expect(winning('--c', ...rules)).toBe('body.night');
  });
});

describe('the root’s own text', () => {
  it('is the one the cascade takes, not the last written', () => {
    const read = cascadeOf(rule(':root', { '--a': '1px' }), block('late', rule(':root', { '--a': '5px' })));
    expect(read.base.get('--a')).toBe('1px');
  });
});

describe('the preview of one of two themes', () => {
  it('shows only while that theme is the one in force', () => {
    page(':root { --a: 1px } :root.dark { --a: 2px } .contrast { --a: 3px }');
    const preview = made();
    preview.set('--a', '9px', '.contrast');
    expect(sheetValues('--a')).toEqual([]);
    preview.set('--a', '8px', ':root.dark');
    expect(sheetValues('--a')).toEqual(['8px', '']);
  });
});
