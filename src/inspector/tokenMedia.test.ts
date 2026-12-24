// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaDeclarations } from './tokenMedia.ts';
import { readTokenReport } from './tokens.ts';

vi.mock('./colorTokens.ts', async (original) => ({
  ...(await original<typeof import('./colorTokens.ts')>()),
  resolveColor: () => null,
}));

const page = (css: string) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
};

beforeEach(() => {
  document.head.innerHTML = '';
});
afterEach(() => {
  document.head.innerHTML = '';
});

const conditions = (name: string) => mediaDeclarations(document).get(name)?.media;
const values = (name: string) => mediaDeclarations(document).get(name)?.mediaValues;

describe('mediaDeclarations', () => {
  it('lists, for each token, the conditions of the media queries that declare it on the root again', () => {
    page(
      ':root { --a: 1; --b: 2 } @media (min-width: 5000px) { :root { --a: 9 } } @media print { html { --a: 3; --b: 4 } }',
    );
    expect(mediaDeclarations(document)).toEqual(
      new Map([
        [
          '--a',
          {
            media: ['(min-width: 5000px)', 'print'],
            mediaValues: [
              { media: '(min-width: 5000px)', declared: '9' },
              { media: 'print', declared: '3' },
            ],
          },
        ],
        ['--b', { media: ['print'], mediaValues: [{ media: 'print', declared: '4' }] }],
      ]),
    );
  });

  it('writes a query inside another with the outer one first, and names each condition once', () => {
    page(
      '@media (min-width: 1px) { @media (max-width: 9px) { :root { --a: 1 } } } @media (min-width: 1px) { :root { --a: 2 } } @media (min-width: 1px) { :root { --a: 3 } }',
    );
    expect(conditions('--a')).toEqual(['(min-width: 1px) → (max-width: 9px)', '(min-width: 1px)']);
  });

  it('leaves out a rule that isn’t the root’s, and a media query that holds no root rule', () => {
    page('@media (min-width: 1px) { .card { --a: 1 } :root { color: red } }');
    expect(mediaDeclarations(document).size).toBe(0);
  });

  it('keeps at most a few conditions for a token, so a page of breakpoints is no flood', () => {
    page(Array.from({ length: 9 }, (_, i) => `@media (min-width: ${i + 1}px) { :root { --a: ${i} } }`).join(' '));
    expect(conditions('--a')).toHaveLength(4);
  });

  it('leaves out a condition that couldn’t be carried in an edit', () => {
    page(`@media (min-width: ${'9'.repeat(200)}px) { :root { --a: 1 } }`);
    expect(mediaDeclarations(document).size).toBe(0);
  });
});

describe('what a token is declared as under a condition', () => {
  const at = '(min-width: 1px)';

  it('is the text in the rule, a reference included, and the later of two that only their order decides', () => {
    page(`@media ${at} { :root { --a: var(--b) } } @media ${at} { :root { --c: 1 } :root { --c: 2 } }`);
    expect(values('--a')).toEqual([{ media: at, declared: 'var(--b)' }]);
    expect(values('--c')).toEqual([{ media: at, declared: '2' }]);
  });

  it('isn’t said where more than their order decides, but the condition is', () => {
    page(
      `@media ${at} { :root { --a: 1; --b: 1 !important; --c: 1 } html { --a: 2; --c: 1 } :root { --b: 2 } } @media ${at} { :root { --a: 2 } }`,
    );
    expect(conditions('--a')).toEqual([at]);
    expect(values('--a')).toBeUndefined();
    expect(values('--b')).toBeUndefined();
    // Two rules that say the same come to that, whichever wins.
    expect(values('--c')).toEqual([{ media: at, declared: '1' }]);
  });

  it('isn’t said where the rule may not reach the page: another condition around it, or a body it doesn’t match', () => {
    page(`@supports (display: grid) { @media ${at} { :root { --a: 1 } } } @media ${at} { body.night { --b: 1 } }`);
    expect(conditions('--a')).toEqual([at]);
    expect(values('--a')).toBeUndefined();
    expect(conditions('--b')).toEqual([at]);
    expect(values('--b')).toBeUndefined();
    document.body.className = 'night';
    expect(values('--b')).toEqual([{ media: at, declared: '1' }]);
    document.body.className = '';
  });

  it('isn’t said for text a token can’t carry', () => {
    page(`@media ${at} { :root { --a: url("/x.png") } }`);
    expect(conditions('--a')).toEqual([at]);
    expect(values('--a')).toBeUndefined();
  });
});

describe('readTokenReport with media', () => {
  it('notes the conditions on a token the root declares, and never lists a token declared only in a query', () => {
    page(':root { --a: 1px } @media (min-width: 5000px) { :root { --a: 2px; --only: 3px } }');
    const { tokens } = readTokenReport(document);
    expect(tokens.map((t) => t.name)).toEqual(['--a']);
    expect(tokens[0].media).toEqual(['(min-width: 5000px)']);
    expect(tokens[0].mediaValues).toEqual([{ media: '(min-width: 5000px)', declared: '2px' }]);
  });

  it('has no field for a token no query declares again', () => {
    page(':root { --a: 1px }');
    expect('media' in readTokenReport(document).tokens[0]).toBe(false);
  });
});
