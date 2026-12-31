import { addsText } from '../shared/componentOptions.ts';
import type { FrameModel } from './board.ts';

/**
 * On an option's name bar: that it is one, or, where a component would need more to look like it, what. That says it is
 * one too, as its *Pick this* does, and there is seldom room for both.
 */
export function OptionTag({ frame }: { frame: Pick<FrameModel, 'adds'> }) {
  const adds = addsText(frame.adds);
  if (!adds) return <span className="device-option">Option</span>;
  return (
    <span className="device-adds" title={`Option. ${adds}`}>
      {adds}
    </span>
  );
}
