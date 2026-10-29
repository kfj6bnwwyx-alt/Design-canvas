import { CHANNEL, isEnvelope, type ShellMessage } from '../shared/protocol.ts';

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
  const listen = (e: MessageEvent) => {
    if (e.source !== window.parent || !isShellOrigin(e.origin, location.hostname, shellPort)) return;
    if (!isEnvelope<ShellMessage>(e.data) || e.data.type !== 'welcome') return;
    window.removeEventListener('message', listen);
    onWelcome(e.origin);
  };
  window.addEventListener('message', listen);
  window.parent.postMessage({ channel: CHANNEL, type: 'hello' }, '*');
}
