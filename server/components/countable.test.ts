import { describe, expect, it } from 'vitest';
import { ReadBudget } from '../readBudget.ts';
import { countableIn } from './countable.ts';
import { SourceCode } from './sourceCode.ts';

function of(text: string, file = 'A.tsx') {
  const budget = new ReadBudget();
  budget.file(text.length);
  const line = text.split('\n').findIndex((l) => l.startsWith('export')) + 1;
  return countableIn(file, new SourceCode(text), { name: 'A', line, end: 1000, isDefault: false }, budget);
}
const body = (inside: string) => of(`export function A({ a, children }: Props) {\n${inside}\n}`);

describe('countableIn', () => {
  it.each([
    ['an element', 'return <div>{children}</div>;'],
    ['one in brackets', 'return (\n  <div>\n    <Card>x</Card>\n  </div>\n);'],
    ['nothing, or one', "if (!a) return null;\nreturn <button type='button'>x</button>;"],
    ['one of two', 'return a ? <a href={a}>x</a> : <span>it: a? b</span>;'],
    ['one on a condition', 'return a && a.b > 2 && <p>x</p>;'],
    ['one on either condition', 'return a || children ? <p>x</p> : null;'],
    ['one in each branch', 'if (a) {\n  return <p>x</p>;\n} else {\n  return <b>x</b>;\n}'],
    ['a fragment that starts with one', 'return <><h2>x</h2><Card /></>;'],
    [
      'other functions in it',
      'const row = (r) => { return <Row r={r} />; };\nfunction f() { return 3; }\nreturn <ul>{a.map(row)}</ul>;',
    ],
    [
      'an object made in it',
      'const s = { return: 1 };\nuseEffect(() => { return () => {}; }, []);\nreturn <p style={s} />;',
    ],
  ])('can count one that returns %s', (_, inside) => {
    expect(body(inside)).toBe('yes');
  });

  it.each([
    ['another component', 'return <Button size="sm">x</Button>;'],
    ['one with elements of its own in it', 'return (\n  <Dialog title={<h2>x</h2>}>\n    <p>x</p>\n  </Dialog>\n);'],
    ['a tag it is told', 'const Tag = a ?? "div";\nreturn <Tag>{children}</Tag>;'],
    ['a library’s element', 'return <motion.div>x</motion.div>;'],
    ['what it is given', 'return children;'],
    ['one or another', 'return a ? <Row /> : <Card>x</Card>;'],
    ['a fragment of components', 'return <><Row /><Card /></>;'],
  ])('can’t count one that returns %s', (_, inside) => {
    expect(body(inside)).toBe('no');
  });

  it.each([
    ['one or the other', 'if (a) return <Spinner />;\nreturn <div>x</div>;'],
    ['one or the other, caught', 'try {\n  return <a/>;\n} catch {\n  return <Base/>;\n}'],
    ['a name', 'const content = <div>x</div>;\nreturn content;'],
    ['a fragment with an element later', 'return <><Row /><p>x</p></>;'],
    ['a list', 'return a.map((b) => <li key={b}>{b}</li>);'],
    ['a portal', 'return createPortal(<div>x</div>, document.body);'],
  ])('isn’t sure to count every one of what returns %s', (_, inside) => {
    expect(body(inside)).toBe('some');
  });

  it('goes by the form it is written in', () => {
    expect(of('export const A = ({ a }: { a: string }) => <p>{a}</p>;')).toBe('yes');
    expect(of('export const A = () => (\n  <p>x</p>\n);')).toBe('yes');
    expect(of('export const A = forwardRef<X, P>(({ a }, ref) => {\n  return <p ref={ref}>{a}</p>;\n});')).toBe('yes');
    expect(of('export function A(): JSX.Element {\n  return <p>x</p>;\n}')).toBe('yes');
    expect(of('export const A = (props) => <Button {...props} />;')).toBe('no');
    expect(of('export const A = memo(Inner);')).toBe('no');
    expect(of('export class A extends Component {\n  render() { return <p>x</p>; }\n}')).toBe('some');
  });

  it('can’t in a file nothing marks', () => {
    expect(of('<script setup></script><template><p/></template>', 'A.vue')).toBe('no');
    expect(of('<p>x</p>', 'A.svelte')).toBe('no');
    expect(of('<p>x</p>', 'A.astro')).toBe('no');
    expect(of('export function A() { return h("p"); }', 'A.ts')).toBe('no');
  });
});
