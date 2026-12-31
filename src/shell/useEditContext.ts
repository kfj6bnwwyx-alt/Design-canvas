import { useMemo, useRef } from 'react';
import { type EditContext, formatEditId } from '../model/edits.ts';

/** How edits are described to Claude, with ids that stay the same for an element. */
export function useEditContext(framework: EditContext['framework'], css: EditContext['css']): EditContext {
  // Payload ids are stable per element (React may run state updaters twice), and the map
  // outlives a change of framework (detection resolving after the first edit), so ids never repeat.
  const ids = useRef(new Map<string, string>());
  const next = useRef(1);
  return useMemo(() => {
    const known = ids.current;
    return {
      framework,
      css,
      idFor: (elementId) => {
        const had = known.get(elementId);
        if (had) return had;
        const id = formatEditId(next.current++);
        known.set(elementId, id);
        return id;
      },
    };
  }, [framework, css]);
}
