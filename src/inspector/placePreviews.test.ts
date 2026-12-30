// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Overrides } from './overrides.ts';
import { PlacePreviews } from './placePreviews.ts';

vi.mock('./frames.ts', () => ({ nextFrame: (run: () => void) => setTimeout(run, 0) }));

const PLACE = 'src/ui/Button.tsx:5:5';
const page = (html: string) => {
  document.body.innerHTML = html;
  return [...document.querySelectorAll<HTMLElement>('button')];
};
const button = (more = '') => `<button data-canvas-source="${PLACE}" ${more}>Save</button>`;
const set = (value: string | null, more: object = {}) =>
  ({
    type: 'set-style',
    id: 'el1',
    selector: 'button',
    prop: 'gap',
    value,
    media: null,
    alsoAt: PLACE,
    ...more,
  }) as const;
const gaps = (els: HTMLElement[]) => els.map((el) => el.style.getPropertyValue('gap'));
const soon = () => new Promise((done) => setTimeout(done, 10));

const made: PlacePreviews[] = [];
const make = (find: () => Element | null = () => null) => {
  const overrides = new Overrides();
  const places = new PlacePreviews(overrides, find);
  made.push(places);
  return { overrides, places };
};

afterEach(() => {
  // Each stops watching the page.
  for (const places of made.splice(0)) places.reset();
  document.body.innerHTML = '';
});

describe('PlacePreviews', () => {
  it('styles every element written at the place, those in open shadow roots too, and no other', () => {
    const [a, b, c] = page(`${button()}${button()}<button data-canvas-source="src/ui/Button.tsx:9:5">x</button>`);
    const host = document.body.appendChild(document.createElement('div'));
    host.attachShadow({ mode: 'open' }).innerHTML = button();
    const shadowed = host.shadowRoot?.querySelector('button') as HTMLElement;
    const { places } = make();
    places.set(set('8px'));
    expect(gaps([a, b, shadowed, c])).toEqual(['8px', '8px', '8px', '']);
  });

  it('styles one added later, and puts each element’s own style back when taken off', async () => {
    const [a] = page(button('style="gap: 2px"'));
    const { places } = make();
    places.set(set('8px'));
    document.body.insertAdjacentHTML('beforeend', button());
    await soon();
    const all = [...document.querySelectorAll<HTMLElement>('button')];
    expect(gaps(all)).toEqual(['8px', '8px']);
    places.reset('el1');
    expect(gaps(all)).toEqual(['2px', '']);
    expect(all[1].hasAttribute('style')).toBe(false);
    expect(a.style.getPropertyPriority('gap')).toBe('');
  });

  it('keeps an element’s own preview over the one it shares', () => {
    const [a, b] = page(`${button()}${button()}`);
    const { overrides, places } = make();
    overrides.set(a, 'gap', '3px');
    places.set(set('8px'));
    expect(gaps([a, b])).toEqual(['3px', '8px']);
    places.reset('el1');
    expect(gaps([a, b])).toEqual(['3px', '']);
    overrides.reset(a);
    expect(gaps([a, b])).toEqual(['', '']);
  });

  it('takes one value off and leaves the rest', () => {
    const [a] = page(button());
    const { places } = make();
    places.set(set('8px'));
    places.set(set('red', { prop: 'color' }));
    places.set(set(null));
    expect([a.style.gap, a.style.color]).toEqual(['', 'red']);
  });

  it('with `beside`, styles only those listed with the one picked', () => {
    const li = `<li data-canvas-source="src/Row.tsx:3:5">${button()}</li>`;
    page(`<ul>${li}${li}</ul><ul>${li}</ul>`);
    const rows = [...document.querySelectorAll<HTMLElement>('li')];
    const buttons = [...document.querySelectorAll<HTMLElement>('button')];
    const { places } = make(() => rows[0]);
    const row = { alsoAt: 'src/Row.tsx:3:5', beside: { from: 1, to: 9 }, selector: 'li' };
    places.set(set('8px', row));
    expect(gaps(rows)).toEqual(['8px', '8px', '']);
    expect(gaps(buttons)).toEqual(['', '', '']);
  });

  it('with `beside`, goes by the component’s own lines where another of its file is around it', () => {
    const F = 'src/ui/card.tsx';
    const card = `<div data-canvas-source="${F}:5:5"><h3 data-canvas-source="${F}:20:5">t</h3></div>`;
    page(`<ul>${card}${card}</ul>`);
    const titles = [...document.querySelectorAll<HTMLElement>('h3')];
    const { places } = make(() => titles[0]);
    places.set(set('8px', { alsoAt: `${F}:20:5`, beside: { from: 18, to: 24 }, selector: 'h3' }));
    expect(gaps(titles)).toEqual(['8px', '']);
  });

  it('ignores a place that isn’t one, and watches the page only while it has a preview', () => {
    const watch = vi.spyOn(MutationObserver.prototype, 'observe');
    const stop = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const [a] = page(button());
    const { places } = make();
    places.set(set('8px', { alsoAt: 'nowhere' }));
    expect(gaps([a])).toEqual(['']);
    expect(watch).not.toHaveBeenCalled();
    places.set(set('8px'));
    expect(watch).toHaveBeenCalled();
    places.reset();
    expect(stop).toHaveBeenCalled();
    watch.mockRestore();
    stop.mockRestore();
  });
});
