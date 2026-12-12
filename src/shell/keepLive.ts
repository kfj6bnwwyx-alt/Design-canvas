// *Keep every screen live*, remembered in this browser: like Motion in every screen it's about what this computer can
// keep running, so it isn't kept per project and changes nothing Claude reads. Off until turned on: resting is the default.

const KEY = 'canvas:keep-live';

export function loadKeepLive(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveKeepLive(on: boolean, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // private mode or full: it just won't persist
  }
}
