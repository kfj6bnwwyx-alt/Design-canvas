// Readable names for screens and elements, shared by the shell (which makes
// them) and the MCP server (which resolves them for Claude).

/** A named thing on the canvas. */
export interface NamedThing {
  name: string;
  kind: 'screen' | 'element';
  page: string;
  device: string;
  /** The screen it's in (absent for an edit whose screen was deleted). */
  frameId?: string;
  selector?: string;
  text?: string;
  /** A screen someone marked ready for dev. */
  ready?: boolean;
  /** The edit on this element, if there is one. */
  editId?: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * What a pasted name points at: an exact match (ignoring case and spacing),
 * else the names that contain it, best first (up to five).
 */
export function resolveName(names: NamedThing[], query: string): { match: NamedThing } | { candidates: NamedThing[] } {
  const q = norm(query);
  const exact = names.find((n) => norm(n.name) === q);
  if (exact) return { match: exact };
  const parts = q.split(' · ').filter(Boolean);
  const scored = names
    .map((n) => ({ n, score: parts.filter((p) => norm(n.name).includes(p)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return { candidates: scored.slice(0, 5).map((x) => x.n) };
}

/** Names from untrusted JSON (the shell's POST body). */
export function parseNames(data: unknown): NamedThing[] {
  const list = typeof data === 'object' && data !== null ? (data as { names?: unknown }).names : null;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (n): n is NamedThing =>
        typeof n === 'object' &&
        n !== null &&
        typeof n.name === 'string' &&
        (n.kind === 'screen' || n.kind === 'element') &&
        typeof n.page === 'string' &&
        typeof n.device === 'string',
    )
    .slice(0, 1000);
}
