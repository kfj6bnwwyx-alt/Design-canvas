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
});
