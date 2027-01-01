// @vitest-environment happy-dom
// Every store that holds something for a screen is in the list (screenLife.ts), and none of them remembers one that has
// left the board, so that undo brings it back as a new screen.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { reachPlace } from '../shared/componentReach.ts';
import { clickAgain } from './clickAgain.ts';
import { firstAddresses } from './firstAddresses.ts';
import { frameHearing, HEAR_WITHIN_MS } from './frameHearing.ts';
import { heldScreens } from './heldScreens.ts';
import { type InstanceCounts, instanceCounts } from './instanceCounts.ts';
import { lateMoves } from './lateMoves.ts';
import { menuPicks } from './menuPicks.ts';
import { missingFonts } from './missingFonts.ts';
import { nudges } from './nudges.ts';
import { placedInstances } from './placedInstances.ts';
import { reachCounts } from './reachStore.ts';
import { HOVER_WAKE } from './restingFacts.ts';
import { restingScreens } from './restingScreens.ts';
import { sharpener } from './restingSharpen.ts';
import { screenComments, screenKeys, screenPresses } from './screenFocus.ts';
import { screenHover } from './screenHover.ts';
import { screenParts, tellScreen } from './screenLife.ts';
import { selectionRects } from './selectionRect.ts';
import { sheetReads } from './sheetReads.ts';
import { GIVE_UP, similarCounts } from './similarCounts.ts';
import { snapshotStore } from './snapshotStore.ts';
import { snapshotTrail } from './snapshotTrail.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import { styleChanges } from './styleChanges.ts';
import { textHolds } from './textHolds.ts';

const nothing = () => {};
const HOOKS = {
  pointerLeft: nothing,
  status: { forget: nothing },
  sizes: { forget: nothing },
  pins: { pageLoaded: nothing },
  working: { pageLoaded: nothing },
  tokenReads: { forget: nothing },
  inspectors: { forget: nothing },
};
const removed = (frameId: string) => tellScreen('removed', frameId, HOOKS);

/** Stores of the shell's that hold nothing by a screen's id, or hold it for a reason of their own. */
const NOT_HERE: Record<string, string> = {
  leaveOutStore: 'the project’s one setting of what to leave out, whatever screens there are',
  // Replaced from the board on every draw.
  followedScreens: 'replaced from the board',
  screenUse: 'replaced from the board',
  // By request, each ending by itself.
  classAnswers: 'by request',
  matchReads: 'by request',
  otherReads: 'by request',
  // By page, element or edit.
  pageModules: 'by page',
  similarReaches: 'by element',
  reachStore: 'by element',
  tokenHints: 'by token',
  // About a screen, and kept on purpose.
  departures: 'about an edit’s element, kept for the tab’s session for verification to read',
  pageLoads: 'a count only ever compared with itself, which must not start again',
  // Nothing of a screen's.
  askPrefill: 'the ask box',
  boardClipboard: 'what was copied',
  boardClock: 'the time',
  cardHeights: 'by card',
  claudeDraft: 'what is typed to Claude',
  askDraft: 'what is typed to Claude',
  clickedButton: 'the button last clicked',
  clipboardSink: 'no state',
  codeChanges: 'the project’s code',
  gestures: 'the board’s own gestures',
  itemDrag: 'by drag',
  screenDraw: 'the screen being drawn',
  screenGate: 'when someone last acted',
  screenMenus: 'when a menu last opened',
  screenPointer: 'by iframe',
  shellPointer: 'where the pointer is',
  bootstrapScale: 'a class scale',
  rawCss: 'a class scale',
  broken: 'for tests',
};

/** Collections a module of the shell's keeps to itself, behind functions: none of these is by a screen. */
const KEPT_PRIVATE: Record<string, string> = {
  'classAnswers.waiting': 'by request',
  'docTyping.kept': 'by document',
  'draftCommit.commits': 'by field',
  'headingMeasure.cache': 'by text',
  'heldLetters.held': 'by key pressed',
  'pageLoads.loads': 'pageLoads, above',
  'probeSession.sessions': 'by project',
  'styleChanges.counts': 'styleChanges, in the list',
  'styleChanges.scripts': 'styleChanges, in the list',
  'styleChanges.waiting': 'by request',
};

/** What `pattern` finds in the shell's modules and the board's rules, each with its file's name. */
const inModules = (pattern: RegExp): { file: string; name: string }[] =>
  ['.', '../model'].flatMap((folder) =>
    readdirSync(join(import.meta.dirname, folder))
      .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
      .flatMap((f) =>
        [...readFileSync(join(import.meta.dirname, folder, f), 'utf8').matchAll(pattern)].map(([, name]) => ({
          file: f.replace(/\.tsx?$/, ''),
          name,
        })),
      ),
  );

/**
 * The objects the shell's modules export: `export const name = new Store()`, `= makeStore()` or `= { … }`. Read from the
 * text, so it can't see what a hook keeps in its own state or refs, a lone `let`, a type written over several lines, or
 * a private object that isn't a Map or a Set made empty (`KEPT_PRIVATE`). Those are for whoever adds one to list.
 */
const MADE = /^export const ([a-z]\w*)(?:: .+?)? =\s+(?:new \w|\w+(?:<[^(]*>)?\(|\{)/gm;
const exported = (): string[] => inModules(MADE).map(({ name }) => name);

/** Private Maps and Sets made empty, to be filled later; those who listen aside. */
const privates = (): string[] =>
  inModules(/^const (\w+)(?:: .+?)? =\s+new (?:Weak)?(?:Map|Set)(?:<.*>)?\(\);/gm)
    .filter(({ name }) => name !== 'listeners' && !/^[A-Z_]+$/.test(name))
    .map(({ file, name }) => `${file}.${name}`);

const frame = { id: 'f1', path: '/a', device: 'Laptop', x: 0, y: 0 } as FrameModel;
const edit = { elementId: 'e1', edit: { changes: [] } } as unknown as TrackedEdit;

function counted(counts: InstanceCounts): void {
  counts.start('Card', { file: 'src/Card.tsx', from: 1, to: 9, users: [] });
  const requestId = counts.ask()?.requestId ?? '';
  counts.setOutline(true);
  counts.answered('f1', {
    type: 'instances-found',
    requestId,
    count: 2,
    capped: false,
    unsure: false,
    marked: true,
    settled: false,
  });
  counts.woke('f1');
}
const countOf = (counts: InstanceCounts) => [counts.keeps('f1'), counts.holds('f1')];

/** For each store: something put in it for screen f1, and what it then says of that screen. */
const KEPT: Record<string, { put: () => void; says: () => unknown }> = {
  sheetReads: {
    put: () => sheetReads.set('f1', { cells: 1, shown: 1, waiting: 0, failed: [] }),
    says: () => sheetReads.of('f1'),
  },
  missingFonts: { put: () => missingFonts.set('f1', ['Inter']), says: () => missingFonts.of('f1') },
  textHolds: { put: () => textHolds.begin('f1'), says: () => textHolds.holds('f1') },
  heldScreens: { put: () => heldScreens.set('f1', true), says: () => heldScreens.isHeld('f1') },
  restingScreens: {
    put: () => {
      restingScreens.lastUsed.set('f1', 5);
      restingScreens.rest(['f1']);
      restingScreens.wake('f1');
      restingScreens.pageLoaded('f1');
      restingScreens.touched('f1');
    },
    says: () => [
      restingScreens.loadedAt('f1'),
      restingScreens.wokeAt('f1'),
      restingScreens.isTouched('f1'),
      restingScreens.lastUsed.get('f1'),
    ],
  },
  frameHearing: {
    put: () => {
      frameHearing.loaded('f1');
      vi.advanceTimersByTime(HEAR_WITHIN_MS);
      frameHearing.letThrough('f1', true);
    },
    says: () => [frameHearing.isDeaf('f1'), frameHearing.isLetThrough('f1')],
  },
  nudges: { put: () => nudges.set('f1', 128), says: () => nudges.get('f1') },
  sharpener: {
    put: () => {
      const cand = { id: 'f1', resting: true, waking: false, using: false, inView: true, snapshotAt: 1 };
      const look = {
        zoom: 2,
        density: 1,
        calm: { moving: () => false, visible: () => true },
        // Asked once for a page and width: a new one each time.
        keyOf: () => `${Math.random()}`,
      };
      sharpener.plan([cand as never], { ...look, now: 0 });
      sharpener.plan([cand as never], { ...look, keyOf: () => 'page', now: 1e6 });
    },
    says: () => sharpener.zoomFor('f1'),
  },
  snapshotStore: { put: () => snapshotStore.setShowing('f1', true), says: () => snapshotStore.covers('f1') },
  snapshotWindows: {
    put: () => {
      snapshotWindows.register('f1', { contentWindow: { postMessage: nothing } } as unknown as HTMLIFrameElement);
      snapshotWindows.welcomed('f1');
      snapshotWindows.ready('f1');
      snapshotWindows.followLink('f1', 1, 1);
    },
    says: () => [snapshotWindows.isReading('f1'), snapshotWindows.takeAsk('f1')],
  },
  snapshotTrail: {
    put: () => snapshotTrail.followed('f1', '/a', '/b'),
    says: () => snapshotTrail.backTo('f1', '/b'),
  },
  lateMoves: {
    put: () => lateMoves.watch('f1', '/a', () => told++),
    says: () => {
      told = 0;
      lateMoves.moved('f1', '/a', '/b');
      return told;
    },
  },
  clickAgain: { put: () => clickAgain.say('f1', { x: 1, y: 1 }), says: () => clickAgain.at('f1') },
  placedInstances: {
    put: () => {
      const said = { type: 'placed', id: 'e1', place: reachPlace(edit.edit), count: 0, capped: false, settled: true };
      placedInstances.heard('f1', '/a', said as never);
    },
    says: () => placedInstances.hasNone(edit, frame),
  },
  instanceCounts: { put: () => counted(instanceCounts), says: () => countOf(instanceCounts) },
  reachCounts: { put: () => counted(reachCounts), says: () => countOf(reachCounts) },
  similarCounts: {
    put: () => {
      similarCounts.start({ kind: 'element', frameId: 'f2', el: { id: 'e', likeness: {} } } as never);
      const requestId = similarCounts.ask()?.requestId ?? '';
      similarCounts.answered(
        'f1',
        { type: 'similar-found', requestId, count: 3, capped: false, settled: false },
        false,
      );
      similarCounts.woke('f1');
      similarCounts.follow('f1');
    },
    says: () => {
      const now = Date.now() + GIVE_UP;
      const { count } = similarCounts.count('f1', { now, appUp: true, isResting: () => false });
      return [count, similarCounts.holds('f1'), similarCounts.following()];
    },
  },
  screenKeys: {
    put: () => {
      const page = document.body.appendChild(document.createElement('iframe'));
      page.focus();
      Object.defineProperty(document, 'activeElement', { value: page, configurable: true });
      screenKeys.keyed('f1', page, 5);
      Reflect.deleteProperty(document, 'activeElement');
      page.remove();
    },
    says: () => screenKeys.last('f1'),
  },
  screenPresses: { put: () => screenPresses.chose('f1', 5), says: () => screenPresses.last },
  screenComments: { put: () => screenComments.chose('f1', 5), says: () => screenComments.last },
  screenHover: {
    put: () => {
      screenHover.over(null);
      screenHover.over('f1');
    },
    // Whether the pointer resting there is still about to wake it.
    says: () => {
      const wake = vi.spyOn(restingScreens, 'wake').mockClear();
      vi.advanceTimersByTime(HOVER_WAKE);
      return wake.mock.calls.length;
    },
  },
  selectionRects: {
    put: () => selectionRects.measured('f1', 'e1', { x: 0, y: 0, width: 1, height: 1 }),
    says: () => selectionRects.get(),
  },
  styleChanges: {
    put: () => styleChanges.set('f1', 3, 5),
    says: () => [styleChanges.count('f1'), styleChanges.scriptAt('f1')],
  },
  menuPicks: {
    put: () => menuPicks.wait('f1', { id: 'e1' } as never, nothing),
    says: () => menuPicks.taken('f1', { type: 'selected', element: { id: 'e1' } } as never) !== null,
  },
};
/** What each part of the list holds for a screen, in the list's order, and what lets go of it besides the screen going. */
const HOLDS: [name: string, holds: string, also: ('loaded' | 'leaving')[]][] = [
  ['sheetReads', 'what a component sheet’s page said of its cells', ['loaded']],
  ['missingFonts', 'the fonts a page is drawn without', ['loaded']],
  ['pointer', 'whether the pointer is on its page and selection', ['loaded']],
  ['textHolds', 'typing in place, and a load that waits for it', ['loaded']],
  ['heldScreens', 'the pause mark', ['loaded', 'leaving']],
  ['status', 'connected, the page’s title, previews with no element', ['loaded', 'leaving']],
  ['restingScreens', 'at rest or waking, and when it loaded, woke and was used', ['loaded']],
  ['frameHearing', 'whether an inspector answers, and Use anyway', ['loaded']],
  ['sizes', 'its animated size, fitted height, dialog and watch', ['loaded']],
  ['pins', 'the pins it was told of, and their boxes', ['loaded']],
  ['working', 'the marks it was told of', ['loaded']],
  ['nudges', 'the taller window its page is asked with', []],
  ['tokenReads', 'what its page left out of its tokens, and those on part of it', []],
  ['inspectors', 'that it was sent elsewhere', []],
  ['styleChanges', 'its page’s count of stylesheet changes', []],
  ['snapshotStore', 'snapshots on their way, and when it last sent one', []],
  ['snapshotWindows', 'its snapshots’ frames, and what was asked of them', []],
  ['snapshotTrail', 'the way back, which outlives a load on purpose', []],
  ['sharpener', 'the zoom its pictures are drawn for', []],
  ['lateMoves', 'where it was, for a page that moves itself late', []],
  ['firstAddresses', 'the wait for where it ends up', []],
  ['clickAgain', 'the line that says to click again', []],
  ['placedInstances', 'whether its page has any of an edited component', []],
  ['instanceCounts', 'its count of a component', []],
  ['reachCounts', 'its count of an edit’s component', []],
  ['similarCounts', 'its count for Show similar', []],
  ['screenKeys', 'the last key in it', []],
  ['screenPresses', 'the last press, if in it', []],
  ['screenComments', 'the last click for a comment, if in it', []],
  ['screenHover', 'the pointer resting on it', []],
  ['selectionRects', 'the box of the element picked in it', []],
  ['boardWheel', 'its wheel budget, and a scroll it keeps', []],
  ['menuPicks', 'a menu row waiting for its page', []],
];
/** Put there and looked for in tests of their own. */
const ELSEWHERE = ['firstAddresses', 'boardWheel'];
/** What the shell's hooks hold in state of their own: each hook's `forget` is tested with it. */
const IN_HOOKS = ['pointer', 'status', 'sizes', 'pins', 'working', 'tokenReads', 'inspectors'];
let told = 0;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  removed('f1');
  for (const counts of [instanceCounts, reachCounts, similarCounts]) counts.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the list of what is kept for a screen', () => {
  const listed = screenParts().map((p) => p.name);

  it('has every store the shell exports, but those named here with why not', () => {
    const known = new Set([...listed, ...Object.keys(NOT_HERE)]);
    expect(exported().filter((name) => !known.has(name))).toEqual([]);
  });

  it('has every Map and Set a module keeps to itself, or it is named here', () => {
    expect(privates().sort()).toEqual(Object.keys(KEPT_PRIVATE).sort());
  });

  it('names only what there is', () => {
    const there = new Set(exported());
    expect([...listed, ...Object.keys(NOT_HERE)].filter((n) => !there.has(n) && !IN_HOOKS.includes(n))).toEqual([]);
    expect(listed.filter((n) => n in NOT_HERE)).toEqual([]);
  });

  it('does at each moment what it says here, in this order', () => {
    const every = { pageLoaded: nothing, disconnected: nothing, forget: nothing };
    const hooks = { pointerLeft: nothing, status: every, sizes: every, pins: every, working: every };
    const parts = screenParts({ ...hooks, tokenReads: every, inspectors: every });
    const does = parts.map(({ name, on }) => [name, (['loaded', 'leaving'] as const).filter((m) => on[m])]);
    expect(does).toEqual(HOLDS.map(([name, , also]) => [name, also]));
  });

  it('lets each go as the screen leaves the board, and each is looked at here', () => {
    expect(screenParts(HOOKS).filter((p) => !p.on.removed)).toEqual([]);
    expect([...Object.keys(KEPT), ...ELSEWHERE, ...IN_HOOKS].sort()).toEqual([...listed].sort());
  });
});

describe('a screen taken off the board', () => {
  it.each(Object.keys(KEPT))('is not remembered by %s', (name) => {
    const { put, says } = KEPT[name];
    const before = says();
    put();
    expect(says()).not.toEqual(before);
    put();
    removed('f1');
    expect(says()).toEqual(before);
  });

  it('is no concern of the others’', () => {
    snapshotTrail.followed('f2', '/a', '/b');
    screenPresses.chose('f2', 5);
    selectionRects.measured('f2', 'e1', { x: 0, y: 0, width: 1, height: 1 });
    removed('f1');
    expect(snapshotTrail.backTo('f2', '/b')).toBe('/a');
    expect(screenPresses.last?.frameId).toBe('f2');
    expect(selectionRects.get()?.frameId).toBe('f2');
    removed('f2');
  });

  it('closes nothing that a press anywhere closes: nobody pressed', () => {
    const heard = vi.fn();
    const stop = screenPresses.subscribe(heard);
    screenPresses.chose('f1', 5);
    heard.mockClear();
    removed('f1');
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it('is not said to be silent later, by the wait for its last load', () => {
    const silent = vi.fn();
    frameHearing.onSilent(silent);
    frameHearing.loaded('f1');
    removed('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).not.toHaveBeenCalled();
    expect(frameHearing.isDeaf('f1')).toBe(false);
  });

  it('ends the wait for where it ends up', async () => {
    const done = vi.fn();
    void firstAddresses.settled('f1').then(done);
    removed('f1');
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledOnce();
  });
});

describe('a screen brought back by undo', () => {
  it('has a page that loads for the first time, not one the dev server loaded again', () => {
    const before = restingScreens.staleSince();
    vi.advanceTimersByTime(1000);
    restingScreens.pageLoaded('f1');
    removed('f1');
    restingScreens.pageLoaded('f1');
    expect(restingScreens.staleSince()).toBe(before);
  });

  it('with a page no inspector answers in is said to be deaf, whatever answered before', () => {
    frameHearing.heard('f1');
    removed('f1');
    frameHearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(frameHearing.isDeaf('f1')).toBe(true);
  });
});
