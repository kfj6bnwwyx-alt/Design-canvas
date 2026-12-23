import { describe, expect, it } from 'vitest';
import { axisOf, fractionOf, type PercentFacts, percentLength, referenceFor } from './percentLengths.ts';

const facts = (over: Partial<PercentFacts> = {}): PercentFacts => ({
  position: 'static',
  display: 'block',
  parentDisplay: 'block',
  horizontalLtr: true,
  widthAuto: true,
  block: { contentWidth: 600, contentHeight: 400, paddingWidth: 640, paddingHeight: 420 },
  clampFree: true,
  floor: 0,
  room: Number.POSITIVE_INFINITY,
  ...over,
});

describe('axisOf', () => {
  it('names the box a percent refers to', () => {
    for (const p of ['width', 'padding-top', 'padding-left', 'margin-bottom', 'margin-left', 'left', 'right'])
      expect(axisOf(p), p).toBe('width');
    for (const p of ['height', 'top', 'bottom']) expect(axisOf(p), p).toBe('height');
  });

  it('is nothing for the rest, min and max included: a browser reports those as written', () => {
    for (const p of ['min-width', 'max-height', 'font-size', 'gap', 'border-radius']) expect(axisOf(p), p).toBeNull();
  });
});

describe('fractionOf', () => {
  it('reads a plain percent', () => {
    expect(fractionOf('50%')).toBe(0.5);
    expect(fractionOf(' 12.5% ')).toBe(0.125);
    expect(fractionOf('-10%')).toBe(-0.1);
    expect(fractionOf('.5%')).toBe(0.005);
  });

  it('is nothing for the rest', () => {
    for (const v of ['50', '50px', 'calc(50% + 1px)', '50% 50%', 'auto', '']) expect(fractionOf(v), v).toBeNull();
  });
});

describe('percentLength in normal flow', () => {
  it('takes a width, padding or margin from the containing block’s content width', () => {
    expect(percentLength('width', '50%', facts())).toBe('300px');
    expect(percentLength('padding-top', '10%', facts())).toBe('60px');
    expect(percentLength('padding-left', '5%', facts())).toBe('30px');
    expect(percentLength('margin-top', '10%', facts())).toBe('60px');
    expect(percentLength('margin-left', '-10%', facts())).toBe('-60px');
  });

  it('takes a height from the containing block’s height when it is definite, and from nothing when it is not', () => {
    expect(percentLength('height', '25%', facts())).toBe('100px');
    const open = facts({ block: { contentWidth: 600, contentHeight: null, paddingWidth: 640, paddingHeight: 420 } });
    expect(percentLength('height', '25%', open)).toBeNull();
    expect(percentLength('width', '25%', open)).toBe('150px');
  });

  it('rounds like a browser reports', () => {
    expect(percentLength('width', '33.333%', facts())).toBe('199.998px');
    expect(percentLength('width', '33.3333333%', facts({ block: { ...facts().block!, contentWidth: 100 } }))).toBe(
      '33.333px',
    );
  });

  it('leaves a size flex decides, or has no room for, alone, but not the item’s padding and margin', () => {
    const flex = facts({ parentDisplay: 'flex', room: null });
    expect(percentLength('width', '50%', flex)).toBeNull();
    expect(percentLength('height', '50%', flex)).toBeNull();
    expect(percentLength('padding-left', '10%', flex)).toBe('60px');
    const tight = facts({ parentDisplay: 'flex', room: 300 });
    expect(percentLength('width', '50%', tight)).toBe('300px');
    expect(percentLength('width', '51%', tight)).toBeNull();
    expect(percentLength('margin-right', '10%', facts({ parentDisplay: 'flex', widthAuto: false }))).toBe('60px');
  });

  it('takes a grid item’s percents from its area, and from nothing when that cannot be told', () => {
    const area = { contentWidth: 200, contentHeight: 80, paddingWidth: 640, paddingHeight: 420 };
    const inArea = facts({ parentDisplay: 'grid', block: area });
    expect(percentLength('width', '50%', inArea)).toBe('100px');
    expect(percentLength('height', '50%', inArea)).toBe('40px');
    expect(percentLength('margin-top', '10%', inArea)).toBe('20px');
    const grid = facts({ parentDisplay: 'grid', block: { ...area, contentWidth: null, contentHeight: null } });
    for (const p of ['width', 'height', 'padding-left', 'margin-top'])
      expect(percentLength(p, '10%', grid), p).toBeNull();
  });

  it('leaves an inline box’s size, a hidden box and a parent that is not a box of its own alone', () => {
    expect(percentLength('width', '50%', facts({ display: 'inline' }))).toBeNull();
    expect(percentLength('padding-left', '10%', facts({ display: 'inline' }))).toBe('60px');
    expect(percentLength('padding-left', '10%', facts({ display: 'none' }))).toBeNull();
    expect(percentLength('padding-left', '10%', facts({ parentDisplay: 'inline' }))).toBeNull();
    expect(percentLength('padding-left', '10%', facts({ parentDisplay: 'table-cell' }))).toBeNull();
  });

  it('leaves a size a min or max clamps, or a border box that cannot be that small', () => {
    expect(percentLength('width', '50%', facts({ clampFree: false }))).toBeNull();
    expect(percentLength('width', '1%', facts({ floor: 20 }))).toBeNull();
    expect(percentLength('width', '10%', facts({ floor: 20 }))).toBe('60px');
    expect(percentLength('padding-left', '1%', facts({ clampFree: false, floor: 20 }))).toBe('6px');
  });

  it('leaves the margin a browser makes up alone', () => {
    expect(percentLength('margin-right', '10%', facts({ widthAuto: false }))).toBeNull();
    expect(percentLength('margin-right', '10%', facts({ widthAuto: null }))).toBeNull();
    expect(percentLength('margin-right', '10%', facts({ widthAuto: true }))).toBe('60px');
    expect(percentLength('margin-right', '10%', facts({ widthAuto: false, display: 'inline-block' }))).toBe('60px');
    expect(percentLength('margin-left', '10%', facts({ widthAuto: false }))).toBe('60px');
  });

  it('leaves insets to a box that is moved, and its top and bottom to a definite height', () => {
    expect(percentLength('top', '10%', facts())).toBeNull();
    expect(percentLength('left', '10%', facts({ position: 'relative' }))).toBe('60px');
    expect(percentLength('top', '10%', facts({ position: 'relative' }))).toBe('40px');
    expect(percentLength('top', '10%', facts({ position: 'sticky' }))).toBeNull();
  });

  it('leaves a vertical or right-to-left writing, or no containing block, alone', () => {
    expect(percentLength('width', '50%', facts({ horizontalLtr: false }))).toBeNull();
    expect(percentLength('width', '50%', facts({ block: null }))).toBeNull();
  });
});

describe('percentLength placed', () => {
  const placed = (position: string) => facts({ position, display: 'block', parentDisplay: 'grid' });

  it('takes everything from the containing block’s padding box', () => {
    for (const position of ['absolute', 'fixed']) {
      expect(percentLength('width', '50%', placed(position))).toBe('320px');
      expect(percentLength('height', '50%', placed(position))).toBe('210px');
      expect(percentLength('left', '25%', placed(position))).toBe('160px');
      expect(percentLength('top', '25%', placed(position))).toBe('105px');
      expect(percentLength('padding-top', '10%', placed(position))).toBe('64px');
    }
  });

  it('still leaves a clamped size alone', () => {
    expect(percentLength('width', '50%', { ...placed('absolute'), clampFree: false })).toBeNull();
  });
});

describe('referenceFor', () => {
  it('is nothing for what has no percent', () => {
    expect(referenceFor('font-size', facts())).toBeNull();
  });
});
