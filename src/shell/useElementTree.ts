import { useEffect, useState, useSyncExternalStore } from 'react';
import type { TreeRow } from '../shared/elementTree.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import type { Size } from './camera.ts';
import { outlineInset, viewShowing } from './outlineFly.ts';
import { restingScreens } from './restingScreens.ts';
import { TreeReader, type TreeSelected } from './treeReader.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';
import type { Box } from './viewport.ts';

export interface ElementTreeApi {
  state: 'no-screen' | 'app-down' | 'reading' | 'silent' | 'ready';
  screenName: string | null;
  rows: TreeRow[];
  omitted: number;
  stopped: boolean;
  cursor: string | null;
  selectedId: string | null;
  query: string;
  setQuery: (q: string) => void;
  toggle: (id: string, open: boolean) => void;
  moveTo: (id: string) => void;
  point: (id: string | null) => void;
  pick: (id: string) => void;
}

interface Options {
  /** The screen that's selected, or that an element is selected in. */
  screen: { id: string; name: string } | null;
  appUp: boolean;
  /** Whether the Layers tab is on show. */
  showing: boolean;
  /** The element selected in that screen's page. */
  selected: TreeSelected | null;
  inspectors: Inspectors;
  camera: Pick<CameraApi, 'getView' | 'animateTo'>;
  /** The stage's size; null before it is laid out. */
  stage: () => Size | null;
  /** A pick was of an element that has gone: let go of the element selected in this screen, keeping the screen. */
  letGo: (frameId: string) => void;
}

/** The Layers tab's tree of the screen, and the handlers for what its page says (treeReader.ts does the asking). */
export function useElementTree(options: Options) {
  const { screen, appUp, showing, selected } = options;
  const latest = useLatest(options);
  const [reader] = useState(
    () =>
      new TreeReader({
        send: (frameId, msg) => latest.current.inspectors.send(frameId, msg),
        resting: restingScreens,
        letGo: (frameId) => latest.current.letGo(frameId),
        show: (box: Box) => {
          const { camera, stage } = latest.current;
          const size = stage();
          const to = size && viewShowing(camera.getView(), box, size, outlineInset());
          if (to) camera.animateTo(to);
        },
      }),
  );
  const read = useSyncExternalStore(reader.subscribe, reader.snapshot);
  useEffect(() => () => reader.look(null, null), [reader]);
  // After every render: the reader does nothing unless the screen or the selection is another.
  useEffect(() => reader.look(showing && appUp && screen ? screen.id : null, selected));

  // Until the reader has turned to the screen, what it holds is another's.
  const here = screen && read.frameId === screen.id ? read : null;
  const tree: ElementTreeApi = {
    state: !screen ? 'no-screen' : !appUp ? 'app-down' : (here?.state ?? 'reading'),
    screenName: screen?.name ?? null,
    rows: here?.rows ?? [],
    omitted: here?.omitted ?? 0,
    stopped: here?.stopped ?? false,
    cursor: here?.cursor ?? null,
    selectedId: selected?.id ?? null,
    query: read.query,
    setQuery: (q) => reader.setQuery(q),
    toggle: (id, open) => reader.toggle(id, open),
    moveTo: (id) => reader.moveTo(id),
    point: (id) => reader.point(id),
    pick: (id) => reader.pick(id),
  };
  return {
    tree,
    onTreeRead: (frameId: string, msg: Extract<InspectorMessage, { type: 'tree-read' }>) =>
      reader.answered(frameId, msg),
    onTreeChanged: (frameId: string) => reader.changed(frameId),
    /** A page (not a snapshot) loaded in a screen. */
    onPageReady: (frameId: string) => reader.ready(frameId),
    /** A page says an element is selected, other than one measured again. True when it's a row picked in the tree. */
    onSelected: (frameId: string, elementId: string) => reader.landed(frameId, elementId),
  };
}
