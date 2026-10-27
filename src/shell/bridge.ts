import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { CHANNEL, isEnvelope, type InspectorMessage, type ShellMessage } from '../shared/protocol.ts';

/** postMessage link to the inspector running inside the canvas iframe. */
export function useInspector(
  frame: RefObject<HTMLIFrameElement | null>,
  onMessage: (msg: InspectorMessage) => void,
): (msg: ShellMessage) => void {
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== location.origin) return;
      if (isEnvelope<InspectorMessage>(e.data)) handler.current(e.data);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [frame]);

  return useCallback(
    (msg: ShellMessage) => frame.current?.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, location.origin),
    [frame],
  );
}
