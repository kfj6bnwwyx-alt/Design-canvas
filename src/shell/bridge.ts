import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CHANNEL, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { useLatest } from './useLatest.ts';

export interface Inspectors {
  /** Ref callback for each frame's iframe. */
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  send: (frameId: string, msg: ShellMessage) => void;
  iframe: (frameId: string) => HTMLIFrameElement | undefined;
  /** Switch a frame's inspector on, e.g. when its page loads (it also asks with `hello`). */
  welcome: (frameId: string) => void;
}

/**
 * postMessage links to the inspectors running inside every canvas frame. The
 * frames are the app's origin (`appOrigin`), not the shell's: messages go only
 * there and are taken only from there. An inspector says `hello` and starts
 * once the shell answers `welcome`.
 */
export function useInspectors(
  appOrigin: string | null,
  onMessage: (frameId: string, msg: InspectorMessage) => void,
): Inspectors {
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const handler = useLatest(onMessage);
  const origin = useLatest(appOrigin);

  const send = useCallback(
    (frameId: string, msg: ShellMessage) => {
      if (!origin.current) return;
      frames.current.get(frameId)?.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, origin.current);
    },
    [origin],
  );

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!appOrigin || e.origin !== appOrigin || !isEnvelope<InspectorMessage>(e.data)) return;
      for (const [id, el] of frames.current) {
        if (el.contentWindow !== e.source) continue;
        if (e.data.type === 'hello') send(id, { type: 'welcome' });
        else handler.current(id, e.data);
        return;
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [handler, appOrigin, send]);

  const register = useCallback((frameId: string, el: HTMLIFrameElement | null) => {
    if (el) frames.current.set(frameId, el);
    else frames.current.delete(frameId);
  }, []);

  const iframe = useCallback((frameId: string) => frames.current.get(frameId), []);
  const welcome = useCallback((frameId: string) => send(frameId, { type: 'welcome' }), [send]);

  // One object for the shell's lifetime: effects that depend on it must not re-run every render.
  return useMemo(() => ({ register, send, iframe, welcome }), [register, send, iframe, welcome]);
}
