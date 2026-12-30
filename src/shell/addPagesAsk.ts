// Another part of the board asking the Add menu for its *Add pages* form, with some pages already ticked.

const listeners = new Set<(pages: string[]) => void>();

export const askAddPages = (pages: string[]): void => {
  for (const l of [...listeners]) l(pages);
};

export function onAddPages(listener: (pages: string[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
