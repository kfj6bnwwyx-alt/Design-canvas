// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ElementRegistry } from './registry.ts';

const page = (html: string) => {
  document.body.innerHTML = html;
};
const $ = (selector: string) => document.querySelector(selector) as Element;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ElementRegistry ids', () => {
  it('gives an element the same id every time and each element its own', () => {
    page('<p id="a"></p><p id="b"></p>');
    const registry = new ElementRegistry();
    const a = registry.idOf($('#a'));
    expect(registry.idOf($('#a'))).toBe(a);
    expect(registry.idOf($('#b'))).not.toBe(a);
  });

  it('writes nothing to the page', () => {
    page('<p id="a"></p>');
    const before = document.body.innerHTML;
    new ElementRegistry().idOf($('#a'));
    expect(document.body.innerHTML).toBe(before);
  });

  it('gives ids that read as one word', () => {
    page('<p id="a"></p>');
    expect(new ElementRegistry().idOf($('#a'))).toMatch(/^[\w-]+$/);
  });

  it('does not hand the same id to two registries (two page loads) for the same element', () => {
    page('<p id="a"></p>');
    const ids = new Set(Array.from({ length: 20 }, () => new ElementRegistry().idOf($('#a'))));
    // The session part is random: twenty fresh registries agreeing on all of it would be a broken prefix.
    expect(ids.size).toBeGreaterThan(1);
  });
});

describe('ElementRegistry.own', () => {
  it('finds an element it named, and nothing for an id it never gave', () => {
    page('<p id="a"></p>');
    const registry = new ElementRegistry();
    const id = registry.idOf($('#a'));
    expect(registry.own(id)).toBe($('#a'));
    expect(registry.own('nope')).toBeNull();
    expect(registry.own('')).toBeNull();
  });

  it("does not know another registry's ids", () => {
    page('<p id="a"></p>');
    const id = new ElementRegistry().idOf($('#a'));
    expect(new ElementRegistry().own(id)).toBeNull();
  });
});

describe('ElementRegistry dead references', () => {
  it('forgets elements that are gone', () => {
    const dead = new Set<Element>();
    const registry = new ElementRegistry((el) => ({ deref: () => (dead.has(el) ? undefined : el) }));
    const make = () => document.createElement('p');
    const gone = make();
    const kept = make();
    const goneId = registry.idOf(gone);
    const keptId = registry.idOf(kept);
    dead.add(gone);
    for (let i = 0; i < 997; i++) registry.idOf(make());
    dead.delete(gone);
    // 999 entries: not looked through yet, so the reference is still held.
    expect(registry.own(goneId)).toBe(gone);
    dead.add(gone);
    registry.idOf(make());
    dead.delete(gone);
    // Looked through at 1,000: the entry is out, whatever its reference would say now.
    expect(registry.own(goneId)).toBeNull();
    expect(registry.own(keptId)).toBe(kept);
  });

  it('looks through again only once it has doubled', () => {
    const dead = new Set<Element>();
    const registry = new ElementRegistry((el) => ({ deref: () => (dead.has(el) ? undefined : el) }));
    const first = document.createElement('p');
    const firstId = registry.idOf(first);
    for (let i = 0; i < 999; i++) registry.idOf(document.createElement('p'));
    dead.add(first);
    for (let i = 0; i < 999; i++) registry.idOf(document.createElement('p'));
    dead.delete(first);
    expect(registry.own(firstId)).toBe(first);
    dead.add(first);
    registry.idOf(document.createElement('p'));
    dead.delete(first);
    expect(registry.own(firstId)).toBeNull();
  });
});

describe('ElementRegistry.find', () => {
  it('prefers its own element over anything the anchor says', () => {
    page('<p id="a"></p><p id="b"></p>');
    const registry = new ElementRegistry();
    const id = registry.idOf($('#a'));
    expect(registry.find(id, { selector: '#b' })).toBe($('#a'));
  });

  it('is null for an unknown id with no anchor, or an anchor that finds nothing', () => {
    page('<p id="a"></p>');
    const registry = new ElementRegistry();
    expect(registry.find('other-1')).toBeNull();
    expect(registry.find('other-1', { selector: '#missing' })).toBeNull();
  });

  it("finds this page's copy of an element another screen knows by id", () => {
    page('<button id="go">Go</button>');
    const registry = new ElementRegistry();
    expect(registry.find('other-1', { selector: '#go' })).toBe($('#go'));
  });

  it('remembers a mirror, so a later change reaches it without the anchor, while it is on the page', () => {
    page('<button id="go">Go</button>');
    const registry = new ElementRegistry();
    registry.find('other-1', { selector: '#go' });
    expect(registry.find('other-1')).toBe($('#go'));
  });

  it('looks again, by the anchor, when the remembered mirror has left the page', () => {
    page('<button id="go">Go</button>');
    const registry = new ElementRegistry();
    const first = registry.find('other-1', { selector: '#go' });
    page('<button id="go">Go</button>');
    const second = registry.find('other-1', { selector: '#go' });
    expect(second).toBe($('#go'));
    expect(second).not.toBe(first);
    // With no anchor to look by, a mirror that left is not returned.
    page('');
    expect(registry.find('other-1')).toBeNull();
  });
});

describe('ElementRegistry.find once an own element has left the page', () => {
  it('still answers with it, unless the page has moved to another address', () => {
    page('<h1 class="t">One</h1>');
    const registry = new ElementRegistry();
    const old = $('h1');
    const id = registry.idOf(old);
    page('<h1 class="t">One</h1>');
    expect(registry.find(id, { selector: 'h1.t', text: 'One' })).toBe(old);
    expect(registry.find(id, { selector: 'h1.t', text: 'One', moved: true })).toBe($('h1'));
    expect(registry.find(id)).toBe($('h1'));
  });
});
