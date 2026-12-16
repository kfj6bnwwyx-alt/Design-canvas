// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InspectMode } from '../shared/protocol.ts';
import { reportLinkClicks } from './snapshotLinks.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

function setup(mode: InspectMode) {
  document.body.innerHTML = '<a id="l" href="http://localhost:4501/about">About</a><p id="p">x</p>';
  const send = vi.fn();
  const stop = reportLinkClicks(send, () => mode);
  return { send, stop };
}

/** happy-dom's events are never trusted; the check is what's under test, so a trusted one is made by hand. */
function click(el: Element, init: MouseEventInit = {}, trusted = true): Event {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  if (trusted) Object.defineProperty(e, 'isTrusted', { value: true });
  el.dispatchEvent(e);
  return e;
}

describe('links clicked in a snapshot', () => {
  it('tells the board a link the person clicked in Interact, and keeps it from going anywhere', () => {
    const { send } = setup('interact');
    const e = click(document.getElementById('l') as Element);
    expect(send).toHaveBeenCalledWith({ type: 'link-clicked', url: 'http://localhost:4501/about' });
    expect(e.defaultPrevented).toBe(true);
  });

  it('reads the address of a link a served snapshot has turned off', () => {
    document.body.innerHTML = '<a id="l" data-off-href="http://localhost:4501/team"><b id="in">Team</b></a>';
    const send = vi.fn();
    reportLinkClicks(send, () => 'interact');
    click(document.getElementById('in') as Element);
    expect(send).toHaveBeenCalledWith({ type: 'link-clicked', url: 'http://localhost:4501/team' });
  });

  it('says nothing for a click made by script', () => {
    const { send } = setup('interact');
    click(document.getElementById('l') as Element, {}, false);
    expect(send).not.toHaveBeenCalled();
  });

  it('says nothing in Inspect or Comment, where a click picks', () => {
    for (const mode of ['inspect', 'comment'] as const) {
      const { send, stop } = setup(mode);
      click(document.getElementById('l') as Element);
      expect(send).not.toHaveBeenCalled();
      stop();
    }
  });

  it('says nothing for what is not a plain click on a link', () => {
    const { send } = setup('interact');
    click(document.getElementById('p') as Element);
    click(document.getElementById('l') as Element, { ctrlKey: true });
    click(document.getElementById('l') as Element, { metaKey: true });
    click(document.getElementById('l') as Element, { button: 1 });
    expect(send).not.toHaveBeenCalled();
  });
});
