import { describe, expect, it } from 'vitest';
import {
  addNotice,
  type Blocked,
  describeBlocked,
  liveNotices,
  MAX_NOTICES,
  NOTICE_MS,
  parseBlocked,
} from './blocked.ts';

const post = (path: string): Blocked => ({ kind: 'http', method: 'POST', path });

describe('addNotice', () => {
  it('adds new requests newest last', () => {
    const list = addNotice(addNotice([], post('/a'), 1), post('/b'), 2);
    expect(list.map((n) => [n.path, n.count, n.at])).toEqual([
      ['/a', 1, 1],
      ['/b', 1, 2],
    ]);
  });

  it('counts repeats of the same request and moves it to the end', () => {
    let list = addNotice([], post('/a'), 1);
    list = addNotice(list, post('/b'), 2);
    list = addNotice(list, post('/a'), 3);
    expect(list.map((n) => [n.path, n.count, n.at])).toEqual([
      ['/b', 1, 2],
      ['/a', 2, 3],
    ]);
  });

  it('treats a different method on the same path as a different request', () => {
    const list = addNotice(addNotice([], post('/a'), 1), { kind: 'http', method: 'DELETE', path: '/a' }, 2);
    expect(list).toHaveLength(2);
  });

  it('keeps only the newest few', () => {
    let list = addNotice([], post('/0'), 0);
    for (let i = 1; i < 6; i++) list = addNotice(list, post(`/${i}`), i);
    expect(list.map((n) => n.path)).toEqual(['/3', '/4', '/5']);
    expect(list).toHaveLength(MAX_NOTICES);
  });
});

describe('liveNotices', () => {
  it('drops notices once their time is up', () => {
    const list = addNotice(addNotice([], post('/old'), 0), post('/new'), 5000);
    expect(liveNotices(list, NOTICE_MS + 1).map((n) => n.path)).toEqual(['/new']);
  });
});

describe('parseBlocked', () => {
  it('accepts the server shape and rejects anything else', () => {
    expect(parseBlocked({ kind: 'websocket', method: 'GET', path: '/socket' })).toEqual({
      kind: 'websocket',
      method: 'GET',
      path: '/socket',
    });
    expect(parseBlocked({ kind: 'ftp', method: 'GET', path: '/' })).toBeNull();
    expect(parseBlocked({ kind: 'http', method: 1, path: '/' })).toBeNull();
    expect(parseBlocked(null)).toBeNull();
  });
});

describe('describeBlocked', () => {
  it('names the method, or websocket', () => {
    expect(describeBlocked(post('/api/orders'))).toBe('POST /api/orders');
    expect(describeBlocked({ kind: 'websocket', method: 'GET', path: '/socket' })).toBe('websocket /socket');
  });
});
