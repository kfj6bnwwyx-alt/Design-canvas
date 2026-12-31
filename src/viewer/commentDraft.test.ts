import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { readIssueComment } from '../shared/issueComment.ts';
import type { ScreenSource } from '../shared/published.ts';
import {
  boardAddress,
  draftOnCanvas,
  draftOnDoc,
  draftOnPicture,
  draftOnScreen,
  issueCommentOf,
  issueLink,
} from './commentDraft.ts';
import { snapshot } from './testSnapshot.ts';

const frame: FrameModel = {
  id: 'f_a',
  path: '/__canvas-draft/checkout',
  device: 'Mobile',
  x: 1000,
  y: 500,
  name: 'Checkout',
};
const draft: ScreenSource = { kind: 'draft', file: 'drafts/checkout.html' };
const REPO = 'https://github.com/acme/shop';

/** The anchor GitHub's form would carry back, read as `canvas issues` reads it. */
const readBack = (url: string) => readIssueComment(new URL(url).searchParams.get('body') ?? '');

describe('draftOnScreen', () => {
  it('anchors a click on an element as the canvas does, on the screen’s page', () => {
    const el = snapshot();
    const d = draftOnScreen(frame, draft, frame.path, { x: 140, y: 212 }, el);
    expect(d.anchor).toEqual({
      kind: 'element',
      page: '/__canvas-draft/checkout',
      selector: el.selector,
      text: el.text,
      html: el.html,
      offset: { x: 0.25, y: 0.25 },
    });
    expect(d.at).toEqual({ x: 1140, y: 712 });
    expect(d.screen).toBe('f_a');
    expect(d.element).toBe('Place order · /__canvas-draft/checkout · Mobile');
  });

  it('anchors a click on the page itself, or on a shielded screen, to a spot on the screen', () => {
    const d = draftOnScreen(frame, draft, frame.path, { x: 195, y: 211 }, null);
    expect(d.anchor).toEqual({ kind: 'screen', page: '/__canvas-draft/checkout', offset: { x: 0.5, y: 0.25 } });
    expect(d.element).toBeUndefined();
  });

  it('anchors to the page a live screen shows now', () => {
    const live: ScreenSource = { kind: 'live', url: 'https://acme.test/shop' };
    const d = draftOnScreen(
      { ...frame, path: '/' },
      live,
      '/shop/cart',
      { x: 0, y: 0 },
      snapshot({ page: '/shop/cart' }),
    );
    expect(d.anchor.kind === 'element' && d.anchor.page).toBe('/shop/cart');
  });
});

describe('draftOnPicture', () => {
  // A 390×844 mobile screen showing a picture twice its size, so picture px and screen px differ.
  const phone: FrameModel = { ...frame, path: '/checkout', device: 'Mobile' };
  const picture = {
    kind: 'image',
    file: 'shots/f_a.png',
    capturedAt: '2026-12-01T10:00:00Z',
    width: 780,
    height: 1688,
  } as const;
  const button = snapshot({ page: '/checkout', rect: { x: 200, y: 400, width: 160, height: 48 } });

  it('anchors to the element with the offset inside its box, read in the picture’s px', () => {
    // 140,212 on the screen is 280,424 in the picture: a quarter in from the left, half way down the button.
    const d = draftOnPicture(phone, picture, { x: 140, y: 212 }, button);
    expect(d.anchor).toEqual({
      kind: 'element',
      page: '/checkout',
      selector: button.selector,
      text: button.text,
      html: button.html,
      offset: { x: 0.5, y: 0.5 },
    });
    expect(d.at).toEqual({ x: 1140, y: 712 });
    expect(d.screen).toBe('f_a');
    expect(d.element).toBe('Place order · /checkout · Mobile');
  });

  it('falls back to a spot on the screen where there is no element, or no file', () => {
    const d = draftOnPicture(phone, picture, { x: 195, y: 211 }, null);
    expect(d.anchor).toEqual({ kind: 'screen', page: '/checkout', offset: { x: 0.5, y: 0.25 } });
    expect(d.at).toEqual({ x: 1195, y: 711 });
    expect(d.element).toBeUndefined();
  });

  it('reads back through the issue as the same anchor, with the button’s selector', () => {
    for (const el of [button, null]) {
      const d = draftOnPicture(phone, picture, { x: 140, y: 212 }, el);
      const back = readBack(issueLink(REPO, d, phone, 'https://acme.github.io/board/'));
      expect(back?.anchor).toEqual(d.anchor);
      expect(back?.breakpoint).toBe('Mobile');
    }
    const d = draftOnPicture(phone, picture, { x: 140, y: 212 }, button);
    const back = readBack(issueLink(REPO, d, phone, 'https://acme.github.io/board/'));
    expect(back?.anchor.kind === 'element' && back.anchor.selector).toBe('main > button.primary');
  });
});

describe('draftOnCanvas', () => {
  it('anchors to a whole point on the canvas', () => {
    expect(draftOnCanvas({ x: 10.4, y: -20.6 })).toEqual({
      anchor: { kind: 'canvas', x: 10, y: -21 },
      at: { x: 10, y: -21 },
      screen: null,
    });
  });
});

describe('issueLink', () => {
  it('reads back to the same anchor and device, for an element, a screen and the canvas', () => {
    const drafts = [
      draftOnScreen(frame, draft, frame.path, { x: 140, y: 212 }, snapshot()),
      draftOnScreen(frame, draft, frame.path, { x: 10, y: 10 }, null),
      draftOnCanvas({ x: -40, y: 70 }),
    ];
    for (const d of drafts) {
      const f = d.screen ? frame : undefined;
      const back = readBack(issueLink(REPO, d, f, 'https://acme.github.io/board/'));
      expect(back?.anchor).toEqual(d.anchor);
      expect(back?.breakpoint).toBe(f ? 'Mobile' : undefined);
    }
  });

  it('says which screen it was left on, since two can read alike', () => {
    const d = draftOnScreen(frame, draft, frame.path, { x: 10, y: 10 }, null);
    expect(readBack(issueLink(REPO, d, frame, 'https://b.test/', 2))?.screen).toBe(frame.id);
    expect(issueCommentOf(d, frame, 'https://b.test/', 2).screen).toBe('Checkout (2)');
    expect(readBack(issueLink(REPO, draftOnCanvas({ x: 0, y: 0 }), undefined, 'https://b.test/'))).not.toHaveProperty(
      'screen',
    );
  });

  it('names the screen, the element and the board in the issue', () => {
    const d = draftOnScreen(frame, draft, frame.path, { x: 140, y: 212 }, snapshot());
    expect(issueCommentOf(d, frame, 'https://b.test/')).toMatchObject({
      screen: 'Checkout',
      breakpoint: 'Mobile',
      element: 'Place order · /__canvas-draft/checkout · Mobile',
      board: 'https://b.test/',
    });
    expect(issueCommentOf(draftOnCanvas({ x: 0, y: 0 }), undefined, 'https://b.test/').screen).toBe('The canvas');
  });
});

describe('boardAddress', () => {
  it('drops the hash', () => {
    expect(boardAddress('https://a.test/board/#x')).toBe('https://a.test/board/');
    // The step being looked at is no part of the board's address.
    expect(boardAddress('https://a.test/board/#step=f_a')).toBe('https://a.test/board/');
  });
});

describe('draftOnDoc', () => {
  const card = { id: 'd1', slug: 'pricing', x: 100, y: 50, width: 400 };
  const onDoc = (slug: string) => ({ anchor: { kind: 'doc', slug } });
  const board = (docs: object, threads: object[] = []) => ({ docs, threads }) as unknown as PublishedBoard;

  it('anchors to the document, pointing where its next pin goes', () => {
    const d = draftOnDoc(board({ pricing: { title: 'Pricing plans' } }, [onDoc('pricing'), onDoc('other')]), card);
    expect(d.anchor).toEqual({ kind: 'doc', slug: 'pricing' });
    expect(d.at).toEqual({ x: 440, y: 50 });
    expect(d.screen).toBeNull();
  });

  it('goes to the issue and back as a comment on the document, the footer naming it', () => {
    const d = draftOnDoc(board({ pricing: { title: 'Pricing plans' } }), card);
    const url = new URL(issueLink(REPO, d, undefined, 'https://acme.test/board/'));
    const body = url.searchParams.get('body') ?? '';
    expect(url.searchParams.get('title')).toBe('Comment on Document · pricing');
    expect(body).toContain('---\nDocument: Pricing plans\nBoard: https://acme.test/board/');
    expect(body).not.toContain('Screen:');
    const typed = body.replace('Write your comment here in place of this line.', 'Out of date');
    expect(readIssueComment(typed)).toEqual({
      anchor: { kind: 'doc', slug: 'pricing' },
      card: 'd1',
      text: 'Out of date',
    });
  });

  it('is made on a card whose document wasn’t published, by its file’s name', () => {
    expect(draftOnDoc(board({}), card)).toMatchObject({ anchor: { slug: 'pricing' }, document: 'pricing' });
  });
});
