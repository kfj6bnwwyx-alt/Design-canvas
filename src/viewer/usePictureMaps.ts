import { useMemo, useSyncExternalStore } from 'react';
import { MapLoader } from './pictureMap.ts';

/** The files of elements beside the board's pictures, read as they're wanted; re-renders when one arrives. */
export function usePictureMaps(): MapLoader {
  const loader = useMemo(() => new MapLoader(), []);
  useSyncExternalStore(loader.subscribe, loader.version);
  return loader;
}
