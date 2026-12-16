import { describe, expect, it } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { selectEdit } from './selectEdit.ts';

const t = {
  frameId: 'f',
  elementId: 'el_1',
  edit: { element: { selector: 'main > p', text: 'Hi', html: '<p>Hi</p>' } },
} as unknown as Parameters<typeof selectEdit>[0];

function doors(resting: boolean) {
  const log: string[] = [];
  let live!: () => void;
  return {
    log,
    open: () => live(),
    d: {
      send: (_: string, m: ShellMessage) => void log.push(m.type),
      showsSnapshot: () => resting,
      whenLive: () => {
        log.push('wake');
        return new Promise<void>((r) => {
          live = r;
        });
      },
    },
  };
}

describe('choosing an edit in the list', () => {
  it('selects by id in a live screen', () => {
    const x = doors(false);
    selectEdit(t, x.d);
    expect(x.log).toEqual(['select']);
  });

  it('wakes a resting screen first, then selects by the edit’s anchor', async () => {
    const x = doors(true);
    selectEdit(t, x.d);
    expect(x.log).toEqual(['wake']);
    x.open();
    await Promise.resolve();
    expect(x.log).toEqual(['wake', 'select-anchored']);
  });
});
