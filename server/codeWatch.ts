import { type FSWatcher, watch } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { type CodeChange, MAX_FILES } from '../src/shared/codeChange.ts';

// Hearing that the project's code changed (SPEC.md, "Noticing that the code changed"), whatever its framework: the
// board refreshes resting screens' snapshots by it, and verification tells a page that took a hot update by it. No file
// is read. Which files were written is said by their paths in the project, and nothing of a folder outside it.

/** Folders whose files nobody writes by hand: packages, and what builds and tests leave. Any hidden folder too. */
const NOT_CODE = new Set([
  'node_modules',
  'bower_components',
  'vendor',
  'dist',
  'build',
  'out',
  'target',
  'coverage',
  'tmp',
  'temp',
  'logs',
  '__pycache__',
  'test-results',
  'playwright-report',
]);

/** What a page is made from. A database, a log or a picture written by the running app is none of these. */
const CODE = new Set(
  (
    'js jsx mjs cjs ts tsx mts cts vue svelte astro marko riot css scss sass less styl pcss postcss html htm xhtml ' +
    'md mdx json json5 yaml yml toml svg graphql gql hbs handlebars mustache ejs pug jade njk liquid twig jinja j2 ' +
    'erb haml slim php blade py rb go rs java kt cs cshtml razor ex exs eex heex leex templ gohtml tmpl elm clj cljs'
  ).split(' '),
);

/** Whether a path in the project (relative to it) is one whose change can change a page. */
export function isCodePath(file: string): boolean {
  const parts = file.split(/[\\/]/);
  const name = parts.pop() ?? '';
  if (parts.some((dir) => dir.startsWith('.') || NOT_CODE.has(dir))) return false;
  // Vite writes its config beside itself for a moment as it starts.
  if (name.startsWith('.') || name.includes('.timestamp-')) return false;
  return CODE.has(path.extname(name).slice(1).toLowerCase());
}

interface Options {
  /** A burst is told once it has been quiet this long, in ms. */
  wait?: number;
  /** Whether one watcher can hear a whole tree. On Linux each folder needs its own. */
  recursive?: boolean;
  /** The most folders watched one by one. */
  maxFolders?: number;
  now?: () => number;
  watch?: typeof watch;
  /** There is code whose changes won't be heard of: a folder can't be watched, or there are more than may be. */
  onUnheard?: () => void;
}

const RECURSIVE = process.platform === 'darwin' || process.platform === 'win32';
const MAX_FOLDERS = 2000;

/** The project's files being watched. Its callbacks are arrow properties, handed to the file system's listeners. */
class CodeWatch {
  private readonly watchers = new Map<string, FSWatcher>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private burst: CodeChange | null = null;
  /** The files of the burst, or null once they can't all be named. */
  private files: Set<string> | null = new Set();
  private stopped = false;
  /**
   * What was written before this is no change: a watcher may tell of writes from just before it began. In whole ms, as
   * the clock gives it, where a file's times have fractions.
   */
  private readonly began: number;
  private readonly wait: number;
  private readonly recursive: boolean;
  private readonly maxFolders: number;
  private readonly now: () => number;
  private readonly watchWith: typeof watch;
  private readonly onUnheard: () => void;

  constructor(
    private readonly root: string,
    private readonly onChange: (change: CodeChange) => void,
    {
      wait = 150,
      recursive = RECURSIVE,
      maxFolders = MAX_FOLDERS,
      now = Date.now,
      watch: watchWith = watch,
      onUnheard = () => {},
    }: Options,
  ) {
    this.wait = wait;
    this.recursive = recursive;
    this.maxFolders = maxFolders;
    this.now = now;
    this.watchWith = watchWith;
    this.onUnheard = onUnheard;
    this.began = now();
  }

  begin(): Promise<void> {
    if (!this.recursive) return this.watchTree('');
    this.watch('', true);
    return Promise.resolve();
  }

  stop = (): void => {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const dir of [...this.watchers.keys()]) this.unwatch(dir);
  };

  private watch(dir: string, recursive: boolean): void {
    if (this.stopped || this.watchers.has(dir) || this.isFull()) return;
    try {
      const watcher = this.watchWith(path.join(this.root, dir), { persistent: false, recursive }, (_event, name) => {
        if (name) void this.heard(path.join(dir, name));
      });
      // A folder that went away, or a system with no more watches to give: the rest are still heard.
      watcher.on('error', () => void this.failed(dir));
      this.watchers.set(dir, watcher);
    } catch (e) {
      // One gone before it could be watched has no code to hear of; any other that can't be is one not heard from.
      if (!dir || (e as NodeJS.ErrnoException).code !== 'ENOENT') this.onUnheard();
    }
  }

  /** Its watcher gave up: a folder that is still there is one not heard from any more. */
  private async failed(dir: string): Promise<void> {
    this.unwatch(dir);
    const isThere = await fs.stat(path.join(this.root, dir)).then(
      () => true,
      () => !dir,
    );
    if (isThere && !this.stopped) this.onUnheard();
  }

  private isFull(): boolean {
    if (this.watchers.size < this.maxFolders) return false;
    this.onUnheard();
    return true;
  }

  private unwatch(dir: string): void {
    this.watchers.get(dir)?.close();
    this.watchers.delete(dir);
  }

  /** Each folder that may hold code, one watcher each, up to the most there may be. No link is followed. */
  private async watchTree(dir: string): Promise<void> {
    if (this.stopped || this.isFull()) return;
    this.watch(dir, false);
    const entries = await fs.readdir(path.join(this.root, dir), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !NOT_CODE.has(e.name))
        await this.watchTree(path.join(dir, e.name));
    }
  }

  /** Something happened to `file`: a write is told by when it was made, so a file only read or listed is no change. */
  private async heard(file: string): Promise<void> {
    if (!isCodePath(file)) return this.heardFolder(file);
    const stat = await fs.stat(path.join(this.root, file)).catch(() => null);
    const at = stat ? Math.max(stat.mtimeMs, stat.ctimeMs) : this.now();
    if (!this.stopped && !(stat && this.isBefore(at))) this.changed(at, file);
  }

  /** A write in the very millisecond the watch began in was made before it: nothing was heard so soon. */
  private isBefore(at: number): boolean {
    return Math.floor(at) <= this.began;
  }

  /** Watching folder by folder, a new one needs a watcher, and one gone gives its place up. */
  private async heardFolder(dir: string): Promise<void> {
    if (this.recursive || !isCodePath(path.join(dir, 'x.js'))) return;
    const stat = await fs.lstat(path.join(this.root, dir)).catch(() => null);
    if (!stat) this.unwatch(dir);
    else if (stat.isDirectory() && !this.watchers.has(dir)) {
      await this.watchTree(dir);
      // It may have come with files in it.
      if (!this.stopped) this.changed(this.now(), null);
    }
  }

  /** `file` was written at `at`; null for files that can't be named. */
  private changed(at: number, file: string | null): void {
    this.note(file);
    this.burst = this.burst
      ? { from: Math.min(this.burst.from, at), at: Math.max(this.burst.at, at) }
      : { from: at, at };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const change = this.burst;
      const files = this.files;
      this.burst = null;
      this.files = new Set();
      if (change) this.onChange(files ? { ...change, files: [...files] } : change);
    }, this.wait);
    this.timer.unref();
  }

  private note(file: string | null): void {
    if (file === null || (this.files && this.files.size >= MAX_FILES)) this.files = null;
    else this.files?.add(file.split(path.sep).join('/'));
  }
}

/**
 * Call `onChange` shortly after the project's code changes, once for a burst of changes, with when it was written.
 * Packages, builds and hidden folders are left out, as is any file that isn't code. Nothing here keeps the process up.
 * Resolves to a function that stops watching, once every folder is watched.
 */
export async function watchCode(
  root: string,
  onChange: (change: CodeChange) => void,
  options: Options = {},
): Promise<() => void> {
  const code = new CodeWatch(root, onChange, options);
  await code.begin();
  return code.stop;
}
