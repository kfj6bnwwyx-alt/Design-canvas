import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

/** A cookie as a browser is given one. */
export interface VisitorCookie {
  name: string;
  value: string;
}

/**
 * The mark the canvas's own headless browser carries, so that the proxy of a site on another machine lends it none of
 * the cookies the person signed in with: its pictures go to a model. A cookie, not a header set on requests, since the
 * browser then sends it to this machine alone, wherever a page redirects, and with a socket too. Nothing else can know
 * the value, and all it does is take something away.
 */
export class VisitorMark {
  readonly cookie: VisitorCookie = { name: 'canvas-visitor', value: crypto.randomUUID() };

  isOn({ cookie = '' }: IncomingHttpHeaders): boolean {
    const { name, value } = this.cookie;
    return cookie.split(/;\s*/).includes(`${name}=${value}`);
  }
}
