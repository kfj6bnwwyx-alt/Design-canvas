import { useEffect } from 'react';
import type { ShellMessage } from '../shared/protocol.ts';
import { modeFor } from './tools.ts';
import type { ViewerTool } from './viewerState.ts';

/**
 * Every linked screen in the mode of the tool in hand. Only a new tool tells them, and lets go of what they had picked:
 * a screen linking later hears its mode as it says it's ready, and mustn't cost another screen its pick.
 */
export function useToolInScreens(
  tool: ViewerTool,
  send: (screen: string, msg: ShellMessage) => void,
  linkedNow: () => Readonly<Record<string, string>>,
): void {
  useEffect(() => {
    for (const screen of Object.keys(linkedNow())) {
      send(screen, { type: 'set-mode', mode: modeFor(tool) });
      send(screen, { type: 'deselect' });
    }
  }, [tool, send, linkedNow]);
}
