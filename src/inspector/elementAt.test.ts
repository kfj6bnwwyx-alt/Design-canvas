// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { elementAt, type PointRoot } from './elementAt.ts';

const at = (el: Element | null): PointRoot => ({ elementFromPoint: () => el });

/** A host whose open shadow root says `inner` is at every point. */
function hostOf(inner: Element | null): Element {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.elementFromPoint = () => inner;
  return host;
}

describe('elementAt', () => {
  it('is what the document says is there', () => {
    const button = document.createElement('button');
    expect(elementAt(5, 5, at(button))).toBe(button);
    expect(elementAt(5, 5, at(null))).toBeNull();
  });

  it('looks into open shadow roots, however many', () => {
    const button = document.createElement('button');
    expect(elementAt(5, 5, at(hostOf(hostOf(button))))).toBe(button);
  });

  it('stays on the host when nothing inside it is there', () => {
    const empty = hostOf(null);
    expect(elementAt(5, 5, at(empty))).toBe(empty);
  });

  it('stops at a root that answers with its own host', () => {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).elementFromPoint = () => host;
    expect(elementAt(5, 5, at(host))).toBe(host);
  });
});
