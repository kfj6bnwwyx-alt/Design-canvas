// When the props of a component are said to be all there are: only where every part of what declares them was in a form
// that is known. Said wrongly, a designer is shown a list that leaves some out as if it were whole.

import { describe, expect, it } from 'vitest';
import { propsOf } from './propsOf.ts';

/** The one component of a file. */
function read(file: string, text: string) {
  const at = text.split('\n').findIndex((l) => /Button\b/.test(l) && /export/.test(l)) + 1 || 1;
  const { props, unread } = propsOf(file, text, { name: 'Button', line: at, end: 1000, isDefault: false });
  return { unread, props: Object.fromEntries(props.map((p) => [p.name, p])) };
}
const typed = (types: string, taken = '{ a }: Props') =>
  `${types}\nexport function Button(${taken}) { return <button/> }\n`;
const vue = (script: string, rest = '<slot/>') => `<script setup>\n${script}\n</script>\n<template>${rest}</template>`;

const LEFT_OUT: Record<string, Record<string, string>> = {
  tsx: {
    'a rest nothing types': "export function Button({ size = 'md', ...props }) { return <button {...props}/> }",
    'one member of a type': typed("interface All { a: { x: string }; b: number }\ntype Props = All['a'];"),
    'a condition': typed('interface A { x: string }\ninterface C { y: string }\ntype Props = A extends C ? A : C;'),
    'memo of another': 'export const Button = memo(Inner);\n',
    'a type of someone else’s on the constant': 'export const Button: Component<P> = ({ size }) => <button/>;\n',
    'a type of this file on the constant':
      "type BC = (p: {size: 'sm'}) => any;\nexport const Button: BC = ({ size }) => <button/>;",
    'an index signature': typed('type Props = { a: string; [key: string]: unknown };'),
    'a mapped type': typed('type Props = { [K in Keys]: string };'),
    'a call signature': typed('interface Props { a: string; (): void }'),
    'a list of a type': typed('type Props = { a: string }[];'),
    'a parent from elsewhere': typed('interface Props extends ButtonProps { a: string }'),
    'a type declared twice': typed('interface Props { a: string }\ninterface Props { b: string }'),
    'a type of no file': typed("import type { Props } from './t';"),
    'its own generic': 'export function Button<P>({ a }: P) { return <button/> }',
    'members that say it differently': typed("type Props = { a: 'x' } | { a: boolean };"),
    'more props than are kept': typed(
      `type Props = { a: string; ${Array.from({ length: 120 }, (_, i) => `b${i}: string`).join('; ')} };`,
    ),
    'a prop of a type from elsewhere': typed('type Props = { a: Tone };'),
    'a prop of one member of a type': typed("type Props = { a: Theme['tone'] };"),
    'variants with a spread': typed(
      'const v = cva("", { variants: { ...shared, a: { x: "" } } });\ntype Props = VariantProps<typeof v>;',
    ),
    'an imported type another function has one like': `import { type Props } from './t';\nfunction inner() {\n  interface Props { b: string }\n}\n${typed('', '{ b }: Props')}`,
    overloads:
      'export function Button(p: { a: string }): Node;\nexport function Button(p: { b: string }): Node;\nexport function Button(p: { a?: string }) { return <button/> }',
    'the props as one name': 'export function Button(props) { return <button/> }',
  },
  vue: {
    'a spread': vue('defineProps({ ...shared, size: String })'),
    'a model': vue('const m = defineModel()\ndefineProps({ size: String })'),
    'a mixin': '<script>\nexport default { mixins: [x], props: { size: String } }\n</script>',
    'props by name': '<script>\nexport default { props: buttonProps }\n</script>',
    'a type it is told': vue('defineProps({ size: Object as PropType<Size> })'),
    'a name in the list': vue("defineProps(['a', b])"),
    'what it passes on': vue('defineProps({ size: String })', '<b v-bind="$attrs"/>'),
    'a slot worked out': vue('defineProps({ size: String })', '<slot :name="x"/>'),
    'a script elsewhere': '<script src="./Button.ts"></script>',
  },
  svelte: {
    'a prop by another name': "<script>\nlet className = '';\nexport { className as class };\n</script>\n<button/>",
    'a rest': '<script>\nlet { size, ...rest } = $props();\n</script>\n<button {...rest}/>',
    'the rest passed on': "<script>\nexport let size = 'md';\n</script>\n<button {...$$restProps}/>",
    'all in one name': '<script>\nlet props = $props();\n</script>\n<button/>',
    'two in one': '<script>\nexport let a, b;\n</script>\n<button/>',
  },
  astro: {
    'one read by itself': '---\nconst x = Astro.props.size\n---\n<b/>',
    'all in one name': '---\nconst props = Astro.props\n---\n<b/>',
    'a rest': '---\nconst { size, ...rest } = Astro.props\n---\n<b><slot/></b>',
  },
};

describe.each(Object.entries(LEFT_OUT))('a %s file is not all read', (kind, files) => {
  it.each(Object.entries(files))('with %s', (_, text) => {
    expect(read(`Button.${kind}`, text).unread).toBe(true);
  });
});

const WHOLE: Record<string, Record<string, string>> = {
  tsx: {
    'props written out': "export function Button({ size = 'md', on }) { return <button/> }",
    none: 'export function Button() { return <button/> }',
    'a type and a rest': typed("type Props = { a: 'x' | 'y'; b?: string };", '{ a, ...rest }: Props'),
    'a type named after an imported one': typed("import { Props as Other } from './t';\ninterface Props { a: string }"),
    'a type with a default': typed("type Props = { a?: 'x' };", '{ a }: Props = {}'),
    'an interface and its parent': typed('interface Base { b: boolean }\ninterface Props extends Base { a: string }'),
    'a method, a list and an object': typed(
      'type Props = { a(): void; b: string[]; c: { d: number }; e: () => void };',
    ),
    'a wrapper with its props': 'export const Button = memo<{ a: string }>(({ a }) => <button/>);',
    variants: typed('const v = cva("", { variants: { a: { x: "", y: "" } } });\ntype Props = VariantProps<typeof v>;'),
  },
  vue: {
    'props and a slot': vue('defineProps({ size: String, on: { type: Boolean, default: true } })'),
    none: vue(''),
  },
  svelte: {
    'export let': "<script>\nexport let size = 'md';\nexport let on = false;\n</script>\n<button><slot/></button>",
    runes: "<script>\nlet { size = 'md' } = $props();\n</script>\n<button/>",
  },
  astro: {
    'a type': "---\ninterface Props { size: 's' | 'm' }\nconst { size, ...rest } = Astro.props;\n---\n<b/>",
    none: '<b><slot/></b>',
  },
};

describe.each(Object.entries(WHOLE))('a %s file is all read', (kind, files) => {
  it.each(Object.entries(files))('with %s', (_, text) => {
    expect(read(`Button.${kind}`, text).unread).toBe(false);
  });
});

describe('what is read of a type', () => {
  it('has the props of every member of a union, those that differ of no kind', () => {
    const { props, unread } = read(
      'Button.tsx',
      typed("type A = { kind: 'a'; href: string };\ntype B = { kind: 'b'; loud: boolean };\ntype Props = A | B;"),
    );
    expect([Object.keys(props), props.href.kind, props.loud.kind, props.kind.kind, unread]).toEqual([
      ['kind', 'href', 'loud', 'a'],
      'content',
      'state',
      'other',
      true,
    ]);
    const base = "interface Base { size: 'sm' | 'md' }\ntype Props = Base & ({ href: string } | { loud: boolean });";
    const withBase = read('Button.tsx', typed(base, '{ size }: Props'));
    expect([Object.keys(withBase.props), withBase.unread]).toEqual([['size', 'href', 'loud'], false]);
  });

  it('is an interface whose generics extend an object', () => {
    const text =
      'interface Props<T extends { id: string }> { items: T[]; label: string }\nexport function Button<T extends { id: string }>({ items, label }: Props<T>) { return <button/> }';
    const { props, unread } = read('Button.tsx', text);
    expect([props.items.kind, props.label.kind, unread]).toEqual(['other', 'content', false]);
  });

  it('is no slot for an object that has one in it', () => {
    const { props } = read(
      'Button.tsx',
      typed('type Props = { a: { icon: React.ReactNode }; b: React.ReactNode | string };'),
    );
    expect([props.a.kind, props.b.kind]).toEqual(['other', 'slot']);
  });

  it('goes by a name nothing types only for the few that never hold an element', () => {
    const holding = (taken: string) =>
      Object.values(read('Button.tsx', `export function Button({ ${taken} }) { return <button/> }`).props)
        .filter((p) => p.mayHold)
        .map((p) => p.name);
    expect(holding('className, class: c, style, key, ref, id, onClick, onX')).toEqual([]);
    const others = [
      'title',
      'name',
      'value',
      'type',
      'label',
      'icon',
      'role',
      'alt',
      'on',
      'once',
      'ids',
      'classNames',
    ];
    expect(holding(others.join(', '))).toEqual(others);
    const listed = read('Button.vue', vue("defineProps(['id', 'title'])")).props;
    expect([listed.id.mayHold, listed.title.mayHold]).toEqual([undefined, true]);
    // One that is typed goes by its type.
    const typedAs = read('Button.tsx', typed('type Props = { className: any; onDraw: () => ReactNode };')).props;
    expect([typedAs.className.mayHold, typedAs.onDraw.mayHold]).toEqual([true, true]);
  });

  it('says which other props may hold something to show', () => {
    const { props } = read(
      'Button.tsx',
      "export function Button({ icon, className, onClick, size = 'm' }) { return <button/> }",
    );
    expect([props.icon.mayHold, props.className.mayHold, props.onClick.mayHold, props.size.mayHold]).toEqual([
      true,
      undefined,
      undefined,
      undefined,
    ]);
    const { props: known } = read(
      'Button.tsx',
      typed(
        'type Props = { a: () => void; b: () => ReactNode; c: Icon; d: string[]; e: any; title: string; onA(): void; f(): ReactNode; style: CSSProperties };',
      ),
    );
    expect(Object.keys(known).filter((n) => known[n].mayHold)).toEqual(['b', 'c', 'e', 'f']);
  });
});
