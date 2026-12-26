import { createElement } from 'react';

// The same tile as in Orders.tsx, written out again: its classes and its text can't tell the two apart. What no JSX
// makes says nothing of where it is written.
export function Returns({ count }: { count: number }) {
  return (
    <section id="returns">
      <p className="tile pt-4">{count}</p>
      <div className="note">{createElement('em', { className: 'pt-2' }, 'Made with no JSX')}</div>
    </section>
  );
}
