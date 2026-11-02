/** What Claude is doing right now, as the canvas shows it. */
export interface AgentStatus {
  text: string;
  /** The page it's working on, for the marker on that page's screen. */
  page?: string;
}

export const MAX_STATUS = 120;

/** A status from the server; null clears it, as does anything malformed. */
export function parseAgentStatus(data: unknown): AgentStatus | null {
  if (typeof data !== 'object' || data === null) return null;
  const { text, page } = data as { text?: unknown; page?: unknown };
  if (typeof text !== 'string' || !text.trim()) return null;
  const status: AgentStatus = { text: text.trim().slice(0, MAX_STATUS) };
  if (typeof page === 'string' && page.startsWith('/') && !page.startsWith('//')) status.page = page;
  return status;
}
