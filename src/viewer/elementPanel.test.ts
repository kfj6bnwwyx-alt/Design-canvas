import { describe, expect, it } from 'vitest';
import {
  boxNumber,
  colorText,
  elementPanel,
  panelFor,
  pictureNote,
  sizeLine,
  swatchOf,
  tidyLength,
} from './elementPanel.ts';
import { snapshot } from './testSnapshot.ts';

describe('elementPanel', () => {
  const panel = elementPanel(snapshot(), '/__canvas-draft/checkout', 'Mobile');

  it('names the element as the canvas does, with its tag, size and path', () => {
    expect(panel.name).toBe('Place order · /__canvas-draft/checkout · Mobile');
    expect(panel.label).toBe('button.primary');
    expect(panel.size).toBe('160×48');
    expect(panel.crumbs).toEqual(['body', 'main.page', 'button.primary']);
  });

  it('names one marked private by what it is, and says that is why there are no words', () => {
    const el = snapshot({ text: '████ ███', html: '<p class="who" data-canvas-masked>', tag: 'p', classes: 'who' });
    const marked = elementPanel(el, '/a', 'Mobile');
    expect(marked.isPrivate).toBe(true);
    expect(marked.name).not.toContain('█');
    expect(panel.isPrivate).toBe(false);
  });

  it('draws the box with its padding and margin in numbers', () => {
    expect(panel.box.padding).toEqual({ top: '12', right: '24', bottom: '12', left: '24' });
    expect(panel.box.margin).toEqual({ top: '0', right: '0', bottom: '0', left: '0' });
    expect(panel.box).toMatchObject({ width: '160', height: '48' });
  });

  it('shows type, fill and layout as text, colours as the shell shows them', () => {
    const value = (rows: typeof panel.type, label: string) => rows.find((r) => r.label === label);
    expect(value(panel.type, 'Size')?.value).toBe('16px');
    expect(value(panel.type, 'Line height')?.value).toBe('normal');
    expect(value(panel.type, 'Colour')).toMatchObject({ value: '#ffffff', swatch: 'rgba(255, 255, 255, 1)' });
    expect(value(panel.fill, 'Fill')).toMatchObject({ value: '#2563eb' });
    expect(value(panel.fill, 'Radius')?.value).toBe('8px');
    expect(value(panel.fill, 'Opacity')?.value).toBe('100%');
    expect(panel.layout.map((r) => r.label)).toEqual(['Display', 'Direction', 'Align', 'Justify', 'Gap']);
    expect(value(panel.layout, 'Gap')?.value).toBe('8px');
  });

  it('lists the element’s own classes and its selector', () => {
    expect(panel.classes).toEqual(['primary', 'big']);
    expect(panel.selector).toBe('main > button.primary');
  });

  it('shows layout rows only where they apply', () => {
    const block = elementPanel(snapshot({ display: 'block' }), '/', 'Laptop');
    expect(block.layout.map((r) => r.label)).toEqual(['Display']);
  });
});

describe('values', () => {
  it('tidies lengths and keeps keywords', () => {
    expect(tidyLength('16.66667px')).toBe('16.67px');
    expect(tidyLength('auto')).toBe('auto');
    expect(boxNumber('-4px')).toBe('-4');
  });

  it('writes colours compactly, transparent as None', () => {
    expect(colorText('rgba(0, 0, 0, 0)')).toBe('None');
    expect(colorText('rgba(0, 0, 0, 0.5)')).toBe('rgba(0,0,0,0.5)');
    expect(colorText('oklch(0.5 0.1 200)')).toBe('oklch(0.5 0.1 200)');
  });

  it('paints a swatch only from a colour it could read', () => {
    expect(swatchOf('rgb(1, 2, 3)')).toBe('rgba(1, 2, 3, 1)');
    expect(swatchOf('url(javascript:x)')).toBeUndefined();
  });
});

describe('panelFor', () => {
  const frames = [{ id: 'f_a', path: '/__canvas-draft/checkout', device: 'Mobile', x: 0, y: 0 }];
  const sources = { f_a: { kind: 'draft', file: 'drafts/checkout.html' } } as const;

  it('reads what’s picked on a screen with the canvas’s page and the screen’s device', () => {
    const panel = panelFor({ screen: 'f_a', element: snapshot() }, frames, sources);
    expect(panel?.name).toBe('Place order · /__canvas-draft/checkout · Mobile');
  });

  it('has nothing to show for nothing picked, or a screen that isn’t there', () => {
    expect(panelFor(null, frames, sources)).toBeNull();
    expect(panelFor({ screen: 'f_gone', element: snapshot() }, frames, sources)).toBeNull();
  });
});

describe('pictureNote', () => {
  const sources = {
    pic: { kind: 'image', file: 'shots/pic.png', capturedAt: '2026-12-01T12:00:00Z', width: 1, height: 1 },
    page: { kind: 'draft', file: 'drafts/page.html' },
  } as const;

  it('says an element picked on a picture has the values saved with it', () => {
    expect(pictureNote({ screen: 'pic', from: 'picture' }, { ...sources })).toMatch(/saved when the picture was taken/);
  });

  it('says nothing for an element in a running page, or nothing picked', () => {
    expect(pictureNote({ screen: 'page', from: 'inspector' }, { ...sources })).toBeNull();
    expect(pictureNote({ screen: 'page', from: 'picture' }, { ...sources })).toBeNull();
    expect(pictureNote(null, { ...sources })).toBeNull();
  });
});

describe('a shape inside an svg', () => {
  it('shows its fill and stroke where an element shows its background', () => {
    const shape = { ...snapshot(), tag: 'path', paint: { fill: 'rgb(255, 0, 0)', stroke: 'none' } };
    const { fill } = elementPanel(shape, '/', 'Mobile');
    expect(fill.map((r) => [r.label, r.value])).toEqual([
      ['Fill', '#ff0000'],
      ['Stroke', 'None'],
    ]);
    expect(fill[0].swatch).toBe('rgba(255, 0, 0, 1)');
  });
});

describe('what set each value', () => {
  it('names the token and the class beside the value, for the props the panel shows', () => {
    const el = {
      ...snapshot(),
      tokens: { 'background-color': '--surface', color: '--ink' },
      setBy: { 'background-color': 'btn', 'font-size': 'text-lg' },
    };
    const p = elementPanel(el, '/', 'Mobile');
    expect(p.fill.find((r) => r.label === 'Fill')?.from).toBe('--surface · .btn');
    expect(p.type.find((r) => r.label === 'Colour')?.from).toBe('--ink');
    expect(p.type.find((r) => r.label === 'Size')?.from).toBe('.text-lg');
    expect(p.fill.find((r) => r.label === 'Radius')?.from).toBeUndefined();
  });

  it('shows nothing a page sent that is not a short token or class, since a live page’s inspector is only trusted so far', () => {
    const el = {
      ...snapshot(),
      tokens: { color: 'not a token', opacity: '--'.padEnd(200, 'x') },
      setBy: { color: 'a b' },
    } as never;
    const p = elementPanel(el, '/', 'Mobile');
    expect([...p.type, ...p.fill, ...p.layout].some((r) => r.from)).toBe(false);
  });

  it('names nothing for an element the page named nothing for', () => {
    const p = elementPanel(snapshot(), '/', 'Mobile');
    expect([...p.type, ...p.fill, ...p.layout].some((r) => r.from)).toBe(false);
    expect(p.box.from).toEqual({});
  });

  it('names what set the box figure’s sides, once for a ring set by one name, by side where they differ', () => {
    const el = {
      ...snapshot(),
      tokens: { 'margin-top': '--gap' },
      setBy: {
        'padding-top': 'p-4',
        'padding-right': 'p-4',
        'padding-bottom': 'p-4',
        'padding-left': 'p-4',
        'margin-top': 'my-2',
        'margin-bottom': 'my-2',
        'margin-left': 'ml-auto',
      },
    };
    const p = elementPanel(el, '/', 'Mobile');
    expect(p.box.from.padding).toBe('.p-4');
    expect(p.box.from.margin).toBe('top --gap · .my-2, bottom .my-2, left .ml-auto');
    expect(p.box.sideFrom.padding.left).toBe('.p-4');
    expect(p.box.sideFrom.margin.right).toBeUndefined();
  });

  it('groups the sides one name sets', () => {
    const el = { ...snapshot(), setBy: { 'padding-left': 'px-6', 'padding-right': 'px-6', 'padding-top': 'pt-1' } };
    expect(elementPanel(el, '/', 'Mobile').box.from.padding).toBe('top .pt-1, right and left .px-6');
  });
});

describe('a picture whose map was cut', () => {
  it('says so beside when it was recorded', () => {
    const sources = {
      a: { kind: 'image' as const, file: 'a.png', capturedAt: '2026-01-02T03:04:05Z', width: 1, height: 1 },
    };
    const picked = { screen: 'a', from: 'picture' as const };
    expect(pictureNote(picked, sources, () => false)).not.toContain('weren’t recorded');
    expect(pictureNote(picked, sources, () => true)).toContain('Some small elements on this page weren’t recorded');
    expect(pictureNote(picked, sources, () => true)).not.toContain('..');
  });
});

describe('sizeLine', () => {
  it('says one name when it set both sides, else each after its side', () => {
    expect(sizeLine('.size-4', '.size-4')).toBe('.size-4');
    expect(sizeLine('--w · .box', undefined)).toBe('width --w · .box');
    expect(sizeLine('.w-4', '.h-8')).toBe('width .w-4, height .h-8');
    expect(sizeLine(undefined, undefined)).toBeUndefined();
  });
});
