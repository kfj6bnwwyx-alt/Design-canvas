import { useSyncExternalStore } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { View } from '../model/viewport.ts';
import type { PinRectStore } from '../shell/pins.ts';
import { followedPins } from './followedPins.ts';
import { PinLayer } from './PinLayer.tsx';

interface Props {
  published: PublishedBoard;
  numbers: Map<string, number>;
  /** Each linked screen's page. */
  pages: Record<string, string>;
  pinRects: PinRectStore;
  view: View;
  selectedId: string | null;
  onSelect: (threadId: string) => void;
}

/** The pins, following elements as pages scroll: only this layer hears every box, as often as once a frame. */
export function FollowedPinLayer({ published, numbers, pages, pinRects, ...rest }: Props) {
  const rects = useSyncExternalStore(pinRects.subscribe, pinRects.get);
  const { spots } = followedPins(published, numbers, pages, rects);
  return <PinLayer spots={spots} {...rest} />;
}
