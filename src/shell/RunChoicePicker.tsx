import { DEFAULT, EFFORTS, MODELS } from '../shared/runChoice.ts';
import { chooseRun, useRunChoice } from './runChoiceStore.ts';

const MODEL_NAMES = { fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };
const EFFORT_NAMES = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

/** What the next runs start with, wherever Claude is asked from. "Default" is whatever Claude Code goes by itself. */
export function RunChoicePicker() {
  const { model, effort } = useRunChoice();
  return (
    <div className="run-choice">
      <label title="For everything you ask Claude from the board, in this project and browser">
        Model
        <select value={model} onChange={(e) => chooseRun('model', e.target.value)}>
          <option value={DEFAULT}>Default</option>
          {MODELS.map((m) => (
            <option key={m} value={m}>
              {MODEL_NAMES[m]}
            </option>
          ))}
        </select>
      </label>
      <label title="How much Claude thinks before it acts: more takes longer and more tokens">
        Effort
        <select value={effort} onChange={(e) => chooseRun('effort', e.target.value)}>
          <option value={DEFAULT}>Default</option>
          {EFFORTS.map((e) => (
            <option key={e} value={e}>
              {EFFORT_NAMES[e]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
