import type { DockKind } from './panelSizes.ts';
import { useDockSize } from './useDockSize.ts';
import './Grabber.css';

interface Props {
  kind: DockKind;
  /** What it resizes, for the keyboard and screen readers: "Resize the panel". */
  label: string;
}

/**
 * The drag handle on a panel's inner edge: a separator the pointer drags and the arrow keys step (Shift for more,
 * Home and End for the ends), that a double-click puts back to its initial size.
 */
export function Grabber({ kind, label }: Props) {
  const { size, limits, dragging, ...handlers } = useDockSize(kind);
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={kind === 'activity' ? 'horizontal' : 'vertical'}
      aria-valuenow={size}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      title="Drag to resize, double-click to reset"
      className={`grabber is-${kind}${dragging ? ' is-dragging' : ''}`}
      {...handlers}
    />
  );
}
