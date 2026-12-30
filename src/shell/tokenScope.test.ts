import { expect, it } from 'vitest';
import { colorUses, scoped, sizeUses } from './tokenScope.ts';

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
