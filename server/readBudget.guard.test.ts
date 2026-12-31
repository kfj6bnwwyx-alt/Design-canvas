import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { expect, it } from 'vitest';

// Whatever reads a project's text takes a budget (`readBudget.ts`), or says here why it needs none. A new reader that
// does neither fails this. It can't see what a file does with a text beside what it has the budget for, before or after:
// `hostileText.test.ts` and `detect.hostile.test.ts` are for that, and take a case for each new reader.

/** What reads a file that may be the project's. */
const READS =
  /\b(?:readProjectFile|readOwnFile|readOwnBytes|readOwnTail|readSourceFile|readFile|readFileSync|createReadStream)\(|\bfs\w*\.open(?:Sync)?\(/;
/** Taking a budget: importing one is not enough. */
const TAKES =
  /\b(?:goThrough|bounded|boundedTo|sharedShare|parsePage|parsePiece|pageShare)\(|\bnew (?:ReadBudget|Meter)\(/;
/** What can make markup into a tree: the parser by name, or the whole of its package. */
const PARSES =
  /import \{[^}]*\b(?:parse|parseFragment)\b[^}]*\} from 'parse5'|import (?:\w+|\* as \w+) from 'parse5'|(?:import|require)\('parse5'\)/;

const isUnbudgeted = (text: string) => READS.test(text) && !TAKES.test(text);

const OURS = "the canvas's own file: JSON it wrote, parsed whole and checked field by field";
const JSON_ONLY = 'JSON, parsed by the engine and no other way';

/** Those with no budget, and why. */
const WITHOUT: Record<string, string> = {
  'server/activity.ts': OURS,
  'server/alsoScripts.ts': JSON_ONLY,
  'server/board.ts': `${OURS}; one left with merge markers is read by its lines`,
  'server/claude/conversation.ts': OURS,
  'server/claude/denyRules.ts': "the person's own settings, in their home",
  'server/claude/projectFolders.ts':
    "git's files, `package.json` and `pnpm-workspace.yaml`, by whole lines or words, with no pattern that goes back",
  'server/comments/asked.ts': OURS,
  'server/comments/file.ts': OURS,
  'server/components/sheetServer.ts': 'compared whole with what the app serves',
  'server/components/sheets.ts': 'compared whole with what the canvas wrote',
  'server/detect/compiledSheets.ts': 'finds the sheets; `compiledBootstrap.ts` goes through them',
  'server/detect/files.ts': JSON_ONLY,
  'server/detect/generated.ts': 'a `.gitignore`: `gitignore.ts` has the budget',
  'server/devServer.ts': JSON_ONLY,
  'server/direct/directSwaps.ts': 'compared by its hash; the search has its own budget',
  'server/direct/findSwap.ts': 'the search it starts has the budget (`sourceSearch.ts`)',
  'server/docCardQueue.ts': OURS,
  'server/documents.ts': 'Markdown, bounded by `src/shared/markdown.ts`; here only its frontmatter is read, by lines',
  'server/draftTidy.ts': 'the board, as JSON; `draftLinks.ts` goes through the drafts',
  'server/drafts.ts': 'a draft, gone through where it is served (`draftHtml.ts`)',
  'server/edits.ts': OURS,
  'server/fitsFile.ts': OURS,
  'server/issues/index.ts': OURS,
  'server/issues/pulledList.ts': OURS,
  'server/issues/renamedDocs.ts': OURS,
  'server/issues/savedPages.ts': OURS,
  'server/listening.ts': "the system's `/proc`",
  'server/otherCanvas.ts': OURS,
  'server/ownFile.ts': 'the readers themselves',
  'server/ownMentions.ts': 'patterns that never go back over the text (`hostileText.test.ts`), one file at a time',
  'server/privateCover.ts': "the canvas's own built script",
  'server/publish/folder.ts': OURS,
  'server/publish/images.ts': 'bytes, copied',
  'server/publish/index.ts': "the canvas's own built files",
  'server/publish/read.ts': 'a command, not the server, and JSON or Markdown',
  'server/publish/unsent.ts': OURS,
  'server/routes/projectImage.ts': 'bytes, served',
  'server/screenshot.ts': "the canvas's own built script",
  'server/settingFile.ts': 'JSON; selectors have a budget of their own (`privateSelect.ts`)',
  'server/setup/index.ts': 'a command, not the server',
  'server/shellFiles.ts': "the canvas's own built files",
  'server/sourceFile.ts': 'bytes, by offset and hash',
  'server/trackedEdits.ts': OURS,
  'server/version.ts': "the canvas's own package.json",
};

const code = (file: string) => fs.readFileSync(file, 'utf8');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'server'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => file.endsWith('.ts') && !/\.test(?:ing)?\.ts$/.test(file) && fs.existsSync(file));

it('has every reader of a project’s text take a budget, or say why it needs none', () => {
  const readers = files.filter((file) => isUnbudgeted(code(file)));
  expect(readers.sort()).toEqual(Object.keys(WITHOUT).sort());
});

it.each([
  ['a stream', 'const s = createReadStream(file);'],
  ['an open file', 'const h = await fs.open(file); await h.read(into);'],
  ['a budget brought in and not used', "import { goThrough } from './readBudget.ts';\nawait readOwnFile(root, file);"],
])('sees a reader with no budget: %s', (_name, text) => {
  expect(isUnbudgeted(text)).toBe(true);
  expect(isUnbudgeted(`${text}\ngoThrough(name, 'x', text, read, null);`)).toBe(false);
});

it('sees the parser however it is brought in', () => {
  const ways = ["import * as p from 'parse5';", "import p from 'parse5';", "import { parse } from 'parse5';"];
  expect(ways.map((way) => PARSES.test(way))).toEqual([true, true, true]);
  expect(PARSES.test("import type { DefaultTreeAdapterMap } from 'parse5';")).toBe(false);
});

it('has markup made into a tree in one place, which counts what is made', () => {
  const parsers = files.filter((file) => PARSES.test(code(file)));
  // The other makes what goes inside one element, of text `parsePiece` has been through.
  expect(parsers.sort()).toEqual(['server/draftFromPage.ts', 'server/parsePage.ts']);
});
