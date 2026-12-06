import { describe, expect, it } from 'vitest';
import type { ScreenSource } from '../shared/published.ts';
import { commentOff, modeFor, picks, shieldFor, toolOffered, whyNotInspectable } from './tools.ts';

const live: ScreenSource = { kind: 'live', url: 'https://x.test/' };
const draft: ScreenSource = { kind: 'draft', file: 'drafts/a.html' };
const image: ScreenSource = { kind: 'image', file: 'shots/a.png', capturedAt: '', width: 1, height: 1 };

describe('modeFor', () => {
  it('leaves pages to themselves when looking, and inspects or comments with those tools', () => {
    expect(modeFor('look')).toBe('interact');
    expect(modeFor('inspect')).toBe('inspect');
    expect(modeFor('comment')).toBe('comment');
  });
});

describe('shieldFor', () => {
  it('shields a page to open when looking, and nothing that can’t be used', () => {
    expect(shieldFor('look', live, true, false)).toBe('open');
    expect(shieldFor('look', live, true, true)).toBeNull();
    expect(shieldFor('look', image, false, false)).toBeNull();
  });

  it('hands linked screens the pointer to inspect or comment', () => {
    expect(shieldFor('inspect', draft, true, false)).toBeNull();
    expect(shieldFor('comment', live, true, false)).toBeNull();
  });

  it('keeps the rest shielded: to say why when inspecting, and for a spot when commenting', () => {
    expect(shieldFor('inspect', live, false, false)).toBe('why');
    expect(shieldFor('inspect', image, false, false)).toBe('why');
    expect(shieldFor('comment', image, false, false)).toBe('comment');
    expect(shieldFor('comment', { kind: 'none', why: 'x' }, false, false)).toBe('comment');
  });
});

describe('a picture with a file of elements', () => {
  const recorded: ScreenSource = { ...image, elements: 'shots/a.json' } as ScreenSource;

  it('finds the element under the pointer with Inspect and with Comment', () => {
    expect(shieldFor('inspect', recorded, false, false)).toBe('pick');
    expect(shieldFor('comment', recorded, false, false)).toBe('pick-comment');
    expect(picks('pick')).toBe(true);
    expect(picks('pick-comment')).toBe(true);
    expect(picks('why')).toBe(false);
    expect(picks(null)).toBe(false);
  });

  it('is left alone when looking', () => {
    expect(shieldFor('look', recorded, false, false)).toBeNull();
  });

  it('is an ordinary picture once its file turned out unusable, and says so', () => {
    expect(shieldFor('inspect', recorded, false, false, false)).toBe('why');
    expect(shieldFor('comment', recorded, false, false, false)).toBe('comment');
    expect(whyNotInspectable(recorded, false)).toMatch(/nothing recorded to inspect/);
  });

  it('keeps today’s explanation for a picture with no file at all', () => {
    expect(whyNotInspectable(image, false)).toMatch(/can’t be inspected yet/);
    expect(shieldFor('inspect', image, false, false, false)).toBe('why');
  });
});

describe('whyNotInspectable', () => {
  it('says what kind of screen it is', () => {
    expect(whyNotInspectable(image)).toMatch(/picture/);
    expect(whyNotInspectable(live)).toMatch(/inspector script/);
  });

  it('says a live page is still loading, rather than that it has no inspector, until it has loaded without one', () => {
    expect(whyNotInspectable(live, undefined, true)).toMatch(/still loading/);
    expect(whyNotInspectable(live, undefined, true)).not.toMatch(/inspector script/);
    expect(whyNotInspectable(live, undefined, false)).toMatch(/inspector script/);
  });
});

describe('comment tool', () => {
  it('is offered only with a repository to send comments to', () => {
    expect(commentOff('https://github.com/a/b')).toBeNull();
    expect(commentOff(undefined)).toMatch(/GitHub/);
    expect(toolOffered('comment', undefined)).toBe('look');
    expect(toolOffered('comment', 'https://github.com/a/b')).toBe('comment');
    expect(toolOffered('inspect', undefined)).toBe('inspect');
  });
});
