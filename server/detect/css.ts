import type { CssFramework } from '../../src/shared/edit.ts';
import type { BootstrapTheme, TailwindTheme } from '../../src/shared/project.ts';
import { readProjectFile } from '../ownFile.ts';
import { readBootstrap } from './bootstrapTheme.ts';
import { pageLinksBootstrap } from './loose.ts';
import { projectCss, SASS_FILE } from './projectCss.ts';
import { detectTailwind } from './tailwind.ts';

const BOOTSTRAP_PACKAGES = ['bootstrap', 'react-bootstrap', 'bootstrap-vue', 'bootstrap-vue-next', 'ngx-bootstrap'];

interface CssFinding {
  css: CssFramework;
  tailwind?: TailwindTheme;
  bootstrap?: BootstrapTheme;
  note: string;
}

/** What a Bootstrap project's Sass says, in words: what the canvas uses of it, and what it set but couldn't be read. */
function bootstrapNote(from: string, set: string[], unread: string[], asks: boolean): string {
  if (!set.length && !unread.length) return `${from}, with its default spacing and type scale.`;
  const parts = [];
  if (set.length)
    parts.push(`its Sass sets ${set.join(', ')}, which the canvas uses; the rest is at Bootstrap's defaults`);
  if (unread.length) {
    const rest = asks
      ? "so the canvas asks the live page for those and keeps Bootstrap's defaults where it can't"
      : "so those stay at Bootstrap's defaults";
    parts.push(`it can't read ${unread.join(', ')}, ${rest}`);
  }
  return `${from}: ${parts.join('; ')}.`;
}

/** Bootstrap's finding: what the project's own Sass changes is used, and what it sets but can't be read is said. */
async function bootstrapFinding(root: string, from: string): Promise<CssFinding> {
  const sass = await Promise.all((await projectCss(root, SASS_FILE)).map((f) => readProjectFile(f).catch(() => '')));
  const { theme, set, unread, ask } = readBootstrap(sass.join('\n'));
  const bootstrap = Object.keys(ask).length > 0 ? { ...theme, unread: ask } : theme;
  return {
    css: 'bootstrap',
    ...(Object.keys(bootstrap).length > 0 && { bootstrap }),
    note: bootstrapNote(from, set, unread, Object.keys(ask).length > 0),
  };
}

/** The project's CSS framework. Tailwind wins when a project has both. */
export async function detectCss(root: string, deps: Record<string, unknown>): Promise<CssFinding> {
  const found = await detectTailwind(root, deps);
  if (found) return { css: 'tailwind', ...found };
  if (BOOTSTRAP_PACKAGES.some((name) => name in deps)) return bootstrapFinding(root, 'Bootstrap from package.json');
  if (await pageLinksBootstrap(root)) return bootstrapFinding(root, 'Bootstrap found linked in the index page');
  return { css: 'none', note: 'No CSS framework detected; edits use plain CSS values.' };
}
