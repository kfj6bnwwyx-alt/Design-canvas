// @vitest-environment happy-dom
// The order the shell's effects run in. React runs them in the order their hooks are called, so moving a hook to
// another place in the wiring can change what an effect finds done. Each is named by the hook the wiring calls
// (`useShell.ts` and its areas), whichever area that is in, with how many of its own ran.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { renderHook } from './testRender.ts';
import { useShell } from './useShell.ts';

const ran = vi.hoisted(() => ({ layout: [] as string[], passive: [] as string[] }));

vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>();
  /** The files that only wire hooks together. */
  const WIRING = /\/(use[A-Z]\w*Shell|useShell|useClaudeCommands)\.ts/;
  /** The hook of the wiring's that is asking for an effect, or `inline` for the wiring itself. */
  const asker = (): string => {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 50;
    const frames = (new Error().stack ?? '').split('\n').slice(3);
    Error.stackTraceLimit = limit;
    const wiring = frames.findIndex((f) => WIRING.test(f));
    if (wiring < 0) return 'outside';
    return /at (?:\w+\.)*(use\w+)/.exec(frames[wiring - 1] ?? '')?.[1] ?? 'inline';
  };
  const watched =
    (hook: typeof real.useEffect, into: string[]): typeof real.useEffect =>
    (effect, deps) => {
      const name = asker();
      hook(() => {
        into.push(name);
        return effect();
      }, deps);
    };
  return {
    ...real,
    useEffect: watched(real.useEffect, ran.passive),
    useLayoutEffect: watched(real.useLayoutEffect, ran.layout),
  };
});

/** Runs of one hook's effects as one line: `useBoard 3`. */
function grouped(names: string[]): string[] {
  const out: { name: string; n: number }[] = [];
  for (const name of names) {
    const last = out.at(-1);
    if (last?.name === name) last.n++;
    else out.push({ name, n: 1 });
  }
  return out.map(({ name, n }) => `${name} ${n}`);
}

/** What ran since last asked. */
function taken() {
  const got = { layout: grouped(ran.layout), passive: grouped(ran.passive) };
  ran.layout.length = 0;
  ran.passive.length = 0;
  return got;
}

const APP = 'http://localhost:14501';
const CONFIG = {
  target: 'http://localhost:3999',
  appPort: 14501,
  draftPort: 14502,
  project: 'order',
  person: '',
  componentsOn: true,
  direct: true,
};
const PROJECT = { framework: null, css: null, notes: [] };

const element: ElementSnapshot = {
  id: 'e1',
  tag: 'div',
  selector: 'div.card',
  classes: 'card',
  text: 'Hello',
  html: '<div class="card">Hello</div>',
  page: '/',
  styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, '1px'])) as Record<StyleProp, string>,
  display: 'block',
  rect: { x: 0, y: 0, width: 10, height: 10 },
  ancestors: ['body'],
  overridden: [],
  similar: 1,
};

/** Nothing is ever sent by this server. */
class SilentEvents extends EventTarget {
  close() {}
}

const answer = (url: string): unknown => {
  if (url.endsWith('/api/config')) return CONFIG;
  if (url.endsWith('/api/project')) return PROJECT;
  if (url.endsWith('/api/board')) return { board: null, savedAt: null };
  return null;
};

/** Time for what was fetched to be read and drawn, and for what that asks for. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
};

describe('the order the shell’s effects run in', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL('http://localhost:14500/');
    vi.stubGlobal('EventSource', SilentEvents);
    vi.stubGlobal('fetch', async (url: string) => {
      const said = answer(url);
      return new Response(JSON.stringify(said), { status: said === null ? 404 : 200 });
    });
    taken();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('on first draw, and as a screen and then an element in it is selected', async () => {
    const { result, unmount } = renderHook(useShell);
    expect(taken()).toMatchInlineSnapshot(`
      {
        "layout": [
          "useLatest 1",
          "useBlockedNotices 1",
          "usePrivateSetting 2",
          "useBoard 15",
          "useAgentStatus 1",
          "useAgentSayings 1",
          "useInspectors 1",
          "useActivity 1",
          "useComments 1",
          "useDocs 2",
          "useEditing 12",
          "useShortcuts 1",
          "useScreenFocus 2",
          "useOwner 2",
          "useClipboardEvents 1",
          "useAskClaude 3",
          "usePanels 1",
          "useComponents 2",
          "useLatest 1",
          "useComponentSheet 3",
          "useComponentOptions 1",
          "useDirectSwaps 2",
          "useDraftChanges 1",
          "useCodeChanges 1",
          "useCommentFlow 2",
          "useResting 1",
          "useBoardHistory 1",
          "useNewScreen 1",
          "useDocRenaming 1",
          "useBoardProposals 5",
          "usePointing 1",
          "useMovedCheck 2",
          "useOptionCheck 1",
          "useMakeComponent 1",
          "useLineCommands 3",
          "useSnapshotRequests 2",
          "useNoteCommands 2",
          "useHeadingCommands 2",
          "useScreenCommands 3",
          "useFitOnLoad 1",
          "useDocPlacing 2",
          "useStepThrough 6",
          "usePanelShift 3",
          "useLayersTab 1",
          "inline 1",
          "useLatest 1",
          "useBlockedNotices 1",
          "usePrivateSetting 2",
          "useBoard 15",
          "useAgentStatus 1",
          "useAgentSayings 1",
          "useInspectors 1",
          "useActivity 1",
          "useComments 1",
          "useDocs 2",
          "useEditing 12",
          "useShortcuts 1",
          "useScreenFocus 2",
          "useOwner 2",
          "useClipboardEvents 1",
          "useAskClaude 3",
          "usePanels 1",
          "useComponents 2",
          "useLatest 1",
          "useComponentSheet 3",
          "useComponentOptions 1",
          "useDirectSwaps 2",
          "useDraftChanges 1",
          "useCodeChanges 1",
          "useCommentFlow 2",
          "useResting 1",
          "useBoardHistory 1",
          "useNewScreen 1",
          "useDocRenaming 1",
          "useBoardProposals 5",
          "usePointing 1",
          "useMovedCheck 2",
          "useOptionCheck 1",
          "useMakeComponent 1",
          "useLineCommands 3",
          "useSnapshotRequests 2",
          "useNoteCommands 2",
          "useHeadingCommands 2",
          "useScreenCommands 3",
          "useFitOnLoad 1",
          "useDocPlacing 2",
          "useStepThrough 3",
          "usePanelShift 1",
          "useLayersTab 1",
          "inline 1",
        ],
        "passive": [
          "useCanvasConfig 1",
          "useUiState 2",
          "useBlockedNotices 2",
          "useTrouble 1",
          "usePrivateSetting 4",
          "useBoard 20",
          "useAgentStatus 2",
          "useAgentSayings 1",
          "useLayers 1",
          "useBoardCamera 2",
          "useInspectors 2",
          "useActivity 2",
          "useActivityView 1",
          "useComments 2",
          "useDocs 3",
          "inline 1",
          "useLeftPages 1",
          "useEditing 20",
          "useShortcuts 1",
          "useBoardReports 2",
          "useInspectorSettings 3",
          "useRefreshOnTheme 1",
          "useScreenFocus 8",
          "useDeviceWindows 1",
          "useSimilarLetGo 2",
          "useSimilar 5",
          "useOwner 3",
          "useSnapshotReading 1",
          "useClipboardEvents 1",
          "useAskClaude 3",
          "usePanels 2",
          "useComponents 4",
          "useComponentSheet 8",
          "useInstances 2",
          "useDirectSwaps 3",
          "useDraftChanges 1",
          "useCodeChanges 1",
          "useCommentFlow 5",
          "useWorking 2",
          "useResting 3",
          "useBoardHistory 7",
          "useTypingLetGo 1",
          "useDocRenaming 1",
          "useBoardProposals 4",
          "useComponentReach 5",
          "useMovedCheck 3",
          "useOptionCheck 3",
          "useMakeComponent 11",
          "useLineCommands 2",
          "useSnapshotRequests 1",
          "useNoteCommands 1",
          "useHeadingCommands 1",
          "useScreenCommands 2",
          "useFitOnLoad 2",
          "useDocPlacing 2",
          "useStepThrough 3",
          "usePanelShift 2",
          "useLayersTab 2",
          "inline 1",
          "useEditing 1",
          "usePanels 1",
          "useComponentSheet 1",
          "useComponentReach 1",
          "useMakeComponent 2",
          "useLayersTab 1",
        ],
      }
    `);

    await settle();
    const frame = result.current.ready?.active;
    if (!frame) throw new Error('No board was drawn');
    taken();
    act(() => result.current.domains.selection.selectItem({ kind: 'frame', id: frame.id }));
    expect(result.current.domains.selection.canvasSel).toEqual({ kind: 'frame', id: frame.id });
    expect(taken()).toMatchInlineSnapshot(`
      {
        "layout": [
          "useLatest 1",
          "useBlockedNotices 1",
          "usePrivateSetting 2",
          "useBoard 15",
          "useAgentStatus 1",
          "useAgentSayings 1",
          "useInspectors 1",
          "useActivity 1",
          "useComments 1",
          "useDocs 2",
          "useEditing 12",
          "useShortcuts 1",
          "useScreenFocus 2",
          "useOwner 2",
          "useClipboardEvents 1",
          "useAskClaude 3",
          "usePanels 1",
          "useComponents 2",
          "useLatest 1",
          "useComponentSheet 3",
          "useComponentOptions 1",
          "useDirectSwaps 2",
          "useDraftChanges 1",
          "useCodeChanges 1",
          "useCommentFlow 2",
          "useResting 1",
          "useBoardHistory 1",
          "useNewScreen 1",
          "useDocRenaming 1",
          "useBoardProposals 5",
          "usePointing 1",
          "useMovedCheck 2",
          "useOptionCheck 1",
          "useMakeComponent 1",
          "useLineCommands 3",
          "useSnapshotRequests 2",
          "useNoteCommands 2",
          "useHeadingCommands 2",
          "useScreenCommands 3",
          "useFitOnLoad 1",
          "useDocPlacing 2",
          "useStepThrough 3",
          "usePanelShift 1",
          "useLayersTab 1",
          "inline 1",
        ],
        "passive": [
          "inline 1",
          "useEditing 1",
          "useScreenFocus 1",
          "useSimilarLetGo 1",
          "useResting 1",
          "useComponentReach 1",
          "useMakeComponent 2",
          "useLayersTab 1",
        ],
      }
    `);

    // A screen's page, as far as the shell can tell: a window that messages come from and go to.
    const page = { postMessage() {} } as unknown as Window;
    const iframe = { contentWindow: page, src: `${APP}/` } as HTMLIFrameElement;
    result.current.domains.board.register(frame.id, iframe);
    const say = (msg: object) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data: { ...msg, channel: 'canvas' }, origin: APP, source: page }),
        );
      });
    say({ type: 'hello' });
    say({ type: 'ready', url: `${APP}/`, title: 'Home' });
    await settle();
    taken();
    say({ type: 'selected', element });
    expect(result.current.domains.selection.elementSel?.el.id).toBe('e1');
    expect(taken()).toMatchInlineSnapshot(`
      {
        "layout": [
          "useLatest 1",
          "useBlockedNotices 1",
          "usePrivateSetting 2",
          "useBoard 15",
          "useAgentStatus 1",
          "useAgentSayings 1",
          "useInspectors 1",
          "useActivity 1",
          "useComments 1",
          "useDocs 2",
          "useEditing 12",
          "useShortcuts 1",
          "useScreenFocus 2",
          "useOwner 2",
          "useClipboardEvents 1",
          "useAskClaude 3",
          "usePanels 1",
          "useComponents 2",
          "useLatest 1",
          "useComponentSheet 3",
          "useComponentOptions 1",
          "useDirectSwaps 2",
          "useDraftChanges 1",
          "useCodeChanges 1",
          "useCommentFlow 2",
          "useResting 1",
          "useBoardHistory 1",
          "useNewScreen 1",
          "useDocRenaming 1",
          "useBoardProposals 5",
          "usePointing 1",
          "useMovedCheck 2",
          "useOptionCheck 1",
          "useMakeComponent 1",
          "useLineCommands 3",
          "useSnapshotRequests 2",
          "useNoteCommands 2",
          "useHeadingCommands 2",
          "useScreenCommands 3",
          "useFitOnLoad 1",
          "useDocPlacing 2",
          "useStepThrough 3",
          "usePanelShift 1",
          "useLayersTab 1",
          "inline 1",
        ],
        "passive": [
          "inline 1",
          "useEditing 2",
          "useBoardReports 1",
          "useSimilarLetGo 1",
          "useOwner 1",
          "usePanels 1",
          "useResting 1",
          "useComponentReach 1",
          "useMakeComponent 3",
          "useLayersTab 1",
        ],
      }
    `);
    unmount();
  });
});
