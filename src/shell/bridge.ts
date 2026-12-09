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
  /** The screen was sent to another page: what the page it's leaving says is stale, until the new one says hello. */
  leaving: (frameId: string) => void;
}

/** How long a screen sent elsewhere ignores its old page, in ms: a page that never arrives (a download) mustn't mute it. */
const LEAVING = 15_000;
const isStale = (since: number | undefined) => since !== undefined && Date.now() - since < LEAVING;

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
  // Screens sent elsewhere, and when: the page they're leaving can go on talking (a timer that moves its address).
  const sentAway = useRef(new Map<string, number>());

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
        sentAway.current.delete(id);
        shown.current.set(id, e.origin);
        send(id, { type: 'welcome' });
      } else if (!isStale(sentAway.current.get(id))) handler.current(id, msg, e.origin);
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
  const leaving = useCallback((frameId: string) => void sentAway.current.set(frameId, Date.now()), []);
  const welcome = useCallback((frameId: string) => send(frameId, { type: 'welcome' }), [send]);

  // One object for the shell's lifetime: effects that depend on it must not re-run every render.
  return useMemo(() => ({ register, send, iframe, welcome, leaving }), [register, send, iframe, welcome, leaving]);
}
