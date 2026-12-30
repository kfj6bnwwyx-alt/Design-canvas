import { describe, expect, it } from 'vitest';
import type { ComponentDetail, ComponentInfo, Contents, Part } from '../../src/shared/components.ts';
import { propsOf } from './propsOf.ts';
import { slotsOf } from './slotsOf.ts';

const info = (name: string, file: string, uses: string[], more: Partial<ComponentInfo> = {}): ComponentInfo => ({
  id: `${file}#${name}`,
  name,
  file,
  line: 1,
  end: 9,
  page: false,
  maybePage: false,
  uses,
  ...more,
});
const slot = (name: string, used: Part['used'] = []): Part => ({
  name,
  kind: 'slot',
  used,
  inCode: 0,
  unset: 0,
});
const card = info('Card', 'Card.tsx', ['Home.tsx']);
const detail = (parts: Part[]) => ({ ...card, parts }) as ComponentDetail;
const all = [
  card,
  info('Button', 'Button.tsx', ['Home.tsx']),
  info('Icon', 'Icon.tsx', ['Home.tsx', 'Card.tsx']),
  info('Home', 'Home.tsx', [], { page: true }),
];
const contents = (held: Contents['held'], more: Partial<Contents> = {}): Contents => ({
  at: 'Card.tsx:2:3',
  around: 'Home.tsx:4:1',
  held,
  bare: false,
  ...more,
});
const one = (c: Contents) => slotsOf(all, detail([slot('children')]), c);
const holds = (c: Contents) => one(c)[0]?.holds;
const at = (source: string, text = false) => ({ source, text });

describe('slotsOf', () => {
  it('names a component the caller passed in, and text written where it is used', () => {
    expect(holds(contents([at('Button.tsx:2:1')]))).toBe('Button');
    expect(holds(contents([at('Home.tsx:5:1', true)]))).toBe('text');
    expect(holds(contents([at('Button.tsx:2:1'), at('Button.tsx:2:1'), at('Home.tsx:5:1', true)]))).toBe(
      'Button, text',
    );
  });

  it('says that nothing is shown only where there is nothing at all in it', () => {
    expect(holds(contents([], { bare: true }))).toBe('Nothing shown');
    expect(holds(contents([]))).toBeNull();
  });

  it('says nothing where it cannot tell who put it there', () => {
    // Card renders an Icon itself, so this one may be Card's own.
    expect(holds(contents([at('Icon.tsx:2:1')]))).toBeNull();
    expect(holds(contents([at('Home.tsx:5:1')]))).toBeNull();
    expect(holds(contents([at('Elsewhere.tsx:2:1')]))).toBeNull();
    expect(holds(contents([at('Button.tsx:2:1'), at('nonsense')]))).toBeNull();
    expect(holds(contents([at('Button.tsx:2:1')], { more: true }))).toBeNull();
  });

  it('is only for the outermost element of an instance', () => {
    expect(one(contents([], { around: 'Card.tsx:2:3', bare: true }))).toEqual([]);
    expect(one(contents([], { at: 'Home.tsx:5:1', bare: true }))).toEqual([]);
  });

  it('says what the code usually puts in each where there are several', () => {
    const parts = [slot('header', [{ value: 'Title', count: 2 }]), slot('children')];
    expect(slotsOf(all, detail(parts), contents([at('Button.tsx:2:1')]))).toEqual([
      { name: 'header', holds: null, usual: ['Title'] },
      { name: 'children', holds: null, usual: [] },
    ]);
    expect(slotsOf(all, detail([]), contents([]))).toEqual([]);
  });

  it('says nothing where something else may hold it: a prop that can’t be told, or one that wasn’t read', () => {
    const held = contents([at('Button.tsx:2:1')]);
    const other = { ...slot('icon'), kind: 'other' as const };
    expect(slotsOf(all, detail([slot('children'), other]), held)[0].holds).toBe('Button');
    expect(slotsOf(all, detail([slot('children'), { ...other, mayHold: true }]), held)[0].holds).toBeNull();
    expect(slotsOf(all, { ...detail([slot('children')]), unread: true }, held)[0].holds).toBeNull();
    const bare = contents([], { bare: true });
    expect(slotsOf(all, { ...detail([slot('children')]), unread: true }, bare)[0].holds).toBeNull();
  });
});

describe('a slot beside props that nothing types', () => {
  const holds = (taken: string, inIt: Contents) => {
    const text = `export function Card({ ${taken}, children }) { return <b/> }`;
    const { props } = propsOf('Card.jsx', text, { name: 'Card', line: 1, end: 1, isDefault: false });
    return slotsOf(all, detail(props.map((p) => ({ ...p, used: [], inCode: 0, unset: 0 }))), inIt)[0].holds;
  };

  it('is not said to hold what may be another’s: `<Card title={<Icon/>}/>`', () => {
    expect(holds('title', contents([at('Button.tsx:2:1')]))).toBeNull();
    // A default is what it is when nothing is given, and says nothing of what may be.
    for (const start of ["''", "'Hi'", '3', 'false', 'null']) {
      expect(holds(`title = ${start}`, contents([at('Button.tsx:2:1')]))).toBeNull();
    }
  });

  it('is said to hold it where the others can’t: `<Card className="x" onClick={f}>Hello</Card>`', () => {
    expect(holds('className, onClick', contents([at('Home.tsx:5:1', true)]))).toBe('text');
    expect(holds("className = '', id = 'x'", contents([at('Home.tsx:5:1', true)]))).toBe('text');
  });
});
