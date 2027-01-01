// The Vite plugin a project adds to its own config for its elements to say where they are written (SPEC.md section 4):
//
//   import { canvasSource } from 'visual-canvas/vite';
//   export default defineConfig({ plugins: [canvasSource(), react()] });
//
// It works in the dev server only, never in a build, and only on the project's own files. It runs in the project's Vite,
// with the parser Vite has, and the canvas works the same without it.

import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { Adapter, Parse } from './adapter.ts';
import { jsx } from './jsx.ts';
import { marked } from './mark.ts';

const ADAPTERS: Adapter[] = [jsx];

/** A module that is a file's text or address, not its code. */
const NOT_CODE = /[?&](?:raw|url|inline)(?:[&=]|$)/;

export interface CanvasSourceOptions {
  /**
   * The project's folder, which paths are relative to: the one the canvas is started on. Without it, the nearest folder
   * with a `package.json` from Vite's root up, which is how the canvas finds it too.
   */
  root?: string;
  /** Files to leave alone, by their path in the project: a renderer that isn't the DOM takes no such attribute. */
  exclude?: RegExp;
}

/** The nearest folder with a `package.json`, from `dir` up; `dir` itself where there is none. */
export function projectOf(dir: string): string {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, 'package.json'))) return at;
    if (at === path.dirname(at)) return path.resolve(dir);
  }
}

const real = (file: string): string | null => {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
};

/** A module's file, relative to the project with `/`, or null for one that isn't the project's own source. */
export function ownFile(root: string, id: string): string | null {
  if (id.includes('\0') || NOT_CODE.test(id)) return null;
  const file = real(id.replace(/[?#].*$/s, ''));
  const rel = file && path.relative(root, file).split(path.sep).join('/');
  if (!rel || rel.startsWith('../') || path.isAbsolute(rel)) return null;
  return rel.split('/').includes('node_modules') ? null : rel;
}

/**
 * Whether a module's code is still what its file holds. One another plugin changed first has other lines and columns,
 * and a wrong place is worse than none.
 */
function isAsWritten(root: string, file: string, code: string): boolean {
  try {
    return fs.readFileSync(path.join(root, file), 'utf8') === code;
  } catch {
    return false;
  }
}

/** What a marked file imports to say its components to an adapter's part in the page: no name a package has. */
const addressOf = (inPage: string): string => `virtual:canvas-components/${path.parse(inPage).name}`;

/** Those parts' code by that, read once: one that can't be is imported by no file, as a failed import stops an app. */
function partsInPage(): Map<string, string> {
  const parts = new Map<string, string>();
  for (const { inPage } of ADAPTERS) {
    try {
      if (inPage) parts.set(addressOf(inPage), fs.readFileSync(new URL(inPage, import.meta.url), 'utf8'));
    } catch {
      // Components are counted as they are without it.
    }
  }
  return parts;
}

const OLD_VITE =
  'canvas: elements won’t say where they are written, since that needs Vite 8 or newer. Everything else in the canvas works.';

/**
 * Has each host element of the project's own pages say its `file:line:column`, and the page say which elements each of
 * the project's components drew when the canvas asks, while developing.
 */
export function canvasSource(options: CanvasSourceOptions = {}): Plugin {
  let root = '';
  let warned = false;
  let parts = new Map<string, string>();
  const adapterOf = (file: string) =>
    options.exclude && file.search(options.exclude) >= 0 ? undefined : ADAPTERS.find((a) => a.files.test(file));
  const partOf = ({ inPage }: Adapter) => (inPage && parts.has(addressOf(inPage)) ? addressOf(inPage) : undefined);
  return {
    name: 'canvas-source',
    // The dev server alone: not a build, nor Vitest, which starts one from the same config and may compare markup.
    apply: (_config, { command, mode }) => command === 'serve' && mode !== 'test' && !process.env.VITEST,
    // Before any plugin that turns the file into something else.
    enforce: 'pre',
    configResolved(config) {
      const folder = options.root ? path.resolve(config.root, options.root) : projectOf(config.root);
      root = real(folder) ?? folder;
      parts = partsInPage();
    },
    resolveId: (id) => (parts.has(id) ? `\0${id}` : null),
    load: (id) => (id.startsWith('\0') ? (parts.get(id.slice(1)) ?? null) : null),
    transform(code, id, options) {
      const file = ownFile(root, id);
      const adapter = file && adapterOf(file);
      if (!file || !adapter || !isAsWritten(root, file, code)) return null;
      if (!('rolldownVersion' in this.meta)) {
        if (!warned) this.warn(OLD_VITE);
        warned = true;
        return null;
      }
      const parse: Parse = (text, lang) => this.parse(text, { lang });
      try {
        // A server draws no page to ask of.
        return marked(code, file, adapter, parse, options?.ssr ? undefined : partOf(adapter));
      } catch {
        // It doesn't parse: Vite says so itself, of the file as it was written.
        return null;
      }
    },
  };
}
