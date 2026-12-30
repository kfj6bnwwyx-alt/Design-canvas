import { describe, expect, it } from 'vitest';
import { componentsIn, declarationsIn } from './exportsOf.ts';

const names = (text: string, file = 'src/Card.tsx') => componentsIn(file, text).map((c) => c.name);

describe('componentsIn: the components a file exports', () => {
  it('finds exported functions, constants and their wrappers', () => {
    expect(names('export function Card() {\n  return <div />;\n}\n')).toEqual(['Card']);
    expect(names('export const Card = (p: Props) => <div />;\n')).toEqual(['Card']);
    expect(names('export const Card: React.FC<Props> = ({ a }) => <div />;\n')).toEqual(['Card']);
    expect(names('export const Card = forwardRef<HTMLDivElement, Props>((p, ref) => <div />);\n')).toEqual(['Card']);
    expect(names('export const Card = memo(function Card() {\n  return null;\n});\n')).toEqual(['Card']);
    expect(names('export const Card = React.memo(\n  React.forwardRef((p, ref) => <div />),\n);\n')).toEqual(['Card']);
    expect(names('export async function Card() {\n  return <div />;\n}\n')).toEqual(['Card']);
  });

  it('finds a default export, and one exported further down', () => {
    expect(componentsIn('src/Card.tsx', 'export default function Card() {\n  return null;\n}\n')).toEqual([
      { name: 'Card', line: 1, end: 3, isDefault: true },
    ]);
    expect(names('function Card() {\n  return null;\n}\nexport { Card };\n')).toEqual(['Card']);
    expect(componentsIn('x.tsx', 'const Card = () => null;\nexport default Card;\n')).toEqual([
      { name: 'Card', line: 1, end: 1, isDefault: true },
    ]);
    expect(componentsIn('x.tsx', 'function Card() {}\nexport default memo(Card);\n')[0]?.isDefault).toBe(true);
    expect(componentsIn('x.tsx', 'function Card() {}\nexport { Card as default };\n')[0]?.isDefault).toBe(true);
  });

  it('leaves out what is not a component', () => {
    expect(names('export function card() {}\n')).toEqual([]);
    expect(names('export function useCard() {}\n')).toEqual([]);
    expect(
      names(
        'export const SIZES = { sm: 1 };\nexport const Sizes = [1, 2];\nexport const Theme = createContext(null);\n',
      ),
    ).toEqual([]);
    expect(names('export const Total = (1 + 2);\n')).toEqual([]);
    expect(names('export type Card = () => void;\nexport interface Props {}\n')).toEqual([]);
    expect(names('function Card() {}\n')).toEqual([]);
    expect(names('// export function Card() {}\n/*\nexport function Panel() {}\n*/\n')).toEqual([]);
    expect(names("const a = 'export function Card() {}';\nconst b = `\nexport function Panel() {}\n`;\n")).toEqual([]);
  });

  it('gives each of two components in one file its own lines', () => {
    const text = [
      'export function Card({ children }) {', // 1
      '  return (',
      "    <div>don't {children}</div>",
      '  );',
      '}', // 5
      '',
      'function helper() {', // 7
      '  return /\\(/.test(x);',
      '}',
      '',
      'export const Badge = () => (', // 11
      '  <span />',
      ');',
      '',
    ].join('\n');
    expect(componentsIn('x.tsx', text)).toEqual([
      { name: 'Card', line: 1, end: 5, isDefault: false },
      { name: 'Badge', line: 11, end: 13, isDefault: false },
    ]);
  });

  it('reads a signature over several lines and arrows without brackets', () => {
    const text =
      'export function Card({\n  a,\n}: {\n  a: string;\n}) {\n  return null;\n}\nexport const A = () =>\n  <div>\n  </div>;\n';
    expect(componentsIn('x.tsx', text).map((c) => [c.line, c.end])).toEqual([
      [1, 7],
      [8, 10],
    ]);
  });

  it('gives a single-file component one, named for the file, over all its lines', () => {
    for (const ext of ['vue', 'svelte', 'astro']) {
      expect(componentsIn(`src/user-card.${ext}`, '<div>\n</div>\n')).toEqual([
        { name: 'UserCard', line: 1, end: 3, isDefault: true },
      ]);
    }
    expect(componentsIn('src/Card/index.vue', '<div />')[0]?.name).toBe('Card');
  });

  it("takes an Angular component file's class", () => {
    const text = "@Component({ selector: 'a-card', template: '' })\nexport class CardComponent {\n}\n";
    expect(componentsIn('src/card.component.ts', text)).toEqual([
      { name: 'CardComponent', line: 2, end: 3, isDefault: false },
    ]);
    expect(componentsIn('src/money.ts', 'export function Money() {}\n')).toEqual([]);
  });

  it('names an unnamed default export for its file, or its folder for index', () => {
    expect(componentsIn('src/user-card.tsx', 'export default () => <div />;\n')[0]?.name).toBe('UserCard');
    expect(componentsIn('src/Panel/index.jsx', 'export default function () {\n  return null;\n}\n')[0]?.name).toBe(
      'Panel',
    );
    expect(componentsIn('src/Row.tsx', 'export default memo(() => <div />);\n')[0]?.name).toBe('Row');
    expect(componentsIn('src/config.js', 'export default { a: 1 };\n')).toEqual([]);
  });

  it('cuts a name to 100 characters', () => {
    const long = `A${'b'.repeat(300)}`;
    expect(componentsIn('x.tsx', `export function ${long}() {}\n`)[0]?.name).toHaveLength(100);
  });

  it('keeps apart what a file has and does not export, or exports in a way that is not read', () => {
    const inner = (text: string) => declarationsIn('src/App.tsx', text).inner.map((c) => [c.name, c.line, c.end]);
    expect(inner('function Pill() {\n  return <b />;\n}\nexport function App() {}\n')).toEqual([['Pill', 1, 3]]);
    expect(inner('export const App = observer(() => <p />);\n')).toEqual([['App', 1, 1]]);
    expect(inner('export class Old extends React.Component {\n}\n')).toEqual([['Old', 1, 2]]);
    expect(inner('const SIZES = [1];\nconst Theme = createContext(null);\n')).toEqual([]);
  });
});
