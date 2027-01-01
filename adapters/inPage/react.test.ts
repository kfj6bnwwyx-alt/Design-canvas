// @vitest-environment happy-dom
import { act, Component, Fragment, forwardRef, createElement as h, memo, type ReactNode, StrictMode } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { COMPONENTS_ASKED, type ComponentsDrawn } from '../../src/shared/componentsAsked.ts';
import { register } from './react.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
function draw(node: ReactNode, host: Element | ShadowRoot = document.body.appendChild(document.createElement('div'))) {
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(node));
  return { host, root };
}
afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
});

const FILE = 'src/ui.tsx';
function ask(name: string, file = FILE): ComponentsDrawn | null | undefined {
  let said: ComponentsDrawn | null | undefined;
  const answer = (drawn: ComponentsDrawn | null) => {
    said = drawn;
  };
  document.dispatchEvent(new CustomEvent(COMPONENTS_ASKED, { detail: { file, name, answer } }));
  return said;
}
const say = (n: Node) => (n instanceof Element ? n.outerHTML : `“${n.textContent}”`);
const drawn = (name: string) => ask(name)?.instances.map((parts) => parts.map(say).join(' + '));

const Field = ({ label = 'a' }: { label?: string }) => h('label', null, label);
const NameField = () => h(Field, { label: 'Name' });
const Provider = ({ children }: { children?: ReactNode }) => children;
const Pair = ({ n = 1 }: { n?: number }) => h(Fragment, null, h('dt', null, n), h('dd', null, n));
const List = ({ of }: { of: string[] }) => of.map((name) => h('li', { key: name }, name));
const Words = () => 'only words';
const Nothing = () => null;
const Quiet = memo(() => h('i'));
const Compared = memo(Field, () => false);
const Input = forwardRef<HTMLInputElement>((_, ref) => h('input', { ref }));
class Old extends Component {
  render() {
    return h('b');
  }
}
const Dialog = () => createPortal(h('dialog'), document.body);
const Tree = ({ deep = 2 }: { deep?: number }): ReactNode => (deep ? h(Tree, { deep: deep - 1 }) : h('u'));
const Before = () => h('s', null, 'before');
const After = () => h('s', null, 'after');
const Alias = Pair;
register(FILE, { Field, NameField, Provider, List, Words, Nothing, Quiet, Compared, Input, Old, Dialog, Tree });
register('src/pair.tsx', { Pair });

describe('the components on a page of React’s', () => {
  it('are told by what each drew outermost, whoever’s element that is', () => {
    draw(h('main', null, h(NameField), h(Field)));
    expect(drawn('NameField')).toEqual(['<label>Name</label>']);
    expect(drawn('Field')).toEqual(['<label>Name</label>', '<label>a</label>']);
  });

  it('has parts side by side as one, each of two apart, and a list as one', () => {
    draw(h('dl', null, h(Pair), h(Pair, { n: 2 })));
    expect(ask('Pair', 'src/pair.tsx')?.instances.map((p) => p.map(say).join(' + '))).toEqual([
      '<dt>1</dt> + <dd>1</dd>',
      '<dt>2</dt> + <dd>2</dd>',
    ]);
    draw(h('ul', null, h(List, { of: ['x', 'y', 'z'] })));
    expect(drawn('List')).toEqual(['<li>x</li> + <li>y</li> + <li>z</li>']);
  });

  it('has a wrapper that adds nothing, by what is in it', () => {
    draw(h(Provider, null, h('p'), h('q')));
    expect(drawn('Provider')).toEqual(['<p></p> + <q></q>']);
  });

  it('has one that draws words or nothing, as that', () => {
    draw(h('p', null, h(Words), h(Nothing)));
    expect([drawn('Words'), drawn('Nothing')]).toEqual([['“only words”'], ['']]);
  });

  it('has a wrapped one, a class and one drawn elsewhere, once each, in strict mode too', () => {
    draw(h(StrictMode, null, h(Quiet), h(Compared), h(Input), h(Old), h(Dialog)));
    expect([drawn('Quiet'), drawn('Input'), drawn('Old'), drawn('Dialog')]).toEqual([
      ['<i></i>'],
      ['<input>'],
      ['<b></b>'],
      ['<dialog></dialog>'],
    ]);
    expect([drawn('Compared'), drawn('Field')]).toEqual([['<label>a</label>'], ['<label>a</label>']]);
  });

  it('has each of one inside itself', () => {
    draw(h(Tree));
    expect(drawn('Tree')).toEqual(['<u></u>', '<u></u>', '<u></u>']);
  });

  it('follows the page as it changes, over every root, one in a shadow root too', () => {
    const { root } = draw(h(Field));
    const host = document.body.appendChild(document.createElement('div'));
    draw(h(Field, { label: 'in the shadow' }), host.attachShadow({ mode: 'open' }));
    expect(drawn('Field')).toHaveLength(2);
    act(() => root.render([h(Field, { key: 1 }), h(Field, { key: 2 })]));
    act(() => root.render([h(Field, { key: 2 }), h(Field, { key: 3 }), h(Field, { key: 4 })]));
    expect(drawn('Field')).toHaveLength(4);
    act(() => root.render(null));
    expect(drawn('Field')).toHaveLength(1);
  });

  it('has the code before and after a change as one', () => {
    register(FILE, { Changed: Before });
    register(FILE, { Changed: After });
    draw([h(Before, { key: 1 }), h(After, { key: 2 })]);
    expect(drawn('Changed')).toHaveLength(2);
  });

  it('is not sure of one thing under two names', () => {
    register('src/alias.tsx', { Alias });
    draw(h('dl', null, h(Alias)));
    expect(ask('Alias', 'src/alias.tsx')).toMatchObject({ unsure: true });
  });

  it('says it doesn’t know one it wasn’t told of, or a page with nothing of React’s on it', () => {
    expect(ask('Field')).toBeNull();
    draw(h(Field));
    expect([ask('Gone'), ask('Field', 'src/other.tsx')]).toEqual([null, null]);
    register(FILE, { Nope: undefined, Text: 'words' });
    expect([ask('Nope'), ask('Text')]).toEqual([null, null]);
  });

  it('answers nothing, and throws nothing, where the question isn’t one', () => {
    const odd = (detail: unknown) => document.dispatchEvent(new CustomEvent(COMPONENTS_ASKED, { detail }));
    for (const detail of [null, {}, { file: FILE, name: 'Field' }]) expect(() => odd(detail)).not.toThrow();
  });
});
