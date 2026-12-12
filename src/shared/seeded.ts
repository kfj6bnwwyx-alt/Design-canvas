/** A fixed seed, so a failure here can be run again. */
export function seeded(start: number): () => number {
  let seed = start;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x1_0000_0000;
  };
}
