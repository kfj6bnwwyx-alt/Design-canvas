import { expect, type Page, test } from '@playwright/test';
import { build } from 'esbuild';
// @ts-expect-error a plain module shared with the fixture
import { cases } from '../fixtures/important-percent/cases.mjs';

// What the inspector works out for a percent length held by an `!important` rule (src/inspector/byHand.ts), against
// what the browser computes for the same rule without `!important`, in layouts of every kind (fixtures/important-percent).
// No canvas: the probe is bundled and run in a page of its own.

interface Case {
  name: string;
  prop: string;
  value: string;
  css: string;
  own?: string;
  parent: string;
  outer?: string;
  filler?: string;
  known: boolean;
}

const UNRESOLVED = 'an !important rule holds this property';

/** Each case twice under one id: in `#imp` with the rule `!important`, in `#plain` without. */
function markup(list: Case[]): string {
  const rules = list.flatMap((c, i) =>
    ['imp', 'plain'].map(
      (id) => `#${id} .c${i} .t { ${c.css}: ${c.value}${id === 'imp' ? ' !important' : ''}; ${c.own ?? ''} }`,
    ),
  );
  const body = (list: Case[]) =>
    list
      .map(
        (c, i) =>
          `<div class="c${i}" style="${c.outer ?? ''}"><div class="p" style="${c.parent}">${c.filler ?? ''}<div class="t">x</div></div></div>`,
      )
      .join('');
  return `<!doctype html><style>body{margin:0;font:14px sans-serif} .t{background:#ccc}</style>
<style>${rules.join('\n')}</style>
<div id="imp">${body(list)}</div><div id="plain">${body(list)}</div>`;
}

async function bundle(): Promise<string> {
  const out = await build({
    stdin: {
      contents: "import { resolveValue } from './src/inspector/probe.ts'; window.__resolve = resolveValue;",
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    write: false,
  });
  return out.outputFiles[0].text;
}

async function resolveAll(page: Page, list: Case[]) {
  return page.evaluate(
    ({ list }) => {
      const resolve = (window as unknown as { __resolve: (el: Element, p: string, v: string) => unknown }).__resolve;
      return list.map((c, i) => {
        const imp = document.querySelector(`#imp .c${i} .t`) as Element;
        const plain = document.querySelector(`#plain .c${i} .t`) as Element;
        return {
          answer: resolve(imp, c.prop, c.value) as { computed?: string; unresolved?: string },
          browser: getComputedStyle(plain).getPropertyValue(c.prop),
          held: getComputedStyle(imp).getPropertyValue(c.prop),
        };
      });
    },
    { list },
  );
}

test('a percent under !important comes to what the browser computes without it, or is left unresolved', async ({
  page,
}) => {
  const list = cases as Case[];
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.setContent(markup(list));
  await page.addScriptTag({ content: await bundle() });
  const results = await resolveAll(page, list);
  const problems: string[] = [];
  list.forEach((c, i) => {
    const { answer, browser } = results[i];
    if (!c.known) {
      if (answer.unresolved !== UNRESOLVED)
        problems.push(`${c.name}: wanted it left unresolved, got ${JSON.stringify(answer)}`);
      return;
    }
    const got = Number.parseFloat(answer.computed ?? 'NaN');
    if (!(Math.abs(got - Number.parseFloat(browser)) <= 0.02))
      problems.push(`${c.name}: the browser computes ${browser}, got ${JSON.stringify(answer)}`);
  });
  expect(problems).toEqual([]);
});
