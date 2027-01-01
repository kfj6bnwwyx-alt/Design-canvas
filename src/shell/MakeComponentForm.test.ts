// @vitest-environment happy-dom

import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentNames } from '../shared/components.ts';
import { nameTaken } from '../shared/makeComponent.ts';
import { MakeComponentForm } from './MakeComponentForm.tsx';
import { match, part } from './makeForm.testing.ts';
import {
  adviceFor,
  canMake,
  chosenRows,
  type MakeForm,
  matchRows,
  nameProblem,
  placesOf,
  requestOf,
  uncertainName,
} from './makeForm.ts';
import { variesRows, withChoice } from './propChoices.ts';
import { render, type } from './testRender.ts';

const known = (names: string[], more: Partial<ComponentNames> = {}): ComponentNames => ({
  names,
  complete: true,
  folder: null,
  ...more,
});
const own = { page: '/', selector: '.a' };

describe('where a component can be made', () => {
  it('is on a one-off and on what looks repeated, and nowhere else', () => {
    expect((['one-off', 'repeated', 'component', 'unsure'] as const).filter(canMake)).toEqual(['one-off', 'repeated']);
  });
});

describe('the name', () => {
  it('is refused when the project has it, whatever its case', () => {
    expect(nameTaken('orderCard', ['Card', 'OrderCard'])).toBe('OrderCard');
    expect(nameTaken('ORDERCARD', ['OrderCard'])).toBe('OrderCard');
    expect(nameTaken('Order', ['OrderCard'])).toBeNull();
    expect(nameProblem('Ordercard', known(['OrderCard']))).toBe('The project already has OrderCard.');
  });

  it('says what is wrong with it as it is typed, and nothing before', () => {
    expect(nameProblem('', known([]))).toBeNull();
    expect(nameProblem('orderCard', known([]))).toBe('Start with a capital letter.');
    expect(nameProblem('1Card', known([]))).toBe('Start with a capital letter.');
    expect(nameProblem('Order card', known([]))).toBe('Use letters and numbers only.');
    expect(nameProblem('Ördercard', known([]))).toBe('Start with a capital letter.');
    expect(nameProblem(`A${'b'.repeat(60)}`, known([]))).toBe('Use 60 characters at most.');
    expect(nameProblem(`A${'b'.repeat(59)}`, known([]))).toBeNull();
  });

  it('is not said to be free where not everything was read', () => {
    expect(uncertainName('Card', known([]))).toBeNull();
    expect(uncertainName('', null)).toBeNull();
    const said = 'Not all of the project could be read, so it may have a Card already.';
    expect(uncertainName('Card', known([], { complete: false }))).toBe(said);
    expect(uncertainName('Card', null)).toBe(said);
  });

  it('is said to be looked for while the project is still being asked', () => {
    expect(uncertainName('Card', undefined)).toBe('Checking the name…');
    expect(uncertainName('', undefined)).toBeNull();
  });

  it('is refused where it would hide one of the language or of React', () => {
    for (const name of ['Date', 'Map', 'Object', 'Fragment', 'Suspense'])
      expect(nameProblem(name, known([]))).toBe(`${name} is a name JavaScript or React has already.`);
    expect(nameProblem('DateRow', known([]))).toBeNull();
  });
});

describe('the matches', () => {
  it('lists each once, those left out too, and holds on to the selected one', () => {
    const seen = [match('.a', 'Lamp'), match('.b', 'Desk'), match('.c', 'Chair', { page: '/orders' })];
    const rows = matchRows(
      seen,
      [
        { page: '/', selector: '.b' },
        { page: '/old', selector: '.gone' },
      ],
      own,
    );
    expect(rows.map((r) => [r.label, r.page, r.isIn, r.isOwn])).toEqual([
      ['Lamp', '/', true, true],
      ['Desk', '/', false, false],
      ['Chair', '/orders', true, false],
      ['.gone', '/old', false, false],
    ]);
  });

  it('unticks those past what one request takes, and holds on to the selected one', () => {
    const seen = Array.from({ length: 60 }, (_, i) => match(`.r${i}`, `n${i}`));
    const rows = matchRows(seen, [], { page: '/', selector: '.r59' });
    expect(chosenRows(rows)).toHaveLength(50);
    expect(rows.filter((r) => r.isIn && !r.isOver).map((r) => r.key)).toEqual(chosenRows(rows).map((r) => r.key));
    expect(rows[59]).toMatchObject({ isOwn: true, isIn: true });
    expect(rows[59].isOver).toBeUndefined();
    expect(rows[49].isOver).toBe(true);
    // One left out makes room for the next.
    expect(
      matchRows(seen, [{ page: '/', selector: '.r1' }], { page: '/', selector: '.r0' })[50].isOver,
    ).toBeUndefined();
  });

  it('counts one place in the code once, however often a page shows it', () => {
    const list = (selector: string) => match(selector, 'x', { source: 'src/List.tsx:4:3' });
    expect(placesOf([list('.a'), list('.b')])).toBe(1);
    expect(placesOf([list('.a'), match('.c', 'x', { source: 'src/Home.tsx:9:3' })])).toBe(2);
    // One that doesn't say is a place of its own, as far as can be told.
    expect(placesOf([list('.a'), match('.c', 'x')])).toBe(2);
  });

  it('advises under three places, and says nothing from three', () => {
    const at = (n: number) => match(`.a${n}`, 'x', { source: `src/Home.tsx:${n}:3` });
    expect(adviceFor([at(1)])).toBe('Used in 1 place. A component helps most from three.');
    expect(adviceFor([at(1), at(2)])).toBe('Used in 2 places. A component helps most from three.');
    expect(adviceFor([at(1), at(2), at(3)])).toBeNull();
    expect(adviceFor([])).toBeNull();
  });

  it('says only what is on the board where a page doesn’t say where it is written', () => {
    const at = (n: number) => match(`.a${n}`, 'x');
    expect(adviceFor([at(1), at(2)])).toBe('Found in 2 places on the board. A component helps most from three.');
    // Eight rows may be one loop: nothing says they are eight places.
    expect(adviceFor(Array.from({ length: 8 }, (_, i) => at(i)))).toBe('Found in 8 places on the board.');
  });
});

describe('the request', () => {
  it('has the name, what varies as it was ticked, and the places left in', () => {
    const seen = [match('.a', 'Lamp', { source: 'src/Home.tsx:4:3' }), match('.b', 'Desk'), match('.c', 'Chair')];
    const rows = matchRows(seen, [{ page: '/', selector: '.c' }], own);
    const varies = variesRows(
      rows.flatMap((r) => (r.isIn && r.read ? [r.read] : [])),
      new Map(),
    );
    expect(varies).toMatchObject([{ name: 'title', values: ['Lamp', 'Desk'], on: true }]);
    const off = variesRows(seen, withChoice(new Map(), varies, varies[0].key, { on: false }));
    expect(off).toMatchObject([{ on: false }]);
    expect(requestOf('OrderCard', varies, rows)).toEqual({
      name: 'OrderCard',
      varies: [{ path: '0', kind: 'text', name: 'title', values: ['Lamp', 'Desk'], on: true }],
      replace: [
        { page: '/', selector: '.a', source: 'src/Home.tsx:4:3' },
        { page: '/', selector: '.b' },
      ],
    });
  });

  it('keeps a tick for what it was put on, two colours of one element told apart', () => {
    const of = (a: string, b: string) =>
      match(a, 'x', {
        parts: [part('', a, { kind: 'colour', hint: 'color' }), part('', b, { kind: 'colour', hint: 'background' })],
      });
    const rows = variesRows([of('red', 'blue'), of('green', 'pink')], new Map());
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
    const next = variesRows(
      [of('red', 'blue'), of('green', 'pink')],
      withChoice(new Map(), rows, rows[1].key, { on: false }),
    );
    expect(next.map((r) => r.on)).toEqual([true, false]);
  });
});

describe('the names of props', () => {
  const of = (selector: string, title: string, price: string) =>
    match(selector, title, { parts: [part('0', title), part('1', price, { hint: 'price' })] });
  const seen = [of('.a', 'Lamp', '$1'), of('.b', 'Desk', '$2')];
  const typed = (...names: [number, string][]) => {
    const rows = variesRows(seen, new Map());
    return names.reduce<Parameters<typeof variesRows>[1]>(
      (had, [i, name]) => withChoice(had, rows, rows[i].key, { name }),
      new Map(),
    );
  };

  it('are the pages’ until one is typed, which is then said to be the person’s', () => {
    expect(variesRows(seen, new Map()).map((v) => [v.name, v.chosen])).toEqual([
      ['title', undefined],
      ['price', undefined],
    ]);
    expect(variesRows(seen, typed([0, 'heading'])).map((v) => [v.name, v.chosen, v.problem])).toEqual([
      ['heading', true, undefined],
      ['price', undefined, undefined],
    ]);
    // Typed back to what it was, it is the page's again.
    expect(variesRows(seen, typed([0, 'title']))[0].chosen).toBeUndefined();
  });

  it('say what is wrong with one that can’t be used, and with two alike', () => {
    expect(variesRows(seen, typed([0, '']))[0]).toMatchObject({ name: '', problem: 'Give it a name.' });
    expect(variesRows(seen, typed([0, 'class']))[0].problem).toContain('JavaScript');
    const same = variesRows(seen, typed([0, 'price']));
    expect(same.map((v) => v.problem)).toEqual(['Another prop is called price.', undefined]);
    expect(variesRows(seen, typed([0, 'x'], [1, 'x'])).every((v) => v.problem)).toBe(true);
    // One that is no prop takes no name from those that are.
    const choices = typed([0, 'price']);
    const rows = variesRows(seen, choices);
    expect(variesRows(seen, withChoice(choices, rows, rows[1].key, { on: false })).some((v) => v.problem)).toBe(false);
  });

  it('send what was typed for a prop, and the page’s own for what is none', () => {
    const choices = typed([0, 'heading'], [1, '2 bad']);
    const rows = variesRows(seen, choices);
    const varies = variesRows(seen, withChoice(choices, rows, rows[1].key, { on: false }));
    expect(varies[1]).toMatchObject({ name: '2 bad', on: false });
    expect(requestOf('OrderCard', varies, matchRows(seen, [], own)).varies).toEqual([
      { path: '0', kind: 'text', name: 'heading', values: ['Lamp', 'Desk'], on: true, chosen: true },
      { path: '1', kind: 'text', name: 'price', values: ['$1', '$2'], on: false },
    ]);
  });

  it('outlast the matches being read again, though another match changes what the parts are paired by', () => {
    const tagged = (selector: string, badge: boolean, title: string) => {
      const among = badge ? '2' : '1';
      const own = part(badge ? '1' : '0', title, { tagOnly: true, among, tags: 'h3' });
      return match(selector, title, { parts: badge ? [part('0', 'New', { hint: 'badge' }), own] : [own] });
    };
    const two = [tagged('.a', false, 'Lamp'), tagged('.b', false, 'Desk')];
    const rows = variesRows(two, new Map());
    const choices = withChoice(new Map(), rows, rows[0].key, { name: 'heading', on: false });
    const three = [...two, tagged('.c', true, 'Rug')];
    const [heading] = variesRows(three, choices);
    expect(heading.key).not.toBe(rows[0].key);
    expect(heading).toMatchObject({ name: 'heading', on: false, values: ['Lamp', 'Desk', 'Rug'] });
    // What is typed next is what counts, whichever way they are paired by then.
    const again = withChoice(choices, variesRows(three, choices), heading.key, { name: 'label' });
    expect(variesRows(two, again)[0]).toMatchObject({ name: 'label', on: false });
  });
});

function shown(more: Partial<MakeForm> = {}) {
  const seen = [match('.a', 'Lamp'), match('.b', 'Desk', { page: '/orders' })];
  const form: MakeForm = {
    name: 'OrderCard',
    setName: vi.fn(),
    problem: null,
    uncertain: null,
    varies: variesRows(seen, new Map()),
    setVaries: vi.fn(),
    setProp: vi.fn(),
    rows: matchRows(seen, [], own),
    setRow: vi.fn(),
    more: null,
    looks: [],
    unanswered: null,
    missing: null,
    advice: adviceFor(seen),
    instead: null,
    takeInstead: vi.fn(),
    sending: false,
    whyNot: null,
    send: vi.fn(),
    cancel: vi.fn(),
    ...more,
  };
  const view = render(createElement(MakeComponentForm, { form }));
  views.push(view.unmount);
  const button = (name: string) => [...view.host.querySelectorAll('button')].find((b) => b.textContent === name);
  return { form, host: view.host, button };
}
const views: (() => void)[] = [];
afterEach(() => {
  for (const unmount of views.splice(0)) unmount();
});

describe('the form', () => {
  it('says it in the words agreed, always with the warning, and starts at the name', () => {
    const { host, button } = shown();
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('Make a component');
    expect(host.textContent).toContain(
      'This changes several files, and the canvas can’t undo it. Commit your work first.',
    );
    expect(host.textContent).toContain('Found in 2 places on the board. A component helps most from three.');
    expect([...host.querySelectorAll('h3, legend, .make-label')].map((e) => e.textContent)).toEqual(
      expect.arrayContaining(['Name', 'What varies', 'Replace']),
    );
    expect(document.activeElement).toBe(host.querySelector('input[name="component"]'));
    expect(button('Make component')?.disabled).toBe(false);
    expect(button('Cancel')).toBeDefined();
  });

  it('never blocks for the advice, and does for a name that can’t be used', () => {
    expect(shown({ advice: 'Used in 1 place.' }).button('Make component')?.disabled).toBe(false);
    const bad = shown({ problem: 'The project already has OrderCard.' });
    expect(bad.button('Make component')?.disabled).toBe(true);
    expect(bad.host.querySelector('[role="alert"], [aria-live]')?.textContent).toContain('already has OrderCard');
    expect(shown({ name: '' }).button('Make component')?.disabled).toBe(true);
    expect(shown({ whyNot: 'Claude isn’t here' }).button('Make component')?.disabled).toBe(true);
    expect(shown({ sending: true }).button('Make component')?.disabled).toBe(true);
  });

  it('takes the name, the ticks and the matches left out', () => {
    const { host, form } = shown();
    type(host.querySelector('input[name="component"]') as HTMLInputElement, 'Tile');
    expect(form.setName).toHaveBeenCalledWith('Tile');
    const boxes = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    // What varies, the selected one, which stays, and the other.
    expect(boxes.map((b) => b.disabled)).toEqual([false, true, false]);
    act(() => boxes[0].click());
    act(() => boxes[2].click());
    expect(form.setVaries).toHaveBeenCalledWith(form.varies[0].key, false);
    expect(form.setRow).toHaveBeenCalledWith(form.rows[1], false);
  });

  it('has a field for each prop’s name, and is held by one that can’t be used, which says why', () => {
    const { host, form } = shown();
    const field = () => host.querySelector<HTMLInputElement>('input[name="prop"]') as HTMLInputElement;
    expect(field().value).toBe('title');
    expect(field().getAttribute('aria-label')).toBe('Prop for Lamp, Desk');
    type(field(), 'heading');
    expect(form.setProp).toHaveBeenCalledWith(form.varies[0].key, 'heading');
    const bad = shown({ varies: [{ ...form.varies[0], name: 'class', problem: 'Not that.' }] });
    expect(bad.button('Make component')?.disabled).toBe(true);
    const input = bad.host.querySelector('input[name="prop"]');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(bad.host.querySelector(`[id="${input?.getAttribute('aria-describedby')}"]`)?.textContent).toBe('Not that.');
    expect(bad.host.querySelector('.make-actions')?.previousElementSibling?.textContent).toBe(
      'A prop’s name can’t be used.',
    );
    const off = shown({ varies: [{ ...form.varies[0], on: false }] });
    expect(off.host.querySelector<HTMLInputElement>('input[name="prop"]')?.disabled).toBe(true);
    expect(off.button('Make component')?.disabled).toBe(false);
  });

  it('is off without the selected element, and says why and which screens are left out beside the button', () => {
    const { host, button } = shown({ missing: 'Reading the page…', unanswered: '1 screen hasn’t answered.' });
    expect(button('Make component')?.disabled).toBe(true);
    expect(host.querySelector('.make-actions')?.previousElementSibling?.textContent).toBe(
      'Reading the page…1 screen hasn’t answered.',
    );
    expect(shown({ unanswered: '1 screen hasn’t answered.' }).button('Make component')?.disabled).toBe(false);
  });

  it('shows one past the limit as not to be replaced, and one that is a component already with its name', () => {
    const [own, over, made] = matchRows([match('.a', 'Lamp'), match('.b', 'Desk'), match('.c', 'Chair')], [], {
      page: '/',
      selector: '.a',
    });
    const { host } = shown({ rows: [own, { ...over, isOver: true }, { ...made, made: 'Card' }], varies: [] });
    const boxes = [...host.querySelectorAll<HTMLInputElement>('.make-matches input')];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([
      [true, true],
      [false, true],
      [true, false],
    ]);
    expect(host.querySelectorAll('.make-matches li')[2].textContent).toContain('already Card');
  });

  it('says what was compared where nothing differs, and which looks do', () => {
    const same = [match('.a', 'Lamp'), match('.b', 'Lamp')];
    const said = (more: Partial<MakeForm>) =>
      shown({ rows: matchRows(same, [], own), varies: [], ...more }).host.querySelector('fieldset')?.textContent;
    expect(said({})).toBe(
      'What variesNo words, pictures, links or colours differ. Styles inside them weren’t compared.',
    );
    expect(said({ looks: [{ of: 'padding-top', line: 'padding-top: 4px, 8px' }] })).toContain(
      'Their look differs, which Claude is told to keep: padding-top.',
    );
    const hidden = matchRows([same[0], { ...same[1], hidden: true }], [], own);
    expect(said({ rows: hidden })).toContain('A field or something private in them isn’t read, so more may vary.');
    expect(said({ rows: hidden })).not.toContain('No words');
  });

  it('says that parts were not matched up, and why, where that would be a guess', () => {
    const of = (selector: string, ...words: string[]) =>
      match(selector, '', {
        parts: words.map((w, i) => part(`${i}`, w, { hint: 'p', tagOnly: true, among: `${words.length}` })),
      });
    const seen = [of('.a', 'New', 'Lamp'), of('.b', 'Desk')];
    const said = (all: typeof seen) =>
      shown({ rows: matchRows(all, [], own), varies: variesRows(all, new Map()) }).host.querySelector('fieldset')
        ?.textContent;
    expect(said(seen)).toContain('New; not matched up');
    // A long value cuts that off its row, so the row's title has it too.
    const { host } = shown({ varies: variesRows(seen, new Map()) });
    expect(host.querySelector('fieldset .make-values')?.getAttribute('title')).toBe('New\nnot matched up');
    expect(said(seen)).not.toContain('not in every one');
    expect(said(seen)).toContain(
      'Some have more parts than others, and nothing says which is which, so those parts are listed apart.',
    );
    expect(said([of('.a', 'Lamp'), of('.b', 'Desk')])).not.toContain('apart');
  });

  it('never says nothing varies of what it could not read to its end, nor that one alone is the same', () => {
    const long = [match('.a', 'Lamp', { more: true }), match('.b', 'Lamp', { more: true })];
    const said = (seen: typeof long) =>
      shown({ rows: matchRows(seen, [], own), varies: [] }).host.querySelector('fieldset')?.textContent;
    expect(said(long)).toContain('more may vary');
    expect(said(long)).not.toContain('the same');
    expect(said(long.slice(0, 1).map((m) => ({ ...m, more: undefined })))).toBe('What variesNothing found in it.');
  });

  it('offers what is there already first, by its name', () => {
    const { host, form, button } = shown({ instead: 'Card', missing: null });
    expect(host.querySelector('.make-instead')?.textContent).toContain('the canvas can’t undo it');
    const first = host.querySelector('[role="dialog"] > *:nth-child(2)');
    expect(first?.textContent).toContain('This looks like Card. Use it instead?');
    act(() => button('Use Card')?.click());
    expect(form.takeInstead).toHaveBeenCalled();
  });

  it('is left by Esc and by Cancel with nothing sent, and Esc goes no further', () => {
    const { host, form, button } = shown();
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    act(
      () =>
        void host
          .querySelector('input')
          ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    );
    window.removeEventListener('keydown', outside);
    expect(form.cancel).toHaveBeenCalledTimes(1);
    expect(outside).not.toHaveBeenCalled();
    act(() => button('Cancel')?.click());
    expect(form.cancel).toHaveBeenCalledTimes(2);
    expect(form.send).not.toHaveBeenCalled();
  });

  it('shows what a page says as text', () => {
    const seen = [match('.a', '<img src=x onerror=alert(1)>'), match('.b', 'Desk')];
    const { host } = shown({ rows: matchRows(seen, [], own), varies: variesRows(seen, new Map()) });
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('<img src=x');
  });
});
