import { describe, expect, it } from 'vitest';
import { colorSections, colorUses, scoped, sizeUses } from './tokenScope.ts';

it.each([
  ['--radius-control', ['radius']],
  ['--border-radius', ['radius']],
  ['--bs-border-radius-lg', ['radius']],
  ['--cardRadius', ['radius']],
  ['--space4', ['space']],
  ['--card-pad', ['space']],
  ['--spacing', ['space']],
  ['--spacing-text', ['space']],
  ['--text-lg', ['text']],
  ['--text-lg--line-height', ['leading']],
  ['--font-size-sm', ['text']],
  ['--lineHeight', ['leading']],
  ['--border-1', ['border']],
  ['--field-text-gap', ['space', 'text']],
  ['--font-weight-bold', []],
  ['--letter-spacing', []],
  ['--tracking-tight', []],
  ['--step-2', []],
  ['--context', []],
])('a size called %s is for %j', (name, uses) => expect(sizeUses(name)).toEqual(uses));

it.each([
  ['--color-text', ['text']],
  ['--card-foreground', ['text']],
  ['--on-surface', ['text']],
  ['--color-background', ['fill']],
  ['--surface-2', ['fill']],
  ['--divider', ['border']],
  ['--border-surface', ['fill', 'border']],
  ['--brand', []],
  ['--online', []],
])('a colour called %s is for %j', (name, uses) => expect(colorUses(name)).toEqual(uses));

const c = (name: string, value = '8px') => ({ name, value });

it('puts the tokens a radius field fits first, and keeps the order in each group', () => {
  const part = { ...c('--panel-radius'), part: '.card' };
  expect(scoped([c('--gap'), c('--radius-2'), part, c('--step-1')], 'border-radius')).toEqual({
    title: 'Radius',
    fits: [c('--radius-2'), part],
    otherTitle: 'Other sizes',
    others: [c('--gap'), c('--step-1')],
    raw: [],
  });
});

it('takes one corner’s radius as a radius', () => {
  expect(scoped([c('--gap'), c('--radius-2')], 'border-top-left-radius')?.title).toBe('Radius');
});

it('leaves the list as one where nothing fits, everything does, or the field has no use', () => {
  expect(scoped([c('--gap')], 'border-radius')).toBeNull();
  expect(scoped([c('--gap')], 'padding-top')).toBeNull();
  expect(scoped([c('--gap'), c('--radius-2')], 'width')).toBeNull();
  expect(scoped([c('--gap'), c('--radius-2')], undefined)).toBeNull();
});

it('groups colours the same way', () => {
  const out = scoped([c('--brand', '#111'), c('--surface', '#fff')], 'background-color');
  expect(out?.title).toBe('Background colours');
  expect(out?.fits.map((t) => t.name)).toEqual(['--surface']);
  expect(out?.otherTitle).toBe('Other colours');
});

const layered = [
  { name: '--radius-control', value: '8px', pointsAt: '--radius-8' },
  { name: '--radius-8', value: '8px', usedBy: ['--radius-control'] },
  { name: '--gap', value: '8px' },
];
const namesOf = (s: ReturnType<typeof scoped>) => s && [s.fits, s.raw, s.others].map((list) => list.map((t) => t.name));

it('takes the raw values that fit out of those that fit and the rest', () => {
  expect(namesOf(scoped(layered, 'border-radius'))).toEqual([['--radius-control'], ['--radius-8'], ['--gap']]);
  expect(namesOf(scoped(layered.slice(0, 2), 'border-radius'))).toEqual([['--radius-control'], ['--radius-8'], []]);
});

it('takes a raw value whose name says nothing by what points at it', () => {
  const list = [
    { name: '--size-8', value: '8px', usedBy: ['--radius-control'] },
    { name: '--radius-control', value: '8px', pointsAt: '--size-8' },
    { name: '--gap', value: '8px' },
  ];
  expect(namesOf(scoped(list, 'border-radius'))).toEqual([['--radius-control'], ['--size-8'], ['--gap']]);
  expect(namesOf(scoped(list, 'padding-top'))).toEqual([['--gap'], [], ['--size-8', '--radius-control']]);
});

it('lists raw values as the ones that fit where nothing else does', () => {
  const list = [
    { name: '--radius-8', value: '8px', usedBy: ['--card'] },
    { name: '--gap', value: '8px' },
  ];
  expect(namesOf(scoped(list, 'border-radius'))).toEqual([['--radius-8'], [], ['--gap']]);
});

describe('a colour field that no token is named for', () => {
  const raw = { name: '--clay-500', value: '#cd6f49', usedBy: ['--action'] };
  const action = { name: '--action', value: '#cd6f49', pointsAt: '--clay-500' };
  const ink = { name: '--ink', value: '#000' };

  it('lists the raw values last', () => {
    expect(scoped([raw, action, ink], 'color')).toEqual({
      title: 'Colours',
      fits: [action, ink],
      raw: [raw],
      otherTitle: 'Other colours',
      others: [],
    });
  });

  it('stays one list with no raw value, or with nothing but them, and for a size field', () => {
    expect(scoped([action, ink], 'color')).toBeNull();
    expect(scoped([raw], 'color')).toBeNull();
    expect(scoped([raw, action, ink], 'padding-top')).toBeNull();
  });
});

describe('a token the element’s page doesn’t declare', () => {
  const near = { name: '--radius-near', value: '4px' };
  const far = { name: '--radius-far', value: '8px', elsewhere: true as const };
  const other = { name: '--gap', value: '2px' };

  it('is never among the ones that fit', () => {
    const groups = scoped([near, other, far], 'border-radius');
    expect(groups?.fits).toEqual([near]);
    expect(groups?.others).toEqual([other, far]);
  });

  it('leaves one list where only such a token would fit', () => {
    expect(scoped([other, far], 'border-radius')).toBeNull();
  });
});

describe('the headings a colour list is in', () => {
  const far = { name: '--far', value: '#111', elsewhere: true as const };
  const raw = { name: '--clay', value: '#cd6f49', usedBy: ['--action'] };
  const action = { name: '--action', value: '#cd6f49', pointsAt: '--clay' };
  const names = (list: Parameters<typeof scoped>[0]) => {
    const groups = scoped(list, 'color');
    return groups && colorSections(groups).map((s) => [s.title, s.rows.map((c) => c.name)]);
  };

  it('puts this page’s raw values before another page’s tokens', () => {
    expect(names([action, raw, far])).toEqual([
      ['Colours', ['--action']],
      ['Used by other tokens', ['--clay']],
      ['Other pages', ['--far']],
    ]);
  });

  it('does so under a field’s own heading too', () => {
    const text = { name: '--text', value: '#000' };
    const rawText = { name: '--text-raw', value: '#000', usedBy: ['--text-x'] };
    expect(names([text, action, raw, rawText, far])?.map((s) => s[0])).toEqual([
      'Text colours',
      'Other colours',
      'Used by other tokens',
      'Other pages',
    ]);
  });
});
