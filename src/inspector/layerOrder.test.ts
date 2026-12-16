import { describe, expect, it } from 'vitest';
import { importLayerName, LayerOrder, layerBlockName, layerStatementNames, UNLAYERED } from './layerOrder.ts';

describe('the order of cascade layers', () => {
  it('places a layer where its name first appears, whether a statement or a block names it', () => {
    const layers = new LayerOrder();
    // `@layer reset, base;` then `@layer base { }`, `@layer reset { }`, `@layer extra { }`.
    layers.enter(UNLAYERED, 'reset');
    layers.enter(UNLAYERED, 'base');
    expect(layers.enter(UNLAYERED, 'base').order).toEqual([1]);
    expect(layers.enter(UNLAYERED, 'reset').order).toEqual([0]);
    expect(layers.enter(UNLAYERED, 'extra').order).toEqual([2]);
  });

  it('names a nested layer inside its parent, written either way', () => {
    const layers = new LayerOrder();
    const a = layers.enter(UNLAYERED, 'a');
    const inner = layers.enter(a, 'b');
    expect(inner.names).toEqual(['a', 'a.b']);
    expect(layers.enter(UNLAYERED, 'a.b')).toEqual(inner);
    // `b` alone, outside `a`, is another layer.
    expect(layers.enter(UNLAYERED, 'b').names).toEqual(['b']);
    expect(layers.enter(UNLAYERED, 'b').order).not.toEqual(inner.order.slice(1));
  });

  it('makes every unnamed layer a layer of its own', () => {
    const layers = new LayerOrder();
    const first = layers.enter(UNLAYERED, '');
    const second = layers.enter(UNLAYERED, '');
    expect(first.order[0]).toBeLessThan(second.order[0]);
  });
});

describe('what a rule says about layers', () => {
  it('reads an @layer block’s name, and no keyframes’ or plain rule’s', () => {
    expect(layerBlockName({ name: 'base', cssRules: [] })).toBe('base');
    expect(layerBlockName({ name: '', cssRules: [] })).toBe('');
    expect(layerBlockName({ name: 'spin', cssRules: [], type: 7 })).toBeNull();
    expect(layerBlockName({ name: 'x' })).toBeNull();
    expect(layerBlockName({ cssRules: [] })).toBeNull();
  });

  it('reads an @layer statement’s names', () => {
    expect(layerStatementNames({ nameList: ['a', 'b.c'] })).toEqual(['a', 'b.c']);
    expect(layerStatementNames({ name: 'a', cssRules: [] })).toBeNull();
    expect(layerStatementNames({ nameList: 'a' })).toBeNull();
  });

  it('reads the layer an @import puts its sheet in', () => {
    expect(importLayerName({ layerName: 'vendor' })).toBe('vendor');
    expect(importLayerName({ layerName: '' })).toBe('');
    expect(importLayerName({ layerName: null })).toBeNull();
    expect(importLayerName({})).toBeNull();
  });
});
