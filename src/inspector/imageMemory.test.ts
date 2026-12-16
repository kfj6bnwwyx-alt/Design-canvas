import { expect, it } from 'vitest';
import { ImageMemory } from './imageMemory.ts';

it('gives back a copy that fits the room asked, and not one that does not', () => {
  const m = new ImageMemory();
  m.set('a', 'x'.repeat(100), 200);
  expect(m.get('a', 150)).toHaveLength(100);
  expect(m.get('a', 50)).toBeUndefined();
  expect(m.get('b', 50)).toBeUndefined();
});

it('remembers a failure for as much room as it failed with, and no more', () => {
  const m = new ImageMemory();
  m.set('a', null, 100);
  expect(m.get('a', 100)).toBeNull();
  expect(m.get('a', 50)).toBeNull();
  expect(m.get('a', 101)).toBeUndefined();
});

it('is bounded by how many it holds, the oldest going first', () => {
  const m = new ImageMemory(2, 1000);
  m.set('a', 'x', 10);
  m.set('b', 'x', 10);
  m.set('c', 'x', 10);
  expect(m.size).toBe(2);
  expect(m.get('a', 10)).toBeUndefined();
  expect(m.get('c', 10)).toBe('x');
});

it('is bounded by how much it holds, and never drops what it was just given', () => {
  const m = new ImageMemory(10, 100);
  m.set('a', 'x'.repeat(60), 100);
  m.set('b', 'x'.repeat(60), 100);
  expect(m.get('a', 100)).toBeUndefined();
  expect(m.get('b', 100)).toHaveLength(60);
  m.set('c', 'x'.repeat(500), 600);
  expect(m.get('c', 600)).toHaveLength(500);
  expect(m.size).toBe(1);
});
