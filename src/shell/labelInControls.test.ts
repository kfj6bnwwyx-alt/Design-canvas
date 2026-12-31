// @vitest-environment happy-dom
import { createElement } from 'react';
import { expect, it } from 'vitest';
import type { Owner } from '../shared/components.ts';
import { STYLE_PROPS } from '../shared/protocol.ts';
import { ComponentLabel } from './ComponentLabel.tsx';
import { SelectedItem } from './SelectedItem.tsx';
import { rawCss } from './scaleCore.ts';
import { render } from './testRender.ts';

const button = {
  kind: 'component',
  id: 'a#Button',
  name: 'Button',
  file: 'a',
  line: 3,
  declaredAt: 1,
  uses: 1,
} as const;
const answer = (owner: Owner | null, waiting = false) => ({ waiting, owner, couldMark: false });

function label(owner: Owner | null, waiting = false) {
  const view = render(createElement(ComponentLabel, { answer: answer(owner, waiting), onPage: 1, reach: null }));
  const said = view.host.querySelector('.component-label');
  view.unmount();
  return said;
}

it('says its words apart from each other', () => {
  expect(label(button)?.textContent).toBe('Component: Button Used in 1 file');
});

it('says why it is not sure in words, not only in a tooltip', () => {
  const said = label({ kind: 'unknown', why: 'several' });
  expect(said?.textContent).toContain('Not sure');
  expect(said?.textContent).toContain('More than one place');
  expect(said?.getAttribute('title')).toContain('More than one place');
});

it('keeps its line while the answer comes, and when none does', () => {
  expect(label(null, true)?.getAttribute('aria-busy')).toBe('true');
  expect(label(null)?.textContent).toContain('Not sure');
});

it('shows in Controls for an element picked in a last-seen snapshot, as in a live page', () => {
  const el = {
    id: 'e1',
    tag: 'button',
    selector: 'button',
    classes: '',
    text: 'Save',
    html: '<button>',
    page: '/',
    styles: Object.fromEntries(STYLE_PROPS.map((prop) => [prop, '16px'])),
    display: 'block',
    rect: { x: 0, y: 0, width: 1, height: 1 },
    ancestors: [],
    overridden: [],
    similar: 1,
  };
  const none = () => {};
  const selected = { kind: 'element', frameId: 'f1', el, snapshot: true };
  const make = { offered: false, form: null, back: { current: false }, open: none };
  const props = {
    ready: { board: { frames: [], notes: [], connectors: [] }, active: { id: 'f1' } },
    view: { run: none, setHelp: none },
    board: { names: [] },
    selection: {
      selected,
      elementSel: selected,
      copySignal: null,
      similar: { reach: null },
      owner: answer(button),
      make,
    },
    edits: {
      scale: rawCss,
      scope: null,
      scopeDevice: null,
      setScoped: none,
      changedProps: () => new Set(),
      offScaleProps: () => new Set(),
      replacedProps: () => new Map(),
      overriddenProps: () => new Map(),
      change: none,
      resetElement: none,
      tokens: { rows: [], declaredOn: () => true, readAgain: none },
    },
    onScreen: true,
  };
  const { host, unmount } = render(createElement(SelectedItem, props as never));
  expect(host.querySelector('.sel-readonly')).not.toBeNull();
  expect(host.querySelector('.component-label')?.textContent).toContain('Component: Button');
  expect(host.querySelector('.make-offer')).toBeNull();
  unmount();
  make.offered = true;
  const live = render(createElement(SelectedItem, props as never));
  expect(live.host.querySelector('.make-offer')?.textContent).toBe('Make a component…');
  live.unmount();
});
