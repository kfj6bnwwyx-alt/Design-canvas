import { describe, expect, it } from 'vitest';
import type { Scope } from '../model/edits.ts';
import { cornerClasses } from './cornerClasses.ts';
import { bootstrapScale } from './scaleBootstrap.ts';
import { tailwindScale } from './scaleTailwind.ts';

const tw = tailwindScale({ version: 4 });
const tw3 = tailwindScale({ version: 3 });
const tablet: Scope = { breakpoint: 'Tablet', media: '(min-width: 768px)' };

it.each([
  ['8px', 'rounded-lg'],
  ['8px 8px 0px 0px', 'rounded-t-lg rounded-b-none'],
  ['8px 0px 0px 8px', 'rounded-l-lg rounded-r-none'],
  ['16px 8px 8px', 'rounded-lg rounded-tl-2xl'],
  ['8px 0px', 'rounded-lg rounded-tr-none rounded-bl-none'],
  ['3px 8px 8px', 'rounded-lg rounded-tl-[3px]'],
  ['var(--card-pad) 8px 8px', 'rounded-lg rounded-tl-(--card-pad)'],
])('%s is %s', (value, classes) => {
  expect(tw.describe('border-radius', value, null)).toBe(classes);
});

it('writes the share most corners have, and the others by corner', () => {
  expect(cornerClasses(['rounded-sm', 'rounded-lg', 'rounded-lg', 'rounded-xl'])).toEqual([
    'rounded-lg',
    'rounded-tl-sm',
    'rounded-bl-xl',
  ]);
});

describe('a radius with corners', () => {
  it('takes the scope’s variant on every class', () => {
    expect(tw.describe('border-radius', '16px 8px 8px', tablet)).toBe('md:rounded-lg md:rounded-tl-2xl');
  });

  it('is named as Tailwind 3 names it', () => {
    expect(tw3.describe('border-radius', '8px 4px 4px', null)).toBe('rounded rounded-tl-lg');
  });

  it('is on the scale only where every corner is', () => {
    expect(tw.onScale('border-radius', '16px 8px 8px')).toBe(true);
    expect(tw.onScale('border-radius', '3px 8px 8px')).toBe(false);
  });

  it('starts from every radius class the element has', () => {
    expect(tw.current('border-radius', 'p-2 rounded-lg rounded-tl-none', null)).toBe('rounded-lg rounded-tl-none');
    for (const cls of ['rounded-t-lg', 'rounded-ss-lg', 'rounded-(--card-pad)']) {
      expect(tw.current('border-radius', `p-2 ${cls}`, null), cls).toBe(cls);
    }
    expect(tw.current('border-radius', 'rounded-constructor', null)).toBeNull();
  });

  it('gives one class for what is in force and what passes', () => {
    const classes = 'rounded md:rounded-lg md:rounded-tl-none hover:rounded-lg hover:rounded-tl-none';
    expect(tw.inForce?.('border-radius', classes, 800)).toBe('md:rounded-lg');
    expect(tw.passing?.('border-radius', classes)).toBe('hover:rounded-lg');
  });

  it('starts from both of Bootstrap’s classes, and stays plain CSS', () => {
    expect(bootstrapScale.current('border-radius', 'card rounded rounded-top-0', null)).toBe('rounded rounded-top-0');
    expect(bootstrapScale.describe('border-radius', '0px 8px 8px', null)).toBe('0px 8px 8px');
  });
});
