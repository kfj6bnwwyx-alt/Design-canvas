import { describe, expect, it } from 'vitest';
import { ago } from './CommentsPanel.tsx';

describe('ago', () => {
  const now = Date.parse('2026-10-29T12:00:00Z');
  it('reads as now, minutes, hours, then the date', () => {
    expect(ago('2026-10-29T11:59:30Z', now)).toBe('now');
    expect(ago('2026-10-29T11:55:00Z', now)).toBe('5m');
    expect(ago('2026-10-29T09:00:00Z', now)).toBe('3h');
    expect(ago('2026-10-20T09:00:00Z', now)).toMatch(/Oct|20/);
    expect(ago('not a date', now)).toBe('');
  });
});
