import { useSyncExternalStore } from 'react';
import { missingFonts, missingText } from './missingFonts.ts';

/** On a draft's name bar: that a font it uses didn't load, so that it isn't judged by letters it wasn't meant to have. */
export function FontMark({ frameId }: { frameId: string }) {
  const fonts = useSyncExternalStore(missingFonts.subscribe, () => missingFonts.of(frameId));
  if (!fonts) return null;
  return (
    <span className="device-nofont" title={missingText(fonts)}>
      Font missing
    </span>
  );
}
