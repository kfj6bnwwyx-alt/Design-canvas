import { describe, expect, it } from 'vitest';
import type { Thread } from '../shared/comment.ts';
import { openCount, orderThreads } from './threadOrder.ts';

const t = (id: string, resolved: boolean): Thread => ({
  id,
  anchor: { kind: 'canvas', x: 0, y: 0 },
  resolved,
  createdAt: '2026-12-01T09:00:00Z',
  messages: [],
});

describe('orderThreads', () => {
  const numbers = new Map([
    ['t_1', 1],
    ['t_2', 2],
    ['t_3', 3],
  ]);

  it('lists open threads first and resolved ones after, each in numbered order', () => {
    const order = orderThreads([t('t_1', true), t('t_3', false), t('t_2', false)], numbers);
    expect(order.map((x) => x.id)).toEqual(['t_2', 't_3', 't_1']);
  });

  it('leaves its input alone', () => {
    const input = [t('t_2', true), t('t_1', false)];
    orderThreads(input, numbers);
    expect(input.map((x) => x.id)).toEqual(['t_2', 't_1']);
  });
});

describe('openCount', () => {
  it('counts the threads still open', () => {
    expect(openCount([t('t_1', true), t('t_2', false), t('t_3', false)])).toBe(2);
    expect(openCount([])).toBe(0);
  });
});
