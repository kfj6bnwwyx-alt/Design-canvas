import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { docTitle } from '../src/shared/docs.ts';
import { mediaWidths, readTokens, themeSwitch } from './context.ts';
import { readBootstrap } from './detect/bootstrapTheme.ts';
import { CompiledUtilities } from './detect/compiledUtilities.ts';
import { gitIgnores } from './detect/gitignore.ts';
import { exportedObjectAt } from './detect/jsLiteral.ts';
import { linksBootstrap, tailwindVersionInCss } from './detect/loose.ts';
import { sheetFacts } from './detect/paletteRead.ts';
import { hasBase, routesInSource } from './detect/routerSource.ts';
import { parseTailwindConfig } from './detect/tailwindConfig.ts';
import { parseThemeCss } from './detect/themeCss.ts';
import { styleBlocks, themeParts } from './detect/themeSources.ts';
import { loadsModule } from './detect/unbundled.ts';
import { hmrPathIn } from './detect/viteHmr.ts';
import { SourceLists, wantedOf } from './direct/candidates.ts';
import { disarmedDraft } from './draftHtml.ts';
import { linkedDrafts } from './draftLinks.ts';
import { injectInspector, localizeLinks } from './inject.ts';
import { readNamed } from './namedPaths.ts';
import { namesItself } from './ownMentions.ts';
import { cssRefs } from './publish/cssRefs.ts';
import { attempt, bounded, Meter } from './readBudget.ts';
import { declaredElsewhere, pageDeclarations, rootDeclarations } from './rootDeclarations.ts';
import { rootedAddresses } from './rootedAddresses.ts';
import { sitemapPaths } from './sitemapPages.ts';

vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

/** A small file. Most of these took from half a second to hours at this size; the rest are what a budget must hold. */
const SIZE = 100_000;
const MOST_MS = 1000;

/** `start`, then `part` over and over, each `#` in it a number of its own, then `end`. */
function filled(part: string, start = '', end = ''): string {
  let n = 0;
  const all = start + part.repeat(Math.ceil((SIZE - start.length) / part.length)) + end;
  return part.includes('#') ? all.replace(/#/g, () => String(n++)) : all;
}

const doubling = (said: (n: number) => string): string => Array.from({ length: 60 }, (_, n) => said(n)).join('');

type Case = [name: string, read: (text: string) => unknown, text: string];

const page = new URL('http://localhost/a/b');
const project = { css: 'bootstrap' } as Parameters<typeof themeSwitch>[3];
const tailwind = { css: 'tailwind' } as typeof project;
const wanted = wantedOf({ classes: 'btn a', html: '<button class="btn a">', text: 'Save all changes' }, ['btn']);
const compiled = (css: string) => new CompiledUtilities(css).value('p-1', 'padding');

const cases: Case[] = [
  // The audit's own.
  ['theme: a run of dashes', parseThemeCss, filled('-', '@theme{')],
  ['theme: blocks that never end', parseThemeCss, filled('@theme{')],
  ['router: names never declared as one', routesInSource, filled('createBrowserRouter(abc,', '', filled('const abc '))],
  ['config: declarations with no value', exportedObjectAt, filled('const x ', 'export default x; ')],
  ['Sass: `@use` with no end', readBootstrap, filled('@use ')],
  // Found since.
  ['theme: heads with no brace', themeParts, filled('@theme ')],
  ['theme: escapes in a quote with no end', themeParts, filled('\\"', '@theme{')],
  ['theme: digits', parseThemeCss, filled('1', '@theme{--spacing:', 'x}')],
  [
    'theme: names, each cleared after it is set',
    parseThemeCss,
    filled('--color-a#:red;--color-a#:initial;', '@theme{'),
  ],
  ['component: `<style` with no end', styleBlocks, filled('<style ')],
  ['router: objects that never end', routesInSource, filled('{]', 'const routes = [')],
  ['router: arrays in arrays', routesInSource, filled('routes:[')],
  ['router: a history with only spaces', hasBase, filled(' ', 'createWebHistory(')],
  ['router: calls in calls', routesInSource, filled('route(', 'export default [')],
  ['config: names declared', parseTailwindConfig, filled('let x: ', 'export default x; ')],
  ['Vite: declarations with no value', hmrPathIn, filled('a:const a ', 'export default ')],
  ['Sass: a map of spaces', readBootstrap, filled('  \n', '$spacers: (', 'x')],
  ['Sass: brackets', readBootstrap, filled('(', '$spacers: ')],
  ['Sass: `@use` with a list with no end', readBootstrap, filled('@use a with ($a:1')],
  ['Sass: a number', readBootstrap, filled('1', '$spacer: ', 'x;')],
  [
    'Sass: variables that double',
    readBootstrap,
    `$spacer: $b0;\n${doubling((n) => `$b${n}: $b${n + 1} + $b${n + 1};\n`)}`,
  ],
  ['compiled CSS: escapes in a quote with no end', compiled, filled('"\\')],
  [
    'compiled CSS: variables that double',
    compiled,
    `.p-1{padding:var(--b0)}:root{${doubling((n) => `--b${n}:${`var(--b${n + 1}) `.repeat(99)};`)}}`,
  ],
  ['tokens: blocks that never end', rootDeclarations, filled(':root{')],
  ['tokens: blocks in blocks', pageDeclarations, filled('@media a{:root{--a:1;}')],
  ['tokens: where one is declared', (css) => declaredElsewhere(css, '--a'), filled('.a{--a:1;')],
  ['tokens: every name', readTokens, filled('--a#:1px;', ':root{')],
  ['widths: digits', mediaWidths, filled('1', '@media (width:')],
  ['themes: a variant with no end', (css) => themeSwitch(css, '', '', project), filled('@custom-variant dark (')],
  ['themes: spaces', (config) => themeSwitch('', config, '', tailwind), filled(' ', 'darkMode:')],
  ['imports: spaces', tailwindVersionInCss, filled(' ', '@import', 'x')],
  ['imports: heads', (css) => sheetFacts('/a.css', css), filled('@import url( ')],
  ['page: links with no end', linksBootstrap, filled('<link href="')],
  ['page: scripts with no end', loadsModule, filled('<script type=module ')],
  ['.gitignore: stars over a long path', (path) => gitIgnores('**a**a**a**ab\n')(path.slice(0, 4000)), filled('a')],
  [
    'source: a class named over and over',
    (t) => new SourceLists(t, new Meter(500).step).candidates(wanted),
    filled('btn '),
  ],
  ['source: comments with no end', (t) => new SourceLists(t, new Meter(500).step).candidates(wanted), filled('cn(/*')],
  ['source: exports with no end', (t) => namesItself(t, 'A', 1, 1), filled('export {')],
  ['draft: marks opened again in each paragraph', disarmedDraft, filled('<p><b class=a#>')],
  ['draft: marks that differ', disarmedDraft, filled('<b class=a#>')],
  ['draft: scripts with no end', (html) => linkedDrafts(html, 'x', new Set(['a'])), filled('<script ')],
  ['page: marks opened again, for its addresses', (html) => rootedAddresses(html, page), filled('<p><b a#>')],
  ['page: marks opened again, for what it names', (html) => readNamed(html, page), filled('<p><b a#>')],
  ['page: `url(` with no end', (html) => rootedAddresses(html, page), filled('url(', '<style>')],
  ['page: tags with no end', (html) => injectInspector(html, 1), filled('<a')],
  ['page: links to the site', (html) => localizeLinks(html, 'https://a.example'), filled('<a')],
  ['stylesheet: `url(` with no end', cssRefs, filled('url(')],
  ['sitemap: spaces', (xml) => sitemapPaths(xml, 'http://a'), filled(' ', '<loc>')],
  ['sitemap: an address of spaces', (xml) => sitemapPaths(xml, 'http://a'), filled(`<loc>${' '.repeat(2000)}`)],
  ['document: a heading of spaces', (text) => docTitle('a', text), filled(' ', '# a', 'x')],
];

describe('a small file made to hold the canvas up', () => {
  it.each(cases)('is read in no time, or given up: %s', (_name, read, text) => {
    // As the canvas reads it: running out of its share is an answer, and an error of any other kind is not.
    const run = () => bounded(text.length, () => attempt(() => read(text)));
    expect(cpuTime(run)).toBeLessThan(MOST_MS);
  });
});
