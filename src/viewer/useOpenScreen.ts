import { useCallback, useEffect, useState } from 'react';
import type { ScreenSource } from '../shared/published.ts';
import { openAfterAsking, openAfterPress } from './openScreen.ts';

/** The screen open for use in Look, if any, which a press anywhere outside it closes. */
export function useOpenScreen(sources: Record<string, ScreenSource>) {
  const [openScreen, setOpenScreen] = useState<string | null>(null);

  // A press inside a framed page never gets here, so what arrives is a press outside the open screen.
  useEffect(() => {
    if (!openScreen) return;
    const onPress = (e: PointerEvent) => {
      const inside = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-screen-id]') : null;
      setOpenScreen((open) => openAfterPress(open, inside?.dataset.screenId ?? null));
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => window.removeEventListener('pointerdown', onPress, true);
  }, [openScreen]);

  const askToOpen = useCallback(
    (id: string) => setOpenScreen((open) => openAfterAsking(open, id, sources[id])),
    [sources],
  );
  return { openScreen, setOpenScreen, askToOpen };
}
