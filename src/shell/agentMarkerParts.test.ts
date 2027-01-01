// @vitest-environment happy-dom
// Each of Claude's markers fails by itself, in where it goes as in what it draws.
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board } from '../model/board.ts';
import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { AgentMarkers } from './AgentPresence.tsx';
import { PinRectStore } from './pins.ts';
import { broken } from './testParts.ts';
import { render } from './testRender.ts';

vi.mock('./agent.ts', async (actual) => {
  const agent = await actual<typeof import('./agent.ts')>();
  const { broken: failing } = await import('./testParts.ts');
  return {
    ...agent,
    markersOf: (_turns: Turn[], _status: AgentStatus | null, sayings: AgentSaying[]) =>
      sayings.map((status) => ({
        key: status.text,
        get label() {
          if (failing.has(status.text)) throw new Error('no label');
          return status.text;
        },
        status,
      })),
    markerAt: (status: AgentStatus) => {
      if (failing.has(`place ${status.text}`)) throw new Error('nowhere');
      return { x: 0, y: 0 };
    },
  };
});

const sayings = ['one', 'two', 'three'].map((text) => ({ text, page: '/' })) as unknown as AgentSaying[];
const markers = () =>
  createElement(AgentMarkers, {
    status: null,
    sayings,
    turns: [],
    board: { frames: [], notes: [], connectors: [] } as Board,
    sizes: {},
    rects: new PinRectStore(),
  });

describe('one of Claude’s markers failing', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    broken.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(['one', 'place one'])('%s: leaves the others, and says nothing on the board', (name) => {
    broken.add(name);
    const { host, unmount } = render(markers());
    expect([...host.querySelectorAll('.agent-marker')].map((el) => el.textContent)).toEqual(['two', 'three']);
    expect(host.textContent).toBe('twothree');
    unmount();
  });
});
