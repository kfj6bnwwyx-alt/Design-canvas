import { useState } from 'react';
import { editsFileText } from './keptEdits.ts';
import { useServerEvent } from './serverEvents.ts';

/** What to tell the person about an edits file that couldn't be read while running (`keptEdits.ts`), and dismissing it. */
export function useKeptEdits(enabled: boolean): { text: string; dismiss: () => void } | null {
  const [text, setText] = useState<string | null>(null);
  useServerEvent('edits-file', (data) => setText((before) => editsFileText(data, before)), enabled);
  return text === null ? null : { text, dismiss: () => setText(null) };
}
