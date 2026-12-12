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
  it('names the agent that was asked, Claude when none is recorded', () => {
    const asked: ActivityEvent = { ...base, event: 'asked', thread: 't1' };
    expect(describeEvent({ ...asked, agent: 'Codex' })).toBe('Ana asked Codex about a thread');
    expect(describeEvent({ ...asked, event: 'unasked', agent: 'Devin' })).toBe(
      'Ana stopped asking Devin about a thread',
    );
    expect(describeEvent({ ...asked, event: 'unasked' })).toBe('Ana stopped asking Claude about a thread');
    expect(describeEvent({ ...asked, event: 'replied', agent: 'Codex' })).toBe('Ana replied');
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
    expect(parseActivity({ ...base, agent: 'Codex' })?.agent).toBe('Codex');
    expect(parseActivity({ ...base, agent: 7 })).toBeNull();
  });
});
