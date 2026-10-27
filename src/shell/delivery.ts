import type { Edit } from '../shared/edit.ts';

/**
 * Where pending edits go. Phase 3 adds the MCP server sink (Claude Code pulls
 * them via `get_pending_edits`) and a `.canvas/edits.json` sink; phase 1 has
 * the clipboard fallback from SPEC.md.
 */
export interface EditSink {
  label: string;
  send(edits: Edit[]): Promise<void>;
}

export const clipboardSink: EditSink = {
  label: 'Copy JSON',
  send: (edits) => navigator.clipboard.writeText(JSON.stringify(edits, null, 2)),
};
