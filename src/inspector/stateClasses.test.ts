import { describe, expect, it } from 'vitest';
import { isStateClass, stableClassNames } from './stateClasses.ts';

describe('isStateClass', () => {
  it('knows the classes Angular, Vue and the router toggle', () => {
    for (const c of [
      'ng-touched',
      'ng-invalid',
      'ng-star-inserted',
      'ng-tns-c12-3',
      'router-link-active',
      'v-enter-active',
      'fade-leave-to',
    ]) {
      expect(isStateClass(c), c).toBe(true);
    }
  });

  it('leaves a project’s own classes, near misses included', () => {
    for (const c of ['btn', 'active', 'ng-model-box', 'enter', 'leave-button', 'router-link', 'is-open']) {
      expect(isStateClass(c), c).toBe(false);
    }
  });
});

describe('stableClassNames', () => {
  it('keeps the order and drops the state classes and the blanks', () => {
    expect(stableClassNames('  a ng-dirty  b router-link-exact-active c ')).toEqual(['a', 'b', 'c']);
  });
});
