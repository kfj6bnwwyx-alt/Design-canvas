import { describe, expect, it } from 'vitest';
import { bandsOf, boxOf, tagSpot, tagText, widths } from './pictureBox.ts';
import { snapshot } from './testSnapshot.ts';

describe('boxOf', () => {
  it('scales a recorded box to the screen’s px', () => {
    expect(boxOf({ x: 10, y: 20, width: 100, height: 40 }, 0.5)).toEqual({ left: 5, top: 10, width: 50, height: 20 });
  });
});

describe('bandsOf', () => {
  it('puts the padding inside the box and the margin outside it', () => {
    const el = snapshot({
      rect: { x: 100, y: 200, width: 160, height: 48 },
      styles: { ...snapshot().styles, 'margin-top': '8px', 'margin-left': '4px' },
    });
    const { margin, padding } = bandsOf(el, 1);
    expect(padding.box).toEqual({ left: 100, top: 200, width: 160, height: 48 });
    expect(padding.widths).toEqual([12, 24, 12, 24]);
    expect(margin.box).toEqual({ left: 96, top: 192, width: 164, height: 56 });
    expect(margin.widths).toEqual([8, 0, 0, 4]);
    expect(widths(padding.widths)).toBe('12px 24px 12px 24px');
  });

  it('scales the widths with the picture', () => {
    expect(bandsOf(snapshot(), 0.5).padding.widths).toEqual([6, 12, 6, 12]);
  });

  it('reads a value that is not a length as nothing', () => {
    const el = snapshot({ styles: { ...snapshot().styles, 'margin-left': 'auto' } });
    expect(bandsOf(el, 1).margin.widths[3]).toBe(0);
  });
});

describe('tagText', () => {
  it('says its name and size as the inspector’s tag does', () => {
    expect(tagText(snapshot({ classes: 'primary big extra', rect: { x: 0, y: 0, width: 160.4, height: 47.6 } }))).toBe(
      'button.primary.big  160×48',
    );
  });

  it('names an element by its id when its selector does', () => {
    expect(tagText(snapshot({ tag: 'div', selector: '#hero', classes: 'a' }))).toBe('div#hero.a  160×48');
  });
});

describe('tagSpot', () => {
  const screen = { width: 400, height: 800 };
  const box = { left: 30, top: 100, width: 100, height: 40 };

  it('sits above the box', () => {
    expect(tagSpot(box, screen)).toEqual({ left: 30, top: 80 });
  });

  it('goes below when there is no room above', () => {
    expect(tagSpot({ ...box, top: 10 }, screen)).toEqual({ left: 30, top: 52 });
  });

  it('stays on the screen', () => {
    expect(tagSpot({ left: -20, top: 790, width: 10, height: 10 }, screen)).toEqual({ left: 0, top: 770 });
    expect(tagSpot({ left: 0, top: 5, width: 10, height: 795 }, screen).top).toBe(782);
  });

  it('is the same distance from the box at any zoom, as the box is in px as seen', () => {
    for (const z of [0.25, 1, 3]) {
      const seen = boxOf({ x: 50, y: 200, width: 100, height: 40 }, z);
      expect(seen.top - tagSpot(seen, { width: 400 * z, height: 800 * z }).top).toBe(20);
    }
  });
});
