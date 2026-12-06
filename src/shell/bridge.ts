import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CHANNEL, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { type FrameOrigins, isFrameOrigin } from './frameOrigins.ts';
import { parseInspectorMessage } from './inspectorParse.ts';
import { useLatest } from './useLatest.ts';

export interface Inspectors {
  /** Ref callback for each frame's iframe. */
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  send: (frameId: string, msg: ShellMessage) => void;
  iframe: (frameId: string) => HTMLIFrameElement | undefined;
  /** Switch a frame's inspector on, e.g. when its page loads (it also asks with `hello`). */
  welcome: (frameId: string) => void;
}

/** Which frame a message came from. */
function frameOf(frames: Map<string, HTMLIFrameElement>, source: MessageEventSource | null): string | undefined {
  for (const [id, el] of frames) if (el.contentWindow === source) return id;
  return undefined;
}

/**
 * postMessage links to the inspectors running inside every canvas frame. The
 * frames are the app's origin or the drafts', not the shell's: messages are only
 * taken from those, and go only to the one a frame is showing, as far as it's
 * said. An inspector says `hello` and starts once the shell answers `welcome`.
 */
export function useInspectors(
  origins: FrameOrigins | null,
  /** `from` is the origin the browser says sent it, which a page can't forge. */
  onMessage: (frameId: string, msg: InspectorMessage, from: string) => void,
): Inspectors {
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const handler = useLatest(onMessage);
  // What each frame last said hello from: a screen can move between the app and a draft.
  const shown = useRef(new Map<string, string>());

  const send = useCallback((frameId: string, msg: ShellMessage) => {
    const el = frames.current.get(frameId);
    if (!el) return;
    // Until its inspector has said hello there's no page of ours to hear it, and a window that hasn't reached its page
    // yet is still the blank one, in the canvas's own origin: the browser would say so in the console. Only the welcome
    // for a load goes ahead of that, to where the screen was sent.
    const target = shown.current.get(frameId) ?? (msg.type === 'welcome' ? new URL(el.src).origin : undefined);
    if (!target) return;
    el.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, target);
  }, []);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!origins || !isFrameOrigin(origins, e.origin) || !isEnvelope<unknown>(e.data)) return;
      const msg = parseInspectorMessage(e.data);
      const id = msg && frameOf(frames.current, e.source);
      if (!msg || !id) return;
      if (msg.type === 'hello') {
        shown.current.set(id, e.origin);
        send(id, { type: 'welcome' });
      } else handler.current(id, msg, e.origin);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [handler, origins, send]);

  const register = useCallback((frameId: string, el: HTMLIFrameElement | null) => {
    if (el) frames.current.set(frameId, el);
    else {
      frames.current.delete(frameId);
      shown.current.delete(frameId);
    }
  }, []);

  const iframe = useCallback((frameId: string) => frames.current.get(frameId), []);
  const welcome = useCallback((frameId: string) => send(frameId, { type: 'welcome' }), [send]);

  // One object for the shell's lifetime: effects that depend on it must not re-run every render.
  return useMemo(() => ({ register, send, iframe, welcome }), [register, send, iframe, welcome]);
}
