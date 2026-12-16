// How a snapshot's room for pictures is shared out (SPEC.md, "Last-seen snapshots"): every picture gets a share before
// any gets a large one, and one that needs less than its share gives the rest back to those that need more. A picture
// that would have to be cut below `least` to fit is left out, last in line first, so the others are worth looking at.

/** What a picture must get to be worth carrying, in characters of data. Under it, it stays a link. */
export const LEAST_SHARE = 3000;
/** The most pictures shared out at once; a page with more has the rest left as links. */
export const MOST_PICTURES = 200;

/** The room each of `needs` may take, by `total` and `each`, water-filled: the smallest needs are met first. */
function fill(needs: readonly number[], total: number, each: number): number[] {
  const order = needs.map((_, i) => i).sort((a, b) => needs[a] - needs[b] || a - b);
  const out = new Array<number>(needs.length).fill(0);
  let left = total;
  order.forEach((i, rank) => {
    const share = Math.floor(left / (needs.length - rank));
    out[i] = Math.max(0, Math.min(needs[i], share, each));
    left -= out[i];
  });
  return out;
}

/** A picture cut below `least` that would have been worth more. */
const starved = (allowance: number, need: number, least: number) => allowance < least && allowance < need;

/**
 * The room each picture may take, in the order given (the order of importance), as many characters of data. A need is
 * what the picture would take as it is, or `each` where that's not known. Zero means it stays a link.
 */
export function imageAllowances(needs: readonly number[], total: number, each: number, least = LEAST_SHARE): number[] {
  let count = Math.min(needs.length, MOST_PICTURES);
  let allowances = fill(needs.slice(0, count), total, each);
  while (count > 0) {
    const last = allowances.findLastIndex((a, i) => starved(a, Math.min(needs[i], each), least));
    if (last < 0) break;
    count = last; // the last one starved goes, with everything after it
    allowances = fill(needs.slice(0, count), total, each);
  }
  return [...allowances, ...new Array<number>(needs.length - allowances.length).fill(0)];
}
