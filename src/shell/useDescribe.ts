import { useRef } from 'react';
import type { ElementSnapshot, InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';

const DESCRIBE_TIMEOUT = 2000;

export type Described = Extract<InspectorMessage, { type: 'described' }>;

/** Asking a screen what's at a selector right now, and the handler for its replies. */
export function useDescribe(inspectors: Inspectors) {
  const waiting = useRef(new Map<string, (m: Described) => void>());
  const seq = useRef(0);

  /** Null if there's no such element, or the screen didn't answer. */
  const snapshotOf = (frameId: string, selector: string) =>
    new Promise<ElementSnapshot | null>((resolve) => {
      const requestId = `d${++seq.current}`;
      const timer = setTimeout(() => {
        waiting.current.delete(requestId);
        resolve(null);
      }, DESCRIBE_TIMEOUT);
      waiting.current.set(requestId, (m) => {
        clearTimeout(timer);
        resolve(m.element);
      });
      const msg: ShellMessage = { type: 'describe', requestId, selector };
      inspectors.send(frameId, msg);
    });

  const onDescribed = (msg: Described) => {
    waiting.current.get(msg.requestId)?.(msg);
    waiting.current.delete(msg.requestId);
  };

  return { snapshotOf, onDescribed };
}
