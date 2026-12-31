import { describe, expect, it } from 'vitest';
import { componentsIn } from './exportsOf.ts';
import { propsOf } from './propsOf.ts';

const read = (file: string, text: string, name?: string) => {
  const found = componentsIn(file, text);
  const one = found.find((c) => c.name === name) ?? found[0];
  return propsOf(file, text, one);
};

const byName = (file: string, text: string, name?: string) =>
  Object.fromEntries(read(file, text, name).props.map(({ name: n, ...rest }) => [n, rest]));

describe('propsOf', () => {
  it('reads a destructured first argument with its interface, by what a designer does with each', () => {
    const text = `import type { ReactNode } from 'react';
interface Props {
  /** How loud. */
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  label: string;
  count?: number;
  icon?: ReactNode;
  children: React.ReactNode;
  onClick?: () => void;
  style?: { a: string };
}
export function Button({ variant = 'primary', disabled = false, label, count = 3, ...rest }: Props) {
  return null;
}
`;
    expect(byName('a.tsx', text)).toEqual({
      variant: { kind: 'variant', values: ['primary', 'ghost'], fallback: 'primary' },
      disabled: { kind: 'state', fallback: 'false' },
      label: { kind: 'content' },
      count: { kind: 'content', fallback: '3' },
      icon: { kind: 'slot' },
      children: { kind: 'slot' },
      onClick: { kind: 'other' },
      style: { kind: 'other' },
    });
    expect(read('a.tsx', text).unread).toBe(false);
  });

  it('reads a union written on several lines, an alias, and two types of the file together', () => {
    const text = `type Size = 'sm' | 'md';
type Base = {
  size?: Size
  tone?:
    | 'calm'
    | 'loud'
}
interface More { open: boolean }
export const Box = ({ size, tone, open }: Base & More) => <div />;
`;
    expect(byName('a.tsx', text)).toEqual({
      size: { kind: 'variant', values: ['sm', 'md'] },
      tone: { kind: 'variant', values: ['calm', 'loud'] },
      open: { kind: 'state' },
    });
    expect(read('a.tsx', text).unread).toBe(false);
  });

  it('follows extends in the file, and says when a type is from elsewhere', () => {
    const local = `interface A { one: string }
interface B extends A { two: boolean }
export function C(p: B) { return null; }
`;
    expect(Object.keys(byName('a.tsx', local))).toEqual(['two', 'one']);
    expect(read('a.tsx', local).unread).toBe(false);

    const imported = `import type { Shared } from './types';
type Props = Shared & { size?: 'sm' };
export function C({ size }: Props) { return null; }
`;
    const found = read('a.tsx', imported);
    expect(found.unread).toBe(true);
    expect(found.props).toEqual([{ name: 'size', kind: 'variant', values: ['sm'] }]);
  });

  it('reads what is destructured from a type it cannot, without guessing a kind', () => {
    const text = `export function Button({ className, children, loud = false, label = 'Go', ...props }: React.ComponentProps<'button'>) {
  return <button {...props} />;
}
`;
    const found = read('a.tsx', text);
    expect(found.unread).toBe(true);
    expect(byName('a.tsx', text)).toEqual({
      className: { kind: 'other' },
      children: { kind: 'slot' },
      loud: { kind: 'state', fallback: 'false', mayHold: true },
      label: { kind: 'content', fallback: 'Go', mayHold: true },
    });
  });

  it('reads cva variants with their defaults', () => {
    const text = `const buttonVariants = cva('base', {
  variants: {
    variant: { primary: 'a', ghost: \`b\` },
    size: { sm: 'h-8', md: 'h-10' },
    wide: { true: 'w-full', false: '' },
  },
  defaultVariants: { variant: 'primary' },
});
type Props = VariantProps<typeof buttonVariants> & { label: string };
export function Button({ variant, size, wide, label }: Props) {
  return <button className={buttonVariants({ variant, size, wide })} />;
}
`;
    expect(byName('a.tsx', text)).toEqual({
      variant: { kind: 'variant', values: ['primary', 'ghost'], fallback: 'primary' },
      size: { kind: 'variant', values: ['sm', 'md'] },
      wide: { kind: 'state' },
      label: { kind: 'content' },
    });
    expect(read('a.tsx', text).unread).toBe(false);
  });

  it('takes only the component asked about, and reads a wrapped one', () => {
    const text = `export function One({ a }: { a: string }) { return null; }
export const Two = React.forwardRef<HTMLDivElement, { b: boolean }>(function Two({ b }, ref) {
  return null;
});
export const Three = memo(({ c }: { c: number }) => null);
export const Four: FC<{ d: 'x' | 'y' }> = ({ d }) => null;
`;
    expect(Object.keys(byName('a.tsx', text, 'One'))).toEqual(['a']);
    expect(byName('a.tsx', text, 'Two')).toEqual({ b: { kind: 'state' } });
    expect(byName('a.tsx', text, 'Three')).toEqual({ c: { kind: 'content' } });
    expect(byName('a.tsx', text, 'Four')).toEqual({ d: { kind: 'variant', values: ['x', 'y'] } });
  });

  it('has none for a component that takes none, and says nothing is missing', () => {
    expect(read('a.tsx', 'export function A() { return null; }')).toEqual({ props: [], unread: false });
  });

  it('is unsure of a JavaScript argument it cannot see into', () => {
    expect(read('a.jsx', 'export function A(props) { return null; }').unread).toBe(true);
  });

  it('reads Vue defineProps in each of its forms, and its slots', () => {
    const typed = `<template><div><slot /><slot name="footer" /></div></template>
<script setup lang="ts">
interface Props { size?: 'sm' | 'md'; open?: boolean }
withDefaults(defineProps<Props>(), { size: 'md' });
</script>
`;
    expect(byName('Card.vue', typed)).toEqual({
      size: { kind: 'variant', values: ['sm', 'md'], fallback: 'md' },
      open: { kind: 'state' },
      children: { kind: 'slot' },
      footer: { kind: 'slot' },
    });
    const object = `<script setup>
defineProps({ label: String, open: { type: Boolean, default: false }, run: Function });
</script>
`;
    expect(byName('Tag.vue', object)).toEqual({
      label: { kind: 'content' },
      open: { kind: 'state', fallback: 'false' },
      run: { kind: 'other' },
    });
  });

  it('reads Svelte export let and $props, and Astro Props', () => {
    const old = `<script lang="ts">
  export let size: 'sm' | 'md' = 'md';
  export let open = false;
</script>
<slot />
`;
    expect(byName('A.svelte', old)).toEqual({
      size: { kind: 'variant', values: ['sm', 'md'], fallback: 'md' },
      open: { kind: 'state', fallback: 'false', mayHold: true },
      children: { kind: 'slot' },
    });
    const runes = `<script lang="ts">
  let { title = 'Hi', body }: { title?: string; body: Snippet } = $props();
</script>
`;
    expect(byName('B.svelte', runes)).toEqual({ title: { kind: 'content', fallback: 'Hi' }, body: { kind: 'slot' } });
    const astro = `---
interface Props { tone?: 'a' | 'b'; }
const { tone = 'a' } = Astro.props;
---
<section><slot /></section>
`;
    expect(byName('C.astro', astro)).toEqual({
      tone: { kind: 'variant', values: ['a', 'b'], fallback: 'a' },
      children: { kind: 'slot' },
    });
  });

  it('says see the file for a framework it cannot read', () => {
    const angular = `@Component({ selector: 'a-b' })
export class AbComponent { @Input() size = 'md'; }
`;
    expect(read('ab.component.ts', angular)).toEqual({ props: [], unread: true });
  });
});
