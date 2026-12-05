import { useEffect, useMemo } from 'react';
import type { ShellMessage } from '../shared/protocol.ts';
import type { Links } from './screenLinks.ts';
import { ScreenChoice } from './viewerFocus.ts';
import { viewerWheel } from './viewerWheel.ts';

/**
 * Tells the screens which one the viewer has chosen (viewerFocus.ts), again whenever the linked screens change, since a
 * page that reloaded starts unchosen; and keeps the viewer's wheel telling the chosen one when the board is wheeled, so
 * a pan carries on across it.
 */
export function useViewerFocus(chosen: string | null, send: (screen: string, msg: ShellMessage) => void, links: Links) {
  const choice = useMemo(() => new ScreenChoice(), []);
  useEffect(() => {
    // `links` is read so a screen that links later is told too.
    void links;
    choice.tell(chosen, (screen, focused) => send(screen, { type: 'set-focus', focused }));
    viewerWheel.focus(chosen, (id) => send(id, { type: 'board-wheel' }));
  }, [choice, chosen, send, links]);
}
