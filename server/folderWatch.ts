import { type FSWatcher, statSync, unwatchFile, watch, watchFile } from 'node:fs';

/** How often to look for the folder while it isn't there. */
const LOOK_EVERY = 1000;

/**
 * Which folder is at a path now, or null when none is: a folder removed and made again is another one. Its number
 * alone doesn't say so, since a file system gives a freed one out again at once (ext4), so the time it was made
 * goes with it.
 */
function folderAt(dir: string): string | null {
  try {
    const { ino, birthtimeNs } = statSync(dir, { bigint: true });
    return `${ino}:${birthtimeNs}`;
  } catch {
    return null;
  }
}

/**
 * One folder's watch. Its callbacks (`changed`, `appeared`, `stop`) are arrow properties because they're handed to the
 * file system's listeners, and `appeared` must be the very function that was registered when it's taken away again.
 */
class FolderWatch {
  private watcher: FSWatcher | null = null;
  // The folder the watcher was started on.
  private watched: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  // Looking for the folder now and then. Only ever once at a time: each registration is a listener `stop` must remove.
  private polling = false;
  private look: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly dir: string,
    private readonly onChange: () => void,
    private readonly wait: number,
  ) {}

  /** Watch the folder, or if it isn't there, look for it. */
  begin() {
    if (!this.start()) this.poll();
  }

  stop = () => {
    this.stopped = true;
    clearTimeout(this.timer);
    this.watcher?.close();
    this.watcher = null;
    this.unpoll();
  };

  private changed = () => {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // A folder removed is heard as a change to it, after which this watcher hears nothing more: also when another
      // was made at its path in the meantime (on Linux the watch is of the folder, not of its path).
      if (folderAt(this.dir) !== this.watched) this.lost();
      if (!this.stopped) this.onChange();
    }, this.wait);
  };

  private start(): boolean {
    try {
      this.watched = folderAt(this.dir);
      this.watcher = watch(this.dir, { persistent: false }, this.changed);
      this.watcher.on('error', () => {
        this.lost();
        this.changed();
      });
      return true;
    } catch {
      return false;
    }
  }

  private poll() {
    if (this.stopped || this.polling) return;
    this.polling = true;
    watchFile(this.dir, { interval: LOOK_EVERY, persistent: false }, this.appeared);
    // The poll says what changed since its first look, which is made a moment after it's asked: a folder made in that
    // moment is there at the first look and never a change (99 of 200 made right after). So look once more ourselves.
    this.look = setTimeout(this.appeared, LOOK_EVERY).unref();
  }

  private unpoll() {
    if (!this.polling) return;
    this.polling = false;
    clearTimeout(this.look);
    unwatchFile(this.dir, this.appeared);
  }

  // While the folder isn't there, its stat changing means it has been made.
  private appeared = () => {
    if (this.stopped || this.watcher || !this.start()) return;
    this.unpoll();
    this.changed();
  };

  // The watcher has stopped hearing: watch again straight away if the folder is there, else look for it.
  private lost() {
    this.watcher?.close();
    this.watcher = null;
    if (this.stopped) return;
    if (!(folderAt(this.dir) !== null && this.start())) this.poll();
  }
}

/**
 * Call `onChange` shortly after anything in `dir` changes, once for a burst of changes (a save writes a file beside it
 * and renames it over, git writes many). The folder needn't exist yet: until it does, it's looked for now and then,
 * and if it goes away it's looked for again. Returns a function that stops watching. Nothing here keeps the process up.
 */
export function watchFolder(dir: string, onChange: () => void, wait = 150): () => void {
  const folder = new FolderWatch(dir, onChange, wait);
  folder.begin();
  return folder.stop;
}
