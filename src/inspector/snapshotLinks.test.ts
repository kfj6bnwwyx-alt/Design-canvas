// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { linkOf, reportLinkAt } from './snapshotLinks.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('links in a snapshot', () => {
  it('reads the address of a link', () => {
    document.body.innerHTML = '<a id="l" href="http://localhost:4501/about"><b id="in">About</b></a><p id="p">x</p>';
    expect(linkOf(document.getElementById('l'))).toBe('http://localhost:4501/about');
    expect(linkOf(document.getElementById('in'))).toBe('http://localhost:4501/about');
  });

  it('reads the address of a link a served snapshot has turned off', () => {
    document.body.innerHTML = '<a id="l" data-off-href="http://localhost:4501/team"><b id="in">Team</b></a>';
    expect(linkOf(document.getElementById('in'))).toBe('http://localhost:4501/team');
  });

  it('has none for what is not in a link', () => {
    document.body.innerHTML = '<p id="p">x</p>';
    expect(linkOf(document.getElementById('p'))).toBeNull();
    expect(linkOf(null)).toBeNull();
  });

  it('tells the board of the link at a point, and says nothing where there is none', () => {
    document.body.innerHTML = '<a id="l" data-off-href="http://localhost:4501/team">Team</a><p id="p">x</p>';
    const send = vi.fn();
    const at = (el: Element | null) => ({ elementFromPoint: () => el });
    reportLinkAt(send, 1, 1, at(document.getElementById('p')));
    reportLinkAt(send, 1, 1, at(null));
    expect(send).not.toHaveBeenCalled();
    reportLinkAt(send, 1, 1, at(document.getElementById('l')));
    expect(send).toHaveBeenCalledWith({ type: 'link-clicked', url: 'http://localhost:4501/team' });
  });
});
