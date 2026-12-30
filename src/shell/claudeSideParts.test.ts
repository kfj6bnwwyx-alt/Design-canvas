// @vitest-environment happy-dom
// Where Claude's side mounts its boundaries: the edits waiting can be sent whatever else of it fails.
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeSide } from './ClaudeSide.tsx';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';

vi.mock('./ClaudePanel.tsx', async () => {
  const { standIn } = await import('./testParts.ts');
  const { createElement: h, Fragment } = await import('react');
  const Conversation = standIn('conversation');
  return {
    ClaudePanel: ({ over, beforeMessage }: { over?: unknown; beforeMessage?: unknown }) =>
      h(Fragment, null, h(Conversation), over as never, beforeMessage as never),
  };
});
vi.mock('./ActivityList.tsx', async () => ({
  ActivityButton: () => null,
  ActivityList: (await import('./testParts.ts')).standIn('activity'),
}));
vi.mock('./RunPicker.tsx', () => ({ RunPicker: () => null }));
vi.mock('./Grabber.tsx', () => ({ Grabber: () => null }));
vi.mock('./useShownActivity.ts', () => ({ useShownActivity: () => {} }));

const send = vi.fn();
const side = () =>
  createElement(ClaudeSide, {
    shown: true,
    alone: false,
    panels: { showRight: () => {}, closeClaude: () => {} },
    claude: { runs: { approvals: [], turns: [], agents: [], agent: 'claude' }, sayings: [] },
    edits: { list: [{ elementId: 'e', edit: { id: 'x', changes: [] } }], sent: {}, held: new Set(), send },
    board: { activityView: { open: true }, activityFailed: false },
    page: '/',
  } as unknown as Parameters<typeof ClaudeSide>[0]);

describe('a part of Claude’s side failing', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockClear();
    broken.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['conversation', 'The conversation stopped working.'],
    ['activity', 'Activity stopped working.'],
  ])('%s: the edits waiting can still be sent', (part, words) => {
    broken.add(part);
    const { host, unmount } = render(side());
    expect(failures(host)).toEqual([words]);
    expect(host.querySelectorAll('.ready-edits')).toHaveLength(1);
    act(() => (host.querySelector('.ready-edits .claude-allow') as HTMLButtonElement).click());
    expect(send).toHaveBeenCalledOnce();
    unmount();
  });
});
