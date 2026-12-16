// What the inspector remembers of the smaller copies it made of pictures (pageImages.ts), by address and the size they
// were shown at, so a page's pictures are drawn and encoded once, not for every snapshot. Bounded by how many and by
// how much they hold; the oldest go first. A copy that couldn't be made is remembered too, and tried again only where
// there is more room than there was.

interface Kept {
  data: string | null;
  /** The room it was made for (`data` fits it) or failed to fit. */
  max: number;
}

export class ImageMemory {
  private readonly kept = new Map<string, Kept>();
  private chars = 0;

  constructor(
    private readonly maxCount = 120,
    private readonly maxChars = 10_000_000,
  ) {}

  /** The copy for `max`, null for one known not to be had, undefined for none known. */
  get(key: string, max: number): string | null | undefined {
    const found = this.kept.get(key);
    if (!found) return undefined;
    if (found.data !== null) return found.data.length <= max ? found.data : undefined;
    return found.max >= max ? null : undefined;
  }

  set(key: string, data: string | null, max: number): void {
    this.drop(key);
    this.kept.set(key, { data, max });
    this.chars += data?.length ?? 0;
    for (const oldest of this.kept.keys()) {
      if (this.kept.size <= this.maxCount && this.chars <= this.maxChars) break;
      if (oldest !== key) this.drop(oldest);
    }
  }

  get size(): number {
    return this.kept.size;
  }

  private drop(key: string): void {
    const old = this.kept.get(key);
    if (!old) return;
    this.chars -= old.data?.length ?? 0;
    this.kept.delete(key);
  }
}
