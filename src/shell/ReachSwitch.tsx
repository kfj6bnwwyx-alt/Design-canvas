import type { ReachSwitchModel } from './useComponentReach.ts';
import './ReachSwitch.css';

/** Whether a change goes to the component everywhere or only to this one. */
export function ReachSwitch({ words, reach, note, choose }: ReachSwitchModel) {
  return (
    <>
      <div className="scope reach" role="radiogroup" aria-label="Change goes to">
        <button
          type="button"
          role="radio"
          aria-checked={reach === 'every'}
          className={reach === 'every' ? 'on' : ''}
          onClick={() => choose('every')}
        >
          <span>{words.every}</span>
          <span className="reach-note">{words.everyNote}</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={reach === 'one'}
          className={reach === 'one' ? 'on' : ''}
          onClick={() => choose('one')}
        >
          <span>{words.one}</span>
        </button>
      </div>
      {note && <p className="reach-said">{note}</p>}
    </>
  );
}
