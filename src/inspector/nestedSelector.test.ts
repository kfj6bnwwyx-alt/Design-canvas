import { describe, expect, it } from 'vitest';
import { hostSelector, nestedSelector } from './nestedSelector.ts';

describe('nestedSelector', () => {
  it('puts the parent where the & is, and takes a part with none as a descendant', () => {
    expect(nestedSelector('.card', '&:hover')).toBe(':is(.card):hover');
    expect(nestedSelector('.card', '&.on')).toBe(':is(.card).on');
    expect(nestedSelector('.card', '.title')).toBe(':is(.card) .title');
    expect(nestedSelector('.card', '> .title')).toBe(':is(.card) > .title');
    expect(nestedSelector('.a, .b', '.page &')).toBe('.page :is(.a, .b)');
  });

  it('does each part of a list, and not a comma inside a bracket', () => {
    expect(nestedSelector('.card', '&:hover, .x')).toBe(':is(.card):hover, :is(.card) .x');
    expect(nestedSelector('.card', '&:is(.a, .b)')).toBe(':is(.card):is(.a, .b)');
  });
});

describe('hostSelector', () => {
  it('reads :host, :host() and :host-context() as a question about the host itself', () => {
    expect(hostSelector(':host')).toBe(':is(*)');
    expect(hostSelector(':host(.on)')).toBe(':is(.on)');
    expect(hostSelector(':host-context(.dark)')).toBe(':is(.dark, .dark *)');
    expect(hostSelector(':host(.a), :host-context(.dark)')).toBe(':is(.a), :is(.dark, .dark *)');
  });

  it('leaves out what is about something inside the host, or can’t be read here', () => {
    for (const s of [':host .inner', ':host > p', ':host(.a):hover', ':host(.a) .b', '.plain', ':host::before'])
      expect(hostSelector(s), s).toBe('');
    expect(hostSelector(':host, :host .inner')).toBe(':is(*)');
  });
});
