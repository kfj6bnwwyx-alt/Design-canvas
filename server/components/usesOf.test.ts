import { describe, expect, it } from 'vitest';
import { usesIn } from './usesOf.ts';

const uses = (text: string, file = 'a.tsx', name = 'Button') => usesIn(file, text, (written) => written === name).uses;

describe('usesIn', () => {
  it('reads a value written out, and counts one worked out as set in code', () => {
    expect(uses(`<><Button size="md" tone={'calm'} n={3} disabled label={name} on={true} /></>`)).toEqual([
      { values: { size: 'md', tone: 'calm', n: '3', disabled: 'true', label: null, on: 'true' }, spread: false },
    ]);
  });

  it('says a spread sets every prop in code, but for one written after it', () => {
    expect(uses('<Button size="sm" {...rest} tone="calm" />')).toEqual([
      { values: { size: null, tone: 'calm' }, spread: true },
    ]);
  });

  it('tells what is between the tags: a component’s name, text, or set in code', () => {
    const text = `<>
      <Button><Icon /></Button>
      <Button>
        Save all
      </Button>
      <Button>{label}</Button>
      <Button><span>x</span></Button>
      <Button></Button>
    </>`;
    expect(uses(text).map((u) => u.values.children)).toEqual(['Icon', 'Save all', null, null, undefined]);
  });

  it('closes each tag with its own, one inside another', () => {
    const text = '<Card><Card>Inner</Card></Card>';
    expect(uses(text, 'a.tsx', 'Card').map((u) => u.values.children)).toEqual(['Card', 'Inner']);
  });

  it('takes no tag from a comment or a string, nor another tag that begins alike', () => {
    expect(uses('// <Button />\nconst a = "<Button />";\nconst b = <ButtonGroup />;')).toEqual([]);
  });

  it('reads tags written in another tag’s attribute', () => {
    expect(uses('<Card footer={<Button size="sm" />} />')).toEqual([{ values: { size: 'sm' }, spread: false }]);
  });

  it('reads Vue and Svelte templates: a bound value is in code', () => {
    const vue = '<template><my-button size="md" :tone="t" wide v-bind="$attrs" /></template>';
    expect(usesIn('a.vue', vue, (w) => w === 'MyButton').uses).toEqual([
      { values: { size: null, tone: null, wide: null }, spread: true },
    ]);
    const vue2 = '<template><MyButton max-width="2" :tone="t">Go</MyButton></template>';
    expect(usesIn('a.vue', vue2, (w) => w === 'MyButton').uses).toEqual([
      { values: { maxWidth: '2', tone: null, children: 'Go' }, spread: false },
    ]);
    const svelte = '<Button size="md" {tone} bind:value={v} />';
    expect(usesIn('a.svelte', svelte, (w) => w === 'Button').uses).toEqual([
      { values: { size: 'md', tone: null, value: null }, spread: false },
    ]);
  });

  it('says when it gave up on a file', () => {
    expect(usesIn('a.tsx', '<Button a={'.repeat(20_000), (w) => w === 'Button').partial).toBe(true);
    expect(usesIn('a.tsx', '<Button />', (w) => w === 'Button').partial).toBe(false);
  });

  it.each([
    ['an apostrophe either side', '<p>Don\'t</p><Button size="md">x</Button><p>can\'t</p>'],
    ['a comment’s mark in text', '<p>see image/* here</p>\n<Button size="md">x</Button>'],
    ['a comment’s mark in a pattern', "h.replace(/\\/*$/, '');\n<Button>x</Button>\n{/* note */}\n<Button>x</Button>"],
    ['it given as a value', '<Link as={Button} size="lg"/>'],
    ['it called', "createElement(Button, { size: 'sm' })"],
    ['it renamed', 'const B = Button;\n<B size="md"/>'],
  ])('says there may be more with %s', (_, text) => {
    expect(usesIn('a.tsx', text, (w) => w === 'Button').partial).toBe(true);
  });

  it('takes no type for a tag', () => {
    const text = 'const r = useRef<Button>(null);\nexport function App() { return <Button size="sm"/> }';
    expect(usesIn('a.tsx', text, (w) => w === 'Button')).toEqual({
      uses: [{ values: { size: 'sm' }, spread: false }],
      partial: false,
    });
    expect(uses('<p>Then<Button>Go</Button></p>')).toEqual([]);
    expect(usesIn('a.tsx', '<p>Then<Button>Go</Button></p>', (w) => w === 'Button').partial).toBe(true);
  });

  it.each(['useRef<Button | null>(null)', 'x as Array<Button >', 'f<Button & B>()', 'f<Button[]>()'])(
    'takes no longer type for one: %s',
    (type) => {
      const text = `const r = ${type};\nexport function App() { return <Button size="sm"/> }`;
      expect(usesIn('a.tsx', text, (w) => w === 'Button')).toEqual({
        uses: [{ values: { size: 'sm' }, spread: false }],
        partial: false,
      });
    },
  );

  it('takes a tag that text runs into for one where it has attributes', () => {
    expect(uses('<p>Then<Button size="sm">Go</Button><Button/>or<Button/></p>')).toHaveLength(3);
  });

  it.each([
    ['a.tsx', '<Link as={Button}/>'],
    ['a.tsx', 'const B = Button;'],
    ['a.tsx', 'const all = { a: Button, b: 1 }'],
    ['a.tsx', 'createElement(Button, null)'],
    ['a.tsx', 'const T = big ? Button : Small'],
    ['a.tsx', 'const pick = () => Button;'],
    ['a.tsx', 'function pick() { return Button; }'],
    ['a.vue', '<component :is="Button"/>'],
    ['a.vue', '<component :is="big ? Button : Small"/>'],
    ['a.vue', '<Link :as="Button"/>'],
    ['a.vue', "<Link v-bind:as='Button'/>"],
    ['a.vue', '<script>\nexport default { components: { Card, MyBtn: Button } }\n</script>\n<MyBtn/>'],
  ])('says there may be more where a file with a tag also gives it to something else: %s %s', (file, also) => {
    expect(usesIn(file, `<Button/>\n${also}`, (w) => w === 'Button').partial).toBe(true);
  });

  it.each([
    ['a.tsx', "import { Button, type X } from './Button';\nimport { a, Button as B } from './b';"],
    ['a.tsx', 'export { Button };'],
    ['a.tsx', 'type P = ComponentProps<typeof Button>;\nButton.displayName = "x";'],
    ['a.tsx', 'const o = { Button: 1 }; const s = "Button"; // = Button'],
    ['a.vue', '<script>\nexport default { components: { Button, Card } }\n</script>'],
    ['a.vue', '<script>\nexport default { components: { Card: Card, Button: Button } }\n</script>'],
    ['a.vue', '<Link :as="ButtonGroup" title="Button"/>'],
  ])('is sure where it is only named: %s %s', (file, also) => {
    expect(usesIn(file, `${also}\n<Button/>`, (w) => w === 'Button').partial).toBe(false);
  });

  it('reads an escaped quote, and a value with braces in Svelte’s quotes as code', () => {
    expect(uses("<Button size={'it\\'s'}>x</Button>")[0].values.size).toBe("it's");
    const svelte = uses('<Button size="{x}" {on}/><Button size="a{b}"/><Button size="md"/>', 'a.svelte');
    expect(svelte.map((u) => u.values.size)).toEqual([null, null, 'md']);
  });

  it('counts what is put in a named slot for that slot', () => {
    const vue = (inner: string) => uses(`<template><Button>${inner}</Button></template>`, 'a.vue')[0].values;
    expect(vue('<template #footer>Bye</template>')).toEqual({ footer: 'Bye' });
    expect(vue('Hi <template v-slot:footer="{ x }"><Icon /></template>')).toEqual({ children: 'Hi', footer: 'Icon' });
    expect(vue('<template #default>Hi</template><template #a><template v-if="b">x</template></template>')).toEqual({
      children: 'Hi',
      a: null,
    });
    const svelte = (inner: string) => uses(`<Button>${inner}</Button>`, 'a.svelte')[0].values;
    expect(svelte('<i slot="footer">Bye</i>')).toEqual({ children: null, footer: null });
    expect(svelte('{#snippet footer()}Bye{/snippet}')).toEqual({ children: null, footer: null });
    expect(svelte('Bye')).toEqual({ children: 'Bye' });
  });
});
