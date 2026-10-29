import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CHANNEL, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { useLatest } from './useLatest.ts';

export interface Inspectors {
  /** Ref callback for each frame's iframe. */
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  send: (frameId: string, msg: ShellMessage) => void;
  iframe: (frameId: string) => HTMLIFrameElement | undefined;
}

/** postMessage links to the inspectors running inside every canvas frame. */
export function useInspectors(onMessage: (frameId: string, msg: InspectorMessage) => void): Inspectors {
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const handler = useLatest(onMessage);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin !== location.origin || !isEnvelope<InspectorMessage>(e.data)) return;
      for (const [id, el] of frames.current) {
        if (el.contentWindow === e.source) return handler.current(id, e.data);
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [handler]);

  const register = useCallback((frameId: string, el: HTMLIFrameElement | null) => {
    if (el) frames.current.set(frameId, el);
    else frames.current.delete(frameId);
  }, []);

  const send = useCallback((frameId: string, msg: ShellMessage) => {
    frames.current.get(frameId)?.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, location.origin);
  }, []);

  const iframe = useCallback((frameId: string) => frames.current.get(frameId), []);

  // One object for the shell's lifetime: effects that depend on it must not re-run every render.
  return useMemo(() => ({ register, send, iframe }), [register, send, iframe]);
}
