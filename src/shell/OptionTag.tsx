import type { FrameModel } from '../model/board.ts';
import { addsText, addsWords } from '../shared/componentOptions.ts';

/**
 * On an option's name bar: that it is one, or, where a component would need more to look like it, what. That says it is
 * one too, as its *Pick this* does, and there is seldom room for both.
 */
export function OptionTag({ frame }: { frame: Pick<FrameModel, 'adds'> }) {
  const { adds } = frame;
  if (!adds?.length) return <span className="device-option">Option</span>;
  return (
    <span className="device-adds" title={`Option. ${addsText(adds)}`}>
      <span className="device-adds-words">{addsWords(adds)}</span>{' '}
      <span className="device-adds-names">{adds.join(', ')}</span>
    </span>
  );
}
