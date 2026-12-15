import { useReducer } from 'react';
import { keptNext, keptText, NOTHING_KEPT } from './keptBoard.ts';
import { useServerEvent } from './serverEvents.ts';

/** What to tell the person about a board file that couldn't be read while running, and how to dismiss it. */
export interface KeptNotice {
  text: string;
  dismiss: () => void;
}

/** Hear of a board file the canvas can't read (`keptBoard.ts`); every open tab hears, as for a board changed outside. */
export function useKeptBoard(enabled: boolean): KeptNotice | null {
  const [state, send] = useReducer(keptNext, NOTHING_KEPT);
  useServerEvent('board-unreadable', () => send({ type: 'unreadable' }), enabled);
  useServerEvent('board-kept', (data) => send({ type: 'kept', data }), enabled);
  useServerEvent('board-changed', () => send({ type: 'changed' }), enabled);
  const text = keptText(state);
  return text === null ? null : { text, dismiss: () => send({ type: 'dismiss' }) };
}
