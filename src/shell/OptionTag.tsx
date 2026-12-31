import { addsText } from '../shared/componentOptions.ts';
import type { FrameModel } from './board.ts';

/** On an option's name bar: that it is one, and what a component would need to look like it. */
export function OptionTag({ frame }: { frame: Pick<FrameModel, 'adds'> }) {
  const adds = addsText(frame.adds);
  return (
    <>
      <span className="device-option">Option</span>
      {adds && (
        <span className="device-adds" title={adds}>
          {adds}
        </span>
      )}
    </>
  );
}
