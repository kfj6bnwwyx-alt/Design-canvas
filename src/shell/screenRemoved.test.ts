// @vitest-environment happy-dom
// That the board's own hooks are what the list (screenLife.ts) is handed when a screen leaves the board. The hooks beside
// it are stood in for: what they do has tests of its own.
import { afterEach, expect, it, vi } from 'vitest';
import { snapshotTrail } from './snapshotTrail.ts';
import { renderHook } from './testRender.ts';
import { useBoardUndo } from './useBoardShell.ts';
import { useResting } from './useResting.ts';

vi.mock('./useResting.ts', () => ({ useResting: vi.fn() }));
vi.mock('./useBoardHistory.ts', () => ({
  useBoardHistory: () => ({ history: {}, draftText: {}, pageMoved: () => {} }),
}));
vi.mock('./useNewScreen.ts', () => ({ useNewScreen: () => ({}) }));
vi.mock('./docRenaming.ts', () => ({ useDocRenaming: () => ({}), useTypingLetGo: () => {} }));

afterEach(() => snapshotTrail.forget('f1'));

it('a screen that has left the board is let go of by every hook that holds something for it, and by the stores', () => {
  const said: string[] = [];
  const forgets = (name: string) => (id: string) => void said.push(`${name} ${id}`);
  const options = {
    base: { boards: { forget: forgets('sizes') }, camera: {}, inspectors: { forget: forgets('inspectors') } },
    chosen: { selection: {}, status: { forget: forgets('status') }, screens: {} },
    actions: {},
    editing: { edits: {}, sentEdits: {}, tokenReads: { forget: forgets('tokenReads') } },
    docs: {},
    claude: { runs: {} },
    ui: { setPointerOver: (id: string, ...on: boolean[]) => said.push(`pointer ${id} ${on.join(' ')}`) },
    config: {},
    talk: { working: { pageLoaded: forgets('working') }, commentFlow: { pageLoaded: forgets('pins') } },
    counting: 0,
    say: () => {},
  };
  const { unmount } = renderHook(() => useBoardUndo(options as unknown as Parameters<typeof useBoardUndo>[0]));
  snapshotTrail.followed('f1', '/a', '/b');

  vi.mocked(useResting).mock.lastCall?.[0].removed('f1');
  expect(said).toEqual([
    'pointer f1 false false',
    'status f1',
    'sizes f1',
    'pins f1',
    'working f1',
    'tokenReads f1',
    'inspectors f1',
  ]);
  expect(snapshotTrail.backTo('f1', '/b')).toBeNull();
  unmount();
});
