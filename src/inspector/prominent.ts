// Which elements of a picture the map keeps when the page has more than it holds. Run in the browser that takes the
// picture (capture.ts), so it stays small and plain.

/**
 * At most `limit` of the items, the ones with the most `area` first, kept in the order they came. A page with more
 * elements than the map holds loses its smallest, which are the ones the page's look doesn't hang on, rather than
 * everything after the first `limit` in document order, which is its whole bottom.
 */
export function mostProminent<T extends { area: number }>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  const ranked = items
    .map((item, order) => ({ item, order }))
    .sort((a, b) => b.item.area - a.item.area || a.order - b.order)
    .slice(0, limit);
  return ranked.sort((a, b) => a.order - b.order).map((r) => r.item);
}

/**
 * What goes in the map when the page's svgs have shapes (`shape`): the ordinary elements first, the most prominent of
 * them past the limit, but with `reserve` places (or as many as there are shapes, if fewer) kept back for shapes, so a
 * page with more elements than the map holds can still have its icons pointed at; then the shapes, the largest first,
 * into the room left. A page that fits keeps everything. All in document order.
 */
export function withShapes<T extends { area: number; shape: boolean }>(
  found: T[],
  limit: number,
  reserve: number,
): T[] {
  if (found.length <= limit) return found;
  const shapes = found.filter((f) => f.shape);
  const ordinary = mostProminent(
    found.filter((f) => !f.shape),
    limit - Math.min(reserve, shapes.length),
  );
  const keep = new Set<T>([...ordinary, ...mostProminent(shapes, limit - ordinary.length)]);
  return found.filter((f) => keep.has(f));
}

/**
 * The order to take what's kept in while there are bytes: the largest `reserve` shapes, then the ordinary elements,
 * then the other shapes, each the largest first. A page the byte limit cuts keeps what it shows most of, wherever that is.
 */
export function takeOrder<T extends { area: number; shape: boolean }>(kept: T[], reserve: number): T[] {
  const bySize = (a: T, b: T) => b.area - a.area;
  const shapes = kept.filter((k) => k.shape).sort(bySize);
  const ordinary = kept.filter((k) => !k.shape).sort(bySize);
  return [...shapes.slice(0, reserve), ...ordinary, ...shapes.slice(reserve)];
}
