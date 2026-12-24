// Whether this person lets the canvas write simple class swaps in this project (SPEC.md section 6b): off until they turn
// it on, and kept in their browser under the project's key. Never read from a file of the project, which can come with a
// clone.

const key = (project: string) => `canvas:direct:${project}`;

export function loadDirect(project: string): boolean {
  try {
    return localStorage.getItem(key(project)) === 'on';
  } catch {
    return false;
  }
}

export function saveDirect(project: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key(project), 'on');
    else localStorage.removeItem(key(project));
  } catch {
    // private mode or full: it just won't persist
  }
}
