import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentStatuses, STATUS_FADE } from './agentStatuses.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function statuses() {
  const shown: (string | null)[] = [];
  const s = new AgentStatuses((latest) => shown.push(latest?.text ?? null));
  return { s, shown, say: (asker: string, text: string) => s.set(asker, { text }) };
}

describe('what everyone says they are doing', () => {
  it('shows the latest said, and a run ending brings back the session’s', () => {
    const { s, shown, say } = statuses();
    say('session', 'Reading the header');
    say('run:r1', 'Working on it');
    s.set('run:r1', null);
    expect(shown).toEqual(['Reading the header', 'Working on it', 'Reading the header']);
    expect(s.latest()).toEqual({ text: 'Reading the header' });
    s.set('session', null);
    expect(s.latest()).toBeNull();
  });

  it('says nothing of one that goes while a later one is shown', () => {
    const { s, shown, say } = statuses();
    say('run:r1', 'One');
    say('run:r2', 'Two');
    s.set('run:r1', null);
    expect(shown).toEqual(['One', 'Two']);
  });

  it('fades each by itself, a minute after it was last said', () => {
    const { s, shown, say } = statuses();
    say('session', 'Reading');
    vi.advanceTimersByTime(STATUS_FADE / 2);
    say('run:r1', 'Working');
    vi.advanceTimersByTime(STATUS_FADE / 2);
    s.set('run:r1', null);
    // The session's faded meanwhile, so it isn't brought back.
    expect(shown).toEqual(['Reading', 'Working', null]);
    say('session', 'Reading on');
    vi.advanceTimersByTime(STATUS_FADE - 1);
    expect(s.latest()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(s.latest()).toBeNull();
  });

  it('has everyone’s, and tells of each change though the latest stays the same', () => {
    const any = vi.fn();
    const s = new AgentStatuses(() => {}, any);
    s.set('session', { text: 'Reading' });
    s.set('run:r1', { text: 'Working' });
    expect(s.all()).toEqual([
      { asker: 'session', status: { text: 'Reading' } },
      { asker: 'run:r1', status: { text: 'Working' } },
    ]);
    s.set('session', null);
    expect(s.latest()).toEqual({ text: 'Working' });
    expect(any).toHaveBeenCalledTimes(3);
  });

  it('takes a malformed one for none', () => {
    const { s, say } = statuses();
    say('session', 'Reading');
    say('session', '  ');
    expect(s.latest()).toBeNull();
  });
});
