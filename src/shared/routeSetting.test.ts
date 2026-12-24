import { describe, expect, it } from 'vitest';
import { NONE_READ } from './routePatterns.ts';
import {
  changedLists,
  isRouteChange,
  knownFrom,
  MAX_ROUTE_ENTRIES,
  NO_ROUTE_SETTING,
  parseRouteSetting,
  settingIn,
} from './routeSetting.ts';

const many = (n: number) => Array.from({ length: n }, (_, i) => `/r${i}/:id`);

describe('parseRouteSetting', () => {
  it('takes no file for no setting, either list alone, and each route once', () => {
    expect(parseRouteSetting(null)).toEqual(NO_ROUTE_SETTING);
    expect(parseRouteSetting('{}')).toEqual(NO_ROUTE_SETTING);
    expect(parseRouteSetting('{"apart":["/orders/:id","/orders/:id"]}')).toEqual({
      apart: ['/orders/:id'],
      same: [],
      problem: null,
    });
    expect(parseRouteSetting('{"same":["/#/orders/:id"]}').same).toEqual(['/#/orders/:id']);
  });

  it('says what is wrong with one it can’t use, and goes by none of it', () => {
    for (const [text, says] of [
      ['<<<<<<< HEAD', 'isn’t JSON'],
      ['[]', 'isn’t an object'],
      ['{"apart":"/orders/:id"}', '“apart” that isn’t a list'],
      ['{"apart":["/orders/:id"],"same":["/orders/*"]}', '“/orders/*”, which isn’t a route'],
      ['{"apart":["//evil.example/:id"]}', '//evil.example/:id'],
      [JSON.stringify({ same: many(51) }), 'more than 50 routes in “same”'],
    ]) {
      const { apart, same, problem } = parseRouteSetting(text);
      expect({ apart, same }, text).toEqual({ apart: [], same: [] });
      expect(problem, text).toContain(says);
    }
  });
});

describe('changedLists', () => {
  const none = { apart: [], same: ['/a/:id'] };

  it('keeps a route apart once, and lets it go, leaving the rest', () => {
    const apart = changedLists(none, { route: '/orders/:id', as: 'apart' });
    expect(apart).toEqual({ apart: ['/orders/:id'], same: ['/a/:id'] });
    if (typeof apart === 'string') return;
    expect(changedLists(apart, { route: '/orders/:id', as: 'apart' })).toEqual(apart);
    expect(changedLists(apart, { route: '/orders/:id', as: 'shared' })).toEqual(none);
  });

  it('refuses one more than the file may hold', () => {
    const full = { apart: many(MAX_ROUTE_ENTRIES), same: [] };
    expect(changedLists(full, { route: '/orders/:id', as: 'apart' })).toContain('50 routes at most');
    expect(changedLists(full, { route: '/r0/:id', as: 'apart' })).toHaveProperty('apart');
  });

  it('is asked with a route and a known word only', () => {
    expect(isRouteChange({ route: '/orders/:id', as: 'apart' })).toBe(true);
    for (const bad of [null, {}, { route: '/orders', as: 'apart' }, { route: '/orders/:id', as: 'x' }])
      expect(isRouteChange(bad)).toBe(false);
  });
});

describe('knownFrom', () => {
  const read = { read: true, paths: ['/orders/new'], patterns: ['/orders/:id'] };

  it('is the routes read, with those kept apart', () => {
    expect(knownFrom(read)).toEqual({ paths: ['/orders/new'], patterns: ['/orders/:id'] });
    expect(knownFrom({ ...read, setting: { apart: ['/orders/:id'], same: [] } }).apart).toEqual(['/orders/:id']);
  });

  it('is none while the setting can’t be used, as the server says or as the answer shows', () => {
    expect(knownFrom({ ...read, setting: { apart: [], same: [], problem: 'Broken.' } })).toEqual(NONE_READ);
    expect(knownFrom({ ...read, setting: { apart: ['nonsense'] } })).toEqual(NONE_READ);
    expect(settingIn({ setting: { problem: 'Broken.' } }).problem).toBe('Broken.');
    expect(knownFrom(null)).toEqual(NONE_READ);
  });
});
