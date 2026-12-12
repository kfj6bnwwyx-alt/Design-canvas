import { describe, expect, it } from 'vitest';
import { type ActivityEvent, describeEvent, parseActivity } from './activity.ts';

const base: ActivityEvent = {
  at: '2026-01-01T10:00:00.000Z',
  who: { kind: 'person', name: 'Ana' },
  event: 'ready',
  page: '/checkout',
  selector: '',
  text: 'Checkout',
  changes: '',
};

describe('describeEvent', () => {
  it('says a screen was signed off or taken back', () => {
    expect(describeEvent({ ...base, screen: 'f1' })).toBe('Ana marked a screen ready for dev');
    expect(describeEvent({ ...base, screen: 'f1', event: 'unready' })).toBe('Ana took a screen off ready for dev');
  });
  it('still describes edits and threads', () => {
    expect(describeEvent({ ...base, event: 'sent', edit: 'e1', changes: 'gap 0px → 4px' })).toBe(
      'Ana sent: gap 0px → 4px',
    );
    expect(describeEvent({ ...base, event: 'asked', thread: 't1' })).toBe('Ana asked Claude about a thread');
  });
});

describe('parseActivity', () => {
  it('takes a screen event, and refuses a screen id that is not text', () => {
    expect(parseActivity({ ...base, screen: 'f1' })).not.toBeNull();
    expect(parseActivity({ ...base, screen: 4 })).toBeNull();
  });
});
