import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { barFields, barSpot, shownSpace } from './elementBar.ts';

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
    expect(spot(400, 300, 100, 50)).toEqual({ left: 350, top: 250 });
  });

  it('follows the board as it is panned and zoomed', () => {
    const box = { x: 100, y: 100, width: 50, height: 20 };
    expect(barSpot(box, { x: 100, y: 50, z: 2 }, stage, bar)).toEqual({ left: 250, top: 200 });
  });

  it('goes above down to the buttons’ room, and below past it', () => {
    expect(spot(400, 106, 100, 50)).toEqual({ left: 350, top: 56 });
    expect(spot(400, 105, 100, 50)).toEqual({ left: 350, top: 165 });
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
    expect(spot(400, 300, 100, 2)).toEqual({ left: 350, top: 250 });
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
