// *Bar at the element*, remembered in this browser: how the person likes to work, not the project, so it isn't kept per
// project and changes nothing Claude reads. On until turned off. Reading `localStorage` itself can throw.

const KEY = 'canvas:element-bar';

export function loadBar(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (storage ?? localStorage).getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveBar(on: boolean, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? localStorage).setItem(KEY, on ? 'on' : 'off');
  } catch {
    // private mode or full: it just won't persist
  }
}
