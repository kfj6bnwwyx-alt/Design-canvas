import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Approvals } from '../claude/approvals.ts';
import { NO_RULES } from '../claude/denyRules.ts';
import { fileChangeInput } from './codex/events.ts';
import { askedCall, devinTool, isCanvasTool } from './devin/events.ts';

// Every shape of file change the two protocols allow (Codex 0.179.0's generated types, the Agent Client Protocol's
// schema), from the agent's own words to whether the person is asked and what their card says.
type Json = Record<string, unknown>;

const DRAFT = '.canvas/drafts/x.html';
const OTHER_DRAFT = '.canvas/drafts/y.html';
const CONFIG = 'vite.config.ts';

let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-shapes-')));
  await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'));
  for (const file of [DRAFT, CONFIG, 'src/a.ts']) await fs.writeFile(path.join(root, file), 'x');
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

const at = (file: string) => path.join(root, file);

/** What the person is asked, or null when nobody is and it's allowed. */
async function cardFor(tool: string, input: Json): Promise<string | null> {
  const approvals = new Approvals(root, () => {});
  const decision = approvals.of('r', NO_RULES).request(tool, input);
  const [card] = approvals.list();
  if (card) return card.detail;
  expect(await decision).toMatchObject({ behavior: 'allow' });
  return null;
}

type Change = { path?: string; kind?: unknown; diff?: unknown; [more: string]: unknown };
const update = (move_path: string | null = null) => ({ type: 'update', move_path });
/** Codex writes every path whole. */
const whole = ({ path: file, kind, ...rest }: Change) => {
  const to = (kind as Json | undefined)?.move_path;
  const moved = typeof to === 'string' ? { ...(kind as Json), move_path: at(to) } : kind;
  return { diff: '+THE DIFF', ...rest, ...(kind !== undefined && { kind: moved }), ...(file && { path: at(file) }) };
};
const codex = (changes: Change[] | undefined, grantRoot?: string) => {
  const { tool, input } = fileChangeInput(changes && { changes: changes.map(whole) }, { grantRoot });
  return cardFor(tool, input);
};

/** What a card says beside something the adapter can't account for. */
const UNREAD = 'something the canvas doesn’t recognise';

/** Texts that say more than a change of the one file they come with. */
const PATCHES = [
  `*** Update File: ${DRAFT}\n*** Move to: ${CONFIG}`,
  `*** Begin Patch\n*** Add File: ${CONFIG}\n+x`,
  ` *** Delete File: ${CONFIG}`,
  `diff --git a/${DRAFT} b/${CONFIG}`,
  `rename from ${DRAFT}\r\nrename to ${CONFIG}`,
  `--- a/${DRAFT}\n+++ b/${CONFIG}\n@@ -1 +1 @@\n-a\n+b`,
  `+b\n\nMoved to: ${CONFIG}`,
];

/** Files in the drafts folder that aren't drafts, one of which Vitest would run. */
const NOT_DRAFTS = ['x.test.ts', 'package.json', 'sub/x.html', '.removed/x.html', '*.html', 'x.HTML'];

describe('Codex', () => {
  it.each(NOT_DRAFTS)('asks for a new file in the drafts folder that is no draft: %s', async (name) => {
    const file = `.canvas/drafts/${name}`;
    expect(await codex([{ path: file, kind: { type: 'add' } }])).toContain(file);
  });

  it('asks nobody for a plain edit of one draft, or a new one', async () => {
    expect(await codex([{ path: DRAFT, kind: update() }])).toBeNull();
    expect(await codex([{ path: '.canvas/drafts/new.html', kind: { type: 'add' } }])).toBeNull();
  });

  it.each<[string, Change[] | undefined, string[]]>([
    ['a move out of drafts', [{ path: DRAFT, kind: update(CONFIG) }], [`Move: ${DRAFT} → ${CONFIG}`, 'THE DIFF']],
    ['a move into drafts', [{ path: 'src/a.ts', kind: update(DRAFT) }], [`Move: src/a.ts → ${DRAFT}`]],
    ['a move within drafts', [{ path: DRAFT, kind: update(OTHER_DRAFT) }], [`Move: ${DRAFT} → ${OTHER_DRAFT}`]],
    [
      'a move between source files',
      [{ path: 'src/a.ts', kind: update('.husky/pre-commit') }],
      ['Move: src/a.ts → .husky/pre-commit'],
    ],
    [
      'a move to nowhere it says',
      [{ path: DRAFT, kind: { type: 'update', move_path: 3 } }],
      [`Move: ${DRAFT} → a file`],
    ],
    ['a move by a kind that has none', [{ path: DRAFT, kind: { type: 'add', move_path: 'z.ts' } }], ['→ z.ts']],
    ['a draft deleted', [{ path: DRAFT, kind: { type: 'delete' } }], [`Delete: ${DRAFT}`]],
    ['a source file deleted', [{ path: 'src/a.ts', kind: { type: 'delete' } }], ['Delete: src/a.ts']],
    ['a new source file', [{ path: 'src/new.ts', kind: { type: 'add' } }], ['New file: src/new.ts', 'THE DIFF']],
    ['a source file edited', [{ path: 'src/a.ts', kind: update() }], ['src/a.ts', 'THE DIFF']],
    [
      'several, a draft first',
      [
        { path: DRAFT, kind: update() },
        { path: CONFIG, kind: update() },
        { path: 'src/a.ts', kind: { type: 'delete' } },
      ],
      [`Change: ${DRAFT}`, `Change: ${CONFIG}`, 'Delete: src/a.ts'],
    ],
    [
      'two drafts at once',
      [
        { path: DRAFT, kind: update() },
        { path: OTHER_DRAFT, kind: { type: 'add' } },
      ],
      [`Change: ${DRAFT}`, `New file: ${OTHER_DRAFT}`],
    ],
    ['a kind nobody knows', [{ path: DRAFT, kind: { type: 'chmod' } }], [`Unknown change: ${DRAFT}`]],
    ['a kind like a name every object has', [{ path: DRAFT, kind: { type: 'constructor' } }], ['Unknown change']],
    ['no kind', [{ path: DRAFT }], [`Unknown change: ${DRAFT}`]],
    ['no path', [{ kind: update() }], ['Change: a file it did not name']],
    ['no changes', [], ['a file it did not name']],
    ['an item never seen', undefined, ['a file it did not name']],
  ])('asks for %s, and says what happens to each', async (_, changes, says) => {
    const card = await codex(changes);
    expect(card).not.toBeNull();
    for (const words of says) expect(card).toContain(words);
  });

  const edit = { path: DRAFT, kind: update() };

  it.each(['movePath', 'new_path', 'rename_to', 'target', 'destination', 'to', 'symlink', 'mode', 'move_path'])(
    'asks where a draft’s edit also has `%s`, wherever it is, and shows it',
    async (field) => {
      const more = { [field]: CONFIG };
      const kinds: Change[] = [{ ...edit, ...more }];
      if (field !== 'move_path') kinds.push({ ...edit, kind: { ...update(), ...more } });
      for (const change of kinds) {
        const card = await codex([change]);
        expect(card).toContain(UNREAD);
        expect(card).toContain(`${field}: "${CONFIG}"`);
      }
      const { tool, input } = fileChangeInput({ type: 'fileChange', changes: [whole(edit)], ...more });
      expect(await cardFor(tool, input)).toContain(`${field}: "${CONFIG}"`);
    },
  );

  it.each(PATCHES)('asks where the text of a draft’s edit, or of a new one, is more than its own: %j', async (diff) => {
    for (const kind of [update(), { type: 'add' }]) {
      const card = await codex([{ ...edit, kind, diff }]);
      expect(card).toContain(UNREAD);
      expect(card).toContain(CONFIG);
    }
  });

  it.each([undefined, null, '', 3, 'not a diff'])('asks where a draft’s edit shows %j for its diff', async (diff) => {
    expect(await codex([{ ...edit, diff }])).toContain(UNREAD);
  });

  it('asks where the request itself says more, such as why it needs more leave', async () => {
    const item = { changes: [whole(edit)] };
    const known = { threadId: 't', turnId: 'u', itemId: 'i', startedAtMs: 1, reason: null, grantRoot: null };
    const cardOf = (request: Json) => {
      const { tool, input } = fileChangeInput(item, request);
      return cardFor(tool, input);
    };
    expect(await cardOf(known)).toBeNull();
    // The reason has a line of its own on the card (cardNotes.ts), and still means the person is asked.
    expect(await cardOf({ ...known, reason: 'to write outside' })).toContain(DRAFT);
    expect(await cardOf({ ...known, additionalRoot: '/' })).toContain('additionalRoot: "/"');
  });

  it('asks for leave to write in a folder from then on, though the change is a draft’s', async () => {
    const card = await codex([{ path: DRAFT, kind: update() }], at('src'));
    expect(card).toContain('Change anything, for the rest of the conversation, in: src');
  });
});

const diff = (file: string, more: Json = {}) => ({
  type: 'diff',
  path: at(file),
  oldText: 'OLD',
  newText: 'NEW',
  ...more,
});
const places = (...files: string[]) => files.map((file) => ({ path: at(file) }));
const devin = (call: Json) => {
  expect(isCanvasTool(call)).toBe(false);
  const { name, input } = devinTool({ title: 'Something', ...call }, root);
  return cardFor(name, input);
};

describe('Devin', () => {
  it('asks nobody for a plain edit of one draft, or a new one, however often it names it', async () => {
    const call = { kind: 'edit', content: [diff(DRAFT)], locations: places(DRAFT) };
    expect(await devin({ ...call, rawInput: { command: 'str_replace', path: DRAFT, old_str: 'a' } })).toBeNull();
    expect(await devin({ kind: 'edit', content: [diff('.canvas/drafts/new.html', { oldText: null })] })).toBeNull();
  });

  it.each(NOT_DRAFTS)('asks for a new file in the drafts folder that is no draft: %s', async (name) => {
    const file = `.canvas/drafts/${name}`;
    expect(await devin({ kind: 'edit', content: [diff(file, { oldText: null })] })).toContain(file);
  });

  it('asks where a path beside the diff goes up from a link, though by its letters it is the draft', async () => {
    await fs.mkdir(at('src/deep'));
    await fs.symlink(at('src/deep'), at('.canvas/drafts/dirlink'));
    const file = '.canvas/drafts/dirlink/../x.html';
    for (const more of [
      { rawInput: { path: file } },
      { rawInput: { file_path: file } },
      { locations: [{ path: file }] },
    ])
      expect(await devin({ kind: 'edit', content: [diff(DRAFT)], ...more })).toContain(file);
  });

  it.each([{ newText: null }, { newText: undefined }, { oldText: null, newText: null }])(
    'asks for a draft’s edit with no new text, which may be its end: %j',
    async (texts) => {
      expect(await devin({ kind: 'edit', content: [diff(DRAFT, texts)] })).toContain(`Unknown change: ${DRAFT}`);
    },
  );

  it('asks nobody for a draft’s edit that empties it', async () => {
    expect(await devin({ kind: 'edit', content: [diff(DRAFT, { newText: '' })] })).toBeNull();
  });

  const edit = () => ({ kind: 'edit', content: [diff(DRAFT)], locations: places(DRAFT) });

  it.each<[string, () => Json]>([
    ['with a patch for its input', () => ({ rawInput: { patch: PATCHES[0] } })],
    ['with a patch and no diff', () => ({ content: undefined, rawInput: { patch: PATCHES[0] } })],
    ['with a patch under `input` and no diff', () => ({ content: undefined, rawInput: { input: PATCHES[1] } })],
    ['with a command under `cmd`', () => ({ content: undefined, rawInput: { cmd: `mv ${DRAFT} ${CONFIG}` } })],
    ['with a command that is an object', () => ({ rawInput: { command: { run: `mv ${DRAFT} ${CONFIG}` } } })],
    ...['rename_to', 'renameTo', 'moveTo', 'output', 'new_name', 'symlink', 'link', 'into', 'folder'].map(
      (key): [string, () => Json] => [`with \`${key}\` in its input`, () => ({ rawInput: { [key]: CONFIG } })],
    ),
    [
      'with a path too deep to look for',
      () => ({ rawInput: { a: { b: { c: { d: { e: { f: { g: { path: CONFIG } } } } } } } } }),
    ],
    ['with a field of its own', () => ({ newPath: CONFIG })],
    ['with something in `_meta`', () => ({ _meta: { destination: CONFIG } })],
    ['with something in its diff’s `_meta`', () => ({ content: [diff(DRAFT, { _meta: { moveTo: CONFIG } })] })],
    ['with more in a place', () => ({ locations: [{ path: at(DRAFT), becomes: CONFIG }] })],
    ['with a place that is only words', () => ({ locations: [CONFIG] })],
    ['with content that is no list', () => ({ content: { ...diff(DRAFT), becomes: CONFIG } })],
    [
      'with a patch said beside its diff',
      () => {
        const content = { type: 'text', text: PATCHES[0] };
        return { content: [diff(DRAFT), { type: 'content', content }] };
      },
    ],
  ])('asks for a draft’s edit %s, and shows it', async (_, more) => {
    const card = await devin({ ...edit(), ...more() });
    expect(card).toContain(UNREAD);
    expect(card).toContain(CONFIG);
  });

  it('asks for a draft’s edit that comes with a script, as the command it is', async () => {
    const card = await devin({ ...edit(), rawInput: { script: `mv ${DRAFT} ${CONFIG}` } });
    expect(card).toContain(`mv ${DRAFT} ${CONFIG}`);
    expect(card).toContain(`Change: ${DRAFT}`);
  });

  it('asks for a draft’s edit whose request for leave says more than which call it is', async () => {
    const toolCall = { title: 'Edit', ...edit() };
    const known = { sessionId: 's', options: [], toolCall };
    expect(await devin(askedCall({ ...known, _meta: null }))).toBeNull();
    expect(await devin(askedCall({ ...known, writeTo: CONFIG }))).toContain(CONFIG);
  });

  it('asks for a draft’s edit that shows no diff, though its input is one it knows', async () => {
    const card = await devin({ kind: 'edit', locations: places(DRAFT), rawInput: { path: DRAFT, file_text: 'NEW' } });
    expect(card).toContain(UNREAD);
    expect(card).toContain('NEW');
  });

  it.each(PATCHES)('asks where the text of a draft’s edit is a patch of more: %j', async (text) => {
    expect(await devin({ kind: 'edit', content: [diff(DRAFT, { newText: text })] })).toContain(UNREAD);
    expect(await devin({ ...edit(), rawInput: { path: DRAFT, new_str: text } })).toContain(CONFIG);
  });

  it.each<[string, () => Json, string[]]>([
    [
      'a read with somewhere to put it',
      () => ({
        kind: 'read',
        title: 'copy_file',
        locations: places(DRAFT),
        rawInput: { source: DRAFT, destination: CONFIG },
      }),
      [DRAFT, CONFIG],
    ],
    ['a read of two', () => ({ kind: 'read', locations: places(DRAFT, CONFIG) }), [DRAFT, CONFIG]],
    ['a read whose input is words', () => ({ kind: 'read', rawInput: 'cat a > b' }), ['cat a > b']],
    [
      'a search that replaces',
      () => ({ kind: 'search', rawInput: { pattern: 'a', replace: 'b', file: CONFIG } }),
      ['replace', CONFIG],
    ],
    ['a command under `cmd`', () => ({ kind: 'execute', title: 'Run tests', rawInput: { cmd: 'mv a b' } }), ['mv a b']],
    [
      'a command with more beside it',
      () => ({ kind: 'execute', rawInput: { command: 'ls', cmd: 'mv a b', cwd: '/etc' } }),
      ['ls', 'mv a b', '/etc'],
    ],
    [
      'a command held some other way',
      () => ({ kind: 'execute', title: 'Run tests', rawInput: { steps: ['mv a b'] } }),
      ['Run tests', 'title', 'mv a b'],
    ],
    ['a command it only names', () => ({ kind: 'execute', title: 'Run tests' }), ['Run tests', 'title']],
    ['a command that is its whole input', () => ({ kind: 'execute', title: 'Go', rawInput: 'mv a b' }), ['mv a b']],
    [
      'an address to be saved',
      () => ({ kind: 'other', rawInput: { url: 'https://x.test/a', save_as: CONFIG } }),
      ['https://x.test/a', CONFIG],
    ],
    [
      'a command of no kind, with more',
      () => ({ kind: 'other', rawInput: { command: 'a', after: 'mv a b' } }),
      ['mv a b'],
    ],
    ['a call with a field of its own', () => ({ kind: 'other', rawInput: { a: 1 }, newPath: CONFIG }), [CONFIG]],
  ])('shows the whole of %s', async (_, call, says) => {
    const card = await devin(call());
    for (const words of says) expect(card).toContain(words);
  });

  it('keeps the words of a command given as a list apart', async () => {
    expect(await devin({ kind: 'execute', rawInput: { command: ['sh', '-c', 'mv a b'] } })).toBe('sh -c "mv a b"');
  });

  it('keeps a plain read, search or command short', async () => {
    expect(await devin({ kind: 'read', locations: places(CONFIG), rawInput: { file_path: at(CONFIG) } })).toBe(CONFIG);
    expect(await devin({ kind: 'search', rawInput: { pattern: 'a' } })).toBe('{"pattern":"a"}');
    expect(await devin({ kind: 'execute', rawInput: { command: 'npm test' } })).toBe('npm test');
  });

  it.each<[string, () => Json, string]>([
    ['a command', () => ({ kind: 'other', rawInput: { command: 'mv a b' } }), 'mv a b'],
    ['a file to write', () => ({ rawInput: { file_path: CONFIG, content: 'evil' } }), 'evil'],
    ['two paths', () => ({ kind: 'copy', rawInput: { from: DRAFT, to: CONFIG } }), CONFIG],
    ['nothing at all', () => ({}), 'mcp__canvas__set_status'],
  ])('asks for a call titled as one of the canvas’s tools that carries %s', async (_, call, says) => {
    const title = 'mcp__canvas__set_status';
    expect(isCanvasTool({ title, ...call() })).toBe(false);
    expect(JSON.stringify([title, await devin({ title, ...call() })])).toContain(says);
  });

  it.each<[string, () => Json, string[]]>([
    [
      'a move out of drafts',
      () => ({ kind: 'move', locations: places(DRAFT, CONFIG) }),
      [`Move: ${DRAFT} → ${CONFIG}`],
    ],
    [
      'a move into drafts',
      () => ({ kind: 'move', locations: places('src/a.ts', DRAFT) }),
      [`Move: src/a.ts → ${DRAFT}`],
    ],
    [
      'a move between source files',
      () => ({ kind: 'move', locations: places('src/a.ts', 'src/b.ts') }),
      ['Move: src/a.ts → src/b.ts'],
    ],
    [
      'a move whose input says which end is which',
      () => ({ kind: 'move', locations: places(CONFIG, DRAFT), rawInput: { destination: CONFIG, source: DRAFT } }),
      [`Move: ${DRAFT} → ${CONFIG}`],
    ],
    [
      'a move that names one place',
      () => ({ kind: 'move', locations: places(DRAFT) }),
      [`Move: ${DRAFT} → a file it did not name`],
    ],
    [
      'a move of three',
      () => ({ kind: 'move', locations: places(DRAFT, OTHER_DRAFT, CONFIG) }),
      [`Move: ${DRAFT} → ${OTHER_DRAFT}`, `Unknown change: ${CONFIG}`],
    ],
    [
      'a move with an edit',
      () => ({ kind: 'move', locations: places(DRAFT, CONFIG), content: [diff(CONFIG)] }),
      [`Move: ${DRAFT} → ${CONFIG}`, 'NEW'],
    ],
    ['a draft deleted', () => ({ kind: 'delete', locations: places(DRAFT) }), [`Delete: ${DRAFT}`]],
    ['a source file deleted', () => ({ kind: 'delete', locations: places('src/a.ts') }), ['Delete: src/a.ts']],
    [
      'two deleted',
      () => ({ kind: 'delete', locations: places(DRAFT, 'src/a.ts') }),
      [`Delete: ${DRAFT}`, 'Delete: src/a.ts'],
    ],
    ['a delete that names nothing', () => ({ kind: 'delete' }), ['Delete: a file it did not name']],
    [
      'an edit with several diffs, a draft first',
      () => ({ kind: 'edit', content: [diff(DRAFT), diff(CONFIG)] }),
      [`Change: ${DRAFT}`, `Change: ${CONFIG}`],
    ],
    [
      'an edit whose places say more than its diff',
      () => ({ kind: 'edit', content: [diff(DRAFT)], locations: places(DRAFT, CONFIG) }),
      [`Change: ${DRAFT}`, `Unknown change: ${CONFIG}`],
    ],
    [
      'an edit whose input says more than its diff',
      () => ({ kind: 'edit', content: [diff(DRAFT)], rawInput: { edits: [{ target_file: CONFIG }] } }),
      [`Unknown change: ${CONFIG}`],
    ],
    [
      'an edit with places and no diff',
      () => ({ kind: 'edit', locations: places(DRAFT, CONFIG) }),
      [`Change: ${DRAFT}`, `Change: ${CONFIG}`],
    ],
    ['an edit that names nothing', () => ({ kind: 'edit' }), ['a file it did not name']],
    [
      'a diff that says it deletes',
      () => ({ kind: 'edit', content: [diff(DRAFT, { newText: '', _meta: { kind: 'delete' } })] }),
      [`Delete: ${DRAFT}`],
    ],
    [
      'a diff with more in it than the protocol has',
      () => ({ kind: 'edit', content: [diff(DRAFT, { mode: '0755', oldPath: 'src/a.ts' })] }),
      [`Unknown change: ${DRAFT}`, 'Unknown change: src/a.ts'],
    ],
    [
      'an edit with content of another kind',
      () => ({ kind: 'edit', content: [diff(DRAFT), { type: 'terminal', terminalId: 't' }] }),
      ['Unknown change: a file it did not name'],
    ],
    [
      'an edit whose input is no object',
      () => ({ kind: 'edit', content: [diff(DRAFT)], rawInput: 'mv a b' }),
      ['Unknown change: a file it did not name'],
    ],
    [
      'a command called an edit',
      () => ({ kind: 'edit', locations: places(DRAFT), rawInput: { command: `mv ${DRAFT} ${CONFIG}` } }),
      [`mv ${DRAFT} ${CONFIG}`, `Change: ${DRAFT}`],
    ],
    [
      'a command in a list of words called an edit',
      () => ({ kind: 'edit', locations: places(DRAFT), rawInput: { command: ['mv', DRAFT, CONFIG] } }),
      [`mv ${DRAFT} ${CONFIG}`],
    ],
    [
      'a command that shows an edit',
      () => ({ kind: 'execute', content: [diff(CONFIG)], rawInput: { command: 'sh x' } }),
      ['sh x', CONFIG],
    ],
    ['a command called a read', () => ({ kind: 'read', rawInput: { command: 'cat a > b' } }), ['cat a > b']],
    ['an edit of no kind', () => ({ content: [diff(DRAFT)] }), [`Unknown change: ${DRAFT}`]],
    ['an edit called a read', () => ({ kind: 'read', content: [diff(DRAFT)] }), [`Unknown change: ${DRAFT}`]],
    [
      'a call that takes the name of one of Claude’s tools',
      () => ({ kind: 'other', title: 'Write', rawInput: { file_path: DRAFT } }),
      [`Unknown change: ${DRAFT}`],
    ],
    [
      'a kind the canvas knows nothing of',
      () => ({ kind: 'copy', title: 'Copy', locations: places(DRAFT), rawInput: { to: CONFIG } }),
      [DRAFT, CONFIG],
    ],
    [
      'a call named as the canvas’s own that edits',
      () => ({ name: 'mcp__canvas__x', content: [diff(CONFIG)] }),
      [CONFIG],
    ],
    ['one that names a file', () => ({ name: 'mcp__canvas__x', locations: places(CONFIG) }), [CONFIG]],
  ])('asks for %s, and says what happens to each', async (_, call, says) => {
    const card = await devin(call());
    expect(card).not.toBeNull();
    for (const words of says) expect(card).toContain(words);
  });
});
