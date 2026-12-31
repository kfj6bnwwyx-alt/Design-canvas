// A sentence begun in the ask box from elsewhere in the panel: the box opens with it, and nothing is sent. The box says
// whether there is one to open, which there isn't where Claude can't be asked.

interface Wanted {
  text: string;
  n: number;
}

let wanted: Wanted | null = null;
let open = false;
let n = 0;
const listeners = new Set<() => void>();
const publish = () => {
  for (const l of [...listeners]) l();
};

/** What parts the text already there from a sentence put after it: a blank line. */
const gapAfter = (text: string) => (text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n');

/** The box's text with `seed` in it: in place of nothing, or of an `earlier` sentence left as it was; else after it. */
export function withSeed(text: string, seed: string, earlier: string | undefined): string {
  if (!text.trim() || text === earlier) return seed;
  return `${text}${gapAfter(text)}${seed}`;
}

export const askPrefill = {
  begin(text: string): void {
    wanted = { text, n: ++n };
    publish();
  },
  take: (): Wanted | null => wanted,
  askable(can: boolean): void {
    if (can === open) return;
    open = can;
    publish();
  },
  canAsk: (): boolean => open,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
