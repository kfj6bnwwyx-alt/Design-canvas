import type { Edit } from '../shared/edit.ts';

/** Somewhere pending edits can go other than to Claude: `useEditSending` sends them to the canvas's server for that. */
export interface EditSink {
  label: string;
  send(edits: Edit[]): Promise<void>;
}

export const clipboardSink: EditSink = {
  label: 'Copy JSON',
  send: (edits) => navigator.clipboard.writeText(JSON.stringify(edits, null, 2)),
};
