import type { CssFramework } from '../../src/shared/edit.ts';
import type { TailwindTheme } from '../../src/shared/project.ts';
import { detectTailwind } from './tailwind.ts';

const BOOTSTRAP_PACKAGES = ['bootstrap', 'react-bootstrap', 'bootstrap-vue', 'bootstrap-vue-next', 'ngx-bootstrap'];

interface CssFinding {
  css: CssFramework;
  tailwind?: TailwindTheme;
  note: string;
}

/** The project's CSS framework. Tailwind wins when a project has both. */
export async function detectCss(root: string, deps: Record<string, unknown>): Promise<CssFinding> {
  const found = await detectTailwind(root, deps);
  if (found) return { css: 'tailwind', ...found };
  if (BOOTSTRAP_PACKAGES.some((name) => name in deps)) {
    return { css: 'bootstrap', note: 'Bootstrap from package.json, with its default spacing and type scale.' };
  }
  return { css: 'none', note: 'No CSS framework detected; edits use plain CSS values.' };
}
