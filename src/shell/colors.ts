// The panel's colour wells work in hex; computed styles, and so verification, in rgb().

/** `rgb(1, 2, 3)` or `rgba(1, 2, 3, 0.5)` as `#010203`, or null for anything else. Alpha is dropped. */
export function rgbToHex(value: string): string | null {
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(value.trim());
  if (!m) return null;
  const channel = (n: string) => Number(n).toString(16).padStart(2, '0');
  return `#${channel(m[1])}${channel(m[2])}${channel(m[3])}`;
}

/** `#010203` as `rgb(1, 2, 3)`, which is how a browser reports it. */
export function hexToRgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

/** Whether a computed colour shows nothing at all, as an unset background does. */
export const isTransparent = (value: string) => /^rgba\(.*,\s*0\)$/.test(value.trim()) || value === 'transparent';
