export interface CanvasSourceOptions {
  /** The folder paths are relative to: the project the canvas is started on. The nearest one with a package.json if left out. */
  root?: string;
  /** Files to leave alone, by their path in the project, such as a renderer's that isn't the DOM. */
  exclude?: RegExp;
}

/** Has each host element of the project's own pages say where it is written, in Vite's dev server only. */
// biome-ignore lint/suspicious/noExplicitAny: a Vite plugin, whichever version of Vite the project's types are of
export function canvasSource(options?: CanvasSourceOptions): any;
