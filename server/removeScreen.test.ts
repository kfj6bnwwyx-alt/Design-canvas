import { describe, expect, it } from 'vitest';
import { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import type { EventStream } from './events.ts';

const screen = (name: string, frameId: string, more = {}) => ({
  name,
  kind: 'screen',
  page: '/orders',
  device: 'Laptop',
  frameId,
  ...more,
});

/** A canvas with these names on its board, whose tab drops the screen an event names. */
function canvas(names: Record<string, unknown>[]) {
  const sent: unknown[] = [];
  let claude: ClaudeOnCanvas;
  const events = {
    listeners: 1,
    hasTab: () => true,
    send: (_type: string, data: { frameId?: string }) => {
      sent.push(data);
      claude.reportNames({ names: names.filter((n) => data.frameId && n.frameId !== data.frameId) });
    },
  } as unknown as EventStream;
  claude = new ClaudeOnCanvas(events);
  claude.reportNames({ names });
  return { claude, sent };
}

const TWINS = [screen('Orders · /orders · Laptop', 'a'), screen('Orders · /orders · Laptop (2)', 'b')];

describe('removing one screen by its name', () => {
  it('takes only that one of two twins', async () => {
    const { claude, sent } = canvas(TWINS);
    expect(await claude.removeScreens({ name: 'Orders · /orders · Laptop (2)' })).toBeNull();
    expect(sent).toEqual([{ page: '/orders', frameId: 'b' }]);
    expect(claude.names().map((n) => n.frameId)).toEqual(['a']);
  });

  it('refuses a name no screen has, a variant, a ready screen and the last one', async () => {
    const odd = [screen('Roomy', 'v', { variant: true }), screen('Done', 'r', { ready: true }), screen('Plain', 'p')];
    const { claude, sent } = canvas(odd);
    expect(await claude.removeScreens({ name: 'Nothing' })).toContain('list_screens');
    expect(await claude.removeScreens({ name: 'Roomy' })).toContain('Variants stay');
    expect(await claude.removeScreens({ name: 'Done' })).toContain('ready for dev');
    expect(await canvas([odd[2]]).claude.removeScreens({ name: 'Plain' })).toContain('keep one');
    expect(await claude.removeScreens({})).toContain('page or name');
    expect(sent).toEqual([]);
  });
});
