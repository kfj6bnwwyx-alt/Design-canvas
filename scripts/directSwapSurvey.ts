// How often a class list is written in just one place, which is what a direct class swap needs (SPEC.md section 6b):
//   npx tsx scripts/directSwapSurvey.ts <project folder>... [--json]
// Files are read as text and nothing of the project is run. Only counts are printed: no text, no file names and no path
// but the folder's own name.

import path from 'node:path';
import { parseArgs } from 'node:util';
import { findGenerated, whyGenerated } from '../server/detect/generated.ts';
import { type Budget, readAll, SourceWalk } from '../server/direct/sourceSearch.ts';
import { isProtectedRoot } from '../server/protectedRoot.ts';
import { isSourceName } from '../server/sourceFile.ts';
import { decodeUtf8 } from '../server/utf8.ts';
import { type Counts, type SurveyFile, surveyOf } from './classSurvey.ts';

/** Room for a large project: nobody waits on this as on a click. */
const ROOM: Budget = { files: 50_000, bytes: 1024 * 1024 * 1024, ms: 10 * 60_000 };

async function survey(folder: string) {
  const root = path.resolve(folder);
  if (isProtectedRoot(root)) throw new Error('That is a home or root folder, not a project.');
  const walk = new SourceWalk(ROOM);
  await walk.list(root);
  const read: { rel: string; text: string }[] = [];
  let bytes = 0;
  await readAll(walk, ROOM, ({ rel }, data) => {
    bytes += data.length;
    const text = decodeUtf8(data);
    if (text !== null) read.push({ rel, text });
  });
  const found = await findGenerated(
    root,
    read.map((f) => f.rel),
  );
  const files = read.map(
    ({ rel, text }): SurveyFile => ({
      ext: path.posix.extname(rel).slice(1).toLowerCase(),
      text,
      own: isSourceName(rel) && whyGenerated(found, rel) === null,
    }),
  );
  return {
    project: path.basename(root),
    searched: { files: walk.files.length, bytes, incomplete: walk.incomplete },
    ...surveyOf(files),
  };
}

const COLUMNS = ['files', 'static', 'unique', 'certain', 'repeated', 'helper', 'expression', 'templated', 'bound'];

const row = (name: string, { dynamic: d, ...c }: Counts): string =>
  [
    name.padEnd(10),
    ...[c.files, c.static, c.unique, c.certain, c.duplicated, d.helper, d.expression, d.templated, d.bound].map((n) =>
      String(n).padStart(11),
    ),
  ].join('');

const share = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : 'none');

function print({ project, searched, total, byExtension }: Awaited<ReturnType<typeof survey>>): void {
  const { static: written, unique, certain, duplicated, dynamic } = total;
  const all = written + Object.values(dynamic).reduce((a, b) => a + b, 0);
  console.log(`${project}: ${searched.files} files searched, ${Math.round(searched.bytes / 1024)} KB`);
  if (searched.incomplete) console.log(`  Not everything was looked at (${searched.incomplete}).`);
  console.log(`  Of ${all} class attributes, ${written} are written out (${share(written, all)}).`);
  console.log(`  Of those, ${unique} are the only one with their classes (${share(unique, written)}), and`);
  console.log(`  ${duplicated} aren't. A search would be certain of ${certain} (${share(certain, written)}).`);
  console.log(`  ${''.padEnd(10)}${COLUMNS.map((c) => c.padStart(11)).join('')}`);
  for (const [ext, counts] of Object.entries(byExtension)) console.log(`  ${row(ext, counts)}`);
  console.log(`  ${row('total', total)}\n`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ options: { json: { type: 'boolean' } }, allowPositionals: true });
  if (!positionals.length) throw new Error('Name a project folder.');
  const surveys = [];
  for (const folder of positionals) surveys.push(await survey(folder));
  if (values.json) console.log(JSON.stringify(surveys, null, 2));
  else for (const s of surveys) print(s);
}

await main().catch((err: NodeJS.ErrnoException) => {
  // A file error's message has a path in it.
  console.error(err.code ? `Could not read the project (${err.code}).` : err.message);
  process.exitCode = 1;
});
