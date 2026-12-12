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
