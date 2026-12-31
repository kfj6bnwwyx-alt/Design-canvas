import { describe, expect, it } from 'vitest';
import { CLASS_TOKEN, NOT_A_SWAP, sameUtility, swapOf, swapsOf } from './directSwap.ts';
import type { Change, Edit, ElementEdit, TokenEdit } from './edit.ts';

const change = (from: string, to: string, more: Partial<Change> = {}): Change => ({
  prop: 'padding-top',
  from,
  to,
  ...more,
});

const why = (c: Change, classes: string) => {
  const answer = swapOf(c, classes);
  return 'refused' in answer ? answer.refused : null;
};

describe('a change that is a direct swap', () => {
  it.each([
    ['pt-2', 'pt-4', 'padding-top'],
    ['md:p-2', 'md:p-6', 'padding-top'],
    ['text-sm', 'text-base', 'font-size'],
    ['bg-brand/50', 'bg-brand/30', 'background-color'],
    ['bg-brand/50', 'bg-brand', 'background-color'],
    ['p-3', 'p-4', 'padding-top'],
    ['fs-4', 'fs-3', 'font-size'],
    ['rounded', 'rounded-lg', 'border-radius'],
    ['-mt-2', 'mt-2', 'margin-top'],
    ['w-full', 'w-1/2', 'width'],
    ['p-2.5', 'p-3', 'padding-top'],
    ['justify-content-start', 'justify-content-center', 'justify-content'],
    ['items-start', 'items-center', 'align-items'],
    ['gap-x-2', 'gap-x-4', 'gap'],
    ['p-gutter', 'p-4', 'padding-top'],
  ])('%s to %s', (from, to, prop) => {
    expect(swapOf(change(from, to, { prop }), `card ${from}\n flex`)).toEqual({ swap: { from, to } });
  });

  it("is one at a device's range where both classes carry it", () => {
    const scoped = { breakpoint: 'Tablet', media: '(min-width: 768px)' };
    expect(why(change('md:p-2', 'md:p-4', scoped), 'p-1 md:p-2')).toBeNull();
  });

  it('is one for the base class though a variant is in force where it was made', () => {
    expect(why(change('p-2', 'p-4', { overriddenBy: 'md:p-6' }), 'p-2 md:p-6')).toBeNull();
  });
});

describe('a change that is Claude’s', () => {
  it.each([
    ['a CSS value, so a class would be added', change('12px', 'pt-4'), 'card', 'value'],
    ['a class the element does not have', change('p-2', 'p-4'), 'card p-20', 'value'],
    ['an important class, which the scale names without its mark', change('p-2', 'p-4'), '!p-2', 'value'],
    ['a class it has twice', change('p-2', 'p-4'), 'p-2 card p-2', 'repeated'],
    ['a new class it already has', change('p-2', 'p-4'), 'p-2 p-4', 'present'],
    ['the same class', change('p-2', 'p-2'), 'p-2', 'present'],
    ['a broader class', change('py-3', 'pt-4'), 'py-3', 'utility'],
    ["SPEC's own example", change('p-3', 'pt-4'), 'p-3', 'utility'],
    ['one axis for both', change('gap-x-2', 'gap-4'), 'gap-x-2', 'utility'],
    ['one corner for all', change('rounded-t-lg', 'rounded-lg'), 'rounded-t-lg', 'utility'],
    ['another display', change('hidden', 'flex'), 'hidden', 'utility'],
    ['important for not', change('!p-2', 'p-4'), '!p-2', 'utility'],
    ['a size that sets the line height', change('text-sm/6', 'text-lg', { prop: 'font-size' }), 'text-sm/6', 'utility'],
    ['another variant', change('p-2', 'md:p-4'), 'p-2', 'variant'],
    ['a variant dropped', change('md:p-2', 'p-4'), 'md:p-2', 'variant'],
    ['an arbitrary value', change('pt-2', 'pt-[13px]'), 'pt-2', 'arbitrary'],
    ['a variable', change('bg-red-500', 'bg-(--surface)'), 'bg-red-500', 'arbitrary'],
    ['off the scale', change('pt-2', 'pt-3', { offScale: true }), 'pt-2', 'offScale'],
    ['an arbitrary class to a named one', change('pt-[13px]', 'pt-4'), 'pt-[13px]', 'charset'],
    ['two classes', change('p-2', 'p-4 m-2'), 'p-2', 'severalClasses'],
    ['a class over 80 characters', change('p-2', `p-${'4'.repeat(80)}`), 'p-2', 'charset'],
  ] as const)('%s', (_name, c, classes, reason) => {
    expect(why(c, classes)).toBe(reason);
    expect(NOT_A_SWAP[reason]).toBeTruthy();
  });

  it("is Bootstrap's CSS value at one device, though the element has a class of that name", () => {
    const media = '(max-width: 767.98px)';
    expect(why(change('row', 'row-reverse', { prop: 'flex-direction', media }), 'row')).toBe('variant');
  });
});

describe('CLASS_TOKEN', () => {
  it.each(['p"', "p'", 'p`', 'p$', 'p{', 'p<', 'p>', 'p\\', 'p;', 'p=', 'p&', 'p\n', 'p q', 'pé', ''])(
    'takes nothing that could leave a quoted list: %j',
    (text) => expect(CLASS_TOKEN.test(text)).toBe(false),
  );
});

describe('sameUtility', () => {
  it('goes by the variant and what is set', () => {
    expect(sameUtility('md:p-2', 'md:p-4')).toBe(true);
    expect(sameUtility('md:p-2', 'lg:p-4')).toBe(false);
    expect(sameUtility('p-2', 'px-4')).toBe(false);
    expect(sameUtility('rounded-sm', 'rounded')).toBe(true);
  });
});

const element = { source: null, page: '/', selector: '.card', classes: 'card pt-2 text-sm', text: '', html: '<div>' };
const edit = (changes: Change[], css: ElementEdit['css'] = 'tailwind'): ElementEdit => ({
  id: 'e1',
  framework: 'react',
  css,
  element,
  changes,
  status: 'pending',
});
const size = change('text-sm', 'text-lg', { prop: 'font-size' });

describe('an edit', () => {
  it('is the swaps of all its changes', () => {
    expect(swapsOf(edit([change('pt-2', 'pt-4'), size]))).toEqual({
      swaps: [
        { from: 'pt-2', to: 'pt-4' },
        { from: 'text-sm', to: 'text-lg' },
      ],
    });
  });

  it("is Claude's whole when one change is", () => {
    expect(swapsOf(edit([size, change('pt-2', 'pt-[13px]')]))).toEqual({ refused: 'arbitrary' });
  });

  it("is Claude's when two changes touch one class", () => {
    expect(swapsOf(edit([change('pt-2', 'pt-4'), change('pt-2', 'pt-6')]))).toEqual({ refused: 'clash' });
  });

  it("is Claude's with no framework, where a class can share a value's name", () => {
    const inline = { ...edit([change('inline', 'inline-block', { prop: 'display' })], 'none') };
    inline.element = { ...element, classes: 'inline' };
    expect(swapsOf(inline)).toEqual({ refused: 'framework' });
  });

  it("is Claude's when it is a token's", () => {
    const token: TokenEdit = {
      id: 't1',
      framework: 'react',
      css: 'tailwind',
      status: 'pending',
      token: { name: '--brand' },
      changes: [{ prop: '--brand', from: 'red', to: 'blue' }],
    };
    expect(swapsOf(token)).toEqual({ refused: 'token' });
  });
});

describe('border and shadow classes', () => {
  it('swaps one width for another and one shadow size for another, and nothing that sets something else', () => {
    expect(sameUtility('border', 'border-4')).toBe(true);
    expect(sameUtility('md:shadow-sm', 'md:shadow-lg')).toBe(true);
    expect(sameUtility('shadow', 'shadow-none')).toBe(true);
    for (const [a, b] of [
      ['border-2', 'border-red-500'],
      ['border-t-2', 'border-4'],
      ['border-red-500', 'border-blue-500'],
      ['border-solid', 'border-2'],
      ['shadow-md', 'shadow-red-500'],
    ])
      expect(sameUtility(a, b)).toBe(false);
  });
});

describe('an edit kept to one instance of a component', () => {
  const componentReach = { name: 'Button', file: 'src/ui/Button.tsx', line: 3, reach: 'one' as const };

  it('is not a swap: writing the class would change every one', () => {
    const one = { ...edit([change('pt-2', 'pt-4')]), componentReach } as Edit;
    expect(swapsOf(one)).toEqual({ refused: 'oneOnly' });
    expect(NOT_A_SWAP.oneOnly).toContain('change every one');
  });

  it('is one where it goes to every instance', () => {
    const every = { ...edit([change('pt-2', 'pt-4')]), componentReach: { ...componentReach, reach: 'every' } } as Edit;
    expect('swaps' in swapsOf(every)).toBe(true);
  });
});

describe('a radius that takes more than one class', () => {
  it.each([
    ['rounded-lg rounded-tl-none', 'rounded-lg'],
    ['rounded-lg', 'rounded-lg rounded-tl-none'],
  ])('is Claude’s: %s to %s', (from, to) => {
    expect(why(change(from, to, { prop: 'border-radius' }), `card ${from}`)).toBe('severalClasses');
    expect(NOT_A_SWAP.severalClasses).toBe('it takes more than one class');
  });
});
