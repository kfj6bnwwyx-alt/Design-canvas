import { describe, expect, it } from 'vitest';
import type { CommentAnchor } from '../../src/shared/comment.ts';
import { parseComments } from './format.ts';

const ana = { kind: 'person' as const, name: 'Ana' };
const header: CommentAnchor = {
  kind: 'element',
  page: '/orders',
  selector: '.card > .header',
  text: 'Recent orders',
  html: '<div class="header">Recent orders</div>',
  offset: { x: 0.5, y: 0.25 },
};

describe('parseComments', () => {
  it('reads a file only in its own version, skipping entries whose key and id disagree', () => {
    const t = {
      id: 't_1',
      anchor: header,
      resolved: false,
      createdAt: 'x',
      messages: [{ id: 'm', author: ana, body: 'b', createdAt: 'x' }],
    };
    expect(parseComments(JSON.stringify({ version: 1, threads: { t_1: t, t_2: t } }))).toEqual([t]);
    // Not ours to read: null, so the store keeps what it has rather than emptying.
    expect(parseComments(JSON.stringify({ version: 2, threads: { t_1: t } }))).toBeNull();
    expect(parseComments('not json')).toBeNull();
    expect(parseComments('null')).toBeNull();
  });
});
