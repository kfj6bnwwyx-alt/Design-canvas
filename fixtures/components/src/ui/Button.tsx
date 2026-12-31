import type { ReactNode } from 'react';

export function Button({ children }: { children: ReactNode }) {
  return (
    <button type="button" className="btn">
      {children}
    </button>
  );
}
