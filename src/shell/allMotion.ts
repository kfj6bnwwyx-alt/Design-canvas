// *Motion in every screen*, remembered in this browser: it's about what this computer can keep drawing, not the
// project, so it isn't kept per project and changes nothing Claude reads.

const KEY = 'canvas:all-motion';

export function loadAllMotion(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveAllMotion(on: boolean, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // private mode or full: it just won't persist
  }
}
