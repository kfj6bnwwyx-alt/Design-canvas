import { CHANNEL, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { leaveOut } from './pagePrivate.ts';

/**
 * Whether `origin` is the canvas shell: same host as this page, on the port
 * the proxy wrote into the inspector's script tag. The shell and the app are
 * separate origins, so the inspector can't look at its parent; instead only
 * the canvas can switch it on, never another site that frames the app.
 */
export function isShellOrigin(origin: string, hostname: string, shellPort: string): boolean {
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && u.hostname === hostname && u.port === shellPort;
  } catch {
    return false;
  }
}

/**
 * Say hello to the parent frame and call `onWelcome` with the shell's origin
 * when the canvas answers. The hello carries nothing, so it may go to any origin;
 * the answer is checked.
 */
export function waitForShell(shellPort: string, onWelcome: (shellOrigin: string) => void): void {
  waitForWelcome((origin) => isShellOrigin(origin, location.hostname, shellPort), onWelcome);
}

/**
 * The same hello, for any rule about which origins may answer it: the canvas's port, or the boards a tag names. What the
 * project leaves out is said first, and taken before the page is described to anyone.
 */
export function waitForWelcome(
  accept: (origin: string) => boolean,
  onWelcome: (origin: string, ticket?: string) => void,
): void {
  const listen = (e: MessageEvent) => {
    if (e.source !== window.parent || !accept(e.origin)) return;
    if (!isEnvelope<ShellMessage>(e.data)) return;
    if (e.data.type === 'leave-out') leaveOut(e.data.selectors);
    if (e.data.type !== 'welcome') return;
    window.removeEventListener('message', listen);
    if (e.data.ticket) onWelcome(e.origin, e.data.ticket);
    else onWelcome(e.origin);
  };
  window.addEventListener('message', listen);
  window.parent.postMessage({ channel: CHANNEL, type: 'hello' }, '*');
}

/** What the shell says, once it's known: only from the parent frame, on the shell's origin. */
export function listenToShell(shellOrigin: string, onMessage: (msg: ShellMessage) => void): void {
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source === window.parent && e.origin === shellOrigin && isEnvelope<ShellMessage>(e.data)) onMessage(e.data);
  });
}
