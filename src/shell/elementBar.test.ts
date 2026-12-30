import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { barFields, barSide, barSpot, barTarget, shownPart, shownSpace, spaceMarks } from './elementBar.ts';
import type { Selection } from './selection.ts';

const OF_TEXT = ['font-size', 'font-weight', 'color', 'space'];
const OF_BOX = ['background-color', 'border-radius', 'space'];

const fields = (html: string, text = '') => barFields({ html, text });

describe('barFields', () => {
  it('gives an element whose own text comes first its type', () => {
    expect(fields('<h1>Hello</h1>', 'Hello')).toEqual(OF_TEXT);
    expect(fields('<a>Go <b>on</b></a>', 'Go on')).toEqual(OF_TEXT);
  });

  it('gives any other element its box', () => {
    expect(fields('<div><p>x</p></div>', 'x')).toEqual(OF_BOX);
    expect(fields('<img src="a.png">')).toEqual(OF_BOX);
    expect(fields('<input value="a">')).toEqual(OF_BOX);
    expect(fields('<div class="dot"></div>')).toEqual(OF_BOX);
  });

  it('looks past comments and whitespace for what comes first', () => {
    expect(fields('<p><!-- -->Total</p>', 'Total')).toEqual(OF_TEXT);
    expect(fields('<p> <!--a--> <!--b-->Total</p>', 'Total')).toEqual(OF_TEXT);
    expect(fields('<div><!-- row --><p>x</p></div>', 'x')).toEqual(OF_BOX);
    expect(fields('<div><!----></div>')).toEqual(OF_BOX);
  });

  it('reads an entity as text', () => {
    expect(fields('<span>&lt;3</span>', '<3')).toEqual(OF_TEXT);
    expect(fields('<span>&amp; more</span>', '& more')).toEqual(OF_TEXT);
  });

  it('is not misled by a > in an attribute', () => {
    expect(fields('<div title="a > b"><p>x</p></div>', 'x')).toEqual(OF_BOX);
    expect(fields("<p data-if='n>0' title=\"it's > 1\">x</p>", 'x')).toEqual(OF_TEXT);
  });

  it('goes by the text where the html is cut short before saying', () => {
    expect(fields('<p class="a b c d…', 'Hello')).toEqual(OF_TEXT);
    expect(fields('<div class="a b c d…')).toEqual(OF_BOX);
    expect(fields('<p title="x > y…', 'Hello')).toEqual(OF_TEXT);
    expect(fields('<p class="a">…', 'Hello')).toEqual(OF_TEXT);
    expect(fields('<p><!-- a long note…', 'Hello')).toEqual(OF_TEXT);
  });
});

const spacing = (padding: string, margin: string) => {
  const styles: Partial<ElementSnapshot['styles']> = {};
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  const [p, m] = [padding.split(' '), margin.split(' ')];
  sides.forEach((side, i) => {
    styles[`padding-${side}`] = p[i];
    styles[`margin-${side}`] = m[i];
  });
  return shownSpace(styles as ElementSnapshot['styles']);
};

describe('shownSpace', () => {
  it('shows the margin where there is no padding', () => {
    expect(spacing('0px 0px 0px 0px', '0px 0px 4px 0px')).toEqual({ of: 'margin', text: '0 0 4 0' });
  });

  it('shows the padding where there is some, as one number when the sides agree', () => {
    expect(spacing('8px 8px 8px 8px', '4px 4px 4px 4px')).toEqual({ of: 'padding', text: '8' });
    expect(spacing('0px 0px 0px 12px', '4px 4px 4px 4px')).toEqual({ of: 'padding', text: '0 0 0 12' });
  });

  it('shows what is not a number of pixels as it is', () => {
    expect(spacing('0px 0px 0px 0px', '0px auto 0px auto')).toEqual({ of: 'margin', text: '0 auto 0 auto' });
    expect(spacing('5% 5% 5% 5%', '0px 0px 0px 0px')).toEqual({ of: 'padding', text: '5%' });
    expect(spacing('10.6666667px 2px 2px 2px', '0px 0px 0px 0px').text).toBe('10.67 2 2 2');
  });
});

describe('barSpot', () => {
  const view = { x: 0, y: 0, z: 1 };
  const stage = { width: 1000, height: 800 };
  const bar = { width: 200, height: 40 };
  const spot = (x: number, y: number, width: number, height: number) =>
    barSpot({ x, y, width, height }, view, stage, bar);

  it('centres the bar above the element', () => {
    expect(spot(400, 300, 100, 50)).toEqual({ left: 350, top: 240 });
  });

  it('stands clear of the element’s name tag, which grows with the zoom', () => {
    // The element's top at 300 on the stage at each zoom: the bar's bottom is above the tag.
    const bottom = (z: number, tagBelow = false) =>
      (barSpot(
        { x: 400 / z, y: 300 / z, width: 100 / z, height: 50 },
        { x: 0, y: 0, z },
        stage,
        bar,
        undefined,
        tagBelow,
      )?.top as number) + bar.height;
    expect(bottom(0.5)).toBe(290);
    expect(bottom(1)).toBe(280);
    expect(bottom(2)).toBe(260);
    // Capped, so that the bar never floats far off.
    expect(bottom(6)).toBe(240);
    // Near the top of its page the tag is under the element instead, and nothing is to clear above.
    expect(bottom(2, true)).toBe(290);
  });

  it('stands clear of the tag below an element at the top of its page', () => {
    const top = (z: number, tagBelow: boolean) =>
      barSpot({ x: 400, y: 0, width: 100, height: 100 / z }, { x: 0, y: 0, z }, stage, bar, undefined, tagBelow)?.top;
    expect(top(0.5, true)).toBe(110);
    expect(top(1, true)).toBe(120);
    expect(top(2, true)).toBe(140);
    expect(top(2, false)).toBe(110);
  });

  it('follows the board as it is panned and zoomed', () => {
    const box = { x: 100, y: 100, width: 50, height: 20 };
    expect(barSpot(box, { x: 100, y: 50, z: 2 }, stage, bar)).toEqual({ left: 250, top: 170 });
  });

  it('goes above down to the buttons’ room, and below past it', () => {
    expect(spot(400, 116, 100, 50)).toEqual({ left: 350, top: 56 });
    expect(spot(400, 115, 100, 50)).toEqual({ left: 350, top: 175 });
    expect(spot(400, 0, 100, 50)).toEqual({ left: 350, top: 60 });
  });

  it('goes inside the part in view of an element with room neither side, under the buttons’ room', () => {
    expect(spot(400, -500, 100, 2000)).toEqual({ left: 350, top: 56 });
    expect(spot(400, 30, 100, 2000)).toEqual({ left: 350, top: 56 });
    expect(spot(400, 60, 100, 2000)).toEqual({ left: 350, top: 70 });
  });

  it('stays under the buttons’ room beside an element mostly scrolled off the top', () => {
    expect(spot(400, -30, 100, 50)).toEqual({ left: 350, top: 56 });
  });

  it('keeps clear of the toolbar at the bottom', () => {
    expect(spot(400, 790, 100, 50)).toEqual({ left: 350, top: 688 });
    expect(spot(400, 20, 100, 690)).toEqual({ left: 350, top: 56 });
  });

  it('is kept in at each side', () => {
    expect(spot(0, 300, 20, 20)?.left).toBe(12);
    expect(spot(980, 300, 20, 20)?.left).toBe(788);
  });

  it('takes a thin element like any other', () => {
    expect(spot(400, 300, 100, 2)).toEqual({ left: 350, top: 240 });
  });

  it('is not there when none of the element is on the stage', () => {
    expect(spot(-100, 300, 100, 50)).toBeNull();
    expect(spot(1000, 300, 100, 50)).toBeNull();
    expect(spot(400, -50, 100, 50)).toBeNull();
    expect(spot(400, 800, 100, 50)).toBeNull();
  });

  it('gives up its side margins, then centring, on a stage too narrow for it', () => {
    const narrow = (width: number) =>
      barSpot({ x: 50, y: 300, width: 40, height: 40 }, view, { width, height: 800 }, bar)?.left;
    expect(narrow(208)).toBe(4);
    expect(narrow(160)).toBe(0);
  });

  it('stays on a stage too short for it', () => {
    const at = barSpot({ x: 400, y: 20, width: 40, height: 40 }, view, { width: 1000, height: 90 }, bar);
    expect(at?.top).toBe(0);
  });
});

describe('barSpot by the screen’s name', () => {
  const view = { x: 0, y: 0, z: 1 };
  const stage = { width: 1000, height: 800 };
  const bar = { width: 200, height: 40 };
  // A screen at 200 down, its name 150 wide and 20 tall over its left end: 100 to 250 across, 180 to 200 down.
  const name = { screen: { x: 100, y: 200, width: 600, height: 400 }, size: { width: 150, height: 20 } };
  const spot = (x: number, y: number, at = name, seen = view, room = stage) =>
    barSpot({ x, y, width: 100, height: 30 }, seen, room, bar, at);

  it('lifts a bar that would lie over the name to just above it', () => {
    expect(spot(150, 210)).toEqual({ left: 100, top: 130 });
  });

  it('leaves it where it is when it is beside the name, or under it', () => {
    expect(spot(500, 210)).toEqual({ left: 450, top: 150 });
    expect(spot(150, 300)).toEqual({ left: 100, top: 240 });
  });

  it('counts only what overlaps the name across, not the screen', () => {
    // The bar's left edge at the name's right edge, and one px inside it.
    expect(spot(300, 210)).toEqual({ left: 250, top: 150 });
    expect(spot(299, 210)).toEqual({ left: 249, top: 130 });
  });

  it('goes below the element where above the name would be in the buttons’ room', () => {
    const high = { ...name, screen: { ...name.screen, y: 100 } };
    expect(spot(150, 110, high)).toEqual({ left: 100, top: 150 });
  });

  it('keeps the spot over the name where neither fits', () => {
    const high = { ...name, screen: { ...name.screen, y: 100 } };
    expect(spot(150, 120, high, view, { width: 1000, height: 240 })).toEqual({ left: 100, top: 60 });
  });

  it('takes the name at its own size at any zoom, over the screen where the zoom puts it', () => {
    // Zoomed to half: the screen at 100 down, the name still 20 tall, the element at 105.
    expect(spot(150, 410, { ...name, screen: { ...name.screen, y: 400 } }, { x: 0, y: 0, z: 0.5 })).toEqual({
      left: 12,
      top: 130,
    });
  });

  it('changes sides once as the board pans up, and never back', () => {
    const tops = Array.from({ length: 120 }, (_, i) => spot(150, 210, name, { x: 0, y: -i, z: 1 }) as { top: number });
    const sides = tops.map((at, i) => at.top > 210 - i);
    expect(sides.filter((below, i) => i > 0 && below !== sides[i - 1])).toHaveLength(1);
  });
});

describe('barSide', () => {
  const view = { x: 0, y: 100, z: 2 };
  // 300 to 340 on the stage.
  const box = { x: 0, y: 100, width: 50, height: 20 };

  it('says which side of its element the bar is on, if either', () => {
    expect(barSide(250, 40, box, view)).toBe('above');
    expect(barSide(350, 40, box, view)).toBe('below');
    expect(barSide(310, 40, box, view)).toBeUndefined();
    expect(barSide(261, 40, box, view)).toBeUndefined();
  });
});

describe('barTarget', () => {
  const picked = { kind: 'element', frameId: 'f', el: { id: 'e' } } as unknown as Selection;
  const at = { on: true, tool: 'inspect', hidden: false } as const;

  it('is the element picked in a live page, in Inspect', () => {
    expect(barTarget(picked, at)).toBe(picked);
  });

  it('is nothing with the bar off, another tool, or the interface hidden', () => {
    expect(barTarget(picked, { ...at, on: false })).toBeNull();
    expect(barTarget(picked, { ...at, tool: 'interact' })).toBeNull();
    expect(barTarget(picked, { ...at, hidden: true })).toBeNull();
  });

  it('is nothing for a snapshot’s element, a screen, a note or no selection', () => {
    expect(barTarget({ ...picked, snapshot: true } as Selection, at)).toBeNull();
    expect(barTarget({ kind: 'frame', id: 'f' }, at)).toBeNull();
    expect(barTarget({ kind: 'note', id: 'n' }, at)).toBeNull();
    expect(barTarget(null, at)).toBeNull();
  });
});

describe('spaceMarks', () => {
  const marks = (changed: string[], warnings: Record<string, string> = {}) =>
    spaceMarks({ changed: new Set(changed), warn: (prop) => warnings[prop] });

  it('is marked when a side of either is changed', () => {
    expect(marks([])).toEqual({ changed: false, warn: undefined });
    expect(marks(['margin-bottom']).changed).toBe(true);
    expect(marks(['font-size']).changed).toBe(false);
  });

  it('carries the sides’ warnings, each once', () => {
    expect(marks([], { 'padding-top': 'Off', 'margin-left': 'Off' }).warn).toBe('Off');
    expect(marks([], { 'padding-top': 'A', 'margin-left': 'B' }).warn).toBe('A\nB');
  });
});

describe('shownPart', () => {
  const screen = { x: 100, y: 100, width: 400, height: 600 };
  const part = (x: number, y: number, width: number, height: number) => shownPart({ x, y, width, height }, screen);

  it('is the whole of an element inside its screen, however thin', () => {
    expect(part(150, 200, 50, 20)).toEqual({ x: 150, y: 200, width: 50, height: 20 });
    expect(part(150, 200, 50, 0)).toEqual({ x: 150, y: 200, width: 50, height: 0 });
  });

  it('is nothing for an element scrolled out past any side', () => {
    expect(part(150, 50, 50, 50)).toBeNull();
    expect(part(150, 700, 50, 50)).toBeNull();
    expect(part(50, 200, 50, 50)).toBeNull();
    expect(part(500, 200, 50, 50)).toBeNull();
    expect(part(150, -900, 50, 50)).toBeNull();
  });

  it('is the part in view of one partly scrolled out', () => {
    expect(part(150, 60, 50, 100)).toEqual({ x: 150, y: 100, width: 50, height: 60 });
    expect(part(150, 650, 50, 100)).toEqual({ x: 150, y: 650, width: 50, height: 50 });
    expect(part(60, 200, 100, 50)).toEqual({ x: 100, y: 200, width: 60, height: 50 });
    expect(part(450, 200, 100, 50)).toEqual({ x: 450, y: 200, width: 50, height: 50 });
  });
});
