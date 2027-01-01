// @vitest-environment happy-dom
// What the plugin adds changes nothing an app draws or does, but for the attribute: one app, its code as written and as
// the dev server gives it, drawn with React in development, side by side.

import { createRequire } from 'node:module';
import { transform } from 'esbuild';
import { parseAst } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';
import { COMPONENTS_ASKED, type ComponentsDrawn } from '../src/shared/componentsAsked.ts';
import { SOURCE_ATTRIBUTE } from '../src/shared/sourcePlace.ts';
import * as inPage from './inPage/react.js';
import { jsx } from './jsx.ts';
import { marked } from './mark.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Components that would show a change: they pass on, compare, clone and write down all they are given. */
const APP = `
import { Children, cloneElement, createContext, Fragment, forwardRef, isValidElement, memo, StrictMode, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
const Theme = createContext('light');
const Spread = (props) => { log('Spread', Object.keys(props)); return <div {...props} />; };
const Strict = (props) => { const extra = Object.keys(props).filter((k) => k !== 'label'); if (extra.length) throw new Error(extra.join()); return <b>{props.label}</b>; };
const Same = memo((props) => { log('Same', JSON.stringify(props)); return <i>{props.n}</i>; }, (a, b) => { log('compare', Object.keys(a), Object.keys(b)); return a.n === b.n; });
const Plain = memo(function Plain({ n }) { log('Plain', n); return <i>{n}</i>; });
const Field = forwardRef(function Field({ label, ...rest }, ref) { return <label><input ref={ref} {...rest} />{label}</label>; });
const Wrapper = ({ children }) => children;
const Pair = () => <><dt>a</dt><dd>b</dd></>;
const NameField = (props) => <Field label="Name" {...props} />;
const Cloner = ({ children }) => Children.map(children, (c) => { log('child', isValidElement(c), c.key, Object.keys(c.props)); return cloneElement(c, { title: 'cloned' }); });
const Counter = ({ from = 1 }) => {
  const [n, setN] = useState(from); const id = useId(); const ref = useRef(null); const renders = useRef(0);
  const twice = useMemo(() => { log('memo'); return n * 2; }, [n]);
  useLayoutEffect(() => { log('layout', ref.current.tagName); return () => log('layout off'); }, [n]);
  useEffect(() => { log('effect', n); return () => log('effect off', n); }, [n]);
  renders.current++;
  return <button id={id} ref={ref} onClick={() => setN(n + 1)}>{n} {twice} {useContext(Theme)}</button>;
};
export default function App({ rows }) {
  const field = useRef(null);
  useEffect(() => { log('field', field.current.tagName); }, []);
  return (
    <StrictMode>
      <Theme.Provider value="dark">
        <Wrapper><Spread className="a" data-x="1"><Strict label="l" /></Spread></Wrapper>
        <Same n={1} /><Plain n={1} />
        <NameField ref={field} name="name" />
        <dl><Pair /><Pair /></dl>
        <Cloner><Spread key="k" /><p>p</p></Cloner>
        <ul>{rows.map((r) => <Fragment key={r}><Strict label={r} /></Fragment>)}</ul>
        {rows.map((r) => <Strict label={r} />)}
        <Spread odd={true} />
        <Counter />
      </Theme.Provider>
    </StrictMode>
  );
}
`;

const require = createRequire(import.meta.url);
const ADDRESS = 'virtual:canvas-components/react';

/** React as a page just opened has it: it says each warning once. */
function freshReact() {
  for (const file of Object.keys(require.cache))
    if (/node_modules\/(?:react|react-dom|scheduler)\//.test(file)) delete require.cache[file];
  return {
    ...(require('react') as Pick<typeof import('react'), 'act' | 'createElement'>),
    ...(require('react-dom/client') as Pick<typeof import('react-dom/client'), 'createRoot'>),
  };
}

async function load(code: string, log: (...said: unknown[]) => void) {
  const out = await transform(code, { loader: 'jsx', format: 'cjs', jsx: 'automatic', jsxDev: true });
  const module = { exports: {} as { default: (props: { rows: string[] }) => React.ReactNode } };
  const get = (id: string) => (id === ADDRESS ? inPage : require(id));
  new Function('require', 'module', 'exports', 'log', out.code)(get, module, module.exports, log);
  return module.exports.default;
}

/** Draw it, press its button, draw it with other rows and take it away: all that came of it. */
async function run(code: string, look: () => void = () => {}) {
  const said: unknown[] = [];
  const log = (...words: unknown[]) => void said.push(words);
  const warned = vi.spyOn(console, 'error').mockImplementation((text: string, ...more: unknown[]) => {
    // The stacks React adds have lines of this test's own code.
    log('warning', text, ...more.filter((m) => typeof m === 'string' && !m.includes('\n')));
  });
  const { act, createElement, createRoot } = freshReact();
  const App = await load(code, log);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const html: string[] = [];
  const step = (act1: () => void) => {
    act(act1);
    look();
    html.push(host.innerHTML);
  };
  step(() => root.render(createElement(App, { rows: ['x', 'y'] })));
  step(() => host.querySelector('button')?.click());
  step(() => root.render(createElement(App, { rows: ['y', 'z', 'x'] })));
  step(() => root.unmount());
  warned.mockRestore();
  return { said, html };
}

afterEach(() => {
  document.body.innerHTML = '';
});

const withPlugin = (address?: string) =>
  marked(APP, 'src/App.jsx', jsx, (c, lang) => parseAst(c, { lang }), address)?.code ?? '';
const ask = (name: string) => {
  const found: (ComponentsDrawn | null)[] = [];
  const answer = (drawn: ComponentsDrawn | null) => found.push(drawn);
  document.dispatchEvent(new CustomEvent(COMPONENTS_ASKED, { detail: { file: 'src/App.jsx', name, answer } }));
  return found[0]?.instances.length;
};
const ownAttribute = new RegExp(` ${SOURCE_ATTRIBUTE}="[^"]*"`, 'g');

it('draws, warns, compares and runs as without it, whether or not the canvas asks', async () => {
  const code = withPlugin(ADDRESS);
  expect(code).toContain('__canvasComponents("src/App.jsx"');
  const without = await run(APP);
  const marks = await run(withPlugin());
  const counts: (number | undefined)[] = [];
  const quiet = await run(code);
  const asked = await run(code, () => counts.push(ask('Strict'), ask('Pair')));
  expect(without.said.length).toBeGreaterThan(30);
  expect(without.said.flat()).toContain('warning');
  for (const one of [quiet, asked]) {
    // What tells of components adds nothing at all to what the attribute alone does.
    expect(one).toEqual(marks);
    expect(one.html.map((h) => h.replaceAll(ownAttribute, ''))).toEqual(without.html);
    // An element a page passes on has the attribute as it has any other: a component never does.
    const given = one.said.map((s) =>
      (s as unknown[]).map((w) => (Array.isArray(w) ? w.filter((k) => k !== SOURCE_ATTRIBUTE) : w)),
    );
    expect(given).toEqual(without.said);
  }
  // It does tell, at each step: what was asked of is what was drawn.
  expect(counts).toEqual([5, 2, 5, 2, 7, 2, undefined, undefined]);
});

it('leaves every component’s tag, and all that is given to it, as it is written', () => {
  const code = withPlugin(ADDRESS);
  const tags = (of: string) => of.match(/<[A-Z][^>]*>/g);
  expect(tags(code.slice(0, code.indexOf('import { register')))).toEqual(tags(APP));
});
