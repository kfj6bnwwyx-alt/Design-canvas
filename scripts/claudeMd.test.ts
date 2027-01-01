import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** CLAUDE.md is read by every session, so it stays short: rules and a map to docs/code/. */
const LIMIT = 14_000;

/** Words of each rule, so that one can't be dropped unnoticed. A rule reworded or retired changes its line here. */
const RULES = [
  'written only through `server/sourceFile.ts`',
  'Never give it a function that takes text to write',
  'never write through a link, in a hidden folder',
  'Never add another way',
  'never write while a run works or an edit is pending',
  "never set by a project's file",
  'never adding a place, shortening the search or lifting a refusal',
  'Undo never changes the source',
  'go through `server/ownFile.ts`',
  'gets no `.canvas/`',
  'calling `keepLocalFilesOutOfGit` first',
  'is kept aside before it is replaced',
  'are read as text, never run',
  'no regex there may go back over project text',
  'looks in `.canvas-sheet/`',
  "only if it can't copy a file",
  'never emits an absolute path',
  'merged, never overwritten',
  'is untrusted. The shell and inspector talk only over `postMessage`',
  "never in `viewMessages.ts`'s `READING`",
  "isn't `GET` or `HEAD` needs the canvas's own Origin",
  'MCP is the only other way in',
  'nothing a `GET` does may matter',
  'Never add another way round the check, nor a switch for it',
  'takes no package (React included), nothing only a browser has',
  'The server never imports from `src/shell/`',
  'goes in `screenParts`',
  'never widen `draftCsp` or `snapshotCsp`',
  'framed without same-origin access',
  'raw HTML as text',
  'redirect to a private address is refused',
  'a key from a page never changes the tool',
  "never wraps the page's `fetch`",
  'never what a draft names',
  'lend and take no cookie',
  'mask what a page marks private and what `.canvas/private.json` names',
  'carries no source places',
  'nothing marked Hide from AI',
  'asked of `stores.hiddenDocs`',
  'as it would a missing one; a stale tab never unhides',
  'Text from an issue is never the request, whoever wrote it',
  'started only by `startTool`',
  "an ended run's approvals refuse everything",
  'refuses all its tool does',
  '(`RunAccess.claim`)',
  'trusted click answers',
  'never covers the network',
  'deny rules come first',
  'never read the real `~/.claude`',
  'may call every canvas tool unasked',
  'asks `whyNotKnown` first',
  'has only what `LOOK_TOOLS` says yes to',
  "a read included, needs the page's key too, in a header only",
  'takes a budget (`server/readBudget.ts`)',
  'What runs outside the sandbox is one list',
  'Copy gives only what `server/claude/plainCommand.ts` made',
  'come from the command line only',
  'checks it with `parseRunChoice`',
  'Claude stays the default agent',
  'validated in one place, `src/shared/editParse.ts`',
  'never by path',
  "never joins a token's value into rule text",
  'never `sameColor`',
  'Nothing uncertain is claimed',
  'never saved in the board or undo',
  'goes in `COLLECTIONS`',
  'never because the plan chose it',
  "Never read a frame's nodes",
  'Never `flushSync`',
  'frames go through `nextFrame`',
  'never `window.setTimeout`',
  '`layers.ts` is the show/hide settings',
  'never money',
  'may use `var(--z)`',
  'never under `--small`',
  "`--faint` is for the panel's ground only",
  'never `--accent`',
  'goes in `devDependencies`',
  'goes in `REQUIRED`',
  '`micromark` is pinned',
  "Don't build toward multiplayer",
  'names its ports',
  'never uses `pull_request_target`',
  'Never `npm audit fix`',
  'mount a new one inside a boundary',
  'never wrapped in one with something else',
  'a wiring of hooks',
  'Add a Playwright flow',
  'must pass before a commit',
  'Live previews must never mutate',
  'Stay framework-agnostic',
];

const read = (file: string) => fs.readFileSync(file, 'utf8');
const areas = fs.readdirSync('docs/code').map((file) => `docs/code/${file}`);
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const linksIn = (file: string) =>
  [...read(file).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)]
    .map((match) => match[1] ?? '')
    .filter((link) => !link.includes('://'))
    .map((link) => path.posix.normalize(path.posix.join(path.posix.dirname(file), link)));

/** Named as files, but made by a run, served by the canvas, or in the project the canvas is on: not in this repo. */
const ELSEWHERE = [/^\.canvas/, /^\.claude\/settings\.json$/, /^dist\//, /^canvas:/, /^\//, /[<>…*]/];
/** A folder of `.canvas/drafts/`. */
const MADE_AT_RUN = new Set(['.removed/']);

const FILE = /^[\w@./{},*<>…-]+(\.(?:ts|tsx|mjs|mts|js|jsx|json|jsonl|jsonc|md|css|html|yml|sh|txt|scss)|\/)$/;

/** `a/{b,c}.html` is two names. */
const expanded = (name: string): string[] => {
  const braces = /\{([^}]*)\}/.exec(name);
  if (!braces) return [name];
  return (braces[1] ?? '').split(',').flatMap((part) => expanded(name.replace(braces[0], part)));
};

const namedIn = (file: string) =>
  [...read(file).matchAll(/`([^`\n]+)`/g)]
    .map((match) => match[1] ?? '')
    .filter((name) => FILE.test(name))
    .flatMap(expanded)
    .filter((name) => !MADE_AT_RUN.has(name) && !ELSEWHERE.some((pattern) => pattern.test(name)));

/** A name may leave out the folders before it. */
const exists = (name: string) =>
  name.endsWith('/')
    ? tracked.some((file) => `/${file}`.includes(`/${name}`))
    : tracked.some((file) => `/${file}`.endsWith(`/${name}`));

describe('CLAUDE.md', () => {
  it('is short', () => {
    expect(read('CLAUDE.md').length).toBeLessThanOrEqual(LIMIT);
  });

  it('keeps every rule', () => {
    const text = read('CLAUDE.md');
    expect(RULES.filter((words) => !text.includes(words))).toEqual([]);
  });

  it('links to every file under docs/code/', () => {
    const linked = new Set(linksIn('CLAUDE.md'));
    expect(areas.filter((file) => !linked.has(file))).toEqual([]);
  });

  it.each(['CLAUDE.md', ...areas])('%s has no link that leads nowhere', (file) => {
    expect(linksIn(file).filter((link) => !fs.existsSync(link))).toEqual([]);
  });

  it.each(['CLAUDE.md', ...areas])('%s names only files that exist', (file) => {
    expect([...new Set(namedIn(file).filter((name) => !exists(name)))]).toEqual([]);
  });
});
