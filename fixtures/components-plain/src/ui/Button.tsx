import type { ReactNode } from 'react';

export function Button({ kind, children }: { kind: 'primary' | 'plain'; children: ReactNode }) {
  return (
    <button type="button" className={`btn btn-${kind}`}>
      {children}
    </button>
  );
}
