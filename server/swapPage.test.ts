import { describe, expect, it } from 'vitest';
import { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import type { EventStream } from './events.ts';

const FROM = '/__canvas-draft/checkout';
const WAIT = 30;

/** A canvas whose events stream someone holds open, and what they do on hearing of a swap. */
function canvas(hears: (claude: ClaudeOnCanvas, id: string) => void = () => {}, listeners = 1) {
  const sent: unknown[] = [];
  let claude: ClaudeOnCanvas;
  const events = {
    listeners,
    hasTab: () => true,
    send: (type: string, data: { requestId: string }) => {
      sent.push([type, data]);
      hears(claude, data.requestId);
    },
  } as unknown as EventStream;
  claude = new ClaudeOnCanvas(events, undefined, undefined, WAIT);
  return { claude, sent };
}

describe('having a board show the built page where a draft was', () => {
  it('is done once a tab that took it says so, and only one tab may take it', async () => {
    const won: Promise<boolean>[] = [];
    const { claude, sent } = canvas((c, requestId) => {
      won.push(c.outcomes.claim(requestId, 'a'), c.outcomes.claim(requestId, 'b'));
      c.outcomes.report({ requestId });
    });
    expect(await claude.swapPage(FROM, '/checkout')).toBeNull();
    expect(await Promise.all(won)).toEqual([true, false]);
    expect(sent).toEqual([['swap-page', { from: FROM, to: '/checkout', requestId: 'o1' }]]);
  });

  it('isn’t done because something holds the events stream open: with no answer it says nothing was changed', async () => {
    expect(await canvas().claude.swapPage(FROM, '/checkout')).toContain('nothing was changed');
  });

  it('is asked of nobody while no canvas is open', async () => {
    const { claude, sent } = canvas(() => {}, 0);
    expect(await claude.swapPage(FROM, '/checkout')).toContain('not open');
    expect(sent).toEqual([]);
  });

  it('doesn’t claim nothing changed when a tab took it and went quiet', async () => {
    const { claude } = canvas((c, id) => void c.outcomes.claim(id, 'a'));
    const why = await claude.swapPage(FROM, '/checkout');
    expect(why).toContain('never said');
    expect(why).not.toContain('nothing was changed');
  });

  it('says why a tab couldn’t', async () => {
    const { claude } = canvas((c, requestId) => void c.outcomes.report({ requestId, error: 'still opening' }));
    expect(await claude.swapPage(FROM, '/checkout')).toBe('still opening');
  });
});
