// Under the component label in Controls: the slots of the selected component, what this one has in them where that can be
// told, and a way to ask for another thing there (SPEC.md "The Components view").

import { useEffect, useState, useSyncExternalStore } from 'react';
import { type Contents, NOTHING_SHOWN, type SlotRow } from '../shared/components.ts';
import { askPrefill } from './askPrefill.ts';
import { askSlots } from './componentsAsk.ts';
import { useServerEvent } from './serverEvents.ts';

interface Props {
  /** The component's id, and its name. */
  id: string;
  name: string;
  contents: Contents;
}

function useSlotRows(id: string, contents: Contents): SlotRow[] {
  const [changes, setChanges] = useState(0);
  useServerEvent('code-changed', () => setChanges((n) => n + 1));
  const key = JSON.stringify([id, contents]);
  const [said, setSaid] = useState<{ key: string; rows: SlotRow[] } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says what is asked about, `changes` when to ask again
  useEffect(() => {
    let here = true;
    void askSlots(id, contents).then((rows) => here && setSaid({ key, rows: rows ?? [] }));
    return () => {
      here = false;
    };
  }, [key, changes]);
  return said?.key === key ? said.rows : [];
}

const usualText = (usual: string[]) => (usual.length ? `Code usually puts ${usual.join(', ')}` : '');

export function SlotRows({ id, name, contents }: Props) {
  const rows = useSlotRows(id, contents);
  const canAsk = useSyncExternalStore(askPrefill.subscribe, askPrefill.canAsk);
  if (rows.length === 0) return null;
  return (
    <ul className="slot-rows" aria-label="Slots">
      {rows.map((row) => {
        const empty = row.holds === NOTHING_SHOWN;
        return (
          <li key={row.name}>
            <span className="slot-name">{row.name}</span>
            <span className="slot-holds">{row.holds ?? usualText(row.usual)}</span>
            {canAsk && (
              <button
                type="button"
                className="link-btn"
                aria-label={`${empty ? 'Add to' : 'Change'} the ${row.name} slot`}
                onClick={() => askPrefill.begin(`In the “${row.name}” slot of ${name}, ${empty ? 'add' : 'change'} `)}
              >
                {empty ? 'Add…' : 'Change…'}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
