// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeOverride } from './theme.ts';

beforeEach(() => {
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeOverride', () => {
  it('turns a class theme on and off, then restores the page as it was', () => {
    document.documentElement.className = 'dark';
    const t = new ThemeOverride();
    const theme = { kind: 'class' as const, className: 'dark' };
    t.set(theme, 'light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    t.set(theme, 'dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    t.set(theme, 'light');
    t.set(theme, null);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('sets an attribute theme and removes it again when the page had none', () => {
    const t = new ThemeOverride();
    const theme = { kind: 'attribute' as const, name: 'data-theme', values: ['dark', 'dim'] };
    t.set(theme, 'dim');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dim');
    t.set(theme, null);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
});
