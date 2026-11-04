import { describe, expect, it } from 'vitest';
import { STYLE_PROPS } from '../shared/protocol.ts';
import { classesOf, normalValue, optionsOf, PROPS, sizeApplies } from './styleProps.ts';

describe('the property table', () => {
  it('has a row for every property', () => {
    expect(Object.keys(PROPS).sort()).toEqual([...STYLE_PROPS].sort());
  });

  it('offers only the values with a label', () => {
    expect(optionsOf('display').flex).toBe('Flex');
    expect(optionsOf('display').none).toBeUndefined();
    expect(Object.keys(optionsOf('font-weight'))).toHaveLength(9);
    expect(optionsOf('overflow')).toEqual({});
  });

  it('lists the classes each framework has', () => {
    expect(classesOf('display', 'tw')).toContain('hidden');
    expect(classesOf('display', 'bs')).toContain('d-none');
    expect(classesOf('justify-content', 'bs')).not.toContain('justify-normal');
  });

  it('spells a value one way', () => {
    expect(normalValue('font-weight', ' bold ')).toBe('700');
    expect(normalValue('opacity', '50%')).toBe('0.5');
    expect(normalValue('width', ' 50% ')).toBe('50%');
  });
});

describe('sizeApplies', () => {
  it('knows width and height do nothing on an inline box', () => {
    expect(sizeApplies({ tag: 'span', display: 'inline' })).toBe(false);
    expect(sizeApplies({ tag: 'span', display: 'contents' })).toBe(false);
    expect(sizeApplies({ tag: 'span', display: 'inline-block' })).toBe(true);
    expect(sizeApplies({ tag: 'div', display: 'block' })).toBe(true);
    expect(sizeApplies({ tag: 'div', display: 'flex' })).toBe(true);
  });

  it('except on the elements that are sized regardless', () => {
    expect(sizeApplies({ tag: 'img', display: 'inline' })).toBe(true);
    expect(sizeApplies({ tag: 'svg', display: 'inline' })).toBe(true);
    expect(sizeApplies({ tag: 'button', display: 'inline' })).toBe(true);
  });
});
