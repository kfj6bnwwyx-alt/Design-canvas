import { describe, expect, it } from 'vitest';
import {
  addTo,
  cleanName,
  namePrefix,
  nameProblem,
  newTokenFormat,
  pointerValue,
  pointTargets,
  type TokenHome,
} from './newToken.ts';
import type { TokenRow } from './tokenRows.ts';

const row = (name: string, value: string, more: Partial<TokenRow> = {}): TokenRow => ({
  name,
  value,
  original: value,
  group: 'colors',
  edited: false,
  ...more,
});

const home = (rows: TokenRow[], more: Partial<TokenHome> = {}): TokenHome => ({ rows, files: {}, ...more });

describe('the format a new colour starts in', () => {
  it('is the one most colour tokens are written in', () => {
    expect(newTokenFormat(home([row('--a', '#111111'), row('--b', '#222222'), row('--c', 'oklch(0.5 0 0)')]))).toBe(
      'hex',
    );
    expect(
      newTokenFormat(home([row('--a', '#111111'), row('--b', 'oklch(0.5 0 0)'), row('--c', 'oklch(1 0 0)')])),
    ).toBe('oklch');
  });

  it('is the first listed one on a tie, and OKLCH with no colour token', () => {
    expect(newTokenFormat(home([row('--a', 'hsl(0 0% 0%)'), row('--b', '#222222')]))).toBe('hsl');
    expect(newTokenFormat(home([]))).toBe('oklch');
    expect(newTokenFormat(home([row('--gap', '8px', { group: 'sizes' })]))).toBe('oklch');
  });

  it('leaves a token that points at another out of the count', () => {
    const rows = [
      row('--a', '#111111'),
      row('--b', '#111111', { pointsAt: '--a' }),
      row('--c', 'oklch(1 0 0)'),
      row('--d', 'oklch(0 0 0)'),
    ];
    expect(newTokenFormat(home([...rows, row('--e', '#111111', { pointsAt: '--a' })]))).toBe('oklch');
  });

  it('goes by the project’s own tokens where it has any, over the page’s', () => {
    const rows = [row('--bs-a', '#111111'), row('--bs-b', '#222222'), row('--mine', 'oklch(0.5 0 0)')];
    expect(newTokenFormat(home(rows, { files: { '--mine': ['src/app.css'] } }))).toBe('oklch');
    expect(newTokenFormat(home(rows))).toBe('hex');
  });

  it.each([
    ['hsl', 'hsl'],
    ['rgb', 'hex'],
    ['oklch', 'oklch'],
  ] as const)('writes a whole colour where the project has %s triplets', (triplet, format) => {
    expect(newTokenFormat(home([row('--p', '222 47% 11%', { triplet, look: 'hsl(222 47% 11%)' })]))).toBe(format);
  });
});

describe('the start of a new name', () => {
  it('is --color- in Tailwind 4', () => {
    expect(namePrefix(home([row('--brand-red', '#f00'), row('--brand-blue', '#00f')], { tailwind: 4 }))).toBe(
      '--color-',
    );
  });

  it('is what more than half of the colours start with, at least two', () => {
    const rows = [row('--brand-red', '#f00'), row('--brand-blue', '#00f'), row('--ink', '#000')];
    expect(namePrefix(home(rows))).toBe('--brand-');
    expect(namePrefix(home([row('--ui-btn-bg', '#f00'), row('--ui-btn-fg', '#00f')]))).toBe('--ui-btn-');
    expect(namePrefix(home([row('--brand-red', '#f00')]))).toBe('--');
    expect(namePrefix(home([row('--brand-red', '#f00'), row('--ink', '#000')]))).toBe('--');
    expect(namePrefix(home([]))).toBe('--');
  });

  it('is never a framework’s own', () => {
    expect(namePrefix(home([row('--bs-red', '#f00'), row('--bs-blue', '#00f')]))).toBe('--');
    expect(namePrefix(home([row('--tw-a', '#f00'), row('--tw-b', '#00f')]))).toBe('--');
  });
});

it('cleans a typed name', () => {
  expect(cleanName(' clay dark ')).toBe('--clay-dark');
  expect(cleanName('--color-clay')).toBe('--color-clay');
  expect(cleanName('-clay')).toBe('--clay');
  expect(cleanName('  ')).toBe('--');
});

describe('why a name is refused', () => {
  const none = new Set<string>();
  const rows = [row('--brand', '#f00')];
  const at = home(rows, { files: { '--filed': ['a.css'] } });

  it.each([
    ['--', 'Type a name.'],
    ['--clay!', 'Use letters, numbers, - and _ only, up to 100.'],
    [`--${'a'.repeat(101)}`, 'Use letters, numbers, - and _ only, up to 100.'],
    ['--tw-clay', 'Names that start with --tw- are Tailwind’s own.'],
    ['--brand', 'There is already a token called --brand.'],
    ['--filed', 'There is already a token called --filed.'],
    ['--waiting', 'There is already a token called --waiting.'],
    ['--clay', null],
  ])('%s', (name, why) => {
    expect(nameProblem(name, at, new Set(['--waiting']))).toBe(why);
  });

  it('takes the prefix alone for no name', () => {
    expect(nameProblem('--color-', home([], { tailwind: 4 }), none)).toBe('Type a name.');
    expect(nameProblem('--brand-', home([row('--brand-a', '#f00'), row('--brand-b', '#00f')]), none)).toBe(
      'Type a name.',
    );
  });

  it.each(['--spacing', '--spacing-gutter', '--radius', '--radius-card', '--text-lead', '--leading-tight', '--shadow'])(
    'refuses %s in Tailwind 4, which reads it as something other than a colour',
    (name) => {
      expect(nameProblem(name, home([], { tailwind: 4 }), none)).toMatch(/^Tailwind reads --\w+ names as /);
      expect(nameProblem(name, home([], { tailwind: 3 }), none)).toBeNull();
    },
  );

  it.each([
    'font',
    'font-weight',
    'tracking',
    'breakpoint',
    'container',
    'inset-shadow',
    'drop-shadow',
    'text-shadow',
    'blur',
    'perspective',
    'aspect',
    'ease',
    'animate',
    'default',
  ])('refuses names in Tailwind 4’s --%s namespace, naming it', (namespace) => {
    for (const name of [`--${namespace}`, `--${namespace}-x`]) {
      expect(nameProblem(name, home([], { tailwind: 4 }), none)).toBe(
        `Tailwind reads --${namespace} names as its own, not as colours.`,
      );
      expect(nameProblem(name, home([], { tailwind: 3 }), none)).toBeNull();
    }
  });

  it.each(['--text-color-muted', '--text-decoration-color-muted'])(
    'allows %s, which Tailwind 4 reads as a colour',
    (name) => {
      expect(nameProblem(name, home([], { tailwind: 4 }), none)).toBeNull();
    },
  );

  it('keeps a name that only starts with the same letters', () => {
    expect(nameProblem('--textile', home([], { tailwind: 4 }), none)).toBeNull();
    expect(nameProblem('--color-text', home([], { tailwind: 4 }), none)).toBeNull();
  });

  it('refuses a name declared on part of the page, saying where', () => {
    const parts = [{ selector: '.card', name: '--clay', declared: '#111' }];
    expect(nameProblem('--clay', home([], { parts }), none)).toBe(
      '--clay is already declared on .card, part of the page.',
    );
  });

  it('refuses a colour Tailwind 4 has, seen on the page or not', () => {
    const v4 = home([], { tailwind: 4 });
    expect(nameProblem('--color-red-500', v4, none)).toBe('Tailwind already has --color-red-500.');
    expect(nameProblem('--color-white', v4, none)).toBe('Tailwind already has --color-white.');
    expect(nameProblem('--color-clay-500', v4, none)).toBeNull();
    expect(nameProblem('--color-red-500', home([], { tailwind: 3 }), none)).toBeNull();
  });
});

describe('the file a new token goes in', () => {
  const rows = [row('--a', '#111'), row('--b', '#222'), row('--c', '#333'), row('--gap', '8px', { group: 'sizes' })];

  it('is the one that declares the most of the colour tokens', () => {
    const files = { '--a': ['one.css'], '--b': ['two.css'], '--c': ['two.css'], '--gap': ['one.css'] };
    expect(addTo(home(rows, { files }))).toBe('two.css');
  });

  it('is the first listed on a tie, and none where no colour token is in a file', () => {
    expect(addTo(home(rows, { files: { '--a': ['one.css'], '--b': ['two.css'] } }))).toBe('one.css');
    expect(addTo(home(rows, { files: { '--gap': ['one.css'] } }))).toBeUndefined();
  });
});

describe('pointing at a token that holds numbers', () => {
  const rows = [
    row('--primary', '222 47% 11%', { triplet: 'hsl', look: 'hsl(222 47% 11%)' }),
    row('--action', '222 47% 11%', { pointsAt: '--primary' }),
    row('--clay', '#cd6f49'),
  ];

  it.each(['--primary', 'var(--action)'])('is refused for %s, following what it points at', (typed) => {
    const name = typed.replace(/^var\(|\)$/g, '');
    expect(pointerValue('--new', typed, home(rows))).toEqual({ problem: `${name} holds numbers, not a colour.` });
  });

  it('is not offered', () => {
    expect(pointTargets(home(rows))).toEqual(['--clay']);
  });
});
