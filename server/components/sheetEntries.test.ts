import { afterEach, describe, expect, it } from 'vitest';
import { CELLS_HERE, SHEET_CODE, STYLES_HERE } from '../claude/sheetPage.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { entriesIn, goneFrom, isFrom } from './sheetEntries.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const script = (entries: string, styles = '') =>
  SHEET_CODE.replace(CELLS_HERE, () => entries).replace(STYLES_HERE, styles);

describe('entriesIn', () => {
  it('has each example, however it is quoted, and none in the page as the canvas gives it', () => {
    expect(entriesIn(SHEET_CODE)).toEqual([]);
    const found = entriesIn(
      script(`  { name: 'Button/calm/default', component: 'Button', page: 'Button', row: 'calm', each: true,
    load: () => import('../src/Button.tsx'), draw: ({ Button }) => <Button>Don't</Button> },
  {
    "name": "Card (src/a \\"b\\"/Card.tsx)/default", "component": "Card (src/a \\"b\\"/Card.tsx)", "page": "Card-1",
    unread: true, load: () => import("../src/ui/Card"), draw: (parts) => React.createElement(parts.Card, { unread: true, name: 'x' }),
  },
  { name: \`Mail/default\`, component: \`Mail\`, page: 'Mail', load: () => import('@/Mail'), draw: ({ Mail }) => <Mail item={{ unread: true }} /> },`),
    );
    const card = 'Card (src/a "b"/Card.tsx)';
    expect(found).toEqual([
      { name: 'Button/calm/default', component: 'Button', page: 'Button', file: 'src/Button.tsx', unread: false },
      { name: `${card}/default`, component: card, page: 'Card-1', file: 'src/ui/Card', unread: true },
      { name: 'Mail/default', component: 'Mail', page: 'Mail', file: null, unread: false },
    ]);
    expect(isFrom(found[0], 'src/Button.tsx') && isFrom(found[1], 'src/ui/Card.tsx')).toBe(true);
    expect(isFrom(found[0], 'src/ui/Button.tsx') || isFrom(found[2], 'src/Mail.tsx')).toBe(false);
  });

  it('takes no longer than the text is long', () => {
    const from = Date.now();
    for (const odd of [
      "{ name: '".repeat(100_000),
      "{ name: 'a', component: 'b', ".repeat(50_000),
      '{\n'.repeat(400_000),
    ])
      entriesIn(odd);
    expect(Date.now() - from).toBeLessThan(5000);
  });
});

it('goneFrom is every file of the project the script takes in that isn’t there, styles too', async () => {
  const root = await writeProject({ 'src/Button.tsx': '', 'src/ui/index.ts': '', 'public/font.css': '' });
  made.push(root);
  const entries = ['../src/Button', '../src/ui', '../src/Gone.tsx', 'a-package', '../../else/x.tsx']
    .map((from) => `load: () => import('${from}'),`)
    .join('\n');
  const styles = "import '../src/style.css?inline';\nimport '/font.css';";
  expect(await goneFrom(root, script(entries, styles))).toEqual(['src/style.css', 'src/Gone.tsx']);
});
