import { existsSync, type FSWatcher, unwatchFile, watch, watchFile } from 'node:fs';

/** How often to look for the folder while it isn't there. */
const LOOK_EVERY = 1000;

/**
 * Call `onChange` shortly after anything in `dir` changes, once for a burst of changes (a save writes a file beside it
 * and renames it over, git writes many). The folder needn't exist yet: until it does, it's looked for now and then,
 * and if it goes away it's looked for again. Returns a function that stops watching. Nothing here keeps the process up.
 */
export function watchFolder(dir: string, onChange: () => void, wait = 150): () => void {
  let watcher: FSWatcher | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  // Looking for the folder now and then. Only ever once at a time: each registration is a listener `stop` must remove.
  let polling = false;

  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // A folder removed is heard as a change to it, after which this watcher hears nothing more.
      if (!existsSync(dir)) lost();
      if (!stopped) onChange();
    }, wait);
  };

  const start = (): boolean => {
    try {
      watcher = watch(dir, { persistent: false }, changed);
      watcher.on('error', () => {
        lost();
        changed();
      });
      return true;
    } catch {
      return false;
    }
  };

  const poll = () => {
    if (stopped || polling) return;
    polling = true;
    watchFile(dir, { interval: LOOK_EVERY, persistent: false }, appeared);
  };

  const unpoll = () => {
    if (!polling) return;
    polling = false;
    unwatchFile(dir, appeared);
  };

  // While the folder isn't there, its stat changing means it has been made.
  function appeared() {
    if (stopped || watcher || !start()) return;
    unpoll();
    changed();
  }

  // The watcher has stopped hearing: watch again straight away if the folder is there, else look for it.
  function lost() {
    watcher?.close();
    watcher = null;
    if (stopped) return;
    if (!(existsSync(dir) && start())) poll();
  }

  if (!start()) poll();
  return () => {
    stopped = true;
    clearTimeout(timer);
    watcher?.close();
    watcher = null;
    unpoll();
  };
}
