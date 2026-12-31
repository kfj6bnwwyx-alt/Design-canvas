import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';

/** What each folder may import from, besides itself. */
const MAY: Record<string, readonly string[]> = {
  shared: [],
  model: ['shared'],
  inspector: ['shared'],
  shell: ['shared', 'model'],
  server: ['shared', 'model'],
  viewer: ['shared', 'model', 'shell'],
};

/** What breaks that today, as `file -> file`. It may only get shorter. */
const KNOWN: string[] = [
  'server/canvas/mcpEndpoint.ts -> src/shell/editPages.ts',
  'server/canvas/mcpEndpoint.ts -> src/shell/savedEditsParse.ts',
  'server/detect/compiledBootstrap.ts -> src/shell/colors.ts',
  'server/mcp/waitingEdits.ts -> src/shell/editPages.ts',
  'server/mcp/waitingEdits.ts -> src/shell/editSending.ts',
  'server/mcp/waitingEdits.ts -> src/shell/edits.ts',
  'server/publish/unsent.ts -> src/shell/edits.ts',
  'server/publish/unsent.ts -> src/shell/savedEditsParse.ts',
  'server/publish/unsentCss.ts -> src/shell/edits.ts',
  'server/unusedTokens.ts -> src/shell/addedCheck.ts',
  'server/unusedTokens.ts -> src/shell/edits.ts',
  'server/unusedTokens.ts -> src/shell/tokenEdits.ts',
  'src/shared/headingCommands.ts -> src/model/headings.ts',
  'src/shared/published.ts -> src/model/board.ts',
  'src/shared/published.ts -> src/model/boardParse.ts',
  'src/shell/boardWheel.ts -> src/inspector/scroll.ts',
  'src/shell/snapshotMessages.ts -> src/inspector/viewMessages.ts',
];

/** Names only a browser has are unknown to the compiler here; this one is in every runtime. */
const EVERYWHERE = new Set(['URL']);

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'server'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && fs.existsSync(file));

const folderOf = (file: string): string => /^(?:src\/)?([^/]+)\//.exec(file)?.[1] ?? '';

/** Every module a file names: imported, exported again, asked for later, only for its types, or as a worker's address. */
function namedIn(file: string, code: string): string[] {
  const { staticImports, staticExports } = parseSync(file, code).module;
  return [
    ...staticImports.map((i) => i.moduleRequest.value),
    ...staticExports.flatMap((e) => e.entries.map((entry) => entry.moduleRequest?.value ?? '')),
    ...[...code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]|\bnew URL\(\s*['"]([^'"]+)['"]/g)].map(
      (m) => m[1] ?? m[2] ?? '',
    ),
  ].filter(Boolean);
}

const inRepo = (file: string, name: string) => path.posix.join(path.posix.dirname(file), name);

/** Where `file` imports from a folder it may not, or a package where it is in `src/model/`. */
function breaks(file: string, code: string): string[] {
  const from = folderOf(file);
  const allowed = new Set([from, ...(MAY[from] ?? [])]);
  return [...new Set(namedIn(file, code))].flatMap((name) => {
    if (!name.startsWith('.')) return from === 'model' ? [`${file} -> ${name}`] : [];
    const to = inRepo(file, name);
    return folderOf(to) in MAY && !allowed.has(folderOf(to)) ? [`${file} -> ${to}`] : [];
  });
}

/** What the compiler, told of no browser, can't make sense of in `src/model/`. */
function browserNames(): string[] {
  const model = files.filter((file) => folderOf(file) === 'model');
  const flags = '--ignoreConfig --noEmit --strict --skipLibCheck --allowImportingTsExtensions --pretty false';
  const how = '--target ES2022 --module ESNext --moduleResolution Bundler --lib ES2023';
  let said = '';
  try {
    execFileSync('node_modules/.bin/tsc', [...flags.split(' '), ...how.split(' '), ...model], { encoding: 'utf8' });
  } catch (error) {
    said = (error as { stdout?: string }).stdout || String(error);
  }
  // `src/shared/` is compiled along with it, and may use the browser.
  return said
    .split('\n')
    .filter((line) => line.trim() && !/^(?:src\/shared\/|\s)/.test(line))
    .filter((line) => !EVERYWHERE.has(/Cannot find name '(\w+)'/.exec(line)?.[1] ?? ''));
}

describe('the folders', () => {
  it('import only from those they may', () => {
    const found = files.filter((file) => folderOf(file) in MAY).flatMap((f) => breaks(f, fs.readFileSync(f, 'utf8')));
    expect(found.sort()).toEqual([...KNOWN].sort());
  });

  it('are told apart however a module is named', () => {
    const ways = [
      "import { a } from '../shell/a.ts';",
      "import type { A } from '../shell/a.ts';",
      "export { a } from '../shell/a.ts';",
      "export * from '../shell/a.ts';",
      "import '../shell/a.ts';",
      "const a = () => import('../shell/a.ts');",
      "type A = import('../shell/a.ts').A;",
      "const a = new Worker(new URL('../shell/a.ts', import.meta.url));",
    ];
    for (const way of ways) expect(breaks('src/model/x.ts', way), way).toEqual(['src/model/x.ts -> src/shell/a.ts']);
    expect(breaks('src/model/x.ts', "import { useState } from 'react';")).toEqual(['src/model/x.ts -> react']);
    expect(breaks('src/shell/x.ts', "import '../model/a.ts'; import 'react';")).toEqual([]);
  });
});

describe('src/model/', () => {
  // The compiler starts slowly on a machine doing much else.
  it('uses nothing only a browser has', { timeout: 60_000 }, () => {
    expect(browserNames()).toEqual([]);
  });
});
