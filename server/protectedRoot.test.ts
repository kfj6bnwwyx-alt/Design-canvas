import { describe, expect, it } from 'vitest';
import { isProtectedRoot } from './protectedRoot.ts';

describe('isProtectedRoot', () => {
  it('is true for the home folder and a filesystem root', () => {
    expect(isProtectedRoot('/home/me', '/home/me')).toBe(true);
    expect(isProtectedRoot('/home/me/', '/home/me')).toBe(true);
    expect(isProtectedRoot('/', '/home/me')).toBe(true);
  });

  it('is false for a project folder, inside the home folder or not', () => {
    expect(isProtectedRoot('/home/me/app', '/home/me')).toBe(false);
    expect(isProtectedRoot('/srv/app', '/home/me')).toBe(false);
  });
});
