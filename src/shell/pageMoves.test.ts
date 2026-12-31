import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { type History, startHistory } from '../model/history.ts';
import { type PagedStep, pageMoved } from './pageMoves.ts';

const frame = (id: string, path: string) => ({ id, path, device: 'Laptop', x: 0, y: 0 });
const step = (path: string, id = 'f1', other?: string): PagedStep => ({
  board: { frames: [frame(id, path), ...(other ? [frame('f2', other)] : [])] } as unknown as Board,
});
const at = (s: PagedStep, id = 'f1') => s.board.frames.find((f) => f.id === id)?.path;
const history = (past: PagedStep[], present: PagedStep, future: PagedStep[] = []): History<PagedStep> => ({
  past,
  present,
  future,
});
const paths = (h: History<PagedStep>) => [...h.past, h.present, ...h.future].map((s) => at(s));

describe('pageMoved', () => {
  it('puts the screen at its new address in the steps around the present that had it at the old one', () => {
    // The Page set to /slowgo, a drag after it, and the page redirects.
    const h = pageMoved(history([step('/'), step('/slowgo')], step('/slowgo')), 'f1', '/slowgo', '/feed');
    expect(paths(h)).toEqual(['/', '/feed', '/feed']);
  });

  it('does the same ahead of the present, for redo', () => {
    const h = pageMoved(history([step('/')], step('/slowgo'), [step('/slowgo')]), 'f1', '/slowgo', '/feed');
    expect(paths(h)).toEqual(['/', '/feed', '/feed']);
  });

  it('leaves earlier steps that share the address, past one that differs', () => {
    const h = pageMoved(history([step('/x'), step('/'), step('/y')], step('/')), 'f1', '/', '/z');
    expect(paths(h)).toEqual(['/x', '/', '/y', '/z']);
  });

  it('says nothing about a screen the present has somewhere else', () => {
    const h = history([step('/')], step('/a'));
    expect(pageMoved(h, 'f1', '/b', '/c')).toBe(h);
    expect(pageMoved(startHistory(step('/')), 'gone', '/', '/c').present).toEqual(step('/'));
  });

  it("leaves the other screens' addresses alone", () => {
    const h = pageMoved(history([], step('/a', 'f1', '/a')), 'f1', '/a', '/b');
    expect(at(h.present, 'f2')).toBe('/a');
  });

  it('keeps the step before a Page change when the person browses back and on in Interact', () => {
    // On /, the Page set to /feed, then Home and Carousel followed in the page.
    let h = history([step('/')], step('/feed'));
    h = pageMoved(h, 'f1', '/feed', '/');
    h = pageMoved(h, 'f1', '/', '/carousel');
    expect(paths(h)).toEqual(['/', '/carousel']);
  });

  it('keeps it through a step made between the page moves', () => {
    let h = history([step('/')], step('/feed'));
    h = pageMoved(h, 'f1', '/feed', '/');
    h = { past: [...h.past, h.present], present: step('/'), future: [] };
    h = pageMoved(h, 'f1', '/', '/carousel');
    expect(paths(h)).toEqual(['/', '/carousel', '/carousel']);
  });
});
